// Maintainer review and independent, fast-forward-only publication.
// Trusted checkout, standard library only. All candidate files stay in Git.
import {check} from './check-merge.mjs'
import {verifyLivePlayer} from './reinflate.mjs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const sha=b=>createHash('sha256').update(b).digest('hex')
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']'
  :v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'
  :JSON.stringify(v)
export const digest=v=>sha(canonical(v))
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{timeout:30000,maxBuffer:8388608})
const text=(...args)=>git(...args).toString().trim()
const ref='refs/heads/delivery'
const id=s=>{assert.match(s,/^[a-f0-9]{40}$/);return s}
const indexKey='published/index.json'
const miniKey=hash=>'miniatures/'+hash+'.webp'
const refreshKey=(rev,hash)=>'approved/miniatures/'+rev+'/'+hash+'.json'
const sha256=/^[a-f0-9]{64}$/
function read(at,key) {
  return at&&text('ls-tree',at,'--',key)?git('cat-file','blob',at+':'+key):null
}
function pushDelivery(commit){
  // A competing writer creates a sibling commit. Git rejects that push.
  git('push','origin',commit+':'+ref)
}
async function advance(old,files,message,push=pushDelivery){
  const temp=mkdtempSync(join(tmpdir(),'wne-index-'))
  const update=(args,input)=>execFileSync('git',args,{input,env:{...process.env,GIT_INDEX_FILE:join(temp,'index')}}).toString().trim()
  try {
    update(['read-tree',old||'--empty'])
    for(const [key,bytes] of Object.entries(files)){
      const hash=update(['hash-object','-w','--stdin'],bytes)
      update(['update-index','--add','--cacheinfo','100644',hash,key])
    }
    const tree=update(['write-tree'])
    const commit=text('commit-tree',tree,...(old?['-p',old]:[]),'-m',message)
    await push(commit)
    return commit
  } finally {rmSync(temp,{recursive:true,force:true})}
}
function webp(bytes) {
  assert(bytes&&bytes.length>=20&&bytes.length<=4194304)
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert.equal(bytes.readUInt32LE(4),bytes.length-8)
  return sha(bytes)
}
function project({rev,digest,miniatureDigest,title,description,credit,parent,editPolicy,rights,blobs}){
  return {rev,digest,miniatureDigest,title,description,credit,parent:parent&&{coord:parent.coord,rev:parent.rev},editPolicy,rights,
    ...(blobs?{blobs:{manifest:blobs.manifest,forms:blobs.forms,...(blobs.scene?{scene:blobs.scene}:{})}}:{})}
}
function requirePublishedParent(sites,parent){
  if(!parent)return
  const site=sites.find(s=>s.coord===parent.coord)
  assert(site&&!site.hidden&&site.records.some(r=>r.rev===parent.rev),'Unpublished parent')
}
// The original approval stays immutable. Follow the derived image receipts
// back to its exact WebP before accepting a retry or another refresh.
function verifyRefreshes(old,coord,record,current) {
  const {rev,digest}=record
  assert.deepEqual(current,{...record,miniatureDigest:current.miniatureDigest},'Published source changed')
  const seen=new Set()
  let image=current.miniatureDigest
  while(image!==record.miniatureDigest){
    assert.match(image,sha256)
    assert(!seen.has(image),'Circular miniature history')
    seen.add(image)
    const data=read(old,refreshKey(rev,image))
    assert(data,'Missing miniature receipt')
    const receipt=JSON.parse(data),{previous}=receipt
    assert.match(previous,sha256)
    assert.deepEqual(receipt,{coord,rev,digest,previous,miniatureDigest:image})
    assert.equal(webp(read(old,miniKey(image))),image)
    image=previous
  }
}

