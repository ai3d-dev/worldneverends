import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
import {local} from '../recipe.mjs'
import {validate} from '../validate.mjs'
import {packGaussianFile} from './pack-gaussians.mjs'

async function files(t){
  const dir=await mkdtemp(join(tmpdir(),'wne-pack-gaussians-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return async (name,value)=>{
    const file=join(dir,name)
    await writeFile(file,value)
    return file
  }
}

// An original two-tone patch, in the same standing frame as the proxy below.
function patch(count=2){
  const bytes=Buffer.alloc(32*count)
  for(let i=0;i<count;i++){
    const at=i*32
    for(const [k,x] of [-.04+i*.04,1.18,0,.03,.04,.01].entries())bytes.writeFloatLE(x,at+k*4)
    bytes.set([255,120+i,65,242,255,128,128,128],at+24)
  }
  return bytes
}
const unpack=set=>gunzipSync(Buffer.from(set.data,'base64'))
const weights={joints:['Spine1','Spine2'],indices:[[0],[0,1]],weights:[[1],[.5,.5]]}

test('CLI emits a standalone JSON fragment, keeps .splat bytes and prints binding guidance separately',async t=>{
  const write=await files(t)
  const file=await write('patch.splat',patch())
  const {stdout,stderr,status}=spawnSync(process.execPath,['cli.mjs','pack-gaussians','patch',file],{encoding:'utf8'})
  assert.equal(status,0,stderr)
  const {gaussianSets:{patch:set}}=JSON.parse(stdout)
  assert.equal(set.encoding,'gzip-splat-v1')
  assert.equal(set.count,2)
  assert.deepEqual(unpack(set),patch())
  assert.match(stderr,/"gaussian":"patch"/)
})

test('weighted packer output binds in a complete animated recipe',async t=>{
  const write=await files(t)
  const file=await write('patch.splat',patch())
  const skinFile=await write('skin.json',JSON.stringify(weights))
  const {gaussianSets,skin}=await packGaussianFile(['patch',file,'--weights',skinFile])
  assert.deepEqual(skin,{gaussian:'patch',joints:weights.joints})
  assert.equal(gaussianSets.patch.encoding,'gzip-splat-lbs-v1')
  const raw=unpack(gaussianSets.patch)
  assert.deepEqual([...raw.subarray(32,40)],[0,0,0,0,255,0,0,0])
  assert.deepEqual([...raw.subarray(72,80)],[0,1,0,0,128,127,0,0])
  const recipe=await local('1,-1',true)
  recipe.programs={badge:'vertex(-.12,1.1,0);vertex(.12,1.1,0);vertex(0,1.4,0);tri(0,1,2);'}
  const object=recipe.objects.push(['badge','gold',0,0,0,1,1,1])-1
  recipe.gaussianSets=gaussianSets
  recipe.characters=[{id:'guide',rig:'humanoid-v1',position:[0,0,2],body:true,motion:'wave',skins:[{object,...skin}]}]
  const checked=await validate(recipe)
  assert.deepEqual(checked.gaussianSets,gaussianSets)
})

test('mesh-only exports a validated recipe without changing the original, rigs or sources',async t=>{
  const write=await files(t)
  const file=await write('patch.splat',patch())
  const {gaussianSets}=await packGaussianFile(['patch',file])
  const base=await local('1,-1',true)
  base.programs={badge:'vertex(-.12,1.1,0);vertex(.12,1.1,0);vertex(0,1.4,0);tri(0,1,2);'}
  base.characters=['first','second'].map((id,i)=>{
    const object=base.objects.push(['badge','gold',0,0,0,1,1,1])-1
    return {id,rig:'humanoid-v1',position:[i,0,2],body:true,motion:'wave',skins:[{object,joints:weights.joints}]}
  })
  const original=structuredClone(base)
  original.gaussianSets=gaussianSets
  for(const actor of original.characters)actor.skins[0].gaussian='patch'
  await validate(original)
  const path=await write('recipe.json',JSON.stringify(original))
  const run=()=>spawnSync(process.execPath,['cli.mjs','mesh-only',path],{encoding:'utf8'})
  const {status,stdout,stderr}=run()
  assert.equal(status,0,stderr)
  assert.deepEqual(JSON.parse(stdout),base)
  assert.deepEqual(JSON.parse(await readFile(path)),original)

  original.characters[0].skins[0].object=9999
  await write('recipe.json',JSON.stringify(original))
  const failed=run()
  assert.notEqual(failed.status,0)
  assert.equal(failed.stdout,'')
})

test('subsampling selects identical source indices for splats and joint rows',async t=>{
  const write=await files(t)
  const file=await write('stripes.splat',patch(4))
  const sidecar={...weights,indices:[[1],[1,0],[0],[0,1]],weights:[[1],[9,1],[1],[1,4]]}
  const skinFile=await write('skin.json',JSON.stringify(sidecar))
  const args=['band',file,'--weights',skinFile,'--count','2']
  const raw=unpack((await packGaussianFile(args)).gaussianSets.band)
  assert.equal(raw.length,80)
  assert.deepEqual([raw[25],raw[65]],[121,123])
  assert.deepEqual([...raw.subarray(32,40)],[1,0,0,0,230,25,0,0])
  assert.deepEqual([...raw.subarray(72,80)],[0,1,0,0,51,204,0,0])
  sidecar.indices[0]=[2]
  await write('skin.json',JSON.stringify(sidecar))
  await assert.rejects(packGaussianFile(args),/source splat 0/)
})

function ply(binary){
  const names='y x z scale_0 scale_1 scale_2 opacity f_dc_0 f_dc_1 f_dc_2 rot_0 rot_1 rot_2 rot_3 f_rest_0'.split(' ')
  const header=['ply','format '+(binary?'binary_little_endian':'ascii')+' 1.0','element vertex 1',
    ...names.map(name=>'property float '+name),'end_header',''].join('\n')
  const values=[2,1,3,0,Math.log(2),Math.log(3),0,0,-3,3,1,0,0,0,4]
  if(!binary)return header+values.join(' ')+'\n'
  const payload=Buffer.alloc(4*values.length)
  values.forEach((x,i)=>payload.writeFloatLE(x,i*4))
  return Buffer.concat([Buffer.from(header),payload])
}

test('3DGS ASCII and binary PLY convert named channels, axes, units, heading and offset together',async t=>{
  const write=await files(t)
  for(const binary of [true,false]){
    const source=await write('marker.ply',ply(binary))
    const {gaussianSets}=await packGaussianFile(['mark',source,'--up','z','--yaw','90','--scale','.5','--offset','1,2,3'])
    const raw=unpack(gaussianSets.mark)
    for(const [k,value] of [0,3.5,2.5,.5,1,1.5].entries())assert.ok(Math.abs(raw.readFloatLE(4*k)-value)<1e-6)
    assert.deepEqual([...raw.subarray(24)],[128,0,255,128,192,64,192,192])
  }
})

test('reject malformed files, options, names, palettes and weights without changing source order',async t=>{
  const write=await files(t)
  const file=await write('patch.splat',patch())
  for(const skin of [null,{...weights,joints:['Spine','Spine']},{...weights,joints:['Spine','Alien']},
    {...weights,indices:[[0]]},{...weights,indices:[[0],[0,2]]},{...weights,indices:[[0],[0,1,1,1,1]]},
    {...weights,weights:[[0],[1,1]]},{...weights,weights:[[1],[1,-1]]},{...weights,weights:[[1],[1]]}]){
    const path=await write('skin.json',JSON.stringify(skin))
    await assert.rejects(packGaussianFile(['patch',file,'--weights',path]),/joint|weight/i)
  }
  for(const options of [['--up','x'],['--yaw','NaN'],['--offset','1,2'],['--scale','0'],['--count','3'],
    ['--scale','1','--scale','2'],['--unknown','0']])
    await assert.rejects(packGaussianFile(['patch',file,...options]))
  await assert.rejects(packGaussianFile(['constructor',file]))
  const broken=patch()
  broken.writeFloatLE(NaN,0)
  await assert.rejects(packGaussianFile(['patch',await write('broken.splat',broken),'--count','1']),/position/)
  await assert.rejects(packGaussianFile(['patch',await write('partial.splat',patch().subarray(1))]),/32-byte/)
  await assert.rejects(packGaussianFile(['patch',await write('partial.ply',ply(true).subarray(0,-1))]),/size/)
  await assert.rejects(packGaussianFile(['patch',await write('extra.ply',ply(false)+'1')]),/Extra/)
})
