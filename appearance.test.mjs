import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {unpack} from './recipe.mjs'
import {validate} from './validate.mjs'
import {variation} from './engine/variants.js'
import {digest} from './publish.mjs'

const path='examples/worlds/1/-1/'
const source=readFileSync(path+'forms.pipe')
const base=await unpack('1,-1',readFileSync(path+'world.json'),source)
const fragment=JSON.parse(readFileSync('MATERIALS.md','utf8').split('```json\n')[1].split('\n```')[0])
const {surfaces:{stone:{layer}},fixtures:[area,spot]}=fragment
const finish=change=>validate({...base,surfaces:{stone:{...base.surfaces.stone,...change}}})

test('the documented Sun Dial manifest round-trips through the kit and preserves its source',async()=>{
  const {sources,...manifest}={...base,...fragment}
  const recipe=await unpack('1,-1',Buffer.from(JSON.stringify(manifest)),source)
  assert.deepEqual(recipe,{...manifest,sources})
  assert.deepEqual(recipe.objects,base.objects)
  assert.notEqual(digest(recipe),digest(base))
  const before=structuredClone(recipe)
  const morning=variation(recipe,'morning')
  assert.deepEqual(morning.lighting,{preset:'day'})
  assert.deepEqual(morning.fixtures,[])
  assert.deepEqual(morning.lights,base.lights)
  assert.deepEqual(morning.surfaces.stone,fragment.variants.morning.surfaces.stone)
  assert.deepEqual(morning.surfaces.gold,fragment.surfaces.gold)
  assert.deepEqual(recipe,before)
})

test('physical parameters and procedural layers are bounded and may be combined',async()=>{
  const physical={
    clearcoat:1,clearcoatRoughness:0,ior:2.5,specularIntensity:0,specularColor:'#ddddee',
    sheen:1,sheenColor:'#ffeeaa',sheenRoughness:1,transmission:1,thickness:10,
    attenuationColor:'#75c5ec',attenuationDistance:.01
  }
  for(const mask of ['noise','veins','strata','speckle']){
    await finish({uv:true,physical,layer:{...layer,mask,relief:-1,softness:.001}})
  }
  await finish({physical:{ior:1},layer:{...layer,relief:1,coverage:1}})
  for(const physical of [
    {},null,{clearcoat:1.1},{clearcoatRoughness:-1},{ior:.99},{ior:2.51},
    {specularIntensity:2},{specularColor:'#f00'},{sheen:-1},{sheenColor:'red'},
    {sheenRoughness:2},{transmission:Infinity},{thickness:10.1},
    {attenuationDistance:0},{attenuationColor:'white'},{map:'texture.png'}
  ])await assert.rejects(finish({physical}),/physical/)
  for(const field of Object.keys(layer)){
    const partial={...layer}
    delete partial[field]
    await assert.rejects(finish({layer:partial}),/layer/)
  }
  for(const change of [
    {mask:'shader'},{color:'red'},{scale:0},{softness:0},{coverage:1.01},
    {relief:-1.1},{relief:1.01},{roughness:NaN},{metalness:-1},{url:'file:///texture'}
  ])await assert.rejects(finish({layer:{...layer,...change}}),/layer/)
  await assert.rejects(finish({kind:'water',layer}),/Water/)
  await assert.rejects(finish({kind:'water',physical}),/Water/)
})

test('each expanded variant has its own transmission budget and only existing surfaces can change',async()=>{
  const materials={...base.materials}, surfaces={...base.surfaces}
  const glass={...surfaces.stone,kind:'glass',physical:{transmission:.9}}
  for(let i=0;i<8;i++){
    materials['window'+i]='#ffffff'
    surfaces['window'+i]=glass
  }
  const recipe={...base,materials,surfaces}
  await validate(recipe)
  await assert.rejects(validate({...recipe,surfaces:{...surfaces,stone:glass}}),/eight/)
  const variant=patch=>validate({...recipe,variants:{day:{label:'Day',surfaces:patch}}})
  await variant({stone:glass,window0:{...glass,physical:{transmission:0}}})
  await assert.rejects(variant({stone:glass}),/eight/)
  await assert.rejects(variant({new:glass}),/Unknown override/)
  await assert.rejects(variant({stone:{physical:{ior:1.3}}}),/surfaces/)
})

