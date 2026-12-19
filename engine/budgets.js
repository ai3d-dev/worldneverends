// Apply the player's limits to reconstructed data, independently for each
// version. A mesh used many times costs one build but many placements.
function limit(value,max,label){
  if(value>max)throw Error(label+' exceeds '+max)
}

export function checkForms(forms){
  let bytes=0
  for(const form of forms)for(const value of Object.values(form))bytes+=value.byteLength??0
  limit(bytes,16*1024*1024,'Form buffer bytes')
  limit(forms.reduce((n,p)=>n+p.index.length/3,0),200000,'Pipe triangles')
}

export function programBudget(){
  let fuel=0,vertices=0,triangles=0,edges=0,bytes=0
  return mesh=>{
    fuel+=mesh.fuel
    vertices+=mesh.position.length/3
    triangles+=mesh.index.length/3
    edges+=(mesh.edges?.length??0)/2
    for(const channel of Object.values(mesh))bytes+=channel.byteLength??0
    for(const {array} of Object.values(mesh.attributes??{}))bytes+=array.byteLength
    limit(fuel,12000000,'Combined mesh work')
    limit(vertices,250000,'Combined mesh vertices')
    limit(triangles,320000,'Combined mesh triangles')
    limit(edges,120000,'Combined mesh edges')
    limit(bytes,24*1024*1024,'Combined mesh bytes')
  }
}

// Measured cost of the built-in humanoid-v1 body. Geometry batches are
// shared across actors. Skins instead count once per bound placement.
const bodyTriangles={
  bald:[8720,9600], bob:[9712,10016], crop:[10736,10752], bun:[11024,11328]
}
const outfitDelta={jacket:[0,48],tunic:[-128,208],tee:[-496,-160]}
function castBudget(characters=[]){
  const skins=new Set(),extras=new Set()
  let cost=0
  for(const {body,skins:bindings,hair='crop',outfit='jacket',accessories=[]} of characters){
    for(const {object} of bindings??[])skins.add(object)
    if(body===false||(bindings&&body!==true))continue
    cost+=bodyTriangles[hair][accessories.includes('cap')?1:0]
    cost+=outfitDelta[outfit][accessories.includes('scarf')?1:0]
    if(accessories.includes('glasses')){cost+=1008;extras.add('glasses')}
    if(accessories.includes('backpack')){cost+=1120;extras.add('backpack')}
  }
  return {skins,cost,groups:cost?10+extras.size:0}
}

// Colours share an instance batch. Emission, opacity and the effective
// surface split batches independently of the shape/material group limit.
function lineBatch(recipe,name,material){
  const value=recipe.materials[material]
  const [,emission=0,opacity=1]=Array.isArray(value)?value:[]
  const preset=recipe.style?.preset
  let surface=recipe.surfaces?.[material]
  if(preset==='minimal'||preset==='storybook'||(preset==='retro-90s'&&surface?.kind!=='water'))
    surface=undefined
  return JSON.stringify([name,emission,opacity,surface])
}

export function placementBudget(recipe,parts){
  const cast=castBudget(recipe.characters)
  const groups=new Set(),lines=new Map()
  let instanceTriangles=0,geometryCost=cast.cost,skinVertices=0
  for(const [i,[name,material]] of recipe.objects.entries()){
    const part=parts.get(name),skinned=cast.skins.has(i)
    const triangles=part.index.length/3,vertices=part.position.length/3
    if(skinned){
      if(!triangles)throw Error('A character skin needs indexed triangles')
      skinVertices+=vertices
      limit(skinVertices,65536,'Character skin vertices')
    }
    groups.add(skinned?i:name+'|'+material)
    instanceTriangles+=triangles
    geometryCost+=triangles+(part.edges?.length??0)/2+(triangles?0:vertices)
    if(!skinned&&(part.edges||!triangles)){
      const batch=lineBatch(recipe,name,material)
      const count=(lines.get(batch)??0)+1
      limit(count,192,'Line or point batch')
      lines.set(batch,count)
    }
  }
  const drawGroups=groups.size+cast.groups
  limit(geometryCost,1400000,'Placement geometry')
  limit(drawGroups,320,'Drawing groups')
  return {instanceTriangles,geometryCost,drawGroups}
}
