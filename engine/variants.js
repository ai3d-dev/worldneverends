// Select one reviewed alternative from the same recipe. Never merge a
// second patch or copy contributor-supplied fields into the root wholesale.
export function variation(recipe,id){
  if(!id || typeof id!=='string' || !Object.hasOwn(recipe.variants??{},id))return recipe
  const {variants,...result}=recipe
  const patch=variants[id]
  for(const field of ['programs','slots','materials','surfaces']){
    if(!Object.hasOwn(patch,field))continue
    for(const key of Object.keys(patch[field])){
      if(!Object.hasOwn(recipe[field]??{},key))
        throw Error('Unknown override in recipe.variants.'+id+'.'+field+'.'+key)
    }
    result[field]={...recipe[field],...patch[field]}
  }
  for(const field of ['floors','walls','style','lighting','fixtures','physics']){
    if(Object.hasOwn(patch,field))result[field]=patch[field]
  }
  return result
}
