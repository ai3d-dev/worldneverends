import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,symlinkSync,unlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {schema,coordinate,validate,validateCreation,hash} from './validate.mjs'
import {local,unpack} from './recipe.mjs'
import {presets,palettes} from './engine/styles.js'
import {variation} from './engine/variants.js'
import {decodePackedMesh} from './engine/packed-meshes.js'
import {digest} from './publish.mjs'
import {reinflate} from './reinflate.mjs'

const example='examples/worlds/1/-1/'
const world=readFileSync(example+'world.json')
const source=readFileSync(example+'forms.pipe')
const data=await unpack('1,-1',world,source)
const referenceLink={kind:'website',url:'https://example.com/collections/theatre'}
const referenceImage={kind:'image',mimeType:'image/png',width:640,height:480,digest:'a'.repeat(64)}
const triangle='vertex(0,0,0); vertex(1,0,0); vertex(0,1,0); tri(0,1,2);'
const altered={
  programs:{fin:triangle},slots:{fin:['stone']},objects:[['fin','stone',0,0,0,1,1,1]],
  variants:{restored:{label:'Restored',programs:{fin:triangle+' tri(2,1,0);'},slots:{fin:['gold']}}}
}

function packedTriangle(){
  const fields=[
    [0,0,0,1,0,0,0,1,0], [0,0,1,0,0,1,0,0,1],
    [0,0,1,0,0,1], [1,0,0,0,1,0,0,0,1], [0,1,2]
  ]
  const planes=fields.map((values,field)=>{
    const words=Buffer.alloc(values.length*4)
    for(const [i,value] of values.entries()){
      if(field===4)words.writeUInt32LE(value,i*4)
      else words.writeFloatLE(value,i*4)
    }
    return Buffer.from([0,1,2,3].flatMap(byte=>values.map((_,i)=>words[i*4+byte])))
  })
  return {encoding:'gzip-f32-v1',vertices:3,triangles:1,channels:7,
    data:gzipSync(Buffer.concat([...planes,Buffer.from([1])])).toString('base64')}
}

