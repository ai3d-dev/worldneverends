import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync, gunzipSync} from 'node:zlib'
import {hash, schema, validate} from './validate.mjs'
import {gaussianSetEntries, gaussianSetLimits, decodeGaussianSet, packGaussianSet} from './gaussian-sets.js'

const lbs = 'gzip-splat-lbs-v1'
const source = 'units("mm")\nbase = box(1000,1000,1000)\n'
const base = {
  version:1, coord:'1,0', title:'Actor', description:'Actor test', credit:'Test', rights:'Test',
  editPolicy:'owner', parent:null, seed:1, engine:'wne-forms-v1', units:'m', entry:'forms.pipe',
  sources:{'forms.pipe':source}, hashes:{'forms.pipe':await hash(source)},
  programs:{cloth:'vertex(-.1,.8,0);vertex(.1,.8,0);vertex(0,1.2,0);tri(0,1,2);'},
  materials:{cloth:'#557799'}, lights:[], navigation:'walk', spawn:[0,1,3,0,0],
  floors:[], walls:[], views:{front:[0,1,3,0,0]}, mini:[0,0,0,4,0,0],
}
const actor = {id:'walker', rig:'humanoid-v1', position:[0,0,0]}
function recipe(set, bindings = [{}]) {
  const skins = bindings.map((binding, object) => ({object, gaussian:'coat', ...binding}))
  return {...base, gaussianSets:{coat:set}, characters:[{...actor, skins}],
    objects:skins.map(() => ['cloth','cloth',0,0,0,1,1,1])}
}

function splat(weighted = false) {
  // Use an unaligned view to exercise byte offsets in the packer.
  const raw = Buffer.alloc(weighted ? 41 : 33).subarray(1)
  for (const [i,n] of [-.25,1.125,0,.0625,.125,.03125].entries()) raw.writeFloatLE(n, 4*i)
  raw.set([32,64,128,200, 192,64,192,192], 24)
  if (weighted) raw.set([0,1,255,255, 100,155,0,0], 32)
  return raw
}
const descriptor = (bytes, encoding = 'gzip-splat-v1', count = 1) =>
  ({encoding, count, data:gzipSync(bytes).toString('base64')})

test('both layouts preserve actor metres, XYZW orientation, colour and raw skin channels', async () => {
  for (const weighted of [false,true]) {
    const raw = splat(weighted)
    const bytes = Buffer.concat([raw,raw])
    const set = await packGaussianSet(bytes, weighted ? lbs : undefined)
    assert.deepEqual(gunzipSync(Buffer.from(set.data,'base64')),bytes)
    assert.equal(set.count,2)
    assert.equal(set.encoding,weighted ? lbs : 'gzip-splat-v1')
    const data = await decodeGaussianSet(set)
    assert.equal(data.count,2)
    assert.deepEqual(data.positions,Float32Array.of(-.25,1.125,0, -.25,1.125,0))
    assert.deepEqual(data.scales,Float32Array.of(.0625,.125,.03125, .0625,.125,.03125))
    assert.deepEqual(data.rotations,Float32Array.of(-.5,.5,.5,.5, -.5,.5,.5,.5))
    assert.deepEqual(data.colors,Uint8Array.of(32,64,128,200, 32,64,128,200))
    assert.deepEqual(data.jointIndices,weighted ? Uint8Array.of(0,1,255,255, 0,1,255,255) : undefined)
    assert.deepEqual(data.jointWeights,weighted ? Uint8Array.of(100,155,0,0, 100,155,0,0) : undefined)
  }
})

test('the recipe keeps the ordinary skinned fallback and validates every referenced set', async () => {
  const set = await packGaussianSet(splat())
  const r = recipe(set)
  assert.equal(await validate(r),r)
  const {gaussianSets,...legacy} = r
  await validate({...legacy,characters:[{...actor,skins:[{object:0}]}]})
  await assert.rejects(validate(legacy),/Unknown Gaussian set/)
  await assert.rejects(validate({...r,characters:[]}),/Unreferenced Gaussian set/)
  await assert.rejects(validate({...r,gaussianSets:{...gaussianSets,extra:set}}),/Unreferenced/)
  await assert.rejects(validate({...r,objects:[['base','cloth',0,0,0,1,1,1]]}),/mesh program/)
  await assert.rejects(validate({...r,characters:[{...actor,skins:[{gaussian:'coat'}]}]}),/skins/)
  await assert.rejects(validate({...r,variants:{other:{label:'Other',gaussianSets}}}),/unknown field/)
  const water = {kind:'water',scale:1,roughness:.5,metalness:0,bump:0}
  const surfaces = {cloth:{...water,kind:'plain'}}
  await assert.rejects(validate({...r,surfaces,variants:{wet:{label:'Wet',surfaces:{cloth:water}}}}),/water/)
})

