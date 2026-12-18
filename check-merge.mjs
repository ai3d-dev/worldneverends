// Run from trusted base with an isolated Git object store. Never check out PR files.
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import { execFileSync } from 'node:child_process'
import { basicFiles,filenames,limit,unpack,worldPath } from './recipe.mjs'
import { coordinate } from './validate.mjs'

function git(...args){
  return execFileSync('git',['--no-replace-objects',...args],{timeout:8000,maxBuffer:limit,stdio:['ignore','pipe','pipe']})
}
function records(...args){
  const bytes=git(...args)
  if(bytes.some(b=>b>127)) throw Error('Non-ASCII path')
  return bytes.toString().split('\0').slice(0,-1)
}

// Maintainer approvals for exact Sunken Globe revisions. The trusted base
// carries the approval and the content branch carries only the revised recipe.
const globeRevisions = [
  {
    head:'02c4a8d7010026dfead60d25ce71dbc3f3a85a20',
    priorTree:'07314bc9b2498eb2f53f86aa0cc982c71bf22e66',
    nextTree:'b6a2561c23747d382372c0629bc3b4222796c011'
  },
  {
    head:'a667e9e7cd78eddb81cb8ebe968da223f66adc5e',
    priorTree:'b6a2561c23747d382372c0629bc3b4222796c011',
    nextTree:'4f27e91f052fbce696c2d14aa42bb49a97f12864'
  },
  {
    head:'47c8d0fd6c523a673848832df08eaed90c737131',
    priorTree:'4f27e91f052fbce696c2d14aa42bb49a97f12864',
    nextTree:'d8d946165101fbf3d8e7ba1d8d5c1c5a910f5c6a'
  }
]
function ownerRevisionApproved(coord,base,head,merge){
  const sutroRevision={
    head:'a487195209f345fcef8967d05172e2baab3cc185',
    priorTree:'f314f20a059693358eb0c6834f8eb9375c8e1359',
    nextTree:'c657d724a2f6ccaaa0297d4a68c8081e4b5f873b'
  }
  const lincolnRevision={
    head:'10f10e423e251222e2b547e236d6bce275fa5fc1',
    priorTree:'3b9cbff95126c75f6c47d54a468db38532b724d3',
    nextTree:'42e798283013c740f0d69c9e0ab178e2290fc705'
  }
  const approved=coord==='1,0'?globeRevisions.find(item=>item.head===head):
    coord==='0,1'&&head===sutroRevision.head?sutroRevision:
    coord==='-1,1'&&head===lincolnRevision.head?lincolnRevision:null
  if(!approved) return false
  const treeAt=commit=>git('rev-parse',commit+':'+worldPath(coord)).toString().trim()
  return treeAt(base)===approved.priorTree&&treeAt(merge)===approved.nextTree
}

async function read(commit,coord){
  const dir=worldPath(coord)
  const files=records('ls-tree','-z','-r','-l',commit,'--',dir)
  if(!files.length) return null
  const expected=files.length===2?basicFiles:filenames
  if(files.length!==expected.length) throw Error('Unexpected file count')
  const buffers=files.map((file,i)=>{
    const m=/^100644 blob ([a-f0-9]{40}) +([0-9]+)\t([^\n]+)$/.exec(file)
    if(!m||+m[2]>limit||m[3]!==dir+'/'+expected[i]) throw Error('Unsafe recipe file')
    return git('cat-file','blob',m[1])
  })
  return unpack(coord,buffers.at(-1),buffers[0],buffers.length===3?buffers[1]:undefined)
}
export async function check(base,head,merge){
  if(![base,head,merge].every(s=>/^[0-9a-f]{40}$/.test(s))) throw Error('Need exact commits')
  if(git('show','-s','--format=%P',merge).toString().trim()!==base+' '+head) throw Error('Stale merge')
  const paths=records('diff-tree','-r','--no-renames','--name-only','-z',base,merge)
  const [,x,y]=(paths[0]??'').split('/')
  const coord=coordinate(x+','+y)
  const allowed=filenames.map(file=>worldPath(coord)+'/'+file)
  if(paths.some(path=>!allowed.includes(path))) throw Error('One recipe only')
  const next=await read(merge,coord)
  if(!next) throw Error('Deletion denied')
  const prior=await read(base,coord)
  if(prior) {
    const needsOwner=prior.editPolicy!=='open'||!isDeepStrictEqual(prior.citation,next.citation)
    if(needsOwner&&!ownerRevisionApproved(coord,base,head,merge))
      throw Error('Owner-only change requires separate authorization')
    for(const key of ['editPolicy','credit','rights','parent']){
      if(JSON.stringify(prior[key])!==JSON.stringify(next[key])) throw Error('Protected field changed')
    }
  } else if(next.parent) {
    if(next.parent.coord===coord||next.parent.rev.length!==40) throw Error('Invalid fork')
    git('merge-base','--is-ancestor',next.parent.rev,base)
    if(!await read(next.parent.rev,next.parent.coord)) throw Error('Missing parent')
  }
  return next
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const {coord}=await check(...process.argv.slice(2))
    console.log('Static checks passed for '+coord)
  } catch { console.error('Rejected. Check files, policy, ancestry and exact merge parents.'); process.exitCode=1 }
}
