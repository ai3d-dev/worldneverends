import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,realpathSync,mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {unpack} from './recipe.mjs'
import {digest} from './publish.mjs'
import {packTextures} from './tools/pack-textures.mjs'

const file=name=>readFileSync(new URL('./examples/worlds/1/-1/'+name,import.meta.url))
const manifest=file('world.json'),forms=file('forms.pipe')
const recipe=await unpack('1,-1',manifest,forms)
const expected=digest(recipe)
const webp=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')
const miniatureDigest=createHash('sha256').update(webp).digest('hex')
const imageKey='miniatures/'+miniatureDigest+'.webp'
const indexKey='published/index.json'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
function alternate(tag){
  // A private four-byte RIFF chunk makes a distinct local fixture.
  const bytes=Buffer.concat([webp,Buffer.from('TEST'),Buffer.from([4,0,0,0]),Buffer.from(tag)])
  bytes.writeUInt32LE(bytes.length-8,4)
  return bytes
}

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
  function tree(bytes,dir=folder) {
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'forms.pipe'),forms)
    writeFileSync(join(dir,'world.json'),bytes)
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
  // The trusted kit and synthetic service share a test pin. Keep every HTTP
  // request inside the child, including tests of the real delivery command.
  const kit=join(realpathSync(dir),'kit'),network=join(dir,'network.mjs')
  mkdirSync(kit)
  for(const name of ['publish.mjs','reinflate.mjs','recipe.mjs','check-merge.mjs','validate.mjs','world-script.js','texture-sets.js','gaussian-sets.js','engine','src','package.json'])
    cpSync(new URL('./'+name,import.meta.url),join(kit,name),{recursive:true})
  const playerWorker={path:'/assets/worker-12345678.js',sha256:sha('test worker')}
  writeFileSync(join(kit,'kit.json'),JSON.stringify({playerWorker}))
  env.WNE_PLAYER_WORKER=join(dir,'offline.js')
  writeFileSync(env.WNE_PLAYER_WORKER,'test worker')
  writeFileSync(network,`
    import assert from 'node:assert/strict'
    const pin=${JSON.stringify(playerWorker)},mode=process.env.TEST_DEPLOYMENT
    globalThis.fetch=async(url,options)=>{
      assert.equal(options.credentials,'omit')
      assert.equal(options.cache,'no-store')
      assert.equal(options.redirect,'error')
      if(url==='https://worldneverends.com'+pin.path)
        return new Response(mode==='changed'?'wrong bytes':'test worker')
      assert.equal(url,'https://worldneverends.com/api/player')
      if(mode==='missing')return new Response('',{status:404})
      const old={path:'/assets/worker-old12345.js',sha256:'0'.repeat(64)}
      return Response.json(mode==='rollback'?{active:old,retained:[pin]}:{active:pin,retained:[old]})
    }`)
  const deploy=mode=>{env.TEST_DEPLOYMENT=mode}
  const release=(...args)=>run(process.execPath,'--import',pathToFileURL(network).href,join(kit,'publish.mjs'),...args).toString().trim()
  const review=(rev=merge,hash=expected)=>release('review',rev,hash,image)
  const reviewAuto=(rev=merge)=>release('review-auto',rev,expected,image)
  const publish=(rev=merge)=>release('publish',rev)
  const prepare=(rev=merge)=>release('prepare-publish',rev)
  const refresh=(bytes,previous=miniatureDigest,next=sha(bytes),hash=expected)=>{
    const path=join(dir,'updated.webp')
    writeFileSync(path,bytes)
    return release('refresh',merge,hash,previous,next,path)
  }
  return {deploy,release,git,bare,base,head,merge,tree,original,commit,accept,delivery,read,review,reviewAuto,publish,prepare,refresh,repo}
}

test('delivery stops on rollback, bad live bytes or missing player, then resumes with the same approval',t=>{
  const f=fixture(t)
  f.deploy('rollback')
  const staged=f.review()
  f.accept(f.merge)
  assert.match(f.prepare(),/^[a-f0-9]{40}$/)
  for(const [mode,error] of [['rollback',/Active player differs/],['changed',/worker digest mismatch/],['missing',/Active player unavailable/]]){
    f.deploy(mode)
    assert.throws(()=>f.release('verify-player'),error)
    assert.throws(()=>f.publish(),error)
    assert.equal(f.delivery(),staged)
  }
  f.deploy('current')
  assert.equal(f.release('verify-player'),'')
  const published=f.publish()
  assert.notEqual(published,staged)
  assert.equal(f.delivery(),published)
  f.deploy('rollback')
  assert.equal(f.publish(),published)
})

