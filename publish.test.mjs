import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {unpack} from './recipe.mjs'
import {digest} from './publish.mjs'

const cli=fileURLToPath(new URL('./publish.mjs',import.meta.url))
const file=name=>readFileSync(new URL('./examples/worlds/1/-1/'+name,import.meta.url))
const manifest=file('world.json'),forms=file('forms.pipe')
const recipe=await unpack('1,-1',manifest,forms)
const expected=digest(recipe)
const webp=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')
const miniatureDigest=createHash('sha256').update(webp).digest('hex')
const imageKey='miniatures/'+miniatureDigest+'.webp'
const indexKey='published/index.json'

// Run the actual CLI in an isolated checkout. Git has no inherited credentials,
// external transports, user hooks, URL rewrites or refs from the source checkout.
function fixture(t,initial=manifest) {
  const dir=mkdtempSync(join(tmpdir(),'wne-publish-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const repo=join(dir,'local'),remote=join(dir,'remote.git'),image=join(dir,'mini.webp')
  mkdirSync(repo)
  writeFileSync(image,webp)
  const env={PATH:process.env.PATH,HOME:dir,TMPDIR:dir,GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0',
    GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:join(dir,'empty-config'),GIT_CONFIG_COUNT:'1',
    GIT_CONFIG_KEY_0:'core.hooksPath',GIT_CONFIG_VALUE_0:join(dir,'no-hooks')}
  const run=(cmd,...args)=>execFileSync(cmd,args,{env,cwd:repo,stdio:'pipe',timeout:15000})
  const git=(...args)=>run('git',...args).toString().trim()
  git('init','-b','main','--object-format=sha1')
  git('config','user.name','Publisher test')
  git('config','user.email','publisher@example.invalid')
  git('commit','--allow-empty','-m','Local baseline')
  git('clone','--bare','--no-local',repo,remote)
  git('remote','add','origin',remote)
  const base=git('rev-parse','HEAD')
  const folder=join(repo,'worlds','1','-1')
  mkdirSync(folder,{recursive:true})
  writeFileSync(join(folder,'forms.pipe'),forms)
  function tree(bytes) {
    writeFileSync(join(folder,'world.json'),bytes)
    git('add','worlds')
    return git('write-tree')
  }
  const original=tree(initial)
  const commit=(tree,...parents)=>git('commit-tree',tree,...parents.flatMap(p=>['-p',p]),'-m','Test revision')
  const head=commit(original,base)
  const merge=commit(original,base,head)
  const bare=(...args)=>git('--git-dir='+remote,...args)
  const accept=rev=>bare('fetch','--no-tags',repo,rev+':refs/heads/main')
  const delivery=()=>bare('rev-parse','refs/heads/delivery')
  const read=key=>run('git','--git-dir='+remote,'show','delivery:'+key)
  const release=(...args)=>run(process.execPath,cli,...args).toString().trim()
  const review=(rev=merge,hash=expected)=>release('review',rev,hash,image)
  const publish=(rev=merge)=>release('publish',rev)
  return {git,bare,base,head,merge,tree,original,commit,accept,delivery,read,review,publish}
}

test('review stages the exact receipt and image, then publication advances a metadata-only index once',t=>{
  const f=fixture(t)
  assert.throws(()=>f.review(f.merge,'0'.repeat(64)),/Reviewed digest mismatch/)
  assert.equal(f.bare('branch','--list','delivery'),'')
  const staged=f.review()
  assert.equal(f.delivery(),staged)
  assert.equal(f.review(),staged)
  const receipt='approved/'+f.head+'.json'
  assert.deepEqual(f.bare('ls-tree','-r','--name-only',staged).split('\n'),[receipt,imageKey])
  assert.deepEqual(JSON.parse(f.read(receipt)),{
    coord:recipe.coord,base:f.base,head:f.head,tree:f.original,digest:expected,miniatureDigest
  })
  assert.deepEqual(f.read(imageKey),webp)
  assert.throws(()=>f.publish(),/Not merged on main/)
  assert.equal(f.delivery(),staged)
  f.accept(f.merge)
  const published=f.publish()
  assert.equal(f.bare('rev-parse',published+'^'),staged)
  assert.equal(f.publish(),published)
  assert.equal(f.delivery(),published)
  assert.deepEqual(f.bare('ls-tree','-r','--name-only',published).split('\n'),[receipt,imageKey,indexKey])
  const index=JSON.parse(f.read(indexKey))
  const {coord,title,description,credit,parent,editPolicy,rights}=recipe
  const record={rev:f.merge,title,description,credit,parent,editPolicy,rights,digest:expected,miniatureDigest}
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
  record.blobs={manifest:sha(manifest),forms:sha(forms)}
  assert.deepEqual(index,{version:2,generation:1,accepted:f.merge,
    sites:[{coord,head:f.merge,hidden:false,records:[record]}]})
  assert.equal(f.git('show',f.merge+':worlds/1/-1/world.json'),manifest.toString().trim())

  // The existing example is owner-only. Even a whitespace-only edit requires
  // separate authorization and cannot be promoted through this public CLI.
  assert.equal(editPolicy,'owner')
  const tree=f.tree(Buffer.concat([manifest,Buffer.from('\n')]))
  const second=f.commit(tree,f.merge,f.commit(tree,f.merge))
  assert.throws(()=>f.review(second),/Owner-only change/)
  assert.equal(f.delivery(),published)
})

test('a merged candidate without a receipt cannot publish',t=>{
  const f=fixture(t)
  f.accept(f.merge)
  assert.throws(()=>f.publish(),/No approval/)
  assert.equal(f.bare('branch','--list','delivery'),'')
})

test('approval cannot follow the same candidate onto a changed base',t=>{
  const f=fixture(t)
  const staged=f.review()
  const newBase=f.commit(f.git('rev-parse',f.base+'^{tree}'),f.base)
  f.accept(newBase)
  assert.throws(()=>f.review(),/Base changed/)
  const changed=f.commit(f.original,newBase,f.head)
  f.accept(changed)
  assert.throws(()=>f.publish(changed),/Review criteria changed/)
  assert.equal(f.delivery(),staged)
  assert.equal(f.bare('ls-tree','--name-only',staged,'--',indexKey),'')
})

test('open-policy fixture keeps both exact revisions after a whitespace-only update',async t=>{
  const initial=Buffer.from(JSON.stringify({...JSON.parse(manifest),editPolicy:'open'}))
  const approved=digest(await unpack(recipe.coord,initial,forms))
  const f=fixture(t,initial)
  f.review(f.merge,approved)
  f.accept(f.merge)
  const first=f.publish()
  const prior=JSON.parse(f.read(indexKey)).sites[0].records[0]
  const tree=f.tree(Buffer.concat([initial,Buffer.from('\n')]))
  const next=f.commit(tree,f.merge,f.commit(tree,f.merge))
  const staged=f.review(next,approved)
  assert.equal(f.bare('rev-parse',staged+'^'),first)
  assert.equal(JSON.parse(f.read(indexKey)).sites[0].head,f.merge)
  f.accept(next)
  const latest=f.publish(next)
  const index=JSON.parse(f.read(indexKey))
  assert.equal(index.generation,2)
  assert.equal(index.accepted,next)
  assert.equal(index.sites.length,1)
  const [site]=index.sites
  assert.equal(site.head,next)
  assert.equal(site.records.length,2)
  assert.deepEqual(site.records[0],prior)
  assert.equal(site.records[1].rev,next)
  assert.equal(site.records[1].digest,approved)
  assert.equal(site.records[1].miniatureDigest,miniatureDigest)
  assert.notEqual(site.records[1].blobs.manifest,prior.blobs.manifest)
  assert.equal(f.publish(next),latest)
  assert.throws(()=>f.publish(f.merge),/Stale publication/)
  assert.equal(f.delivery(),latest)
})
