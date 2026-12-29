import {
  closeSync,linkSync,lstatSync,mkdirSync,mkdtempSync,openSync,readFileSync,rmSync,unlinkSync,writeFileSync,
} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,join} from 'node:path'
import {schema} from '../validate.mjs'
import {
  gaussianRepositoryPattern,gaussianSetEntries,gaussianSetLimits as limits,
  isPagedGaussian,validateGaussianPage,weightedGaussian,
} from '../gaussian-sets.js'
import {expandBounds,spoolGaussianRows} from './gaussian-page-input.mjs'
import {readRows,sortGaussianRows} from './gaussian-sort.mjs'

const skin=schema.properties.characters.items.properties.skins.items.properties
const bones=skin.joints.items.enum
const id=new RegExp(skin.gaussian.pattern)
const repository=new RegExp(gaussianRepositoryPattern)
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const blob=(root,sha256)=>join(root,'gaussians',sha256+'.bin')

function options(args,allowed){
  const result={}
  for(let i=0;i<args.length;i+=2){
    const key=args[i].slice(2)
    if(!args[i].startsWith('--')||!allowed.includes(key)||Object.hasOwn(result,key)||!args[i+1])
      throw Error('Invalid, duplicate or missing Gaussian option. Expected --'+allowed.join(', --')+'.')
    result[key]=args[i+1]
  }
  return result
}

function readJSON(path,limit){
  const stat=lstatSync(path)
  if(!stat.isFile()||stat.size>limit)throw Error('Expected a bounded local JSON file.')
  return JSON.parse(readFileSync(path,'utf8'))
}

function checkPalette(joints){
  if(!Array.isArray(joints)||!joints.length||joints.length>limits.joints||
      new Set(joints).size!==joints.length||!joints.every(j=>bones.includes(j)))
    throw Error('Expected an ordered JSON array of distinct humanoid-v1 joint names.')
}

function checkPin({repo,rev}){
  if(!repo||!repository.test(repo)||!rev||!/^[0-9a-f]{40}$/.test(rev)||/^0+$/.test(rev))
    throw Error('Supply --repo owner/repo and --rev with a full 40-character lowercase commit ID.')
}

// Stage complete files on the same filesystem. Linking cannot overwrite an
// existing file. Identical pages can be shared across packs or revisions.
function publishLocal(scratch,path){
  try{linkSync(scratch,path)}catch(error){
    if(error.code!=='EEXIST')throw error
    const prior=lstatSync(path)
    if(!prior.isFile()||prior.size!==lstatSync(scratch).size||!readFileSync(scratch).equals(readFileSync(path)))
      throw Error('Refusing to replace an existing file at '+path)
  }
  unlinkSync(scratch)
}

function samplePage(bytes,stride,count,samples,overview,offset){
  for(let i=0;i<samples;i++){
    const at=Math.floor((i+.5)*count/samples)*stride
    bytes.copy(overview,(offset+i)*stride,at,at+stride)
  }
}

function checkVisibility(overview,stride){
  for(let at=27;at<overview.length;at+=stride)if(overview[at])return
  throw Error('No visible splats in the overview. Check opacity or remove transparent rows and their matching weights.')
}

function writePages(out,temp,path,{count,stride,encoding}){
  const fd=openSync(path,'r')
  try{
    const budget=Math.min(count,limits.overview),overview=Buffer.allocUnsafe(budget*stride)
    const block=Buffer.allocUnsafe(limits.pageSize*stride),pages=[]
    const staged=new Map()
    function stage(bytes){
      const sha256=digest(bytes)
      if(!staged.has(sha256)){
        const path=join(temp,sha256+'.bin')
        writeFileSync(path,bytes,{flag:'wx'})
        staged.set(sha256,path)
      }
      return sha256
    }
    let sampled=0
    for(let start=0;start<count;start+=limits.pageSize){
      const rows=Math.min(limits.pageSize,count-start)
      const bytes=block.subarray(0,rows*stride)
      readRows(fd,bytes,bytes.length,start*stride)
      const sha256=stage(bytes)
      // Cumulative floors use exactly the overview budget and leave at
      // least one sample for a final short page, even one remaining row.
      const samples=Math.floor((start+rows)*budget/count)-sampled
      samplePage(bytes,stride,rows,samples,overview,sampled)
      sampled+=samples
      pages.push({sha256,count:rows,samples,bounds:expandBounds(bytes,stride)})
    }
    // The player needs a visible overview before it can stream detail.
    // An individual page can still be completely transparent.
    checkVisibility(overview,stride)
    const sha256=stage(overview)
    for(const [hash,path] of staged)publishLocal(path,blob(out,hash))
    return {encoding,count,overview:sha256,pages}
  }finally{closeSync(fd)}
}

