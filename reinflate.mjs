// Run from a public worldneverends checkout. Execute trusted kit code only.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createReadStream,readFileSync} from 'node:fs'
import {serialize,deserialize} from 'node:v8'
import {unpack,worldPath,basicFiles,filenames,limit} from './recipe.mjs'
import {checkForms,programBudget,placementBudget} from './engine/budgets.js'
import {variation} from './engine/variants.js'
import {validatePipe} from './engine/policy.js'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{maxBuffer:limit})

// Only a trusted kit checkout selects the player asset. The local override
// changes how bytes are read and can never override the reviewed digest.
const manifest=fileURLToPath(new URL('./kit.json',import.meta.url))
const {engine,playerWorker}=JSON.parse(readFileSync(manifest))
const runner=fileURLToPath(new URL('./engine/player.mjs',import.meta.url))
const limitBytes=2*1024*1024
// Independent form, program and packed buffers can total 64 MiB. Leave
// space in the checked child transfer for the reviewed graph and framing.
const replyLimitBytes=72*1024*1024

async function download(){
  assert.match(playerWorker.path,/^\/assets\/worker-[a-zA-Z0-9_-]{8}\.js$/)
  const response=await fetch('https://worldneverends.com'+playerWorker.path,{
    credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
  })
  assert.equal(response.status,200,'Pinned player worker unavailable')
  return response.body
}

async function playerBytes(path){
  const stream=path?createReadStream(path):await download()
  const chunks=[]
  let size=0
  for await(const chunk of stream){
    size+=chunk.length
    assert(size<=limitBytes,'Oversized player worker')
    chunks.push(chunk)
  }
  const bytes=Buffer.concat(chunks)
  assert.equal(sha(bytes),playerWorker.sha256,'Player worker digest mismatch')
  return bytes
}

// A retained worker may still download successfully after a viewer rollback.
// Delivery always checks the live bytes, even on a host with an offline copy.
export async function verifyLivePlayer(){
  await playerBytes()
  const response=await fetch('https://worldneverends.com/api/player',{
    credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
  })
  assert.equal(response.status,200,'Active player unavailable. Retry delivery after the rollout.')
  const manifest=await response.json()
  assert.deepEqual(manifest?.active,playerWorker,'Active player differs from this kit. Recover with the current verified kit.')
}

// A missing release asset or unavailable runner must not cause automated
// publication to reject a creator's recipe as invalid.
function unavailable(cause){
  const error=new Error('Player verification unavailable',{cause})
  error.code='WNE_PLAYER_UNAVAILABLE'
  return error
}

async function verifiedPlayer(path){
  const bytes=await playerBytes(path).catch(cause=>{throw unavailable(cause)})
  return {engine,sha256:playerWorker.sha256,run(data){
    const permission=process.allowedNodeEnvironmentFlags.has('--permission')?'--permission':'--experimental-permission'
    let output
    try{
      const result=execFileSync(process.execPath,[
        permission,'--allow-fs-read='+runner,'--allow-fs-read='+manifest,
        '--experimental-vm-modules','--no-warnings','--max-old-space-size=256',runner
      ],{env:{},input:serialize({bytes,data}),maxBuffer:replyLimitBytes,timeout:12000,killSignal:'SIGKILL'})
      output=deserialize(result)
    }catch(cause){throw unavailable(cause)}
    if(output.error){
      if(output.code==='input')throw Error(output.error)
      throw unavailable(Error(output.error))
    }
    return output
  }}
}

// Numeric programs may intentionally collapse triangles at a pole or a
// seam. Flag these in the review report without modifying authored indices.
export function collapsedTriangles(position,index){
  let count=0
  for(let i=0;i<index.length;i+=3){
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    const x=position[b]-position[a],y=position[b+1]-position[a+1],z=position[b+2]-position[a+2]
    const u=position[c]-position[a],v=position[c+1]-position[a+1],w=position[c+2]-position[a+2]
    if(y*w===z*v&&z*u===x*w&&x*v===y*u)count++
  }
  return count
}

function inspect(part){
  const {name,position,normal,index,edges,faceMaterials,uv,tangent,color}=part
  const vertices=position.length/3, triangles=index.length/3
  assert(vertices>0&&Number.isInteger(vertices)&&Number.isInteger(triangles),name)
  assert(normal.length===position.length&&normal.every(Number.isFinite)&&position.every(Number.isFinite),name)
  const valid=i=>Number.isSafeInteger(i)&&i>=0&&i<vertices
  assert(index.every(valid)&&(!edges||edges.length%2===0&&edges.every(valid)),name)
  for(const array of [uv,tangent,color])if(array)assert(array.every(Number.isFinite))
  for(const {size,array} of Object.values(part.attributes??{}))assert(array.length===size*vertices&&array.every(Number.isFinite))
  if(faceMaterials)assert.equal(faceMaterials.length,triangles)
  const digest=createHash('sha256')
  for(const array of [position,normal,index,edges,faceMaterials,uv,tangent,color,
      ...Object.values(part.attributes??{}).map(a=>a.array)])if(array)digest.update(array)
  const zeroAreaTriangles=part.custom?collapsedTriangles(position,index):0
  return {name,vertices,triangles,edges:(edges?.length??0)/2,geometrySha256:digest.digest('hex'),
    ...(zeroAreaTriangles?{zeroAreaTriangles}:{})}
}

