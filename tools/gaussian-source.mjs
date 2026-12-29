// A vertex is read into a reusable row in .splat order: XYZ, sigma, RGBA, WXYZ.
// Read named 3DGS properties in place so optional higher SH bands never
// alter the correspondence between the source vertices and the skin data.
const byte=x=>Math.max(0,Math.min(255,Math.round(x)))
function checkCount(n,max=1000000){
 if(!Number.isSafeInteger(n)||n<1||n>max)throw Error('Supply 1 to '+max.toLocaleString('en-US')+' Gaussian records.')
 return n
}

export function gaussianSource(bytes,file){
 if(/\.ply$/i.test(file))return plyReader(bytes)
 if(!/\.splat$/i.test(file))throw Error('Expected a .splat or .ply file.')
 if(bytes.length%32)throw Error('A .splat file needs complete 32-byte records.')
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 return {sourceCount:checkCount(bytes.length/32),read(i,row){
  const at=i*32
  for(let k=0;k<6;k++)row[k]=data.getFloat32(at+4*k,true)
  for(let k=0;k<4;k++){
   row[6+k]=bytes[at+24+k]
   row[10+k]=bytes[at+28+k]-128
  }
 }}
}

const channels=['x','y','z','scale_0','scale_1','scale_2','f_dc_0','f_dc_1','f_dc_2','opacity','rot_0','rot_1','rot_2','rot_3']
const types=new Map()
for(const [name,type,size] of [
 ['char','int8',1],['uchar','uint8',1],['short','int16',2],['ushort','uint16',2],
 ['int','int32',4],['uint','uint32',4],['float','float32',4],['double','float64',8]
]){
 const read=DataView.prototype['get'+type[0].toUpperCase()+type.slice(1)]
 types.set(name,{read,size})
 types.set(type,{read,size})
}

// Page packing supplies only the header and a file length. Its read calls
// pass a block of complete binary vertex rows, starting at byte zero.
export function plyReader(bytes,{fileSize=bytes.length,maxRecords,binaryOnly=false}={}){
 const text=new TextDecoder()
 let offset=0
 // Bound each allocation independently. Never split the whole ASCII payload.
 function line(limit){
  if(offset>=limit)throw Error('Incomplete PLY file.')
  let end=offset
  while(end<limit&&bytes[end]!==10)end++
  if(end===limit&&limit<bytes.length)throw Error('Oversized PLY line or header.')
  const value=text.decode(bytes.subarray(offset,end)).trim()
  offset=end<limit?end+1:end
  return value
 }
 const headerEnd=Math.min(bytes.length,65536)
 if(line(headerEnd)!=='ply')throw Error('Missing PLY header.')
 const format=line(headerEnd)
 const ascii=format==='format ascii 1.0'
 if(ascii&&binaryOnly)throw Error('Page packing requires binary little-endian PLY 1.0.')
 if(!ascii&&format!=='format binary_little_endian 1.0')throw Error('Use ASCII or binary little-endian PLY 1.0.')
 const fields=new Map()
 let sourceCount,element,stride=0
 for(;;){
  const value=line(headerEnd)
  if(value==='end_header')break
  if(!value||/^(comment|obj_info)(?:\s|$)/.test(value))continue
  const parts=value.split(/\s+/)
  const [kind,name,arg]=parts
  if(kind==='element'&&parts.length===3&&/^\d+$/.test(arg)){
   element=name
   if(name==='vertex'&&!sourceCount)sourceCount=checkCount(Number(arg),maxRecords)
   else if(name==='vertex'||Number(arg)!==0)throw Error('Use an uncompressed Gaussian PLY with a single vertex table.')
  }else if(kind==='property'&&element){
   if(element!=='vertex')continue // An empty face table has no records.
   const type=types.get(name)
   if(!type||parts.length!==3||fields.has(arg)||fields.size>=128)throw Error('Invalid or unsupported PLY vertex property.')
   fields.set(arg,{read:type.read,at:stride,index:fields.size})
   stride+=type.size
  }else throw Error('Invalid PLY header.')
 }
 if(!sourceCount||!channels.every(name=>fields.has(name)))throw Error('Choose a Gaussian PLY with position, log scales, DC color, opacity and rotation.')
 if(!ascii&&offset+stride*sourceCount!==fileSize)throw Error('PLY data size does not match its header.')
 const props=channels.map(name=>fields.get(name))
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 return {sourceCount,stride,headerLength:offset,read(i,row,block){
  if(ascii){
   const parts=line(Math.min(bytes.length,offset+16384)).split(/\s+/)
   if(parts.length!==fields.size)throw Error('Incorrect number of values in a PLY vertex.')
   for(let k=0;k<props.length;k++){
    const word=parts[props[k].index]
    if(!/^[+\-]?(?:\d+\.?\d*|\.\d+)(?:e[+\-]?\d+)?$/i.test(word))throw Error('Invalid PLY number.')
    row[k]=Number(word)
   }
   if(i+1===sourceCount)for(let j=offset;j<bytes.length;j++){
    if(![9,10,13,32].includes(bytes[j]))throw Error('Extra PLY data after the final vertex.')
   }
  }else{
   const start=(block?0:offset)+stride*i
   for(let k=0;k<props.length;k++)row[k]=props[k].read.call(block??data,start+props[k].at,true)
  }
  // Standard 3DGS stores log radii, logit opacity and SH coefficients.
  // Only the constant (view-independent) SH term contributes here.
  for(let k=3;k<10;k++)if(!Number.isFinite(row[k]))throw Error('Invalid PLY scale, color or opacity.')
  for(let k=3;k<6;k++)row[k]=Math.exp(row[k])
  for(let k=6;k<9;k++)row[k]=byte(255*(.5+.28209479177387814*row[k]))
  row[9]=byte(255/(1+Math.exp(-row[9])))
 }}
}