test('LBS checks the shortest explicit palette for each shared payload, ignoring inactive indices', async () => {
  const set = await packGaussianSet(splat(true),lbs)
  const joints = ['Hips','Spine']
  await validate(recipe(set,[{joints},{joints:['Head','Neck','Spine2']}]))
  await assert.rejects(validate(recipe(set,[{joints},{}])),/explicit skin joints/)
  for (const pair of [[{joints},{joints:['Head']}],[{joints:['Head']},{joints}]])
    await assert.rejects(validate(recipe(set,pair)),/joint index/)
  const names = schema.properties.characters.items.properties.skins.items.properties.joints.items.enum
  assert.equal(names.length,gaussianSetLimits.joints)
  for (const [byte,value,error] of [[32,22,/joint index/],[36,99,/sum to 255/],[39,1,/sum to 255|joint index/]]) {
    const raw = splat(true)
    raw[byte] = value
    await assert.rejects(packGaussianSet(raw,lbs),error)
    await assert.rejects(validate(recipe(descriptor(raw,lbs),[{joints}])),error)
  }
})

test('unknown encodings, reserved names, extra fields and noncanonical padding are rejected', async () => {
  const set = descriptor(splat())
  for (const name of ['constructor','prototype','__proto__','toString','0name','coat\n','x'.repeat(65)])
    assert.throws(() => gaussianSetEntries({[name]:set}),/name/)
  assert.throws(() => gaussianSetEntries(Array(2)),/map/)
  for (const change of [{count:0},{count:1.5},{count:100001},{url:'x'},{encoding:'future'},
      {data:'AAB='},{data:'AB=='},{data:'AAAA\n'},{data:'AAAA===='},{data:'AAA'}]) {
    await assert.rejects(decodeGaussianSet({...set,...change}),/Gaussian/)
    await assert.rejects(validate(recipe({...set,...change})),/Gaussian|gaussianSets/)
  }
  await assert.rejects(packGaussianSet(splat(),'unknown'),/encoding/)
  for (const bad of [new ArrayBuffer(32),Buffer.alloc(0),Buffer.alloc(33),Buffer.alloc(32*100001)])
    await assert.rejects(packGaussianSet(bad),/records/)
})

test('malformed, truncated, excessive and invalid records fail before use', async () => {
  const set = descriptor(splat())
  await assert.rejects(decodeGaussianSet({...set,data:'AAAA'}),/gzip/)
  const corrupt = Buffer.from(set.data,'base64')
  corrupt[corrupt.length-8] ^= 1
  await assert.rejects(decodeGaussianSet({...set,data:corrupt.toString('base64')}),/gzip/)
  await assert.rejects(decodeGaussianSet({...set,count:2}),/size/)
  await assert.rejects(decodeGaussianSet(descriptor(Buffer.alloc(4*1024*1024))),/size/)
  const oversized = gzipSync(Buffer.alloc(4*1024*1024))
  oversized.writeUInt32LE(32,oversized.length-4)
  await assert.rejects(decodeGaussianSet({...set,data:oversized.toString('base64')}),/size|gzip/)
  const empty = gzipSync(Buffer.alloc(0)), valid = gzipSync(splat())
  for (const pair of [[empty,valid],[valid,empty]])
    await assert.rejects(decodeGaussianSet({...set,data:Buffer.concat(pair).toString('base64')}),/size|gzip/)
  for (const [edit,error] of [
    [b=>b.writeFloatLE(NaN,0),/position/],[b=>b.writeFloatLE(-Infinity,4),/position/],
    [b=>b.writeFloatLE(1e5,8),/position/],[b=>b.writeFloatLE(0,12),/scale/],
    [b=>b.writeFloatLE(-1,16),/scale/],[b=>b.writeFloatLE(Infinity,20),/scale/],
    [b=>b.fill(128,28),/rotation/],[b=>b.fill(0,27,28),/visible/],
  ]) {
    const raw = splat()
    edit(raw)
    await assert.rejects(packGaussianSet(raw),error)
    await assert.rejects(validate(recipe(descriptor(raw))),error)
  }
})