test('preparing delivery verifies the receipt and creates a commit without pushing',t=>{
  const f=fixture(t)
  const staged=f.reviewAuto()
  assert.throws(()=>f.prepare(),/Not merged on main/)
  f.accept(f.merge)
  const prepared=f.prepare()
  assert.match(prepared,/^[a-f0-9]{40}$/)
  assert.equal(f.delivery(),staged)
  assert.equal(f.git('rev-parse',prepared+'^'),staged)
  f.git('push','origin',prepared+':refs/heads/delivery')
  assert.equal(f.delivery(),prepared)
  assert.equal(JSON.parse(f.read(indexKey)).accepted,f.merge)
  assert.equal(f.prepare(),'')
})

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

test('approval covers the baked finish and the index omits texture payloads',async t=>{
  const mapped=async roughness=>Buffer.from(JSON.stringify({...JSON.parse(manifest),
    programs:{tile:'vertex(0,0,0); uv(0,0); vertex(1,0,0); uv(1,0); vertex(0,1,0); uv(0,1); tri(0,1,2);'},
    objects:[['tile','stone',0,0,0,1,1,1]],
    surfaces:{stone:{kind:'plain',scale:1,bump:0,metalness:0,roughness:1,textureSet:'wear'}},
    textureSets:await packTextures({wear:{width:1,height:1,roughness:[roughness]}})
  }))
  const bytes=await mapped(63)
  const approved=digest(await unpack(recipe.coord,bytes,forms))
  const other=digest(await unpack(recipe.coord,await mapped(64),forms))
  const f=fixture(t,bytes)
  assert.throws(()=>f.review(f.merge,other),/Reviewed digest mismatch/)
  f.review(f.merge,approved)
  f.accept(f.merge)
  f.publish()
  const index=f.read(indexKey).toString()
  const [record]=JSON.parse(index).sites[0].records
  assert.equal(record.digest,approved)
  assert.equal(record.blobs.manifest,sha(bytes))
  assert(!index.includes(JSON.parse(bytes).textureSets.wear.data))
})

test('automated review can retry the same head against a new base without reusing a stale receipt',t=>{
  const f=fixture(t)
  const oldReceipt='approved/automatic/'+f.base+'/'+f.head+'.json'
  const staged=f.reviewAuto()
  assert.equal(f.reviewAuto(),staged)
  assert.equal(JSON.parse(f.read(oldReceipt)).base,f.base)
  assert.throws(()=>f.publish(),/Not merged on main/)

  const newBase=f.commit(f.git('rev-parse',f.base+'^{tree}'),f.base)
  f.accept(newBase)
  assert.throws(()=>f.reviewAuto(),/Base changed/)
  const merge=f.commit(f.original,newBase,f.head)
  const newReceipt='approved/automatic/'+newBase+'/'+f.head+'.json'
  f.reviewAuto(merge)
  assert.equal(JSON.parse(f.read(oldReceipt)).base,f.base)
  assert.equal(JSON.parse(f.read(newReceipt)).base,newBase)
  f.accept(merge)
  const published=f.publish(merge)
  const index=JSON.parse(f.read(indexKey))
  assert.equal(index.accepted,merge)
  assert.equal(index.sites[0].head,merge)
  assert.equal(f.publish(merge),published)
})

