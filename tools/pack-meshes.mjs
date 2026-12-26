import {gzipSync} from 'node:zlib'
import {decodePackedMesh,packedMeshEntries} from '../engine/packed-meshes.js'

function inputFields(name,mesh){
  const keys=['position','normal','uv','color','index','faceMaterials']
  if(!mesh||Array.isArray(mesh)||typeof mesh!=='object'||
    Object.keys(mesh).some(key=>!keys.includes(key))||!Array.isArray(mesh.position)||!Array.isArray(mesh.index))
    throw Error('Supply indexed positions and normals for '+name)
  const vertices=mesh.position.length/3
  const triangles=mesh.index.length/3
  const channels=(Object.hasOwn(mesh,'uv')?1:0)|(Object.hasOwn(mesh,'color')?2:0)|(Object.hasOwn(mesh,'faceMaterials')?4:0)
  const fields=[['position',3*vertices],['normal',3*vertices],
    ...(channels&1?[['uv',2*vertices]]:[]),...(channels&2?[['color',3*vertices]]:[]),
    ['index',3*triangles],...(channels&4?[['faceMaterials',triangles]]:[])]
  for(const [key,size] of fields){
    if(!Array.isArray(mesh[key])||mesh[key].length!==size)throw Error('Invalid '+name+'.'+key+' length')
  }
  return {fields,descriptor:{encoding:'gzip-f32-v1',vertices,triangles,channels,data:'AAAA'}}
}

function payload(name,mesh,{fields,descriptor}){
  const bytes=new Uint8Array(fields.reduce((size,[key,length])=>size+length*(key==='faceMaterials'?1:4),0))
  const word=new Uint8Array(4)
  const view=new DataView(word.buffer)
  let offset=0
  for(const [key,length] of fields){
    const values=mesh[key]
    if(key==='faceMaterials'){
      if(!values.every(value=>Number.isInteger(value)&&value>=0&&value<16))throw Error('Invalid '+name+'.'+key)
      bytes.set(values,offset)
      offset+=length
      continue
    }
    const index=key==='index'
    for(let i=0;i<length;i++){
      const value=values[i]
      if(index){
        if(!Number.isInteger(value)||value<0||value>=descriptor.vertices)throw Error('Invalid '+name+'.'+key)
        view.setUint32(0,value,true)
      }else{
        if(!Number.isFinite(value))throw Error('Invalid '+name+'.'+key)
        view.setFloat32(0,value,true)
      }
      for(let lane=0;lane<4;lane++)bytes[offset+i+lane*length]=word[lane]
    }
    offset+=length*4
  }
  return gzipSync(bytes,{level:9}).toString('base64')
}

export async function packMeshes(meshes){
  if(!meshes||Array.isArray(meshes)||typeof meshes!=='object'||!Object.keys(meshes).length)
    throw Error('Supply an object keyed by mesh name')
  const plans=Object.entries(meshes).map(([name,mesh])=>[name,inputFields(name,mesh)])
  const descriptors=Object.fromEntries(plans.map(([name,{descriptor}])=>[name,descriptor]))
  packedMeshEntries(descriptors)
  for(const [name,plan] of plans)descriptors[name].data=payload(name,meshes[name],plan)
  for(const [name,descriptor] of packedMeshEntries(descriptors))await decodePackedMesh(name,descriptor)
  return descriptors
}