test('lighting presets accept partial controls with integer percentages and tenths of a stop',async()=>{
  for(const preset of ['world','day','golden','dusk','night','cloud']){
    await validate({...base,lighting:{preset}})
  }
  const lighting={
    preset:'world',ev:-2.9,azimuth:360,elevation:1,key:220,fill:0,shadow:100,softness:250,
    tint:'#FFFFFF',zenith:'#000000',horizon:'#fa9057',clouds:100,stars:0,haze:100,
    bloom:250,contact:180,rays:100
  }
  await validate({...base,lighting})
  for(const change of [
    {preset:'studio'},{ev:.03},{ev:3.1},{azimuth:361},{elevation:0},{elevation:90},
    {key:220.1},{fill:-1},{stars:1.5},{clouds:101},{tint:'white'},{horizon:'#abc'},
    {softness:251},{shadow:101},{haze:-1},{bloom:251},{contact:181},{rays:101},{sky:'sun'}
  ])await assert.rejects(validate({...base,lighting:{...lighting,...change}}),/lighting/)
  await assert.rejects(validate({...base,lighting:{fill:20}}),/lighting/)
  await assert.rejects(validate({...base,variants:{bad:{label:'Bad',lighting:{preset:'day',ev:.15}}}}),/lighting/)
})

test('volumetric fog has bounded controls in base and variant lighting',async()=>{
  for(const fog of [0,100])for(const fogAltitude of [-1000,1000])for(const fogHeight of [1,120]){
    const lighting={preset:'night',fog,fogAltitude,fogHeight}
    await validate({...base,lighting})
    await validate({...base,variants:{mist:{label:'Mist',lighting}}})
  }
  for(const change of [
    {fog:-1},{fog:101},{fog:1.5},{fogAltitude:-1001},{fogAltitude:1001},
    {fogAltitude:1.5},{fogHeight:0},{fogHeight:121},{fogHeight:1.5}
  ]){
    const lighting={preset:'world',...change}
    await assert.rejects(validate({...base,lighting}),/lighting/)
    await assert.rejects(validate({...base,variants:{mist:{label:'Mist',lighting}}}),/lighting/)
  }
})

test('fixtures use a separate four-light budget and a non-degenerate aim in every version',async()=>{
  const lights=Array(30).fill(base.lights[0])
  const close={...area,position:[0,0,0],target:[0,.001,0],width:.01,height:100}
  const wide={...spot,intensity:10000,angle:89,penumbra:1,distance:0}
  await validate({...base,lights,fixtures:[area,spot,close,wide]})
  await assert.rejects(validate({...base,fixtures:Array(5).fill(spot)}),/fixtures/)
  for(const fixture of [
    {...area,type:'point'},{...spot,angle:0},{...spot,angle:90},{...spot,width:1},
    {...spot,penumbra:1.1},{...spot,distance:501},{...spot,color:'red'},
    {...area,intensity:10001},{...area,height:0},{...area,position:[1,2]},{...area,castShadow:true},
    {...spot,target:spot.position},{...close,target:[0,0,.0009]}
  ])await assert.rejects(validate({...base,fixtures:[fixture]}),/fixtures/)
  const bad={label:'Bad',fixtures:[{...spot,target:spot.position}]}
  await assert.rejects(validate({...base,variants:{bad}}),/fixtures/)
})