test('schema matches distribution and canonical addresses',()=>{
  assert.deepEqual(schema,JSON.parse(readFileSync('schema.json')))
  assert.equal(coordinate('0,-9007199254740991'),'0,-9007199254740991')
  for(const bad of ['01,1','1,-0','0,+1','0,0/..','1,2\n','9007199254740992,0']) assert.throws(()=>coordinate(bad))
})
test('new and legacy engine labels retain separate recipe identities',async()=>{
  const kit=JSON.parse(readFileSync('kit.json'))
  assert.equal(data.engine,'wne-forms-v1')
  assert.equal(kit.engine,data.engine)
  assert.match(kit.playerWorker.path,/^\/assets\/worker-[a-zA-Z0-9_-]{8}\.js$/)
  assert.match(kit.playerWorker.sha256,/^[a-f0-9]{64}$/)
  const legacy={...data,engine:'sculta@0.4.7'}
  const before=digest(legacy)
  assert.equal(digest(await validate(legacy)),before)
  assert.notEqual(before,digest(data))
  assert.deepEqual(legacy.hashes,data.hashes)
  await assert.rejects(validate({...data,engine:'wne-forms-v2'}),/engine/)
})
test('packed mesh names, dimensions and aggregate budgets are validated before reconstruction',async()=>{
  const stone=packedTriangle()
  const base={...data,packedMeshes:{statue:stone},slots:{statue:['stone','gold']},
    objects:[['statue','stone',0,0,0,1,1,1]]}
  assert.deepEqual(await validate(base),base)
  assert.notEqual(digest(base),digest(data))
  for(const changes of [
    {vertices:2},{triangles:0},{channels:8},{encoding:'float'},{data:'Zm8'},{data:'abc\n'}
  ]) await assert.rejects(validate({...base,packedMeshes:{statue:{...stone,...changes}}}),/packedMesh|packed mesh/)
  const pipeName=data.objects[0][0]
  await assert.rejects(validate({...base,packedMeshes:{...base.packedMeshes,[pipeName]:stone}}),/shadows/)
  await assert.rejects(validate({...base,programs:{statue:triangle}}),/shadows/)
  await assert.rejects(validate({...base,packedMeshes:{statue:{...stone,vertices:300000},
    other:{...stone,vertices:100001}}}),/Packed mesh budget/)
  await assert.rejects(validate({...base,variants:{other:{label:'Other',packedMeshes:base.packedMeshes}}}),/unknown field/)
})
test('the authoring command round-trips indexed mesh buffers through the player codec',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pack-mesh-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const input=join(dir,'indexed-model.json')
  const statue={position:[-.3125,0,0,1,0,0,0,1,0],normal:[0,0,1,0,0,1,0,0,1],
    uv:[0,0,1,0,0,1],color:[.13,.25,.75,1,0,0,0,1,0],index:[0,1,2],faceMaterials:[3]}
  writeFileSync(input,JSON.stringify({statue}))
  const {packedMeshes}=JSON.parse(execFileSync(process.execPath,['cli.mjs','pack-meshes',input]))
  assert.deepEqual(Object.keys(packedMeshes),['statue'])
  const output=await decodePackedMesh('statue',packedMeshes.statue)
  for(const key of ['position','normal','uv','color'])assert.deepEqual(output[key],Float32Array.from(statue[key]))
  assert.deepEqual(output.index,Uint32Array.from(statue.index))
  assert.deepEqual(output.faceMaterials,Uint8Array.from(statue.faceMaterials))
})
test('reading examples does not change the working directory',async()=>{
  const cwd=process.cwd()
  try {
    assert.deepEqual(await local('1,-1',true),data)
    assert.equal(process.cwd(),cwd)
    await assert.rejects(local('bad',true),/Invalid coordinate/)
    assert.equal(process.cwd(),cwd)
  } finally { process.chdir(cwd) }
})
test('manifest keys must be unique within each object after JSON decoding',async()=>{
  const read=text=>unpack('1,-1',Buffer.from(text),source)
  for(const text of [
    world.toString().replace('{','{"title":"other",'),
    world.toString().replace('"clay":','"cl\\u0061y" \n : "#ffffff","clay":'),
    world.toString().replace('{','{"citation":{"ai":[{"name":"one","name":"two"}]},')
  ]) await assert.rejects(read(text),/Duplicate/)
  const manifest={...JSON.parse(world),description:'A "key": and {braces} with a \\ slash.',
    citation:{ai:[{name:'one'},{name:'two'}]}}
  assert.deepEqual(await read(JSON.stringify(manifest)),{...manifest,sources:data.sources})
})
test('citations allow public authors and named AI tools without changing the required credit',async()=>{
  const authors=['Workshop'], ai=[{name:'Assistant',model:'v1',role:'Scene revisions'}]
  for(const citation of [{authors},{ai:[{name:'Assistant'}]},{authors,ai,year:2026}]){
    const recipe=await validate({...data,citation})
    assert.notEqual(digest(recipe),digest(data))
  }
  for(const citation of [
    {},{year:2026},{authors,year:'2026'},{authors,year:2026.5},{authors,year:999},{ai,year:10000},
    {authors:[]},{authors:[' ']},{authors:['x'.repeat(121)]},{authors:Array(17).fill('Author')},
    {authors,ai:[]},{ai:[{}]},{ai:[{name:'X',model:' '}]},{ai:[{name:'X',role:'x'.repeat(201)}]},
    {ai:Array(9).fill(ai[0])},{ai:[{name:'X',secret:'private'}]},{authors,other:'extra'}
  ]) await assert.rejects(validate({...data,citation}),/recipe.citation/)
  for(const totalTokens of [1,Number.MAX_SAFE_INTEGER]){
    const recipe=await validate({...data,citation:{ai:[{...ai[0],totalTokens}]}})
    assert.equal(recipe.citation.ai[0].totalTokens,totalTokens)
  }
  for(const totalTokens of [0,-1,1.5,'42',null,Number.MAX_SAFE_INTEGER+1]){
    await assert.rejects(validate({...data,citation:{ai:[{...ai[0],totalTokens}]}}),
      /recipe\.citation\.ai\[0\]\.totalTokens/)
  }
  await assert.rejects(validate({...data,credit:undefined,citation:{authors,ai}}),/recipe.credit/)
})
test('opt-in creation text is bounded, attributed to a speaker and part of the reviewed digest',async()=>{
  const prompt='Create a floating theatre in the bay.'
  const turn={role:'user',text:'Put lanterns on the bridge.'}
  for(const creation of [
    {prompt},{prompt,source:'excerpt',conversation:[{role:'assistant',text:'The stage floats.'},turn]},
    {prompt:'夜'.repeat(2000),source:'paraphrase',conversation:Array(12).fill({...turn,text:'光'.repeat(600)})}
  ]){
    const recipe=await validate({...data,creation})
    assert.deepEqual(recipe.creation,creation)
    assert.notEqual(digest(recipe),digest(data))
  }
  for(const creation of [
    null,{},'text',{prompt:' '},{prompt:'\u200b'},{prompt:'x'.repeat(2001)},{prompt,source:'inferred'},
    {prompt,extra:'private'},{prompt,conversation:[]},{prompt,conversation:Array(13).fill(turn)},
    ...[{},'text',{...turn,role:'system'},{...turn,role:'tool'},{...turn,id:1},{...turn,text:' '},
      {...turn,text:'x'.repeat(601)},{...turn,text:'hidden\u202e'}].map(entry=>({prompt,conversation:[entry]}))
  ]) await assert.rejects(validate({...data,creation}),/recipe\.creation/)
})
test('private details are rejected in prompts and replies without being repeated in errors',async()=>{
  for(const privateText of [
    'https://example.invalid','mail\u200bto:author','someone＠example.invalid','www.example.invalid',
    'example.com','example.invalid/private','/Users/example/file','C:\\Users\\example\\file','~/file','./file',
    'token=private','APP_API_KEY=private','Bearer example1234','sk-'+'x'.repeat(20),'a'.repeat(64),
    '00000000-0000-0000-0000-000000000000','+1 (555) 555-5555'
  ]){
    const safeError=error=>/recipe\.creation/.test(error.message)&&!error.message.includes(privateText)
    assert.throws(()=>validateCreation({prompt:'Start from '+privateText}),safeError)
    const creation={prompt:'Build a bridge.',conversation:[{role:'assistant',text:'Used '+privateText}]}
    await assert.rejects(validate({...data,creation}),safeError)
  }
  validateCreation({prompt:'Set a brass/wood scale of 1:10. Hide a secret door near the 3.5 m arch.'})
})
test('creation references survive package loading and bind to the recipe digest',async()=>{
  const github={kind:'github',url:'https://github.com/example/theatre/tree/'+'a'.repeat(40)}
  const references=[github,referenceLink,referenceImage,{kind:'image',width:99999,height:99999},{kind:'image'}]
  const manifest=Buffer.from(JSON.stringify({...JSON.parse(world),references}))
  const read=await unpack(data.coord,manifest,source)
  assert.deepEqual(read.references,references)
  assert.notEqual(digest(read),digest(data))
  const unsafeLinks=[
    'http://example.com/','https://example.com:443/','https://example.com/?key=abc',
    'https://example.com/#abc','https://example.com@elsewhere.com/','https://docs.internal/',
    'https://127.0.0.1/','https://EXAMPLE.COM/path','https://example.com/station/../theatre',
    'https://worldneverends.com/preview/private','https://www.worldneverends.com/s%68are/private'
  ].map(url=>[{...referenceLink,url}])
  for(const references of [
    [],[referenceLink,referenceLink],[referenceImage,{...referenceImage,kind:'image'}],
    [{...referenceLink,extra:'private value'}],
    [{kind:'github',url:'https://github.com/example/theatre'}],
    [{kind:'github',url:github.url.replace('/tree/','/commit/')}],
    [{kind:'image',width:640}],[{...referenceImage,height:100000}],
    [{...referenceImage,digest:'abc'}],[{...referenceImage,mimeType:'image/gif'}],
    [{...referenceImage,data:'base64'}],...unsafeLinks
  ]) await assert.rejects(validate({...data,references}),/recipe\.references/)
})
test('atlas thumbnail settings select the documented orthographic camera',async()=>{
  const {thumbnail}=JSON.parse(readFileSync('kit.json'))
  const preset=JSON.parse(readFileSync(thumbnail.recipe))
  assert.deepEqual(preset,{version:1,projection:'orthographic',camera:'mini',time:0,background:'transparent',
    reflections:{preset:'cinematic',plane:'largest-horizontal-water',maxLights:8},
    size:1024,format:'image/webp',quality:.97,reviewWidths:[260,156,54]})
  const guide=readFileSync(thumbnail.guide,'utf8')
  const fields=JSON.parse(guide.split('```json\n')[1].split('\n```')[0])
  await validate({...data,...fields})
  assert.deepEqual(fields[preset.camera],[0,4.25,8.5,41,-.32,.76])
})
test('unsafe sources, missing geometry, upload and budget',async()=>{
  for(const changes of [
    {entry:'../forms.pipe'},{engine:'latest'},{hashes:{}},{assets:['foo']},
    {objects:Array(24001).fill(data.objects[0])},
    {objects:[['nothing','gold',0,0,0,1,1,1]]},
    {lights:[[0,0,0,'#00ffff',Infinity,3]]},
    {materials:{constructor:'#ffffff'}},{credit:'\0\n'}
  ]) await assert.rejects(validate({...data,...changes}))
  for(const line of ['import("data")','box(1,1,1) | repeat(1)','sphere(1,segs=99)','box(1,1,1) | move(0,0,NaN)']){
    const code=source+'evil = '+line+'\n'
    await assert.rejects(validate({...data,sources:{'forms.pipe':code},hashes:{'forms.pipe':await hash(code)}}))
  }
  await assert.rejects(unpack('1,-1',world,Buffer.from([255])))
})
test('inspect untrusted merges without running their tree and race two claims',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'recipe-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const env={...process.env}
  if(env.WNE_PLAYER_WORKER)env.WNE_PLAYER_WORKER=resolve(env.WNE_PLAYER_WORKER)
  const run=(cmd,...args)=>execFileSync(cmd,args,{cwd:dir,stdio:'pipe',env}).toString().trim()
  const git=(...args)=>run('git',...args)
  git('init','-b','main')
  git('config','user.name','Kit test')
  git('config','user.email','test@example.invalid')
  git('commit','--allow-empty','-m','Base')
  const id=()=>git('rev-parse','HEAD')
  const root=id(), check=resolve('check-merge.mjs')
  const claim=(base,name,changes={},extra=()=>{})=>{
    git('switch','--detach',base)
    const folder=join(dir,'worlds/1/-1')
    mkdirSync(folder,{recursive:true})
    writeFileSync(join(folder,'world.json'),JSON.stringify({...JSON.parse(world),title:name,...changes}))
    writeFileSync(join(folder,'forms.pipe'),source)
    extra(folder)
    git('add','.')
    git('commit','-m',name)
    const head=id()
    const merge=git('commit-tree','HEAD^{tree}','-p',base,'-p',head,'-m','Proposed merge')
    run('node',check,base,head,merge)
    return {head,merge}
  }
  const first=claim(root,'first'),second=claim(root,'second')
  git('update-ref','refs/heads/main',first.merge,root)
  assert.throws(()=>git('update-ref','refs/heads/main',second.merge,root))
  assert.equal(git('rev-parse','main'),first.merge)
  assert.throws(()=>run('node',check,first.merge,second.head,second.merge))
  assert.throws(()=>claim(first.merge,'unapproved',{editPolicy:'open'}))
  assert.throws(()=>claim(root,'oversize',{description:'x'.repeat(5300000)}))
  assert.throws(()=>claim(root,'workflow',{},()=>{
    mkdirSync(join(dir,'.github/workflows'),{recursive:true})
    writeFileSync(join(dir,'.github/workflows/test.yml'),'blocked')
  }))
  assert.throws(()=>claim(root,'symlink',{},folder=>{
    unlinkSync(join(folder,'forms.pipe'))
    symlinkSync('world.json',join(folder,'forms.pipe'))
  }))
  const spindle=readFileSync('examples/reviewed/spindle.pipe','utf8')
  const hashes={...data.hashes,'scene.pipe':await hash(spindle)}
  const reviewed=claim(root,'reviewed scene',{hashes},folder=>writeFileSync(join(folder,'scene.pipe'),spindle))
  assert.throws(()=>claim(root,'mismatched scene',{hashes},folder=>writeFileSync(join(folder,'scene.pipe'),spindle+' ')))
  const opened=claim(root,'open',{editPolicy:'open'})
  claim(opened.merge,'accepted',{editPolicy:'open'})
  assert.throws(()=>claim(opened.merge,'changed authors',{editPolicy:'open',citation:{authors:['Someone else']}}))
  const creation={prompt:'Make a theatre.'}
  assert.throws(()=>claim(opened.merge,'added prompt',{editPolicy:'open',creation}))
  const shared=claim(root,'shared',{editPolicy:'open',creation})
  claim(shared.merge,'same prompt',{editPolicy:'open',creation})
  assert.throws(()=>claim(shared.merge,'removed prompt',{editPolicy:'open'}))
  assert.throws(()=>claim(shared.merge,'changed prompt',{editPolicy:'open',creation:{prompt:'Make a lake.'}}))
  const referenced=claim(root,'referenced',{editPolicy:'open',references:[referenceLink]})
  claim(referenced.merge,'appended reference',{editPolicy:'open',references:[referenceLink,referenceImage]})
  assert.throws(()=>claim(referenced.merge,'removed reference',{editPolicy:'open'}))
  assert.throws(()=>claim(referenced.merge,'reordered reference',{editPolicy:'open',references:[referenceImage,referenceLink]}))
  // Even offline, a local override must never bypass byte verification.
  const command=resolve('verify.mjs')
  assert.throws(()=>execFileSync(process.execPath,[command,root,first.head,first.merge],{
    cwd:dir,stdio:'pipe',env:{...process.env,WNE_PLAYER_WORKER:resolve('engine/policy.js')}
  }),/Player worker digest mismatch/)
  const cwd=process.cwd(), localWorker=process.env.WNE_PLAYER_WORKER
  const {playerWorker}=JSON.parse(readFileSync('kit.json'))
  try{
    process.chdir(dir)
    delete process.env.WNE_PLAYER_WORKER
    for(const [response,expected] of [
      [new Response('unavailable',{status:503}),/Pinned player worker unavailable/],
      [new Response('unexpected code'),/Player worker digest mismatch/],
      [new Response(new Uint8Array(2*1024*1024+1)),/Oversized player worker/]
    ]){
      const request=t.mock.method(globalThis,'fetch',async(url,options)=>{
        assert.equal(url,'https://worldneverends.com'+playerWorker.path)
        assert.equal(options.credentials,'omit')
        assert.equal(options.redirect,'error')
        assert.equal(options.body,undefined)
        return response
      })
      await assert.rejects(reinflate(first.merge,data.coord),error=>
        error.code==='WNE_PLAYER_UNAVAILABLE'&&expected.test(error.cause.message))
      request.mock.restore()
    }
  } finally {
    process.chdir(cwd)
    if(localWorker!==undefined)process.env.WNE_PLAYER_WORKER=localWorker
  }
  if(!process.env.WNE_PLAYER_WORKER&&process.env.WNE_VERIFY_PLAYER!=='1')return
  const verify=changes=>{
    const {head,merge}=claim(root,'variants',changes)
    return JSON.parse(run('node',command,root,head,merge))
  }
  const scene=JSON.parse(run('node',command,root,reviewed.head,reviewed.merge))
  assert.deepEqual(scene.scene.map(p=>p.triangles),[2304,504,72])
  const legacy=verify({engine:'sculta@0.4.7'})
  assert.equal(legacy.engine,'wne-forms-v1')
  assert.equal(legacy.declaredEngine,'sculta@0.4.7')
  assert.equal(legacy.files['forms.pipe'],data.hashes['forms.pipe'])
  const withReferences=verify({references:[referenceLink,referenceImage]})
  assert.deepEqual(withReferences.forms,legacy.forms)
  assert.equal(withReferences.instanceTriangles,legacy.instanceTriangles)
  const script={version:1,targets:{arch:[7,8,9]},source:'world.onClick("arch", () => { world.travel("reverse"); });'}
  const scripted=verify({script})
  assert.deepEqual(scripted.forms,withReferences.forms)
  assert.equal(scripted.instanceTriangles,withReferences.instanceTriangles)
  assert.equal(scripted.files['forms.pipe'],data.hashes['forms.pipe'])
  const report=verify(altered)
  assert.equal(report.workerSha256,JSON.parse(readFileSync('kit.json')).playerWorker.sha256)
  assert.deepEqual(report.forms,legacy.forms)
  assert.equal(report.instanceTriangles,1)
  assert.equal(report.variants.restored.instanceTriangles,2)
  assert.notEqual(report.programs[0].geometrySha256,report.variants.restored.programs[0].geometrySha256)
  const invalid={...altered,variants:{invalid:{label:'Bad mesh',programs:{fin:'material(2); '+triangle}}}}
  assert.throws(()=>verify(invalid),/faceMaterials/)
  const packed={packedMeshes:{statue:packedTriangle()},slots:{statue:['stone','gold']},
    objects:[['statue','stone',0,0,0,1,1,1]],variants:{other:{label:'Other'}}}
  const packedReport=verify(packed)
  assert.equal(packedReport.geometryCost,1)
  assert.deepEqual(packedReport.programs,[])
  const [statue]=packedReport.packedMeshes
  assert.deepEqual([statue.name,statue.vertices,statue.triangles,statue.edges],['statue',3,1,0])
  assert.match(statue.geometrySha256,/^[a-f0-9]{64}$/)
  assert.deepEqual(packedReport.variants.other.packedMeshes,packedReport.packedMeshes)
  assert.throws(()=>verify({...packed,slots:{statue:['stone']}}),/faceMaterials/)
  const point=Buffer.alloc(32,255)
  for(let i=0;i<6;i++)point.writeFloatLE(i<3?0:.01,i*4)
  const gaussianSets={badge:{encoding:'gzip-splat-v1',count:1,data:gzipSync(point).toString('base64')}}
  const characters=[{id:'Guide',rig:'humanoid-v1',position:[0,0,0],skins:[{object:0,gaussian:'badge'}]}]
  const guide=verify({...altered,variants:{},gaussianSets,characters})
  assert.equal(guide.gaussianSets[0].count,1)
  assert.deepEqual(guide.gaussianSets[0].skins,[{actor:'Guide',object:0}])
  assert.match(guide.gaussianSets[0].gzipSha256,/^[a-f0-9]{64}$/)
  assert(!JSON.stringify(guide).includes(gaussianSets.badge.data))
  const textureSets={wear:{encoding:'gzip-u8-v1',width:1,height:1,channels:2,
    data:gzipSync(Buffer.from([85])).toString('base64')}}
  const surfaces={gold:{kind:'plain',scale:1,roughness:1,metalness:1,bump:0,textureSet:'wear'}}
  const mapped=verify({...packed,textureSets,surfaces})
  assert.deepEqual(mapped.packedMeshes,packedReport.packedMeshes)
  assert.notEqual(mapped.digest,packedReport.digest)
  assert.equal(mapped.textureSets[0].name,'wear')
  assert.match(mapped.textureSets[0].gzipSha256,/^[a-f0-9]{64}$/)
  const uvTriangle='vertex(0,0,0); uv(0,0); vertex(1,0,0); uv(1,0); vertex(0,1,0); uv(0,1); tri(0,1,2);'
  const textured={...altered,programs:{fin:uvTriangle},textureSets,surfaces}
  // The restored version switches the slot to gold and removes the UVs.
  assert.throws(()=>verify(textured),/UV/)
  assert.throws(()=>verify({...textured,variants:{},slots:{fin:['gold']},
    programs:{fin:'vertex(0,0,0); uv(0,0);'}}),/triangles/)
  const objects=Array(1000).fill(altered.objects[0])
  const variants={
    detailed:{label:'Detailed',programs:{fin:triangle+' for i in 0..1400 {tri(0,1,2);}'}},
    maximum:{label:'Maximum',programs:{fin:triangle+' for i in 0..1799 {tri(0,1,2);}'}}
  }
  const expanded=verify({...altered,objects,variants})
  assert.equal(expanded.geometryCost,1000)
  assert.equal(expanded.variants.detailed.geometryCost,1401000)
  assert.equal(expanded.variants.maximum.geometryCost,1800000)
  assert.throws(()=>verify({...altered,variants,programs:{...altered.programs,detail:triangle},
    objects:[...objects,['detail','stone',0,0,0,1,1,1]]}),/Placement geometry exceeds 1800000/)
})
test('kit pins the shipped validator and vocabulary',async()=>{
  const kit=JSON.parse(readFileSync('kit.json'))
  for(const [name,file] of Object.entries({validator:'validate.mjs',worldScript:'world-script.js',renderProfile:'engine/render-profile.js',policy:'engine/policy.js',library:'engine/library.js',mesh:'engine/mesh.js',packedMesh:'engine/packed-meshes.js',textureSets:'texture-sets.js',gaussianSets:'gaussian-sets.js',budgets:'engine/budgets.js',reviewed:'engine/reviewed.js',styles:'engine/styles.js',variants:'engine/variants.js'}))
    assert.equal(await hash(readFileSync(file,'utf8')),kit[name+'Sha256'])
})

