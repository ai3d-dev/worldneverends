import { validatePipe } from './engine/policy.js'

const num = (minimum = -1e6, maximum = 1e6) => ({type:'number',minimum,maximum})
const n = num(), positive = {...num(),exclusiveMinimum:0}
const integer = {...num(Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),type:'integer'}
const text = maxLength => ({type:'string',minLength:1,maxLength,pattern:'^[^\\u0000-\\u001f\\u007f-\\u009f\\u202a-\\u202e\\u2066-\\u2069]+$'})
const pattern = pattern => ({type:'string',pattern})
const exact = value => ({const:value})
const tuple = (...prefixItems) => ({type:'array',prefixItems,minItems:prefixItems.length,maxItems:prefixItems.length})
const choice = (...anyOf) => ({anyOf})
const list = (items,maxItems,minItems=0) => ({type:'array',items,maxItems,minItems})
const record = properties => ({type:'object',properties,additionalProperties:false,required:Object.keys(properties)})
const id = pattern('^(?!(?:constructor|prototype|toString|valueOf|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$)[a-zA-Z][a-zA-Z0-9_-]{0,63}$')
const dict = (additionalProperties,maxProperties) => ({type:'object',propertyNames:id,additionalProperties,minProperties:1,maxProperties})
const color = pattern('^#[a-fA-F0-9]{6}$')
const coord = pattern('^(?:0|-?[1-9][0-9]{0,15}),(?:0|-?[1-9][0-9]{0,15})$')
const pose = tuple(n,n,n,n,n)
const shape = [id,id,n,n,n,positive,positive,positive]
const fields = {
  version:exact(1), coord, title:text(120), description:text(2000), credit:text(300),
  rights:text(500), editPolicy:{enum:['owner','open']},
  parent:choice(exact(null),record({coord,rev:pattern('^[a-f0-9]{40}(?:[a-f0-9]{24})?$')})),
  seed:integer,engine:exact('sculta@0.4.7'),units:exact('m'),
  sources:record({'forms.pipe':{type:'string',maxLength:32768}}),
  hashes:record({'forms.pipe':pattern('^[a-f0-9]{64}$')}),entry:exact('forms.pipe'),
  materials:dict(choice(color,tuple(color,num(0,100)),tuple(color,num(0,100),num(0,1))),150),
  objects:list(choice(tuple(...shape),tuple(...shape,n,n,n)),24000,1),
  lights:list(tuple(n,n,n,color,num(0,1e5),num(0)),30),
  animation:list(tuple({...integer,minimum:0},{enum:['spin','bob']},n,n),24000),
  navigation:{enum:['walk','fly']},spawn:pose,
  floors:list(choice(tuple(n,n,positive,positive,n),tuple(n,n,positive,positive,n,n)),24000),
  walls:list(choice(tuple(n,n,positive,positive,n,n),tuple(n,n,positive,positive,n,n,n)),24000),
  views:dict(pose,64),mini:tuple(n,n,n,positive,n,n)
}
export const schema = {$schema:'https://json-schema.org/draft/2020-12/schema',...record(fields)}
schema.required = schema.required.filter(k=>k!=='animation')

// Evaluate only the keywords in the fixed schema above, never a contributor schema.
function issue(s,v,path){
  if(s.anyOf) return s.anyOf.some(o=>!issue(o,v,path)) ? null : path
  if('const' in s) return s.const===v ? null : path
  if(s.enum) return s.enum.includes(v) ? null : path
  if(s.type==='array'){
    if(!Array.isArray(v)||v.length<s.minItems||v.length>s.maxItems) return path
    for(let i=0;i<v.length;i++){
      const error=issue(s.items??s.prefixItems[i],v[i],path+'['+i+']')
      if(error) return error
    }
  }else if(s.type==='object'){
    if(!v||Object.getPrototypeOf(v)!==Object.prototype) return path
    const keys=Object.keys(v)
    if(keys.length<s.minProperties||keys.length>s.maxProperties) return path
    for(const key of s.required??[]) if(!Object.hasOwn(v,key)) return path+'.'+key
    for(const key of keys){
      if(s.propertyNames && issue(s.propertyNames,key,path)) return path+' key'
      const child=s.properties&&Object.hasOwn(s.properties,key)?s.properties[key]:s.additionalProperties
      if(!child) return path+' unknown field'
      const error=issue(child,v[key],path+'.'+key)
      if(error) return error
    }
  }else if(s.type==='string'){
    if(typeof v!=='string'||!v.trim()||!v.isWellFormed()||v.length>s.maxLength||
       (s.pattern&&!new RegExp(s.pattern).test(v))) return path
  }else if(!Number.isFinite(v)||v<s.minimum||v>s.maximum||v<=s.exclusiveMinimum||
           (s.type==='integer'&&!Number.isSafeInteger(v))) return path
  return null
}

export function coordinate(value){
  if(issue(coord,value,'coord')||!value.split(',').every(i=>Number.isSafeInteger(Number(i))))
    throw Error('Invalid coordinate')
  return value
}
const encode = s => new TextEncoder().encode(s)
export async function hash(source){
  const bytes=await crypto.subtle.digest('SHA-256',encode(source))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function validate(recipe){
  if(encode(JSON.stringify(recipe)).length>5242880) throw Error('Package exceeds 5 MiB')
  const error=issue(schema,recipe,'recipe')
  if(error) throw Error('Invalid '+error)
  coordinate(recipe.coord)
  if(recipe.parent) coordinate(recipe.parent.coord)
  const source=recipe.sources[recipe.entry]
  if(encode(source).length>32768||await hash(source)!==recipe.hashes[recipe.entry])
    throw Error('Source size or SHA-256 mismatch')
  const names=new Set(validatePipe(source))
  recipe.objects.forEach(([shape,material],i)=>{
    if(!names.has(shape)||!Object.hasOwn(recipe.materials,material))
      throw Error('Unknown shape or material at objects['+i+']')
  })
  if(recipe.animation?.some(([i])=>i>=recipe.objects.length)) throw Error('Unknown animated object')
  if(recipe.walls.some(w=>w[4]>=w[5])) throw Error('Inverted wall')
  return recipe
}
