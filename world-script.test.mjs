import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {validate} from './validate.mjs'
import {compileScript} from './world-script.js'
import {local,unpack} from './recipe.mjs'
import {digest} from './publish.mjs'
import {variation} from './engine/variants.js'

const example=await local('1,-1',true)
const kit=JSON.parse(readFileSync('kit.json'))
const guide=readFileSync(kit.format.script.guide,'utf8')
const {script}=JSON.parse(guide.split('```json\n')[1].split('\n```')[0])
const check=(change,recipe=example)=>validate({...recipe,script:{...script,...change}})
const compile=({targets,source})=>compileScript(source,{targets:Object.keys(targets),views:Object.keys(example.views)})

test('the documented group uses existing Sun Dial placements and survives package transport',async()=>{
  assert.equal(kit.format.script.version,script.version)
  assert.deepEqual(script.targets.arch.map(i=>example.objects[i][1]),['stone','stone','gold'])
  const {sources,...manifest}=example
  const world=await unpack(example.coord,Buffer.from(JSON.stringify({...manifest,script})),Buffer.from(sources['forms.pipe']))
  assert.deepEqual(world,{...example,script})
  assert.notEqual(digest(world),digest(example))
  assert.notEqual(digest(world),digest(await check({source:script.source.replace('reverse','approach')})))
  const game=compile(world.script)
  assert.deepEqual(game.handlers,[{event:'click',target:'arch',radius:4}])
  assert.deepEqual(game.run(0).commands,[{type:'travel',args:['reverse']}])
})

test('the timed puzzle example shares one script across variants',async()=>{
  // Extract just the script source. Never evaluate host JavaScript from documentation.
  const source=guide.split('source: `\n')[1].split('\n  `')[0]
  const puzzle=await check({targets:{switchPost:[7],gate:[8,9]},source},
    {...example,variants:{tall:{label:'Tall gate'}}})
  assert.deepEqual(variation(puzzle,'tall').script,puzzle.script)
  await assert.rejects(validate({...example,variants:{tall:{label:'Tall gate',script}}}),/variants/)
  const game=compile(puzzle.script)
  const run=(name,state)=>game.run(game.handlers.findIndex(h=>h.target===name),state)
  assert.equal(run('gate').commands[0].type,'message')
  const opened=run('switchPost')
  assert.equal(opened.state.open,true)
  assert.deepEqual(opened.commands[1],{type:'after',args:[8,'close']})
  assert.equal(run('close',opened.state).state.open,false)
  assert.deepEqual(run('gate',opened.state).commands.map(c=>c.type),['cancel','reset','addScore','travel'])
})

test('the documented fireworks sequence validates, launches a pair and schedules a willow',async()=>{
  const source=guide.split('## Launch fireworks')[1].split('source: `\n')[1].split('\n  `')[0]
  const views={...example.views,festival:[0,1.65,-5,0,.26]}
  const recipe=await check({source},{...example,views})
  const show=compileScript(source,{targets:Object.keys(recipe.script.targets),views:Object.keys(views)})
  const {commands}=show.run(0)
  assert.deepEqual(commands[0],{type:'travel',args:['festival']})
  assert.deepEqual(commands.slice(2),[
    {type:'firework',args:[-34,48,-150,'ring','#F6B551',22]},
    {type:'firework',args:[34,48,-150,'ring','#F6B551',22]},
    {type:'after',args:[1.2,'willow']}
  ])
  assert.deepEqual(show.run(1).commands,[{type:'firework',args:[0,62,-158,'willow','#EFFAFF',32]}])
  for(const [before,after] of [['-34','-10001'],['48','241'],['"ring"','"shell"'],['#F6B551','#eee'],['22','14']]){
    await assert.rejects(check({source:source.replace(before,after)},recipe),/recipe\.script\.source/)
  }
})

test('a script can coexist with standard interactions, or use no placements',async()=>{
  await check({}, {...example,interactions:[{trigger:'use',object:7,actions:[{type:'show'}]}]})
  await check({targets:{},source:'world.onStart(() => { world.message("Welcome"); });'})
  await check({source:`
    function increment(previous) { return previous + 1; }
    world.onEnter("arch", 3, () => { state.visits = increment(state.visits); });
    world.onLeave("arch", 3, () => { world.message("Visits " + state.visits); });
    world.onClick("arch", () => { if (state.visits >= 2) { world.toggle("arch"); } });
  `})
})

test('script validation rejects invalid groups, extra fields, unsupported versions and excessive sizes',async()=>{
  for(const value of [
    null,{},'code',[],{...script,version:2},{...script,handler:'click'},
    {version:1,source:script.source},{...script,source:' '},{...script,source:script.source.padEnd(16385)}
  ])await assert.rejects(validate({...example,script:value}),/recipe\.script/)
  for(const targets of [
    {arch:[]},{arch:[-1]},{arch:[1.5]},{arch:['7']},{arch:[24000]},
    {arch:[example.objects.length]},{arch:[7,7]},{arch:[7],beam:[7]},
    {arch:[7],constructor:[8]},{arch:[7],['__proto__']:[8]},
    {arch:[7],'bad key':[8]},{arch:[7],['x'.repeat(49)]:[8]}
  ])await assert.rejects(check({targets}),/recipe\.script\.targets/)
  const many={...example,objects:Array(1025).fill(example.objects[0])}
  const group=i=>Array.from({length:256},(_,n)=>i*256+n)
  const targets={arch:group(0),b:group(1),c:group(2),d:group(3)}
  await check({targets},many)
  await assert.rejects(check({targets:{...targets,e:[1024]}},many),/1024/)
  await assert.rejects(check({targets:{arch:[...group(0),256]}},many),/recipe\.script\.targets/)
  const groups=Object.fromEntries(Array.from({length:128},(_,i)=>['group'+i,[i]]))
  await assert.rejects(check({targets:{arch:[128],...groups}},many),/recipe\.script\.targets/)
})

test('validation compiles handlers and checks references without exposing host APIs',async()=>{
  for(const source of [
    'world.onClick("missing", () => {});',
    'world.onClick("arch", 0, () => {});',
    'world.onEnter("arch", () => {});',
    'world.onClick("arch", () => { world.travel("elsewhere"); });',
    'world.onStart(() => { world.move("missing", 0, 1, 0); });',
    'world.onStart(() => { world.after(1, "missing"); });',
    'world.onStart(() => { world.travel(state.destination); });',
    'world.onStart(() => { while (true) {} });',
    'world.onStart(() => { world.score = 100; });',
    'world.onStart(() => { fetch("unknown"); });',
    'world.onStart(() => { state.__proto__ = 1; });',
    'world.onStart(() => { document.body.remove(); });',
    'world.onStart(() => { world["message"]("test"); });'
  ])await assert.rejects(check({source}),/recipe\.script\.source/,source)
})

test('local validation parses without running events and the interpreter enforces execution limits',async()=>{
  const event=await check({source:'world.onStart(() => { state.uncommitted = 1; const zero = 0; world.addScore(1 / zero); });'})
  const before={score:5}
  assert.throws(()=>compile(event.script).run(0,before),/World script/)
  assert.deepEqual(before,{score:5})
  const busy=await check({source:'world.onStart(() => {'+'world.addScore(1);'.repeat(33)+'});'})
  assert.throws(()=>compile(busy.script).run(0),/command limit/)
})