test('variants preserve the reviewed identity and combine only named replacements',async()=>{
  const style={version:1,preset:'classic',palette:'original'}
  const restored={...altered.variants.restored,materials:{stone:'#ba9113'},floors:[[0,0,4,4,0]],walls:[],style}
  const base={...data,...altered,variants:{restored,other:{label:'Other'},third:{label:'Third'}}}
  const before=structuredClone(base)
  await validate(base)
  const selected=variation(base,'restored')
  assert.deepEqual(selected,{...data,objects:altered.objects,style,programs:restored.programs,
    slots:restored.slots,materials:{...data.materials,...restored.materials},floors:restored.floors,walls:[]})
  assert.deepEqual(base,before)
  for(const key of ['',null,undefined,'unknown','constructor','__proto__'])assert.equal(variation(base,key),base)
  assert.equal(variation(data,'restored'),data)
  assert.equal(variation(selected,'other'),selected)
  assert.notEqual(digest(base),digest(selected))
})

test('variants reject unknown overrides, protected data and invalid expanded versions',async()=>{
  const base={...data,...altered}
  const patch={label:'Restored'}
  for(const extra of [
    {label:' '},{label:'a'.repeat(61)},{objects:[]},{title:'new'},{rights:'new'},{coord:'3,1'},
    {variants:{}},{hashes:{}},{sources:{}},{materials:{new:'#ffffff'}},{programs:{new:triangle}},
    {slots:{new:['gold']}},{slots:{fin:['missing']}},{programs:{fin:'unknown();'}},
    {programs:{fin:'vertex(nv(missing),0,0);'}},{walls:[[0,0,1,1,2,1]]},{floors:[[0,0,-1,1,0]]},
    {style:{version:1,preset:'minimal',palette:'arcade',treatment:'playhouse'}}
  ])await assert.rejects(validate({...base,variants:{test:{...patch,...extra}}}))
  for(const variants of [null,[],{a:{}},{a:patch,b:patch,c:patch,d:patch},{constructor:patch},{'1':patch}])
    await assert.rejects(validate({...base,variants}))
  await assert.rejects(validate({...base,programs:{fin:triangle,other:triangle},
    variants:{test:{...patch,programs:{fin:triangle.padEnd(131072)}}}}),/128 KiB/)
})

