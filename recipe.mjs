import { lstat,readFile,readdir } from 'node:fs/promises'
import { coordinate,validate } from './validate.mjs'

export const filenames = ['forms.pipe','world.json']
export const limit = 5242880
export function worldPath(coord) {
  return 'worlds/'+coordinate(coord).replace(',','/')
}
export async function unpack(coord,manifest,source){
  if(manifest.length+source.length>limit) throw Error('Package too large')
  const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)
  const data=JSON.parse(decode(manifest))
  if(data.coord!==coord||Object.hasOwn(data,'sources')) throw Error('Manifest/path mismatch or inline source')
  return validate({...data,sources:{'forms.pipe':decode(source)}})
}
export async function local(coord,example=false){
  if(example) process.chdir("examples")
  const dir=worldPath(coord)
  for(const path of ['worlds',dir.split('/').slice(0,2).join('/'),dir]){
    if(!(await lstat(path)).isDirectory()) throw Error('Expected a directory')
  }
  if(JSON.stringify((await readdir(dir)).sort())!==JSON.stringify(filenames)) throw Error('Unexpected files')
  for(const file of filenames){
    const stat=await lstat(dir+'/'+file)
    if(!stat.isFile()||stat.size>limit) throw Error('Unsafe file')
  }
  return unpack(coord,await readFile(dir+'/world.json'),await readFile(dir+'/forms.pipe'))
}