function checkPackedPart(mesh,descriptor){
  const {vertices,triangles,channels}=descriptor
  const {position,normal,uv,color,index,faceMaterials}=mesh
  assert.equal(mesh.custom,true)
  assert.equal(mesh.fuel,0)
  const check=(array,type,length)=>{
    if(!length){assert.equal(array,undefined);return}
    assert(array instanceof type,mesh.name+' typed buffer')
    assert.equal(array.length,length,mesh.name+' buffer length')
  }
  check(position,Float32Array,3*vertices)
  check(normal,Float32Array,3*vertices)
  check(index,Uint32Array,3*triangles)
  check(uv,Float32Array,channels&1?2*vertices:0)
  check(color,Float32Array,channels&2?3*vertices:0)
  check(faceMaterials,Uint8Array,channels&4?triangles:0)
}

// Each version gets a fresh mesh budget. Build directly from the exact
// validated source text. A legacy manifest retains its original identity.
function reconstruct(recipe,player){
  const {sources,hashes,programs,packedMeshes,seed}=recipe
  const source=sources[recipe.entry]
  const {parts:built,graph}=player.run({source,programs,packedMeshes,seed,
    scene:sources['scene.pipe'],sceneHash:hashes['scene.pipe']})
  assert.equal(Boolean(graph),Object.hasOwn(sources,'scene.pipe'),'Scene reconstruction mismatch')
  const forms=built.filter(p=>!p.custom), meshes=built.filter(p=>p.custom&&!p.packed)
  const packed=built.filter(p=>p.packed)
  checkForms(forms)
  assert.deepEqual(forms.map(p=>p.name),validatePipe(source))
  assert.deepEqual(meshes.map(p=>p.name),Object.keys(programs??{}))
  assert.deepEqual(packed.map(p=>p.name),Object.keys(packedMeshes??{}),'Packed mesh reconstruction mismatch')
  const charge=programBudget()
  for(const mesh of meshes)charge(mesh)
  for(const mesh of packed)checkPackedPart(mesh,packedMeshes[mesh.name])
  for(const mesh of [...meshes,...packed]){
    if(mesh.faceMaterials)assert(mesh.faceMaterials.every(i=>i<(recipe.slots?.[mesh.name]?.length??1)))
  }
  const parts=new Map(built.map(p=>[p.name,p]))
  for(const [name,material] of recipe.objects){
    assert(parts.has(name)&&Object.hasOwn(recipe.materials,material))
    if(recipe.textureSets&&(recipe.slots?.[name]??[material]).some(id=>recipe.surfaces?.[id]?.textureSet)){
      const part=parts.get(name)
      assert(part.index.length&&part.uv?.length===2*part.position.length/3,
        'Texture sets require indexed triangles with UVs on '+name)
    }
  }
  const summary={instances:recipe.objects.length,...placementBudget(recipe,parts),programs:meshes.map(inspect),
    ...(packed.length?{packedMeshes:packed.map(inspect)}:{})}
  return {parts,forms,graph,summary}
}

async function rebuild(recipe,workerPath=process.env.WNE_PLAYER_WORKER){
  const player=await verifiedPlayer(workerPath)
  const {parts,forms,graph,summary}=reconstruct(recipe,player)
  const variants=Object.fromEntries(Object.entries(recipe.variants??{}).map(([id,{label}])=>{
    const result=reconstruct(variation(recipe,id),player)
    return [id,{label,...result.summary}]
  }))
  const report={coord:recipe.coord,title:recipe.title,engine:player.engine,declaredEngine:recipe.engine,
    workerSha256:player.sha256,
    forms:forms.map(inspect),...summary,
    ...(recipe.gaussianSets?{gaussianSets:Object.entries(recipe.gaussianSets).map(([name,{encoding,count,data,repository,revision,overview,pages}])=>
      ({name,encoding,count,...(pages?{repository,revision,overview,pageCount:pages.length,
        pagesSha256:sha(Buffer.from(JSON.stringify(pages)))}:{gzipSha256:sha(Buffer.from(data,'base64'))}),
        skins:recipe.characters.flatMap(actor=>(actor.skins??[]).filter(s=>s.gaussian===name)
          .map(({object})=>({actor:actor.id,object}))) }))}:{}),
    ...(recipe.textureSets?{textureSets:Object.entries(recipe.textureSets).map(([name,{width,height,channels,data}])=>
      ({name,width,height,channels,gzipSha256:sha(Buffer.from(data,'base64'))}))}:{}),
    ...(recipe.variants?{variants}:{}),
    ...(graph?{scene:graph.meshes.flat().map(inspect)}:{})}
  return {recipe,parts,graph,report}
}

// Run the existing reconstruction checks on an unpublished local package.
// Require a pinned worker on disk so this path never triggers a download.
export async function replayLocal(coord,manifest,source,scene){
  const path=process.env.WNE_PLAYER_WORKER
  if(!path)throw Error('Supply the pinned worker in WNE_PLAYER_WORKER')
  const recipe=await unpack(coord,manifest,source,scene)
  return (await rebuild(recipe,path)).report
}

export async function reinflate(rev,coord){
  assert.match(rev??'',/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/,'Supply full commit SHA and x,y')
  assert.equal(git('cat-file','-t',rev).toString().trim(),'commit')
  const root=rev+':'+worldPath(coord)
  const entries=git('ls-tree','-z',root).toString().split('\0').filter(Boolean)
  const files=entries.map(entry=>{
    assert.match(entry,/^100644 blob [0-9a-f]+\t[^/]+$/)
    return entry.split('\t')[1]
  })
  assert.deepEqual(files,files.includes('scene.pipe')?filenames:basicFiles)
  const blobs=Object.fromEntries(files.map(f=>[f,git('show',root+'/'+f)]))
  const recipe=await unpack(coord,blobs['world.json'],blobs['forms.pipe'],blobs['scene.pipe'])
  const result=await rebuild(recipe)
  return {...result,report:{rev,...result.report,files:Object.fromEntries(files.map(f=>[f,sha(blobs[f])]))}}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {report}=await reinflate(...process.argv.slice(2))
  console.log(JSON.stringify(report,null,2))
}
