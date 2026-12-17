import { lstat,readFile,readdir } from 'node:fs/promises'
import { coordinate,validate } from './validate.mjs'

import { reviewed } from './engine/reviewed.js'

export const filenames = ['forms.pipe','scene.pipe','world.json']
export const basicFiles = ['forms.pipe','world.json']
export const limit = 5242880
export function worldPath(coord) {
  return 'worlds/'+coordinate(coord).replace(',','/')
}
export async function unpack(coord,manifest,source,scene){
  if(manifest.length+source.length+(scene?.length??0)>limit) throw Error('Package too large')
  const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)
  const data=JSON.parse(decode(manifest))
  if(data.coord!==coord||Object.hasOwn(data,'sources')) throw Error('Manifest/path mismatch or inline source')
  const sources={'forms.pipe':decode(source)}
  if(scene!==undefined) sources['scene.pipe']=decode(scene)
  return validate({...data,sources},{reviewed})
}
export async function local(coord,example=false){
  if(example) process.chdir("examples")
  const dir=worldPath(coord)
  for(const path of ['worlds',dir.split('/').slice(0,2).join('/'),dir]){
    if(!(await lstat(path)).isDirectory()) throw Error('Expected a directory')
  }
  const files=(await readdir(dir)).sort()
  const hasScene=files.includes('scene.pipe')
  if(JSON.stringify(files)!==JSON.stringify(hasScene?filenames:basicFiles)) throw Error('Unexpected files')
  for(const file of files){
    const stat=await lstat(dir+'/'+file)
    if(!stat.isFile()||stat.size>limit) throw Error('Unsafe file')
  }
  return unpack(coord,await readFile(dir+'/world.json'),await readFile(dir+'/forms.pipe'),
    hasScene?await readFile(dir+'/scene.pipe'):undefined)
}