export function pageGaussians([name,file,...args]){
  const {out,weights,joints:palette,repo,rev}=options(args,['out','weights','joints','repo','rev'])
  if(!name||!id.test(name)||!file||!out)
    throw Error('Use page-gaussians NAME INPUT --out DIR with a valid Gaussian set name.')
  if(repo||rev)checkPin({repo,rev})
  const joints=palette?readJSON(palette,16384):undefined
  if(palette)checkPalette(joints)
  mkdirSync(out,{recursive:true})
  const dir=join(out,'gaussians')
  mkdirSync(dir,{recursive:true})
  if(!lstatSync(dir).isDirectory())throw Error('Use a local gaussians directory, not a symbolic link.')
  const temp=mkdtempSync(join(out,'.wne-pages-'))
  try{
    const raw=join(temp,'rows')
    const layout=spoolGaussianRows(file,raw,weights,joints)
    const {count,stride,bounds}=layout
    const sorted=count>limits.pageSize?sortGaussianRows(raw,join(temp,'sort'),count,stride,bounds):raw
    const set=writePages(out,temp,sorted,layout)
    const index=join(out,name+'.pages.json')
    const scratch=join(temp,'index')
    writeFileSync(scratch,JSON.stringify({name,...set,joints})+'\n',{flag:'wx'})
    publishLocal(scratch,index)
    if(repo)return pinGaussians([index,'--repo',repo,'--rev',rev])
    return {index,count,pages:set.pages.length,samples:Math.min(count,limits.overview)}
  }finally{rmSync(temp,{recursive:true,force:true})}
}

function loadBlob(root,sha256,bytes){
  const path=blob(root,sha256),stat=lstatSync(path)
  if(!stat.isFile()||stat.size!==bytes.length)throw Error('Gaussian file size mismatch for '+sha256)
  const fd=openSync(path,'r')
  try{readRows(fd,bytes,bytes.length,0)}finally{closeSync(fd)}
  if(digest(bytes)!==sha256)throw Error('Gaussian file digest mismatch for '+sha256)
}

// Audit a pinned descriptor without network access. Check both the exact
// bytes of each page and that the overview really samples these same rows.
export function verifyGaussianPages(root,set,joints){
  if(!isPagedGaussian(set))throw Error('Expected a paged Gaussian manifest.')
  gaussianSetEntries({cloud:set})
  if(weightedGaussian(set))checkPalette(joints)
  else if(joints!==undefined)throw Error('Unexpected joint palette for an unweighted Gaussian set.')
  if(!lstatSync(join(root,'gaussians')).isDirectory())throw Error('Expected a local gaussians directory.')
  const stride=joints?40:32
  const samples=set.pages.reduce((n,page)=>n+page.samples,0)
  const overview=Buffer.allocUnsafe(samples*stride)
  const block=Buffer.allocUnsafe(limits.pageSize*stride)
  let offset=0
  for(const page of set.pages){
    const bytes=block.subarray(0,page.count*stride)
    loadBlob(root,page.sha256,bytes)
    validateGaussianPage(bytes,set.encoding,joints?.length)
    const bounds=expandBounds(bytes,stride)
    if(bounds.some((n,i)=>n!==page.bounds[i]))throw Error('Gaussian bounds mismatch for '+page.sha256)
    samplePage(bytes,stride,page.count,page.samples,overview,offset)
    offset+=page.samples
  }
  if(digest(overview)!==set.overview)throw Error('Gaussian overview does not match its page samples.')
  checkVisibility(overview,stride)
  loadBlob(root,set.overview,overview)
  return {count:set.count,pages:set.pages.length,samples}
}

export function pinGaussians([index,...args]){
  const {repo,rev}=options(args,['repo','rev'])
  checkPin({repo,rev})
  if(!index)throw Error('Supply the local .pages.json index.')
  const {name,joints,...local}=readJSON(index,5*1024*1024)
  if(typeof name!=='string'||!id.test(name)||Object.hasOwn(local,'repository')||Object.hasOwn(local,'revision'))
    throw Error('Expected the original local Gaussian page index.')
  const set={...local,repository:repo,revision:rev}
  verifyGaussianPages(dirname(index),set,joints)
  return {gaussianSets:{[name]:set},skin:{gaussian:name,...(joints?{joints}:{})}}
}
