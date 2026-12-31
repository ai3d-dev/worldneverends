// Validate a standalone world recipe or export a copy for older readers.
import {lstat,mkdir,readdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {decodePackage,readPackageFiles,unpack} from '../recipe.mjs'
import {validate} from '../validate.mjs'
import {reviewed} from '../engine/reviewed.js'

export async function unpackRenderPackage(manifest,source,scene){
  if(![manifest,source,...(scene===undefined?[]:[scene])].every(bytes=>bytes instanceof Uint8Array))
    throw Error('Supply the exact UTF-8 bytes of each recipe file')
  return validate(decodePackage(manifest,source,scene),{reviewed})
}

export async function readRenderPackage(directory){
  return unpackRenderPackage(...await readPackageFiles(directory))
}

function legacyFiles({renderBranches,sources,...manifest}){
  return [Buffer.from(JSON.stringify(manifest)),Buffer.from(sources['forms.pipe']),
    sources['scene.pipe']===undefined?undefined:Buffer.from(sources['scene.pipe'])]
}

async function writeLegacy(recipe,directory){
  const files=legacyFiles(recipe)
  const baseline=await unpack(recipe.coord,...files)
  try{
    await mkdir(directory)
  }catch(error){
    if(error.code!=='EEXIST')throw error
    if(!(await lstat(directory)).isDirectory()||(await readdir(directory)).length)
      throw Error('Export requires a new or empty directory')
  }
  // Write the manifest last. Never overwrite an existing recipe or source.
  const write=(name,data)=>writeFile(join(directory,name),data,{flag:'wx'})
  await write('forms.pipe',files[1])
  if(files[2]!==undefined)await write('scene.pipe',files[2])
  await write('world.json',files[0])
  return baseline
}

export async function exportLegacy(directory,destination){
  return writeLegacy(await readRenderPackage(directory),destination)
}

async function run(args){
  const [command,directory,destination]=args
  if(!directory||!((command==='validate'&&args.length===2)||(command==='export'&&args.length===3&&destination)))
    throw Error('Use validate DIRECTORY or export DIRECTORY NEW_DIRECTORY')
  const files=await readPackageFiles(directory)
  const recipe=await unpackRenderPackage(...files)
  let report
  if(process.env.WNE_PLAYER_WORKER){
    const {replayLocal}=await import('../reinflate.mjs')
    report=await replayLocal(recipe.coord,...files)
  }
  if(command==='export')await writeLegacy(recipe,destination)
  console.log(JSON.stringify({
    coord:recipe.coord,profile:recipe.renderBranches?.webgpu.profile??null,
    exported:command==='export',geometryChecked:!!report,
    ...(report&&{workerSha256:report.workerSha256,geometryCost:report.geometryCost,
      drawGroups:report.drawGroups,variants:Object.keys(report.variants??{})})
  }))
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  run(process.argv.slice(2)).catch(error=>{
    console.error(error.message)
    process.exitCode=1
  })
}
