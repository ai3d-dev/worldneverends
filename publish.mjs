// Maintainer review and independent, fast-forward-only publication.
// Trusted checkout, standard library only. All candidate files stay in Git.
import {check} from './check-merge.mjs'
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
function read(at,key) {
  return at&&text('ls-tree',at,'--',key)?git('cat-file','blob',at+':'+key):null
}
function advance(old,files,message){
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
    // A competing writer creates a sibling commit. Git rejects that push.
    git('push','origin',commit+':'+ref)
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
export async function release(mode,rev,expected,image) {
  assert(['review','publish'].includes(mode))
  const [base,head,...other]=text('show','-s','--format=%P',id(rev)).split(' ')
  assert.equal(other.length,0)
  const recipe=await check(id(base),id(head),rev)
  const {coord}=recipe
  const receipt='approved/'+head+'.json'
  git('fetch','--quiet','--no-tags','origin','refs/heads/main')
  const main=text('rev-parse','FETCH_HEAD')
  if(mode==='review')assert.equal(base,main,'Base changed, repeat review')
  else assert(text('rev-list','--first-parent',main).split('\n').includes(rev),'Not merged on main')
  const old=text('ls-remote','--heads','origin',ref).split('\t')[0]
  if(old)git('fetch','--quiet','--no-tags','origin',id(old))
  const prior=read(old,receipt)
  const decision={coord,base,head,tree:text('rev-parse',rev+'^{tree}'),digest:digest(recipe)}
  if(mode==='review') {
    assert.equal(decision.digest,expected,'Reviewed digest mismatch')
    const bytes=readFileSync(image)
    const miniatureDigest=webp(bytes)
    const approval={...decision,miniatureDigest}
    if(prior){assert.deepEqual(JSON.parse(prior),approval);return old}
    return advance(old,{[receipt]:JSON.stringify(approval),[miniKey(miniatureDigest)]:bytes},'Stage approved miniature and exact review for '+coord)
  }
  assert(prior,'No approval for this candidate')
  const approval=JSON.parse(prior),{miniatureDigest}=approval
  assert.deepEqual(approval,{...decision,miniatureDigest},'Review criteria changed')
  assert.match(miniatureDigest,/^[a-f0-9]{64}$/)
  assert.equal(webp(read(old,miniKey(miniatureDigest))),miniatureDigest)
  const data=read(old,indexKey)
  const prev=data?JSON.parse(data):{version:2,generation:0,sites:[],accepted:null}
  assert(prev.version===2&&Number.isSafeInteger(prev.generation)&&prev.generation>=0)
  // Re-project even older entries. No manifests, programs or Pipe in this index.
  const sites=prev.sites.map(({coord,head,hidden,records})=>({coord,head,hidden,records:hidden?[]:records.map(project)}))
  const site=sites.find(s=>s.coord===coord)
  assert(!site?.hidden,'Reserved address')
  // Bind the exact already-validated blobs so the edge can check each file
  // before delivery without repeating schema and mesh validation per visitor.
  const dir=rev+':worlds/'+coord.replace(',','/')+'/'
  const blobs={manifest:sha(git('cat-file','blob',dir+'world.json')),forms:recipe.hashes['forms.pipe']}
  if(recipe.hashes['scene.pipe'])blobs.scene=recipe.hashes['scene.pipe']
  const record=project({...recipe,rev,digest:decision.digest,miniatureDigest,blobs})
  if(prev.accepted===rev){
    assert.equal(site.head,rev)
    const last=site.records.at(-1)
    assert.deepEqual({...last,blobs:last.blobs??blobs},record)
    if(last.blobs)return old
    // Upgrade the delivery metadata on a previously verified legacy head.
    last.blobs=blobs
    const index=JSON.stringify({version:2,accepted:rev,generation:prev.generation+1,sites})
    assert(Buffer.byteLength(index)<=8388608)
    return advance(old,{[indexKey]:index},'Attach verified file hashes to '+rev)
  }
  if(prev.accepted){
    assert(text('rev-list','--first-parent',base).split('\n').includes(id(prev.accepted)),'Stale publication')
    assert(!text('log','--first-parent','--diff-merges=first-parent','--format=','--raw','--no-renames',prev.accepted+'..'+base,'--','worlds'),'Unpublished intermediate change')
  }else assert(!text('ls-tree',base,'--','worlds'),'Missing previous index')
  if(recipe.parent) {
    const p=sites.find(s=>s.coord===recipe.parent.coord)
    assert(p&&!p.hidden&&p.records.some(r=>r.rev===recipe.parent.rev),'Unpublished parent')
  }
  if(site){
    assert.equal(site.head,site.records.at(-1).rev)
    assert.deepEqual(site.records.at(-1).parent,record.parent)
    site.records.push(record)
    site.head=rev
  } else sites.push({coord,hidden:false,head:rev,records:[record]})
  const index=JSON.stringify({version:2,accepted:rev,generation:prev.generation+1,sites})
  assert(Buffer.byteLength(index)<=8388608)
  return advance(old,{[indexKey]:index},'Publish '+coord+' at '+rev)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(await release(...process.argv.slice(2)))
