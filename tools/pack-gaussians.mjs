import {open} from 'node:fs/promises'
import {schema} from '../validate.mjs'
import {gaussianSetEntries,gaussianSetLimits as limits,packGaussianSet} from '../gaussian-sets.js'
import {gaussianSource} from './gaussian-source.mjs'

const bones=schema.properties.characters.items.properties.skins.items.properties.joints.items.enum
const usage='Use pack-gaussians NAME FILE.splat|FILE.ply [--weights skin.json] [--up y|-y|z|-z] [--yaw degrees] [--scale number] [--offset x,y,z] [--count number]'
async function read(path){
  const file=await open(path,'r')
  try{
    const info=await file.stat()
    if(!info.isFile()||info.size>64*1024*1024)throw Error('Supply local files up to 64 MiB each.')
    return await file.readFile()
  }finally{await file.close()}
}

function numeric(word){
  if(!word.trim()||!Number.isFinite(Number(word)))throw Error(usage)
  return Number(word)
}

function transform({up='y',yaw='0',scale='1',offset='0,0,0'}){
  // Rotate around X to get +Y up, then turn the actor around +Y.
  const turns=new Map([['y',0],['-y',2],['z',-1],['-z',1]]).get(up)
  const angle=numeric(yaw)%360*Math.PI/180
  const units=numeric(scale),shift=offset.split(',').map(numeric)
  if(turns===undefined||units<=0||shift.length!==3)throw Error(usage)
  const cx=Math.cos(turns*Math.PI/4),sx=Math.sin(turns*Math.PI/4)
  const cy=Math.cos(angle/2),sy=Math.sin(angle/2)
  const w=cy*cx,x=cy*sx,y=sy*cx,z=-sy*sx
  const c=Math.cos(angle),s=Math.sin(angle)
  return {rotated:!!(turns||angle),apply(row){
    const [px,py,pz]=row
    const h=turns===0?py:turns===2?-py:-turns*pz
    const d=turns===0?pz:turns===2?-pz:turns*py
    row[0]=units*(c*px+s*d)+shift[0]
    row[1]=units*h+shift[1]
    row[2]=units*(c*d-s*px)+shift[2]
    for(let k=0;k<3;k++){
      row[k]=Math.fround(row[k])
      row[k+3]=Math.fround(row[k+3]*units)
      if(!(Math.abs(row[k])<limits.position&&row[k+3]>0&&row[k+3]<=limits.scale))
        throw Error('Invalid Gaussian position or scale after alignment.')
    }
    const length=Math.hypot(row[10],row[11],row[12],row[13])
    if(!Number.isFinite(length)||!length)throw Error('Invalid Gaussian rotation.')
    const qw=row[10]/length,qx=row[11]/length,qy=row[12]/length,qz=row[13]/length
    row[10]=w*qw-x*qx-y*qy-z*qz
    row[11]=w*qx+x*qw+y*qz-z*qy
    row[12]=w*qy-x*qz+y*qw+z*qx
    row[13]=w*qz+x*qy-y*qx+z*qw
  }}
}

function checkSkin(skin,n){
  const {joints,indices,weights}=skin??{}
  if(!Array.isArray(joints)||!joints.length||new Set(joints).size!==joints.length||
     !joints.every(name=>bones.includes(name))||Object.keys(skin).some(k=>!['joints','indices','weights'].includes(k)))
    throw Error('Use distinct humanoid-v1 joint names and only joints, indices and weights.')
  if(!Array.isArray(indices)||!Array.isArray(weights)||indices.length!==n||weights.length!==n)
    throw Error('Supply one indices row and one weights row per source splat.')
}

function writeSkin(skin,i,out,at){
  const ids=skin.indices[i],weights=skin.weights[i]
  if(!Array.isArray(ids)||!Array.isArray(weights)||ids.length<1||ids.length>4||ids.length!==weights.length||
     !ids.every(j=>Number.isInteger(j)&&j>=0&&j<skin.joints.length)||
     !weights.every(w=>Number.isFinite(w)&&w>=0))
    throw Error('Invalid joint indices or weights at source splat '+i)
  const sum=weights.reduce((a,b)=>a+b,0)
  if(!Number.isFinite(sum)||!sum)throw Error('Expected positive total weight at source splat '+i)
  if(at<0)return
  out.set(ids,at)
  // Largest remainders take the spare bytes. Resolve ties in input order.
  const fractions=weights.map(w=>w/sum*255)
  let left=255
  for(let j=0;j<fractions.length;j++){
    const whole=Math.floor(fractions[j])
    out[at+4+j]=whole
    left-=whole
    fractions[j]-=whole
  }
  for(;left>0;left--){
    const j=fractions.indexOf(Math.max(...fractions))
    out[at+4+j]++
    fractions[j]=-1
  }
}

export async function packGaussianFile([name,file,...args]){
  if(!name||!file||args.length%2)throw Error(usage)
  const options={}
  for(let i=0;i<args.length;i+=2){
    const key=args[i].slice(2)
    if(!args[i].startsWith('--')||!['weights','up','yaw','scale','offset','count'].includes(key)||
       Object.hasOwn(options,key)||!args[i+1])throw Error(usage)
    options[key]=args[i+1]
  }
  const alignment=transform(options)
  const bytes=await read(file)
  const {sourceCount,read:vertex}=gaussianSource(bytes,file)
  const count=options.count?numeric(options.count):sourceCount
  if(!Number.isInteger(count)||count<1||count>limits.count||count>sourceCount)
    throw Error('Use --count to select 1 to 100,000 splats, at most the source count.')
  const skin=options.weights?JSON.parse(await read(options.weights)):null
  if(options.weights)checkSkin(skin,sourceCount)
  const stride=skin?40:32,out=new Uint8Array(count*stride)
  const view=new DataView(out.buffer),row=new Float64Array(14)
  const keepRotation=/\.splat$/i.test(file)&&!alignment.rotated
  // Choose row centres across the file. Validate every record, including
  // discarded rows, and always take joint data from the same source index.
  for(let i=0,j=0;i<sourceCount;i++){
    vertex(i,row)
    alignment.apply(row)
    const take=i===Math.floor((j+.5)*sourceCount/count)
    const at=j*stride
    if(skin)writeSkin(skin,i,out,take?at+32:-1)
    if(!take)continue
    for(let k=0;k<6;k++)view.setFloat32(at+4*k,row[k],true)
    for(let k=0;k<4;k++){
      out[at+24+k]=row[6+k]
      out[at+28+k]=keepRotation?bytes[i*32+28+k]:Math.max(0,Math.min(255,Math.round(128+128*row[10+k])))
    }
    j++
  }
  const descriptor=await packGaussianSet(out,skin?'gzip-splat-lbs-v1':'gzip-splat-v1')
  const gaussianSets={[name]:descriptor}
  gaussianSetEntries(gaussianSets)
  return {gaussianSets,skin:{gaussian:name,...(skin?{joints:skin.joints}:{})}}
}
