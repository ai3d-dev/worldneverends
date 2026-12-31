import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,readFile,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {readRenderPackage,unpackRenderPackage,exportLegacy} from './render-branches.mjs'
import {limit,unpack} from '../recipe.mjs'
import {hash,schema,validate} from '../validate.mjs'
import {isRavineWorld} from '../engine/render-profile.js'
import {digest} from '../publish.mjs'

const source=await readFile('examples/worlds/1/-1/forms.pipe')
const manifest=JSON.parse(await readFile('examples/worlds/1/-1/world.json'))
const profile={version:1,webgpu:{profile:'ravine-v1'}}
const bytes=(overrides={})=>Buffer.from(JSON.stringify({...manifest,...overrides}))

async function fixture(t,world=bytes()){
  const dir=await mkdtemp(join(tmpdir(),'render-branches-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const input=join(dir,'input'),output=join(dir,'output')
  await mkdir(input)
  await writeFile(join(input,'forms.pipe'),source)
  await writeFile(join(input,'world.json'),world)
  return {input,output}
}

test('schema and guide describe the only supported declaration',async()=>{
  const guide=await readFile('docs/proposals/render-branches.md','utf8')
  const example=JSON.parse(guide.split('```json')[1].split('```')[0])
  assert.deepEqual(example,{renderBranches:profile})
  const {$schema,title,...branch}=JSON.parse(await readFile('docs/proposals/render-branches.schema.json'))
  assert.deepEqual(branch,schema.properties.renderBranches)
  assert.equal(branch.properties.webgpu.properties.profile.const,profile.webgpu.profile)
  assert.equal(branch.additionalProperties,false)
  assert.equal(branch.properties.webgpu.additionalProperties,false)
  assert(!schema.required.includes('renderBranches'))
})

test('a profile on another scene fails normal unpack, validation and export',async t=>{
  const world=bytes({renderBranches:profile})
  const {input,output}=await fixture(t,world)
  await assert.rejects(unpack(manifest.coord,world,source),/reviewed Ravine/)
  await assert.rejects(exportLegacy(input,output),/reviewed Ravine/)
  const ordinary=await unpackRenderPackage(bytes(),source)
  assert.equal(await isRavineWorld(ordinary),false)
  assert.notEqual(digest({...ordinary,renderBranches:profile}),digest(ordinary))

  // A matching seed, title and actual Ravine Pipe still cannot replace the
  // reviewed scene with different placements or materials.
  const pipe='units("mm")\nchannel = box(1000,1000,1000)\n'
  const altered={...ordinary,seed:371209,title:'Ravine',sources:{'forms.pipe':pipe},
    hashes:{'forms.pipe':await hash(pipe)},objects:[['channel','stone',0,0,0,1,1,1]]}
  await validate(altered)
  assert.equal(await isRavineWorld(altered),false)
  await assert.rejects(validate({...altered,renderBranches:profile}),/reviewed Ravine/)
})

test('unknown, mixed, executable and duplicate declarations fail closed',async()=>{
  for(const renderBranches of [
    null,[],{},{...profile,version:2},{...profile,alternate:{}},
    ...[{},null,{profile:'ravine-v2'},{profile:'https://example.org/scene.wasm'},
      {foliage:{}},{...profile.webgpu,water:{}},{...profile.webgpu,wgsl:'main()'},
      {...profile.webgpu,url:'file:///scene.wasm'},JSON.parse('{"profile":"ravine-v1","__proto__":{}}')
    ].map(webgpu=>({version:1,webgpu}))
  ])await assert.rejects(unpackRenderPackage(bytes({renderBranches}),source),/renderBranches/)
  for(const [key,replacement] of [
    ['"profile":','"pro\\u0066ile":"other","profile":'],
    ['"renderBranches":','"renderBranches":{},"renderBranches":'],
    ['"coord":','"coord":"3,0","coord":']
  ]){
    const duplicate=Buffer.from(bytes({renderBranches:profile}).toString().replace(key,replacement))
    await assert.rejects(unpackRenderPackage(duplicate,source),/Duplicate manifest key/)
  }
})

test('reviewed input checks and package limits still cover the whole file',async()=>{
  await assert.rejects(unpackRenderPackage(bytes(),Buffer.concat([source,Buffer.from('\n')])),/SHA-256/)
  await assert.rejects(unpackRenderPackage(bytes({sources:{}}),source),/inline source/)
  const scene=Buffer.from('units("mm")\n')
  const hashes={...manifest.hashes,'scene.pipe':await hash(scene.toString())}
  await assert.rejects(unpackRenderPackage(bytes({hashes}),source,scene),/requires independent review/)
  await assert.rejects(unpackRenderPackage(bytes({variants:{wet:{label:'Wet',renderBranches:profile}}}),source),/unknown field/)
  await assert.rejects(unpackRenderPackage(bytes({programs:{other:'bad()'}}),source))
  await assert.rejects(unpackRenderPackage(bytes({objects:Array(24001).fill(manifest.objects[0])}),source))
  const tooLarge=Buffer.concat([bytes(),Buffer.alloc(limit-bytes().length-source.length+1,32)])
  await assert.rejects(unpackRenderPackage(tooLarge,source),/Package too large/)
})

test('legacy export restores the exact source, metadata and recipe digest',async t=>{
  const {input,output}=await fixture(t)
  const original=await readRenderPackage(input)
  const baseline=await exportLegacy(input,output)
  const world=await readFile(join(output,'world.json'))
  assert.deepEqual(JSON.parse(world),manifest)
  const exact=await readFile(join(output,'forms.pipe'))
  assert.deepEqual(exact,source)
  assert.deepEqual(baseline,await unpack(manifest.coord,world,exact))
  assert.equal(digest(baseline),digest(await unpack(manifest.coord,bytes(),source)))
  assert.deepEqual(original,await readRenderPackage(input))
  await assert.rejects(exportLegacy(input,output),/empty directory/)
  await assert.rejects(exportLegacy(input,input),/empty directory/)
  await writeFile(join(input,'scene.wasm'),'')
  await assert.rejects(readRenderPackage(input),/Unexpected files/)
})

test('CLI validates offline, exports separately and rejects worker pin mismatches',async t=>{
  const {input,output}=await fixture(t)
  const run=(worker,...args)=>JSON.parse(execFileSync(process.execPath,['tools/render-branches.mjs',...args],
    {env:{...process.env,WNE_PLAYER_WORKER:worker},stdio:'pipe'}))
  assert.deepEqual(run('','validate',input),{coord:'1,-1',profile:null,exported:false,geometryChecked:false})
  assert.throws(()=>run(join(input,'forms.pipe'),'export',input,output),/Player verification unavailable/)
  const checked=run(process.env.WNE_PLAYER_WORKER??'','export',input,output)
  assert(checked.exported)
  if(process.env.WNE_PLAYER_WORKER){
    assert(checked.geometryChecked)
    assert.equal(checked.geometryCost,512)
    const triangle='vertex(0,0,0); vertex(1,0,0); vertex(0,1,0); tri(0,1,2);'
    const excessive=bytes({
      objects:Array(1001).fill(['blade','stone',0,0,0,1,1,1]),
      programs:{blade:triangle},
      variants:{dense:{label:'Dense',programs:{blade:triangle+' for i in 0..1799 {tri(0,1,2);}'}}}
    })
    await writeFile(join(input,'world.json'),excessive)
    assert.throws(()=>run(process.env.WNE_PLAYER_WORKER,'validate',input),/Placement geometry exceeds 1800000/)
  }
  assert.equal(run('','validate',output).profile,null)
  const link=join(output,'link')
  await symlink(input,link)
  await assert.rejects(readRenderPackage(link),/directory/)
})

// Keep the creator's unpublished world out of the public kit and CI fixtures.
if(process.env.WNE_RAVINE_WORLD)test('reviewed Ravine pairing, allowed edits, source integrity and export',async t=>{
  const input=process.env.WNE_RAVINE_WORLD
  const world=await readRenderPackage(input)
  const {renderBranches,...ordinary}=world
  assert.deepEqual(renderBranches,profile)
  assert.equal(await isRavineWorld(ordinary),true)
  assert.equal(await isRavineWorld(world),true)
  const {sources,...manifestOnly}=world
  assert.equal(await isRavineWorld(manifestOnly),true)
  const edited={...world,coord:'-17,11',title:'A different title',credit:'A different credit',
    views:{Approach:world.views.Pool},spawn:[0,0,1,0,0],mini:[0,0,0,10,1,1],
    materials:Object.fromEntries(Object.entries(world.materials).reverse())}
  await validate(edited)
  const changedPipe=sources['forms.pipe']+'\n'
  const key=Object.keys(world.materials)[0],program=Object.keys(world.programs)[0]
  for(const change of [
    {seed:world.seed+1},{variants:{}},{variants:{test:{label:'Test'}}},
    {lighting:{...world.lighting,key:66}},{materials:{...world.materials,[key]:'#112233'}},
    {programs:{...world.programs,[program]:world.programs[program]+'\n'}},
    {objects:world.objects.slice().reverse()},
    {sources:{'forms.pipe':changedPipe}},{sources:{'forms.pipe':changedPipe},hashes:{'forms.pipe':await hash(changedPipe)}},
    {renderBranches:{...profile,webgpu:{...profile.webgpu,url:'unknown'}}}
  ]){
    const altered={...world,...change}
    assert.equal(await isRavineWorld(altered),false)
    await assert.rejects(validate(altered))
  }
  const {output}=await fixture(t)
  const baseline=await exportLegacy(input,output)
  assert.deepEqual(baseline,ordinary)
  assert.deepEqual(await readRenderPackage(output),ordinary)
  assert.equal(await readFile(join(output,'forms.pipe'),'utf8'),sources['forms.pipe'])
})
