import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {validate} from './validate.mjs'
import {unpack} from './recipe.mjs'

const path='examples/worlds/1/-1/'
const base=await unpack('1,-1',readFileSync(path+'world.json'),readFileSync(path+'forms.pipe'))

const actor={id:'guide',rig:'humanoid-v1',position:[1.25,0,-4]}
const second={...actor,id:'guest'}
const check=(characters,changes={})=>validate({...base,animation:[],characters,...changes})

test('humanoids are optional, bounded and keep the original recipe intact',async()=>{
  await validate(base)
  await check([])
  const crowd=Array.from({length:24},(_,i)=>({...actor,id:'guide-'+i}))
  assert.deepEqual((await check(crowd)).characters,crowd)
  await assert.rejects(check([...crowd,second]),/characters/)
  await assert.rejects(check([actor],{objects:[]}),/objects/)
  for(const key of ['id','rig','position']){
    const partial={...actor}
    delete partial[key]
    await assert.rejects(check([partial]),/characters/)
  }
  for(const characters of [null,{},[null],[[]],[{...actor,id:'constructor'}],[{...actor,id:'a.b'}]]){
    await assert.rejects(check(characters),/characters/)
  }
  await assert.rejects(check([actor,{...actor,position:[2,0,0]}]),/Duplicate character id/)
  await check([{...actor,player:false},{...second,player:true}])
  await assert.rejects(check([{...actor,player:true},{...second,player:true}]),/one player/)
})

test('humanoid proportions, motion and styling use closed, bounded fields',async()=>{
  const colors={skin:'#bc8952',hair:'#141211',top:'#91A0F4',pants:'#365bb0',shoes:'#221A10',accent:'#ffddcc'}
  const dressed={...actor,yaw:-Math.PI,height:.35,build:.75,legs:.85,motion:'wave',speed:0,phase:60,
    body:true,colors,hair:'bun',outfit:'tunic',accessories:['glasses','cap','scarf','backpack']}
  const before=structuredClone(dressed)
  assert.deepEqual((await check([dressed])).characters,[before])
  await check([{...actor,height:5,build:1.3,legs:1.15,speed:3,phase:0,colors:{top:'#123456'}}])
  for(const motion of ['idle','walk','run','jump','sit','wave'])await check([{...actor,motion}])
  for(const hair of ['crop','bob','bun','bald'])await check([{...actor,hair}])
  for(const outfit of ['jacket','tunic','tee'])await check([{...actor,outfit}])
  for(const change of [
    {rig:'humanoid-v2'},{position:[1,2]},{position:[1,2,3,4]},{position:[1,2,NaN]},{yaw:Infinity},
    {height:.349},{height:5.01},{build:.74},{build:1.31},{legs:.84},{legs:1.16},
    {motion:'spin'},{speed:-.01},{speed:3.01},{phase:-1},{phase:61},{player:1},{body:'false'},
    {colors:null},{colors:{top:'#abc'}},{colors:{hair:'black'}},{colors:{eyes:'#ffffff'}},
    {hair:'cap'},{outfit:'dress'},{accessories:'cap'},{accessories:['hat']},
    {accessories:['cap','cap']},{mesh:'model.glb'}
  ])await assert.rejects(check([{...actor,...change}]),/characters/)
})

test('joint-local placements are exclusive, valid and separate from world animation',async()=>{
  const custom={...actor,body:false,attachments:[[0,'RightHand']]}
  await check([custom,{...second,attachments:[[1,'RightHand']]}],{animation:[[2,'bob',1,.1]]})
  const {animation,...still}=base
  await validate({...still,characters:[custom]})
  await assert.rejects(check([{...actor,body:false}]),/attachments/)
  for(const attachments of [
    [],[[-1,'Head']],[[.5,'Head']],[[base.objects.length,'Head']],[[0]],[[0,'LeftArm',1]],
    [[0,'leftArm']],[[0,'mixamorig:LeftArm']],[[0,'constructor']],[[0,'Head'],[0,'Spine']]
  ])await assert.rejects(check([{...custom,attachments}]),/characters/)
  await assert.rejects(check([custom,{...second,attachments:[[0,'Head']]}]),/already attached/)
  for(const mode of ['spin','bob']){
    await assert.rejects(check([custom],{animation:[[0,mode,1,.1]]}),/animation/)
  }
})

test('128 placements can share the 22 approved humanoid joints',async()=>{
  const joints=['Hips','Spine','Spine1','Spine2','Neck','Head',
    'LeftShoulder','LeftArm','LeftForeArm','LeftHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase',
    'RightShoulder','RightArm','RightForeArm','RightHand','RightUpLeg','RightLeg','RightFoot','RightToeBase']
  const objects=Array(129).fill(base.objects[0])
  const attachments=objects.map((_,i)=>[i,joints[i%joints.length]])
  await check([{...actor,attachments:attachments.slice(0,128)},{...second,attachments:attachments.slice(128)}],{objects})
  await assert.rejects(check([{...actor,attachments}],{objects}),/attachments/)
})
