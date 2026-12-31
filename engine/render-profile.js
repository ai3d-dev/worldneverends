// The player owns the executable implementation. Never resolve code from a recipe.
export const ravineProfile = 'ravine-v1'
const formsDigest = '726545c90e117c318c18b05cb4300dbf29faa8f9e4b9312115a772036c8e1baf'
const sceneDigest = '01bd35ebb2d493e6a0e2fe77f1951af78bfa2231544414889ce713015df09398'

export const renderBranchesSchema = {
  type:'object', additionalProperties:false, required:['version','webgpu'],
  description:'Optional renderer for the reviewed Ravine scene only. Remove this field before changing the scene or adding variants.',
  properties:{
    version:{const:1},
    webgpu:{
      type:'object', additionalProperties:false, required:['profile'],
      properties:{profile:{const:ravineProfile}}
    }
  }
}

// All scene data is pinned by default, including future recipe fields. Metadata,
// eye positions and framing can change without replacing the simulation.
const independent = new Set([
  'coord','title','description','credit','citation','creation','references',
  'rights','editPolicy','parent','spawn','views','mini','sources','renderBranches'
])
function ordered(_,value){
  if(!value || typeof value!=='object' || Array.isArray(value))return value
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]))
}
async function digest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('')
}

// Accept a validated transport recipe or its on-disk manifest. A legacy export
// identifies the same gorge for navigation without requesting GPU rendering.
export async function isRavineWorld(recipe){
  if(recipe?.seed!==371209 || recipe.hashes?.['forms.pipe']!==formsDigest ||
      Object.hasOwn(recipe,'variants'))return false
  const branch=recipe.renderBranches
  if(Object.hasOwn(recipe,'renderBranches') && (branch?.version!==1 ||
      branch.webgpu?.profile!==ravineProfile || Object.keys(branch).length!==2 ||
      Object.keys(branch.webgpu).length!==1))return false
  if(Object.hasOwn(recipe,'sources')){
    const source=recipe.sources?.['forms.pipe']
    if(typeof source!=='string' || Object.keys(recipe.sources).length!==1 ||
        await digest(source)!==formsDigest)return false
  }
  const scene=Object.fromEntries(Object.entries(recipe).filter(([key])=>!independent.has(key)))
  return await digest(JSON.stringify(scene,ordered))===sceneDigest
}
