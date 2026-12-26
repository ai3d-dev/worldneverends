import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {local,unpack} from './recipe.mjs'
import {validate} from './validate.mjs'
import {variation} from './engine/variants.js'
import {decodeTextureSets} from './texture-sets.js'
import {packTextures} from './tools/pack-textures.mjs'
import {packMeshes} from './tools/pack-meshes.mjs'

const raw={
  width:2,height:2,origin:'top-left',
  baseColor:[1,2,3, 4,5,6, 7,8,9, 10,11,12],
  roughness:[13,14,15,16],metalness:[17,18,19,20],
  normal:[21,22,23,255, 24,25,26,255, 27,28,29,255, 30,31,32,255]
}
const tile={position:[0,0,0,1,0,0,0,1,0],normal:[0,0,1,0,0,1,0,0,1],index:[0,1,2]}
const recipe={
  ...await local('1,-1',true),
  packedMeshes:await packMeshes({tile:{...tile,uv:[0,0,1,0,0,1]}}),
  textureSets:await packTextures({patina:raw,polish:{width:1,height:1,roughness:[64]}}),
  surfaces:{stone:{kind:'plain',scale:1,roughness:1,metalness:1,bump:0,
    physical:{clearcoat:.35},textureSet:'patina'}},
  objects:[['tile','stone',0,0,0,1,1,1]]
}
const {patina}=recipe.textureSets
const {stone}=recipe.surfaces

test('pack-textures writes bottom-up channel planes and the decoder restores native RGBA maps',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pack-texture-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const input=join(dir,'maps.json')
  writeFileSync(input,JSON.stringify({patina:raw,metal:{width:1,height:2,metalness:[87,91]}}))
  const {textureSets}=JSON.parse(execFileSync(process.execPath,['cli.mjs','pack-textures',input]))
  assert.deepEqual(textureSets.patina,patina)
  assert.deepEqual([...gunzipSync(Buffer.from(patina.data,'base64'))],[
    7,10,1,4, 8,11,2,5, 9,12,3,6, 15,16,13,14, 19,20,17,18,
    27,30,21,24, 28,31,22,25, 29,32,23,26
  ])
  const decoded=await decodeTextureSets(textureSets)
  const maps=decoded.get('patina')
  assert.deepEqual([...maps.baseColor],[7,8,9,255, 10,11,12,255, 1,2,3,255, 4,5,6,255])
  assert.deepEqual([...maps.roughnessMetalness],[255,15,19,255, 255,16,20,255, 255,13,17,255, 255,14,18,255])
  assert.deepEqual([...maps.normal],[27,28,29,255, 30,31,32,255, 21,22,23,255, 24,25,26,255])
  assert.deepEqual([...decoded.get('metal').roughnessMetalness],[255,255,87,255, 255,255,91,255])
  assert.equal(decoded.get('metal').baseColor,undefined)
})

test('pack-textures rejects malformed authoring data before encoding',async()=>{
  for(const bad of [null,{},[],{bad:{width:2,height:2}},{prototype:raw},
    ...[{foo:true},{width:2049},{height:0},{normal:[]},{baseColor:'path'},
      {origin:'middle'},{metalness:[0,1,.5,3]},{roughness:[0,1,2,256]}].map(change=>({bad:{...raw,...change}}))
  ])await assert.rejects(packTextures(bad))
})

test('surface bindings and UV requirements hold for every resolved variant and slot',async()=>{
  const variant=surface=>({...recipe,variants:{bright:{label:'Bright',surfaces:{stone:surface}}}})
  const bright=variant({...stone,textureSet:'polish',uv:true})
  assert.deepEqual(await validate(bright),bright)
  assert.equal(variation(bright,'bright').textureSets,bright.textureSets)
  for(const change of [{textureSet:'absent'},{uv:false},{bump:.5},{kind:'brass'},
    {layer:{mask:'veins',color:'#334455',scale:1,coverage:.1,softness:.1,roughness:.5,metalness:0,relief:.1}}]){
    const edited={...stone,...change}
    await assert.rejects(validate({...recipe,surfaces:{stone:edited}}),/texture set/)
    await assert.rejects(validate(variant(edited)),/texture set/)
  }
  await assert.rejects(validate({...recipe,variants:{bright:{label:'Bright',textureSets:{patina}}}}),/unknown field/)
  const noUV={...recipe,packedMeshes:await packMeshes({tile})}
  await assert.rejects(validate(noUV),/UV/)
  const slotted={...noUV,slots:{tile:['gold']}}
  await validate(slotted)
  await assert.rejects(validate({...slotted,variants:{other:{label:'Other',slots:{tile:['stone']}}}}),/UV/)
})

test('package loading checks aggregate budgets and exact inflated lengths, including unbound maps',async()=>{
  const {sources,...manifest}=recipe
  const check=extra=>unpack(recipe.coord,Buffer.from(JSON.stringify({...manifest,
    textureSets:{patina,...extra}})),Buffer.from(sources[recipe.entry]))
  await check({})
  for(const change of [{url:'x'},{encoding:'jpeg'},{width:0},{height:2049},{channels:16},
    {data:'file:///raw.rgb'},{data:'AAAA'},{data:'ab=='},{data:'Zm8'}]){
    await assert.rejects(check({other:{...patina,...change}}),/texture/i)
  }
  const huge={...patina,width:2048,height:2048}
  await assert.rejects(check({patina:huge}),/budget/)
  await assert.rejects(check({other:{...huge,channels:2}}),/budget/)
  await assert.rejects(check({other:{...patina,data:'A'.repeat(4*1024*1024)}}),/budget/)
  const gzip=size=>gzipSync(Buffer.alloc(size)).toString('base64')
  await assert.rejects(check({other:{...patina,data:gzip(31)}}),/size/)
  await assert.rejects(check({other:{...patina,data:gzip(1024*1024)}}),/size/)
})
