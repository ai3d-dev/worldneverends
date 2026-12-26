import {gzipSync} from 'node:zlib'
import {textureSetEntries,verifyTextureSets} from '../texture-sets.js'

// Key order here is also the order of channel planes in gzip-u8-v1.
const maps=[['baseColor',1,3],['roughness',2,1],['metalness',4,1],['normal',8,3]]
const keys=new Set(['width','height','origin',...maps.map(([key])=>key)])

function plan(name,set){
  if(!set||typeof set!=='object'||Array.isArray(set)||Object.keys(set).some(k=>!keys.has(k)))
    throw Error('Invalid texture fields for '+name)
  const {width,height,origin='bottom-left'}=set
  if(origin!=='bottom-left'&&origin!=='top-left')throw Error('Invalid origin for '+name)
  let channels=0
  for(const [key,bit] of maps)if(Object.hasOwn(set,key))channels|=bit
  if(!channels)throw Error('Supply at least one map for '+name)
  return {encoding:'gzip-u8-v1',width,height,channels,data:'AAAA'}
}

function pack(name,set,{width,height,channels}){
  const count=width*height,planes=[]
  for(const [key,bit,size] of maps){
    if(!(channels&bit))continue
    const bytes=set[key]
    if(!Array.isArray(bytes)||(bytes.length!==count*size&&!(size===3&&bytes.length===count*4)))
      throw Error('Invalid '+name+'.'+key+' length')
    if(!bytes.every(byte=>Number.isInteger(byte)&&byte>=0&&byte<=255))
      throw Error('Expected unsigned bytes for '+name+'.'+key)
    const stride=bytes.length/count
    for(let channel=0;channel<size;channel++){
      const plane=Buffer.alloc(count)
      for(let y=0;y<height;y++){
        const row=set.origin==='top-left'?height-1-y:y
        for(let x=0;x<width;x++)plane[y*width+x]=bytes[(row*width+x)*stride+channel]
      }
      planes.push(plane)
    }
  }
  return gzipSync(Buffer.concat(planes),{level:9}).toString('base64')
}

export async function packTextures(sets){
  if(!sets||typeof sets!=='object'||Array.isArray(sets)||!Object.keys(sets).length)
    throw Error('Supply an object keyed by texture set name')
  const descriptors=Object.fromEntries(Object.entries(sets).map(([name,set])=>[name,plan(name,set)]))
  // Bound the combined plane sizes before allocating any image buffers.
  for(const [name,descriptor] of textureSetEntries(descriptors))
    descriptor.data=pack(name,sets[name],descriptor)
  await verifyTextureSets(descriptors)
  return descriptors
}