test('reviewed miniature refresh is atomic, independently pinned and retryable',t=>{
  const f=fixture(t),first=alternate('0001'),second=alternate('0002')
  const next=sha(first),later=sha(second)
  f.review()
  f.accept(f.merge)
  assert.throws(()=>f.refresh(first),/visible site head/)
  const published=f.publish()
  const ownerKey='approved/'+f.head+'.json'
  const owner=f.read(ownerKey),index=JSON.parse(f.read(indexKey))
  assert.throws(()=>f.refresh(first,miniatureDigest,next,'0'.repeat(64)),/Reviewed digest mismatch/)
  assert.throws(()=>f.refresh(first,miniatureDigest,later),/Approved miniature mismatch/)
  assert.throws(()=>f.refresh(first,later),/Stale miniature/)
  assert.throws(()=>f.refresh(Buffer.from('invalid')))
  assert.throws(()=>f.refresh(webp),/new miniature/)
  assert.equal(f.delivery(),published)
  const updated=f.refresh(first)
  assert.equal(f.bare('rev-parse',updated+'^'),published)
  const receipt='approved/miniatures/'+f.merge+'/'+next+'.json'
  const key='miniatures/'+next+'.webp'
  assert.deepEqual(f.bare('diff','--name-only',published,updated).split('\n'),[receipt,key,indexKey])
  assert.deepEqual(JSON.parse(f.read(receipt)),{
    coord:recipe.coord,rev:f.merge,digest:expected,previous:miniatureDigest,miniatureDigest:next
  })
  assert.deepEqual(f.read(key),first)
  index.generation++
  index.sites[0].records[0].miniatureDigest=next
  assert.deepEqual(JSON.parse(f.read(indexKey)),index)
  assert.equal(f.refresh(first),updated)
  assert.equal(f.publish(),updated)
  assert.throws(()=>f.refresh(first,later),/Refresh criteria changed/)
  assert.throws(()=>f.refresh(second),/Stale miniature/)
  const latest=f.refresh(second,next)
  assert.equal(f.publish(),latest)
  assert.equal(f.refresh(second,next),latest)
  assert.throws(()=>f.refresh(first),/Superseded miniature/)
  assert.deepEqual(f.read(imageKey),webp)
  assert.deepEqual(f.read(key),first)
  assert.deepEqual(f.read(ownerKey),owner)
  assert.equal(f.delivery(),latest)
})

test('refresh an earlier site head without moving the global publication cursor',async t=>{
  const f=fixture(t)
  f.review()
  f.accept(f.merge)
  f.publish()
  const second=Buffer.from(JSON.stringify({...JSON.parse(manifest),coord:'2,-1'}))
  const tree=f.tree(second,join(f.repo,'worlds','2','-1'))
  const rev=f.commit(tree,f.merge,f.commit(tree,f.merge))
  f.review(rev,digest(await unpack('2,-1',second,forms)))
  f.accept(rev)
  const published=f.publish(rev)
  const before=JSON.parse(f.read(indexKey))
  // A delayed retry for the first site must work even before any refresh.
  assert.equal(f.publish(),published)
  assert.equal(f.prepare(),'')
  assert.equal(f.delivery(),published)
  assert.deepEqual(JSON.parse(f.read(indexKey)),before)
  const bytes=alternate('test')
  const latest=f.refresh(bytes)
  before.generation++
  before.sites[0].records[0].miniatureDigest=sha(bytes)
  assert.equal(before.accepted,rev)
  assert.deepEqual(JSON.parse(f.read(indexKey)),before)
  assert.equal(f.publish(),latest)
  assert.equal(f.publish(rev),latest)
})

test('a merged candidate without a receipt cannot publish',t=>{
  const f=fixture(t)
  f.accept(f.merge)
  assert.throws(()=>f.publish(),/No approval/)
  assert.equal(f.bare('branch','--list','delivery'),'')
})

test('review requires the published parent revision even when a PR head has the same files',async t=>{
  const f=fixture(t)
  f.review()
  f.accept(f.merge)
  const published=f.publish()
  const propose=async rev=>{
    const coord='2,-1',parent={coord:recipe.coord,rev}
    const bytes=Buffer.from(JSON.stringify({...JSON.parse(manifest),coord,parent}))
    const tree=f.tree(bytes,join(f.repo,'worlds','2','-1'))
    const merge=f.commit(tree,f.merge,f.commit(tree,f.merge))
    const approved=digest(await unpack(coord,bytes,forms))
    return {merge,review:()=>f.review(merge,approved)}
  }
  const stale=await propose(f.head)
  assert.throws(stale.review,/Unpublished parent/)
  assert.equal(f.delivery(),published)
  const valid=await propose(f.merge)
  valid.review()
  f.accept(valid.merge)
  f.publish(valid.merge)
  assert.deepEqual(JSON.parse(f.read(indexKey)).sites[1].records[0].parent,{coord:recipe.coord,rev:f.merge})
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
  const bytes=alternate('next')
  assert.throws(()=>f.refresh(bytes,miniatureDigest,sha(bytes),approved),/visible site head/)
  assert.throws(()=>f.publish(f.merge),/Stale publication/)
  assert.equal(f.delivery(),latest)
})