test('style vocabulary, suggested pairings and published schema agree',async()=>{
  const {style}=JSON.parse(readFileSync('kit.json'))
  const rule=schema.properties.style
  assert.equal(style.version,rule.properties.version.const)
  assert.deepEqual(rule.properties.preset.enum,Object.keys(presets))
  assert.deepEqual(rule.properties.palette.enum,Object.keys(palettes))
  assert.deepEqual(style.pairings,{
    classic:'original','retro-90s':'arcade',cinematic:'renaissance-gold',
    storybook:'watercolour',minimal:'monochrome',anime:'original','anime-vivid':'original'
  })
  assert.deepEqual(style.pairings,Object.fromEntries(Object.entries(presets).map(([id,p])=>[id,p.palette])))
  assert.deepEqual(palettes.original.colors,[])
  for(const [id,{label,colors}] of Object.entries(palettes)){
    assert.ok(label)
    if(id!=='original')assert.ok(colors.length>=8 && colors.length<=14)
    assert.equal(new Set(colors).size,colors.length)
    for(const color of colors)assert.match(color,/^#[a-f0-9]{6}$/i)
    for(const preset of Object.keys(presets))await validate({...data,style:{version:1,preset,palette:id}})
  }
})
test('both Anime presets can be selected for a restored variant with any palette',async()=>{
  assert.equal(presets.anime.label,'Anime')
  assert.equal(presets['anime-vivid'].label,'Anime Vivid')
  for(const preset of ['anime','anime-vivid'])for(const palette of Object.keys(palettes)){
    const style={version:1,preset,palette}
    const base={...data,variants:{restored:{label:'Restored',style}}}
    await validate(base)
    assert.deepEqual(variation(base,'restored'),{...data,style})
  }
})
test('style guide fragments round trip and change the review digest without changing geometry',async()=>{
  assert.ok(!Object.hasOwn(await validate(data),'style'))
  const examples=[...readFileSync('STYLE.md','utf8').matchAll(/```json\n([\s\S]*?)\n```/g)]
  assert.equal(examples.length,4)
  const reviews=new Set([digest(data)])
  for(const [,text] of examples){
    const fragment=JSON.parse(text)
    const manifest=Buffer.from(JSON.stringify({...JSON.parse(world),...fragment}))
    const styled=await unpack(data.coord,manifest,source)
    assert.deepEqual(styled,{...data,...fragment})
    reviews.add(digest(styled))
  }
  assert.equal(reviews.size,examples.length+1)
})
test('style requires a complete known selection, bounded framing and compatible treatment',async()=>{
  const look={preset:'cinematic',version:1,palette:'original'}
  const check=style=>validate({...data,style})
  for(const framing of [[30,-.5],[100,.5],[42.5,.2]])await check({...look,treatment:'playhouse',framing})
  for(const preset of Object.keys(presets).filter(k=>k!=='cinematic')){
    await assert.rejects(check({...look,preset,treatment:'playhouse'}),/style.treatment/)
  }
  for(const key of Object.keys(look)){
    const incomplete={...look}
    delete incomplete[key]
    await assert.rejects(check(incomplete),/recipe.style/)
  }
  for(const style of [null,'retro-90s',[],{},true,{...look,preset:'constructor'},
    {...look,palette:'__proto__'},{...look,palette:['#abcdef']},{...look,preset:'Cinematic'},
    {...look,version:'1'},{...look,version:2},{...look,treatment:'generic'},
    {...look,shader:'custom'},{...look,url:'https://example.invalid/'}]){
    await assert.rejects(check(style),/recipe.style/)
  }
  for(const framing of [null,[],[42],[42,0,1],['42',0],[NaN,0],[42,Infinity],
    [29.99,0],[100.01,0],[42,-.501],[42,.501]]){
    await assert.rejects(check({...look,framing}),/style.framing/)
  }
})

test('bounded procedural surfaces and environment preserve old recipes', async()=>{
  const appearance={
    surfaces:{stone:{kind:'masonry',scale:2,roughness:.75,metalness:.1,bump:.25}},
    environment:{sun:'#fceccc',sky:'#8ab6fe',haze:.02,ambient:1.25,exposure:1}
  }
  const recipe={...data,...appearance}
  const {surfaces:unusedSurfaces,environment:unusedEnvironment,...legacy}=recipe
  await validate(legacy)
  await validate(recipe)
  const {stone}=recipe.surfaces
  for(const kind of ['timber','bronze','limewash','masonry','shingles','fabric','glass','stone','brass','water','plain']){
    await validate({...recipe,surfaces:{stone:{...stone,kind}}})
  }
  for(const change of [{kind:'shader'},{uv:1},{uv:'true'},{scale:.004},{scale:5001},{bump:-1},{roughness:2},{metalness:NaN},{texture:'file://example'}]){
    await assert.rejects(validate({...recipe,surfaces:{stone:{...stone,...change}}}))
  }
  for(const surfaces of [{unknown:stone},{stone:{}},{stone:null},null,[]]){
    await assert.rejects(validate({...recipe,surfaces}))
  }
  for(const change of [{ambient:-1},{sun:'red'},{sky:'#abc'},{exposure:4.01},{haze:.201},{shader:'custom'}]){
    await assert.rejects(validate({...recipe,environment:{...recipe.environment,...change}}))
  }
  await assert.rejects(validate({...recipe,environment:{}}))
  await validate({...recipe,surfaces:{stone:{...stone,scale:.005,bump:0,metalness:1,uv:true}},
    environment:{...recipe.environment,haze:.2,exposure:.1,ambient:10}})
})

test('scene requires independent trust and exact, matching declarations',async()=>{
  const pack=async source=>({...data,
    sources:{...data.sources,'scene.pipe':source},
    hashes:{...data.hashes,'scene.pipe':await hash(source)}
  })
  const code='units("mm")\nspire = box(12,22,31)\n'
  const scene=await pack(code)
  const trusted={reviewed:new Set([await hash(code)])}
  await assert.rejects(validate(scene),/independent/)
  await validate(scene,trusted)
  await assert.rejects(validate({...scene,sources:data.sources},trusted))
  await assert.rejects(validate({...scene,hashes:data.hashes},trusted))
  await assert.rejects(validate({...scene,hashes:{...scene.hashes,'scene.pipe':'0'.repeat(64)}},trusted))
  for(const bad of ['load_scene("asset.glb")','read_glb_parts("test")','import("file")','write("name")',
    'include "shape.pipe"','data:text/plain;base64,aA==','https://site.invalid','file:scene.glb','blob:foo','a'.repeat(65537)]){
    await assert.rejects(validate(await pack(bad),{reviewed:new Set([await hash(bad)])}))
  }
})
test('program names, references and cumulative budget',async()=>{
  const source='vertex(0,0,0); vertex(1,0,0); vertex(0,1,0); tri(0,1,2);'
  const recipe={...data,programs:{_fin:source},objects:[['_fin','stone',0,0,0,1,1,1]]}
  await validate(recipe)
  await assert.rejects(validate({...recipe,programs:{}}))
  for(const name of ['box','a-b','0','__proto__','prototype','constructor','../../','x'.repeat(65)]){
    await assert.rejects(validate({...data,programs:{[name]:source}}))
  }
  for(const programs of [
    {f:'import("file")'}, {f:'process.exit()'}, {f:'while(true){}'}, {f:'let n=nv(missing); vertex(n,0,0);'},
    Object.fromEntries(Array.from({length:17},(_,i)=>['shape'+i,source])),
    {a:source.padEnd(65536),b:source.padEnd(65537)}
  ]) await assert.rejects(validate({...data,programs}))
})
test('documentation mesh builds with complete UVs',async()=>{
  const {buildMesh}=await import('./engine/mesh.js')
  const rosette=readFileSync('README.md','utf8').split('const rosette = `')[1].split('`')[0]
  const mesh=buildMesh(rosette)
  assert.equal(mesh.position.length,65*3)
  assert.equal(mesh.index.length,64*3)
  assert.equal(mesh.uv.length,65*2)
})
test('language reference examples reconstruct a surface and transform a Pipe input',async()=>{
  const {buildMesh}=await import('./engine/mesh.js')
  const [woven,twist]=[...readFileSync('MESH.md','utf8').matchAll(/```mesh\n([\s\S]*?)\n```/g)].map(m=>m[1])
  const surface=buildMesh(woven)
  assert.equal(surface.position.length,637*3)
  assert.equal(surface.index.length,1152*3)
  assert.equal(surface.edges.length,48*2)
  const transformed=buildMesh(twist,{inputs:[{...surface,name:'box'}]})
  assert.deepEqual(transformed.index,surface.index)
  assert.notDeepEqual(transformed.position,surface.position)
})
test('documented Pipe primitives are valid',async()=>{
  const {validatePipe}=await import('./engine/policy.js')
  const source=readFileSync('README.md','utf8').split('```text\n')[1].split('```')[0]
  assert.deepEqual(validatePipe(source),['quilt','rail','cutout'])
})
test('material slots require a program and known materials',async()=>{
  const programs={fin:'vertex(0,0,0); vertex(1,0,0); vertex(0,1,0); tri(0,1,2);'}
  const recipe={...data,programs,slots:{fin:['stone','gold']}}
  await validate(recipe)
  await validate({...recipe,slots:{fin:Array(16).fill('stone')}})
  for(const slots of [{box:['stone']},{fin:[]},{fin:Array(17).fill('stone')},{fin:['unknown']},{fin:[1]}]){
    await assert.rejects(validate({...recipe,slots}))
  }
  await assert.rejects(validate({...data,slots:recipe.slots}))
})

test('pool landings, variant drainage and bounded visitor physics',async()=>{
  const pool={bounds:[0,0,8,12,-.25,-3],exits:[[-4.5,2,0]],boards:[[-4.5,0,0,-3,0,2,-2,0]]}
  const physics={pools:[pool],sound:'hall',footing:'tile',wet:[[-4.6,2,1,3,0]]}
  const recipe={...data,floors:[[-5,0,2,14,0]],walls:[],physics}
  const dry={label:'Dry',physics:{pools:[]}}
  const result=await validate({...recipe,variants:{drained:dry}})
  assert.deepEqual(variation(result,'drained').physics,dry.physics)
  assert.deepEqual(result.physics,physics)
  for(const patch of [
    {sound:'external'}, {script:'x'}, {wet:[[0,0,-1,1,0]]}, {pools:[pool,pool]},
    ...[{bounds:[0,0,8,12,-.25,.1]},{exits:[]},{exits:[[0,0,0]]},
      {exits:[[-4.5,2,.5]]},{boards:[[-4.5,0,0,-3,0,2,-5,0]]},
      {boards:Array(13).fill(pool.boards[0])}].map(extra=>({pools:[{...pool,...extra}]}))
  ])await assert.rejects(validate({...recipe,physics:{...physics,...patch}}),/physics/)
  await assert.rejects(validate({...recipe,walls:[[-4.5,2,.3,.3,0,3]]}),/landing/)
  await assert.rejects(validate({...recipe,variants:{bad:{label:'No floor',floors:[]}}}),/landing/)
})

test('unsupported edit order and conflicting shading fail in the recipe check',async()=>{
  const {validatePipe}=await import('./engine/policy.js')
  const base='units("mm")\nblock = box(100,100,100) | '
  for(const edits of ['move(0,0,1) | bevel(all,5)','flat() | smooth(45)','smooth(45) | flat()'])
    assert.throws(()=>validatePipe(base+edits),/topology|shading/)
  assert.deepEqual(validatePipe(base+'bevel(all,5) | smooth(45)'),['block'])
})