function refresh(old,index,coord,record,current,args) {
  const {rev,digest}=record
  const [expected,previous,miniatureDigest,path]=args
  assert.equal(args.length,4,'Supply approved recipe, previous WebP, new WebP digests and file')
  assert.equal(expected,digest,'Reviewed digest mismatch')
  assert.match(previous,sha256)
  assert.match(miniatureDigest,sha256)
  assert(previous!==miniatureDigest&&record.miniatureDigest!==miniatureDigest,'Supply a new miniature')
  const bytes=readFileSync(path)
  assert.equal(webp(bytes),miniatureDigest,'Approved miniature mismatch')
  const key=refreshKey(rev,miniatureDigest)
  const decision={coord,rev,digest,previous,miniatureDigest}
  const prior=read(old,key)
  if(prior){
    assert.equal(current.miniatureDigest,miniatureDigest,'Superseded miniature')
    assert.deepEqual(JSON.parse(prior),decision,'Refresh criteria changed')
    return old
  }
  assert.equal(current.miniatureDigest,previous,'Stale miniature')
  const imageKey=miniKey(miniatureDigest)
  const existing=read(old,imageKey)
  if(existing)assert(existing.equals(bytes),'Image key already contains different bytes')
  current.miniatureDigest=miniatureDigest
  index.generation++
  assert(Number.isSafeInteger(index.generation))
  const data=JSON.stringify(index)
  assert(Buffer.byteLength(data)<=8388608)
  return advance(old,{[key]:JSON.stringify(decision),[imageKey]:bytes,[indexKey]:data},
    'Refresh approved miniature for '+coord+' at '+rev)
}

export function release(mode,rev,...args){
  return releaseWith(async commit=>{
    await verifyLivePlayer()
    pushDelivery(commit)
  },mode,rev,...args)
}

// The workflow verifies the receipt before the final push step receives its key.
async function preparePublication(rev){
  let commit
  await releaseWith(next=>{commit=next},'publish',rev)
  return commit
}

