import { lstat,readFile,readdir } from 'node:fs/promises'
import { coordinate,validate } from './validate.mjs'

import { reviewed } from './engine/reviewed.js'

export const filenames = ['forms.pipe','scene.pipe','world.json']
export const basicFiles = ['forms.pipe','world.json']
export const limit = 5242880
export function worldPath(coord) {
  return 'worlds/'+coordinate(coord).replace(',','/')
}
function parseManifest(text){
  // Parse syntax first. JSON.parse keeps only the last value for repeated
  // names, so walk the original strings and object boundaries as well.
  const data=JSON.parse(text)
  const scopes=[]
  for(const [token,name] of text.matchAll(/("(?:[^"\\]|\\.)*")\s*:?|[{}]/g)){
    if(token==='{') scopes.push(new Set())
    else if(token==='}') scopes.pop()
    else if(token.endsWith(':')){
      const keys=scopes.at(-1),key=JSON.parse(name)
      if(keys.has(key)) throw Error('Duplicate manifest key')
      keys.add(key)
    }
  }
  return data
}
// Decoding checks the file envelope only. Always validate the full recipe.
export function decodePackage(manifest,source,scene){
  if(manifest.length+source.length+(scene?.length??0)>limit) throw Error('Package too large')
  const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)
  const data=parseManifest(decode(manifest))
  if(Object.hasOwn(data,'sources')) throw Error('Manifest/path mismatch or inline source')
  const sources={'forms.pipe':decode(source)}
  if(scene!==undefined) sources['scene.pipe']=decode(scene)
  return {...data,sources}
}
export async function unpack(coord,manifest,source,scene){
  const data=decodePackage(manifest,source,scene)
  if(data.coord!==coord) throw Error('Manifest/path mismatch or inline source')
  return validate(data,{reviewed})
}
export async function local(coord,example=false){
  const dir=(example?'examples/':'')+worldPath(coord)
  let path=''
  for(const segment of dir.split('/')){
    path+=segment
    if(!(await lstat(path)).isDirectory()) throw Error('Expected a directory')
    path+='/'
  }
  return unpack(coord,...await readPackageFiles(dir))
}
export async function readPackageFiles(dir){
  if(!(await lstat(dir)).isDirectory()) throw Error('Expected a directory')
  const files=(await readdir(dir)).sort()
  const hasScene=files.includes('scene.pipe')
  if(JSON.stringify(files)!==JSON.stringify(hasScene?filenames:basicFiles)) throw Error('Unexpected files')
  for(const file of files){
    const stat=await lstat(dir+'/'+file)
    if(!stat.isFile()||stat.size>limit) throw Error('Unsafe file')
  }
  return [await readFile(dir+'/world.json'),await readFile(dir+'/forms.pipe'),
    hasScene?await readFile(dir+'/scene.pipe'):undefined]
}