test('fixed focus is a bounded pair specific to Cinematic, including inside a variant',async()=>{
  const look=fragment.style
  for(const focus of [[.1,0],[500,1],[4,.35]])await validate({...base,style:{...look,focus}})
  for(const focus of [[.09,1],[501,1],[4,-.1],[4,1.1],[4],[4,1,1],null]){
    await assert.rejects(validate({...base,style:{...look,focus}}),/style.focus/)
  }
  const style={...look,preset:'classic',focus:[4,.35]}
  await assert.rejects(validate({...base,style}),/style.focus/)
  await assert.rejects(validate({...base,variants:{bad:{label:'Bad',style}}}),/style.focus/)
})

test('the day and night example keeps both behaviors in one reviewed recipe',async()=>{
  const example=readFileSync('MATERIALS.md','utf8').split('## Switch between day and night')[1]
  const fields=JSON.parse(example.split('```json\n')[1].split('\n```')[0])
  const {sources,...manifest}={...base,...fields}
  const recipe=await unpack('1,-1',Buffer.from(JSON.stringify(manifest)),source)
  assert.deepEqual(recipe,{...manifest,sources})
  assert.equal(variation(recipe,'night').lighting.preset,'night')
  assert.notEqual(digest(recipe),digest({...recipe,behaviors:[]}))
  const [toggle,show]=recipe.behaviors
  for(const behaviors of [
    [toggle,toggle],[show,show],[toggle,show,show],[{...toggle,key:'P'}],
    [{...toggle,variants:['night','night']}],[{...toggle,variants:['missing','night']}],
    [{...toggle,button:'x'.repeat(25)}],[{...show,script:'custom'}],[{...show,when:'day'}],
    [{...show,origin:[0,Infinity,0]}],[{...show,origin:[-10001,0,0]}],
    [{...show,interval:.99}],[{...show,interval:31}],[{...show,seed:2**32}]
  ])await assert.rejects(validate({...recipe,behaviors}),/behaviors/)
  await assert.rejects(validate({...recipe,variants:{night:{label:'Night',behaviors:[]}}}),/variants/)
})

test('interactions bind reviewed placements and remain bounded through kit transport',async()=>{
  const use={trigger:'use',object:1,label:'Open gate',minScore:1,actions:[
    {type:'move',by:[0,3,0],object:3},{type:'rotate',degrees:90},
    {type:'toggle',object:4},{type:'show'},{type:'hide'},{type:'reset'}
  ]}
  const enter={trigger:'enter',object:1,radius:2,once:true,actions:[{type:'score',points:1}]}
  const leave={trigger:'leave',object:1,radius:2,actions:[{type:'message',text:'Come back soon.'}]}
  const section=readFileSync('MATERIALS.md','utf8').split('## Add object interactions')[1]
  const fields=JSON.parse(section.split('```json\n')[1].split('\n```')[0])
  const {sources,...manifest}={...base,...fields}
  const world=await unpack('1,-1',Buffer.from(JSON.stringify(manifest)),source)
  assert.deepEqual(world,{...manifest,sources})
  assert.notEqual(digest(world),digest(base))
  assert.equal(world.objects[world.interactions[1].actions[0].object][1],'gold')
  const check=interactions=>validate({...base,interactions})
  await check([use,enter,leave])
  await check([])
  for(const interactions of [
    [use,use],Array(65).fill(use),[{...use,trigger:'click'}],[{...use,object:base.objects.length}],
    [{...use,script:'custom'}],[{...use,minScore:-1}],[{...enter,radius:0}],
    [{...leave,radius:51}],[{...use,trigger:'leave'}],[{...use,actions:[]}],
    [{...use,actions:Array(9).fill({type:'toggle'})}]
  ])await assert.rejects(check(interactions),/interactions/)
  for(const action of [
    {type:'script'},{type:'hide',object:base.objects.length},{type:'move',by:[0,101,0]},
    {type:'rotate',degrees:361},{type:'score',points:1001},{type:'score',points:1,object:2},
    {type:'message',text:'x'.repeat(161)},{type:'show',url:'https://example.com'}
  ])await assert.rejects(check([{...use,actions:[action]}]),/interactions/)
})