async function releaseWith(push,mode,rev,...args) {
  assert(['review','review-auto','publish','refresh'].includes(mode))
  const staging=mode==='review'||mode==='review-auto'
  const [base,head,...other]=text('show','-s','--format=%P',id(rev)).split(' ')
  assert.equal(other.length,0)
  const recipe=await check(id(base),id(head),rev)
  const {coord}=recipe
  const manualReceipt='approved/'+head+'.json'
  // An automated candidate can be rebuilt against a newer main without
  // replacing a receipt for the same head and an earlier base.
  const automaticReceipt='approved/automatic/'+base+'/'+head+'.json'
  const receipt=mode==='review-auto'?automaticReceipt:manualReceipt
  git('fetch','--quiet','--no-tags','origin','refs/heads/main')
  const main=text('rev-parse','FETCH_HEAD')
  const history=staging?null:text('rev-list','--first-parent',main).split('\n')
  if(staging)assert.equal(base,main,'Base changed, repeat review')
  else assert(history.includes(rev),'Not merged on main')
  const old=text('ls-remote','--heads','origin',ref).split('\t')[0]
  if(old)git('fetch','--quiet','--no-tags','origin',id(old))
  const manual=read(old,manualReceipt)
  const automatic=read(old,automaticReceipt)
  const decision={coord,base,head,tree:text('rev-parse',rev+'^{tree}'),digest:digest(recipe)}
  const data=read(old,indexKey)
  const prev=data?JSON.parse(data):{version:2,generation:0,sites:[],accepted:null}
  assert(prev.version===2&&Number.isSafeInteger(prev.generation)&&prev.generation>=0)
  // Re-project even older entries. No manifests, programs or Pipe in this index.
  const sites=prev.sites.map(({coord,head,hidden,records})=>({coord,head,hidden,records:hidden?[]:records.map(project)}))
  const site=sites.find(s=>s.coord===coord)
  assert(!site?.hidden,'Reserved address')
  if(staging) {
    // An ancestor can contain identical files without being a published parent.
    // Catch that before writing a receipt and recheck at publication.
    requirePublishedParent(sites,recipe.parent)
    const [expected,image]=args
    assert.equal(decision.digest,expected,'Reviewed digest mismatch')
    const bytes=readFileSync(image)
    const miniatureDigest=webp(bytes)
    const approval={...decision,miniatureDigest}
    const prior=mode==='review-auto'?automatic:manual
    if(prior){assert.deepEqual(JSON.parse(prior),approval);return old}
    const other=mode==='review-auto'?manual:automatic
    if(other){
      const approved=JSON.parse(other)
      if(approved.base===base)assert.deepEqual(approved,approval)
    }
    return advance(old,{[receipt]:JSON.stringify(approval),[miniKey(miniatureDigest)]:bytes},'Stage approved miniature and exact review for '+coord)
  }
  const prior=automatic??manual
  assert(prior,'No approval for this candidate')
  const approval=JSON.parse(prior),{miniatureDigest}=approval
  assert.deepEqual(approval,{...decision,miniatureDigest},'Review criteria changed')
  assert.match(miniatureDigest,sha256)
  assert.equal(webp(read(old,miniKey(miniatureDigest))),miniatureDigest)
  // Bind the exact already-validated blobs so the edge can check each file
  // before delivery without repeating schema and mesh validation per visitor.
  const dir=rev+':worlds/'+coord.replace(',','/')+'/'
  const blobs={manifest:sha(git('cat-file','blob',dir+'world.json')),forms:recipe.hashes['forms.pipe']}
  if(recipe.hashes['scene.pipe'])blobs.scene=recipe.hashes['scene.pipe']
  const record=project({...recipe,rev,digest:decision.digest,miniatureDigest,blobs})
  const current=prev.sites.find(s=>s.coord===coord)?.records?.at(-1)
  // A different coordinate can advance the cursor while this site still
  // points at the approved revision. Verify that head before a no-op retry.
  const retry=site?.head===rev&&(prev.accepted!==rev||current?.miniatureDigest!==miniatureDigest)
  if(mode==='refresh'||retry){
    assert(site?.head===rev&&current?.rev===rev,'Only the visible site head can be refreshed')
    assert(prev.generation>0&&history.slice(0,history.indexOf(rev)+1).includes(id(prev.accepted)),
      'Invalid publication cursor')
    verifyRefreshes(old,coord,record,current)
    if(mode==='publish')return old
    return refresh(old,prev,coord,record,current,args)
  }
  if(prev.accepted===rev){
    assert.equal(site.head,rev)
    const last=site.records.at(-1)
    assert.deepEqual({...last,blobs:last.blobs??blobs},record)
    if(last.blobs)return old
    // Upgrade the delivery metadata on a previously verified legacy head.
    last.blobs=blobs
    const index=JSON.stringify({version:2,accepted:rev,generation:prev.generation+1,sites})
    assert(Buffer.byteLength(index)<=8388608)
    return advance(old,{[indexKey]:index},'Attach verified file hashes to '+rev,push)
  }
  if(prev.accepted){
    assert(text('rev-list','--first-parent',base).split('\n').includes(id(prev.accepted)),'Stale publication')
    assert(!text('log','--first-parent','--diff-merges=first-parent','--format=','--raw','--no-renames',prev.accepted+'..'+base,'--','worlds'),'Unpublished intermediate change')
  }else assert(!text('ls-tree',base,'--','worlds'),'Missing previous index')
  requirePublishedParent(sites,recipe.parent)
  if(site){
    assert.equal(site.head,site.records.at(-1).rev)
    assert.deepEqual(site.records.at(-1).parent,record.parent)
    site.records.push(record)
    site.head=rev
  } else sites.push({coord,hidden:false,head:rev,records:[record]})
  const index=JSON.stringify({version:2,accepted:rev,generation:prev.generation+1,sites})
  assert(Buffer.byteLength(index)<=8388608)
  return advance(old,{[indexKey]:index},'Publish '+coord+' at '+rev,push)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,rev,...args]=process.argv.slice(2)
  if(mode==='verify-player')await verifyLivePlayer()
  else if(mode==='prepare-publish')console.log(await preparePublication(rev)??'')
  else {
    const deliveryCommit=await release(mode,rev,...args)
    console.log(deliveryCommit)
    if(mode==='publish'&&/^https:\/\/github\.com\/ai3d-dev\/worldneverends(?:\.git)?$/.test(text('remote','get-url','origin'))){
      if(process.env.ASTRA_GAMES_TOKEN){
        const {runConfiguredAstraRelease}=await import('./tools/astra-games-release.mjs')
        await runConfiguredAstraRelease(rev,{deliveryCommit,report:message=>console.error(message)})
      }else console.error('Atlas delivery succeeded. Use the existing publication workflow in sync mode for any authorized Astra Games listing.')
    }
  }
}
