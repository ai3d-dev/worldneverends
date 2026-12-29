// Stable external radix sort. Three byte passes on a 24-bit Morton key
// keep neighbours together. Even a single dense cell has bounded RAM use.
import {closeSync,openSync,readSync,unlinkSync,writeSync} from 'node:fs'

export function readRows(fd,buffer,length,position){
  let at=0
  while(at<length){
    const bytes=readSync(fd,buffer,at,length-at,position+at)
    if(!bytes)throw Error('Unexpected end of Gaussian data.')
    at+=bytes
  }
}

export function writeRows(fd,buffer,offset,length,position){
  let at=0
  while(at<length){
    const bytes=writeSync(fd,buffer,offset+at,length-at,position+at)
    if(!bytes)throw Error('Could not write Gaussian data.')
    at+=bytes
  }
}

const spread=new Uint32Array(256)
for(let x=0;x<256;x++){
  for(let bit=0;bit<8;bit++)spread[x]|=((x>>bit)&1)<<(3*bit)
}

export function sortGaussianRows(input,scratch,count,stride,bounds){
  const [x,y,z]=bounds
  const scale=(lo,hi)=>hi>lo?256/(hi-lo):0
  const sx=scale(x,bounds[3]),sy=scale(y,bounds[4]),sz=scale(z,bounds[5])
  const block=Buffer.allocUnsafe(32768*stride)
  function key(at){
    return spread[Math.min(255,(block.readFloatLE(at)-x)*sx|0)] |
      spread[Math.min(255,(block.readFloatLE(at+4)-y)*sy|0)]<<1 |
      spread[Math.min(255,(block.readFloatLE(at+8)-z)*sz|0)]<<2
  }
  function scan(visit){
    const source=openSync(input,'r')
    try{
      for(let start=0;start<count*stride;start+=block.length){
        const size=Math.min(block.length,count*stride-start)
        readRows(source,block,size,start)
        for(let at=0;at<size;at+=stride)visit(key(at),at)
      }
    }finally{closeSync(source)}
  }
  // Bucket sizes are independent of row order. Count all three digits in
  // one scan, so one seekable output file suffices for each pass.
  const hist=Array.from({length:3},()=>new Uint32Array(256))
  scan(k=>{
    hist[0][k&255]++
    hist[1][(k>>8)&255]++
    hist[2][k>>16]++
  })
  const capacity=1024*stride,buckets=Buffer.allocUnsafe(256*capacity)
  for(let pass=0;pass<3;pass++){
    if(hist[pass].includes(count))continue
    const offsets=new Float64Array(256),filled=new Uint32Array(256)
    for(let d=1;d<256;d++)offsets[d]=offsets[d-1]+hist[pass][d-1]*stride
    const dest=openSync(scratch,'wx')
    try{
      function flush(d){
        if(filled[d])writeRows(dest,buckets,d*capacity,filled[d],offsets[d])
        offsets[d]+=filled[d]
        filled[d]=0
      }
      scan((k,at)=>{
        const d=(k>>(pass*8))&255
        block.copy(buckets,d*capacity+filled[d],at,at+stride)
        filled[d]+=stride
        if(filled[d]===capacity)flush(d)
      })
      for(let d=0;d<256;d++)flush(d)
    }finally{closeSync(dest)}
    unlinkSync(input)
    const previous=input
    input=scratch
    scratch=previous
  }
  return input
}
