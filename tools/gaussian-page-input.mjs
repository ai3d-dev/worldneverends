// Convert in bounded blocks. Raw splat records (including byte rotations
// and inactive influence slots) pass through verbatim, even across pages.
import {closeSync,fstatSync,openSync} from 'node:fs'
import {gaussianSetLimits as limits,validateGaussianPage} from '../gaussian-sets.js'
import {plyReader} from './gaussian-source.mjs'
import {readRows,writeRows} from './gaussian-sort.mjs'

function layout(fd,path){
  const stat=fstatSync(fd)
  if(!stat.isFile())throw Error('Supply a local Gaussian file.')
  if(/\.ply$/i.test(path)){
    const header=Buffer.allocUnsafe(Math.min(65536,stat.size))
    readRows(fd,header,header.length,0)
    return plyReader(header,{fileSize:stat.size,maxRecords:limits.pagedCount,binaryOnly:true})
  }
  if(!/\.splat(40)?$/i.test(path))throw Error('Expected a .splat, .splat40 or binary .ply file.')
  const stride=/\.splat40$/i.test(path)?40:32
  if(!stat.size||stat.size%stride)throw Error('Expected complete '+stride+'-byte records.')
  const sourceCount=stat.size/stride
  if(sourceCount>limits.pagedCount)throw Error('Too many source splats.')
  return {sourceCount,stride,headerLength:0}
}

const byte=x=>Math.max(0,Math.min(255,Math.round(x)))
function encodePLY(layout,block,out,rows,stride){
  const row=new Float64Array(14)
  const view=new DataView(block.buffer,block.byteOffset,block.length)
  for(let i=0;i<rows;i++){
    layout.read(i,row,view)
    const at=i*stride
    const norm=Math.hypot(row[10],row[11],row[12],row[13])
    if(!Number.isFinite(norm)||!norm)throw Error('Invalid PLY rotation.')
    for(let k=0;k<6;k++)out.writeFloatLE(row[k],at+4*k)
    for(let k=0;k<4;k++){
      out[at+24+k]=row[6+k]
      out[at+28+k]=byte(128+128*(row[10+k]/norm))
    }
  }
}

export function expandBounds(bytes,stride,bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]){
  for(let at=0;at<bytes.length;at+=stride){
    for(let axis=0;axis<3;axis++){
      const value=bytes.readFloatLE(at+4*axis)
      if(value<bounds[axis])bounds[axis]=value
      if(value>bounds[axis+3])bounds[axis+3]=value
    }
  }
  return bounds
}

export function spoolGaussianRows(path,target,weights,joints){
  const source=openSync(path,'r')
  let sidecar,dest
  try{
    const input=layout(source,path)
    const count=input.sourceCount
    const inline=!input.read&&input.stride===40
    if(inline&&weights)throw Error('A .splat40 already contains its joint data.')
    if(!!joints!==!!(inline||weights))throw Error('Provide --joints for .splat40 or --weights, and only with joint data.')
    if(weights){
      sidecar=openSync(weights,'r')
      const stat=fstatSync(sidecar)
      if(!stat.isFile()||stat.size!==8*count)throw Error('Expected eight bytes of weights per original splat.')
    }
    const stride=joints?40:32,encoding=joints?'paged-splat-lbs-v1':'paged-splat-v1'
    const batch=Math.min(limits.pageSize,Math.floor(4*1024*1024/input.stride))
    const block=Buffer.allocUnsafe(batch*input.stride)
    const out=input.read||weights?Buffer.allocUnsafe(batch*stride):block
    const skin=weights&&Buffer.allocUnsafe(batch*8)
    dest=openSync(target,'wx')
    let bounds
    for(let start=0;start<count;start+=batch){
      const rows=Math.min(batch,count-start)
      readRows(source,block,rows*input.stride,input.headerLength+start*input.stride)
      if(input.read)encodePLY(input,block,out,rows,stride)
      if(weights){
        readRows(sidecar,skin,rows*8,start*8)
        for(let i=0;i<rows;i++){
          if(!input.read)block.copy(out,40*i,32*i,32*i+32)
          skin.copy(out,40*i+32,8*i,8*i+8)
        }
      }
      const bytes=out.subarray(0,rows*stride)
      validateGaussianPage(bytes,encoding,joints?.length)
      bounds=expandBounds(bytes,stride,bounds)
      writeRows(dest,bytes,0,bytes.length,start*stride)
    }
    return {count,encoding,stride,bounds}
  }finally{
    closeSync(source)
    if(sidecar!==undefined)closeSync(sidecar)
    if(dest!==undefined)closeSync(dest)
  }
}
