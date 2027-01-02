import test from 'node:test'
import assert from 'node:assert/strict'
import {checkApps,checkApp,checkScript,validate} from './validate.mjs'
import {local,unpack} from './recipe.mjs'
import {digest} from './publish.mjs'
const example=await local('1,-1',true)

const signal={
  version:1,title:'Signal',description:'Light the beacon.',credit:'Beacon Society',
  controls:{light:'Light',direct:'Direct show'},targets:{beacon:[0]},
  source:[
    'world.onStart(()=>{ state.count=0 })',
    'world.onAction("light",()=>{ state.count++; world.addScore(1); world.rotate("beacon",45); world.after(1,"burst") })',
    'world.onTimer("burst",()=>world.firework(0,50,-100,"ring","#FFFFFF",24))',
    'world.onAction("direct",()=>world.openApp("fireworks"))'
  ].join('\n')
}
const script={version:1,targets:{button:[0]},source:'world.onClick("button",()=>world.openApp("signal"))'}
const apps={signal,fireworks:{recording:false,interactive:true,sound:false}}

test('a visit script opens a module with its own actions, state, targets, timers and app references',async()=>{
  const recipe=await validate({...example,script,apps})
  const visit=checkScript(recipe)
  assert.deepEqual(visit.openApps,['signal'])
  assert.deepEqual(visit.run(0).commands,[{type:'openApp',args:['signal']}])
  const programs=checkApps(recipe)
  assert.deepEqual([...programs.keys()],['signal'])
  const module=programs.get('signal')
  assert.equal(module.usesScore,true)
  assert.equal(module.usesFireworks,true)
  assert.equal(module.transforms.get('beacon'),0)
  assert.deepEqual(module.openApps,['fireworks'])
  assert.deepEqual(module.handlers,[{event:'start'},{event:'action',target:'light'},
    {event:'timer',target:'burst'},{event:'action',target:'direct'}])
  assert.deepEqual(module.run(1,module.run(0).state),{state:{count:1},commands:[
    {type:'addScore',args:[1]},{type:'rotate',args:['beacon',45]},{type:'after',args:[1,'burst']}
  ]})
  assert.equal(module.run(2).commands[0].type,'firework')
  assert.deepEqual(module.run(3).commands,[{type:'openApp',args:['fireworks']}])
  assert.deepEqual(checkApp('signal',signal,example).handlers,module.handlers)
  assert.equal(checkApp('fireworks',{},example),undefined)
  assert.equal(checkApps(example).size,0)
  assert.throws(()=>checkApps(Object.create({apps})),/recipe.apps/)
})

test('the built-in needs no declaration and only literal, known app keys can open',async()=>{
  const source='world.onStart(()=>world.openApp("fireworks"))'
  const world={...example,script:{...script,source}}
  assert.deepEqual(checkScript(await validate(world)).openApps,['fireworks'])
  for(const name of ['"signal"','"constructor"','"https://example.com"','state.target','"fire"+"works"'])
    await assert.rejects(validate({...world,script:{...script,source:source.replace('"fireworks"',name)}}),/recipe.script.source/)
  await assert.rejects(validate({...world,apps,script:{...script,source:'world.onAction("light",()=>{})'}}),/onAction/)
  const program=checkApp('remote',{...signal,controls:{go:'Go'},
    source:'world.onAction("go",()=>{ world.openApp("signal"); world.openApp("signal") })'},{...example,apps})
  assert.deepEqual(program.openApps,['signal'])
  assert.throws(()=>program.run(0),/one openApp/)
})

test('imports and saved worlds check bounds, control bindings and placement references alike',async()=>{
  const invalid=async(id,definition)=>{
    assert.throws(()=>checkApp(id,definition,example),/recipe.apps/)
    await assert.rejects(validate({...example,apps:{[id]:definition}}),/recipe.apps/)
  }
  for(const key of ['constructor','prototype','__proto__','bad id','3a','a'.repeat(49),'fireworks'])
    await invalid(key,signal)
  for(const value of [{sound:1},{script:'x'},{recording:null},{interactive:'yes'},null])await invalid('fireworks',value)
  for(const change of [
    {version:2},{url:'other.js'},{title:'  '},{title:'x'.repeat(49)},{credit:'x'.repeat(241)},
    {description:'a\u202eb'},{targets:{beacon:[0,0]}},{targets:{beacon:[example.objects.length]}},
    {controls:{}},{controls:{constructor:'test'}},{controls:{light:'x'.repeat(33),direct:'Direct'}},
    {source:signal.source.padEnd(16385)},{source:signal.source.replace('onAction','onClick')},
    {source:signal.source.replace('"light"','"unknown"')},{source:signal.source.replace('"light"','"direct"')},
    {source:signal.source.replace('"fireworks"','"missing"')},{source:signal.source.replace('world.openApp("fireworks")','fetch("x")')},
    {source:signal.source.replace('world.openApp("fireworks")','world.travel("missing")')},
    {controls:{...signal.controls,missing:'Unbound'}}
  ])await invalid('signal',{...signal,...change})
  const full=Object.fromEntries(Array.from({length:8},(_,i)=>['app'+i,signal]))
  await validate({...example,apps:full})
  await assert.rejects(validate({...example,apps:{...full,signal}}),/recipe.apps/)
  assert.ok(checkApp('signal',signal,{...example,apps:full}))
  const buttons=n=>{
    const ids=Array.from({length:n},(_,i)=>'key'+i)
    return {version:1,title:'Piano',controls:Object.fromEntries(ids.map(id=>[id,id])),
      source:ids.map(id=>'world.onAction("'+id+'",()=>{})').join('\n')}
  }
  assert.equal(checkApp('piano',buttons(12),example).handlers.length,12)
  await invalid('piano',buttons(13))
})

test('module code and credit survive package transport and affect the reviewed recipe digest',async()=>{
  const {sources,...manifest}=example
  const world=await unpack(example.coord,Buffer.from(JSON.stringify({...manifest,apps,script})),Buffer.from(sources['forms.pipe']))
  assert.deepEqual(world,{...example,apps,script})
  assert.notEqual(digest(world),digest(example))
  assert.notEqual(digest(world),digest({...world,apps:{...apps,signal:{...signal,credit:'Different'}}}))
})