test('aggregate budgets count every binding including reuse and keep the 5 MiB package cap', async () => {
  const set = descriptor(splat())
  const many = count => descriptor(Buffer.alloc(32*count,splat()),set.encoding,count)
  await validate(recipe(many(50000),[{},{}]))
  await validate(recipe(set,Array(8).fill({})))
  await assert.rejects(validate(recipe(many(50001),[{},{}])),/binding budget/)
  await assert.rejects(validate(recipe(set,Array(9).fill({}))),/binding budget/)
  assert.throws(() => gaussianSetEntries({a:{...set,count:100000},b:set}),/budget/)
  assert.throws(() => gaussianSetEntries(Object.fromEntries(Array.from({length:9},(_,i)=>['s'+i,set]))),/Too many/)
  await assert.rejects(validate(recipe({...set,data:'A'.repeat(5*1024*1024)})),/Package exceeds 5 MiB/)
})

test('kit discovery matches the distributed codecs and schema',async()=>{
  const {readFile}=await import('node:fs/promises')
  const {createHash}=await import('node:crypto')
  const kit=JSON.parse(await readFile(new URL('./kit.json',import.meta.url),'utf8'))
  const capabilities=kit.format.gaussians
  assert.equal(capabilities.optional,true)
  assert.equal(capabilities.maxSplats,gaussianSetLimits.pagedCount)
  assert.equal(capabilities.maxInlineSplats,gaussianSetLimits.count)
  assert.equal(capabilities.maxBindings,gaussianSetLimits.bindings)
  assert.deepEqual(capabilities.encodings,schema.properties.gaussianSets.additionalProperties.properties.encoding.enum)
  for(const [name,digest] of [['gaussian-sets.js',kit.gaussianSetsSha256],['validate.mjs',kit.validatorSha256]]){
    assert.equal(createHash('sha256').update(await readFile(new URL(name,import.meta.url))).digest('hex'),digest)
  }
})

test('paged skins keep >10M source rows, are offline on validation and reject unsafe or inconsistent manifests',async()=>{
  const page={sha256:'b'.repeat(64),count:32768,samples:200,bounds:[-.2,0,-.2,.2,1.8,.2]}
  const set={encoding:'paged-splat-lbs-v1',repository:'creator/guide-assets',revision:'3'.repeat(40),
    overview:'a'.repeat(64),pages:Array(320).fill(page),count:10485760}
  const weighted=s=>recipe(s,[{joints:['Hips']}])
  assert.equal((await validate(weighted(set))).gaussianSets.coat.count,10485760)
  await validate(recipe({...set,encoding:'paged-splat-v1'}))
  await assert.rejects(validate(recipe(set)),/explicit skin joints/)
  await assert.rejects(decodeGaussianSet(set),/page loader/)
  for(const patch of [{count:10000000},{repository:'test/..'},{repository:'a/b/../../x'},
    {repository:'user/site?x'},{repository:'https://host/repo'},{revision:'main'},{revision:'x'.repeat(40)},
    {overview:'a'.repeat(63)},{data:'AAAA'},{pages:[]},{pages:Array(320).fill({...page,samples:205})}]){
    assert.throws(()=>gaussianSetEntries({coat:{...set,...patch}}),/Gaussian/)
    await assert.rejects(validate(weighted({...set,...patch})),/Gaussian|gaussianSets/)
  }
  for(const patch of [{samples:0},{samples:32769},{count:32769},{bounds:[2,2,2,1,1,1]},
    {sha256:'no'},{bounds:[1,2,3,4,NaN,3]},{path:'private/file'}]){
    assert.throws(()=>gaussianSetEntries({coat:{...set,pages:[{...page,...patch}],count:patch.count??page.count}}))
  }
})
