import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,symlinkSync,unlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {schema,coordinate,validate,hash} from './validate.mjs'
import {unpack} from './recipe.mjs'

const example='examples/worlds/1/-1/'
const world=readFileSync(example+'world.json')
const source=readFileSync(example+'forms.pipe')
const data=await unpack('1,-1',world,source)

test('schema matches distribution and canonical addresses',()=>{
  assert.deepEqual(schema,JSON.parse(readFileSync('schema.json')))
  assert.equal(coordinate('0,-9007199254740991'),'0,-9007199254740991')
  for(const bad of ['01,1','1,-0','0,+1','0,0/..','1,2\n','9007199254740992,0']) assert.throws(()=>coordinate(bad))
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
test('inspect untrusted merges without running their tree and race two claims',()=>{
  const dir=mkdtempSync(join(tmpdir(),'recipe-'))
  const run=(cmd,...args)=>execFileSync(cmd,args,{cwd:dir,stdio:'pipe'}).toString().trim()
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
  const opened=claim(root,'open',{editPolicy:'open'})
  claim(opened.merge,'accepted',{editPolicy:'open'})
})
test('kit pins the shipped validator and vocabulary',async()=>{
  const kit=JSON.parse(readFileSync('kit.json'))
  for(const [name,file] of Object.entries({validator:'validate.mjs',policy:'engine/policy.js',library:'engine/library.js'}))
    assert.equal(await hash(readFileSync(file,'utf8')),kit[name+'Sha256'])
})
