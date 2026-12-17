// Run from trusted base with an isolated Git object store. Never check out PR files.
import {pathToFileURL} from 'node:url'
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
    if(prior.editPolicy!=='open') throw Error('Owner-only change requires separate authorization')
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
