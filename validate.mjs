import { validatePipe } from './engine/policy.js'
import { checkMesh } from './engine/mesh.js'
import { packedMeshEntries, packedMeshLimits } from './engine/packed-meshes.js'
import { textureSetLimits, validateTextureSets, verifyTextureSets } from './texture-sets.js'
import { gaussianEncodings, inlineGaussianEncodings, pagedGaussianEncodings,
  gaussianRepositoryPattern, gaussianSetLimits, verifyGaussianSets } from './gaussian-sets.js'
import { presets, palettes } from './engine/styles.js'
import { variation } from './engine/variants.js'
import { isRavineWorld, renderBranchesSchema } from './engine/render-profile.js'
import { checkInputReferenceDetails } from './src/reference-provenance.js'
import { compileScript } from './world-script.js'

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
const meshName = pattern('^(?!(?:__proto__|__defineGetter__|__defineSetter__|__lookupGetter__|__lookupSetter__|constructor|prototype|toString|valueOf|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$)[a-zA-Z_][a-zA-Z0-9_]{0,63}$')
const shape = [meshName,id,n,n,n,positive,positive,positive]
const surface = record({
  kind:{enum:['timber','bronze','limewash','masonry','shingles','fabric','glass','stone','brass','water','plain']},
  scale:num(.005,5000),roughness:num(0,1),metalness:num(0,1),bump:num(0,1)
})
surface.properties.uv = {type:'boolean'}
surface.properties.textureSet = id
surface.dependentSchemas = {
  textureSet:{properties:{kind:exact('plain'),bump:exact(0),uv:exact(true),layer:false}}
}
const unit = num(0,1)
surface.properties.physical = {
  ...record({
    clearcoat:unit, clearcoatRoughness:unit, ior:num(1,2.5),
    specularIntensity:unit, specularColor:color,
    sheen:unit, sheenColor:color, sheenRoughness:unit,
    transmission:unit, thickness:num(0,10),
    attenuationColor:color, attenuationDistance:num(.01,100)
  }), required:[], minProperties:1
}
surface.properties.layer = record({
  mask:{enum:['noise','veins','strata','speckle']}, color,
  scale:num(.005,5000), coverage:unit, softness:num(.001,1),
  roughness:unit, metalness:unit, relief:num(-1,1)
})
// Water has its own reflection pass that replaces the surface shader.
surface.if = {properties:{kind:exact('water')}}
surface.then = {properties:{layer:false,physical:false}}
const boundedInt = (min,max)=>({...num(min,max),type:'integer'})
const percent = (max=100)=>boundedInt(0,max)
const lighting = {
  ...record({
    preset:{enum:['world','day','golden','dusk','night','cloud']},
    // Avoid floating-point multipleOf errors for tenths such as 0.3.
    ev:{type:'number',enum:Array.from({length:61},(_,i)=>(i-30)/10)},
    azimuth:boundedInt(0,360), elevation:boundedInt(1,89),
    key:percent(220), fill:percent(220), shadow:percent(), softness:percent(250),
    tint:color, zenith:color, horizon:color, clouds:percent(), stars:percent(),
    haze:percent(), fog:percent(), fogAltitude:boundedInt(-1000,1000), fogHeight:boundedInt(1,120),
    bloom:percent(250), contact:percent(180), rays:percent()
  }), required:['preset']
}
const fixture = {position:tuple(n,n,n),target:tuple(n,n,n),color,intensity:num(0,10000)}
const fixtures = list(choice(
  record({type:exact('spot'),...fixture,distance:num(0,500),angle:num(1,89),penumbra:unit}),
  record({type:exact('area'),...fixture,width:num(.01,100),height:num(.01,100)})
),4)
// Gameplay is bounded recipe data. All effects and collision handling live in the player.
const pool = record({
  bounds:tuple(n,n,num(2,500),num(2,500),n,n),
  exits:list(tuple(n,n,n),12,1),
  boards:list(tuple(n,n,n,n,n,n,n,n),12)
})
const flightSpeed = num(.25,100)
const flight = record({
  speed:flightSpeed,
  zones:list(record({
    center:tuple(n,n,n),size:tuple(positive,positive,positive),
    speed:flightSpeed,transition:num(.5,1000)
  }),16)
})
const physics = {
  ...record({
    pools:list(pool,8),wet:list(tuple(n,n,num(.1,100),num(.1,100),n),32),
    sound:{enum:['hall','outdoors','quiet']},
    footing:{enum:['timber','tile','stone','metal']},
    flight
  }), required:['pools']
}
// Only the player implements actions. Recipes select bounded parameters and
// reference named variants, with null denoting the base on the first side.
const effectCoordinate=num(-10000,10000)
const behaviors=list(choice(
  {...record({
    type:exact('variantToggle'),variants:tuple(choice(exact(null),id),id),
    key:exact('N'),button:text(24)
  }),required:['type','variants']},
  record({
    type:exact('fireworks'),when:id,origin:tuple(effectCoordinate,effectCoordinate,effectCoordinate),
    interval:num(1,30),seed:boundedInt(0,4294967295)
  })
),2)
// The target of a placement action defaults to the object receiving the event.
// Keep non-placement actions closed to object IDs, and all actions closed to code.
const placement=boundedInt(0,23999)
const offset=num(-100,100)
const actions=list(choice(
  {...record({type:exact('move'),by:tuple(offset,offset,offset),object:placement}),required:['type','by']},
  {...record({type:exact('rotate'),degrees:num(-360,360),object:placement}),required:['type','degrees']},
  {...record({type:{enum:['show','hide','toggle','reset']},object:placement}),required:['type']},
  record({type:exact('score'),points:boundedInt(-1000,1000)}),
  record({type:exact('message'),text:text(160)})
),8,1)
const interactions=list({
  ...record({
    object:placement,trigger:{enum:['use','enter','leave']},label:text(32),radius:num(.25,50),
    once:{type:'boolean'},minScore:boundedInt(0,999999),actions
  }),
  required:['object','trigger','actions'],
  if:{properties:{trigger:{enum:['enter','leave']}}},then:{required:['radius']}
},64)
const targetName={type:'string',pattern:'^(?!(?:__proto__|__defineGetter__|__defineSetter__|__lookupGetter__|__lookupSetter__|constructor|prototype|toString|valueOf|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$)[A-Za-z_][A-Za-z0-9_]{0,47}$'}
export const script=record({
  version:exact(1),
  targets:{
    type:'object',propertyNames:targetName,maxProperties:128,
    additionalProperties:{...list(boundedInt(0,23999),256,1),uniqueItems:true},
    description:'Named groups of zero-based object indices. Use each placement once, at most 1024 in total.'
  },
  source:{type:'string',minLength:1,maxLength:16384,
    description:'Bounded world script. See creator_guide.script for the supported syntax and player events.'}
})
const fireworksOptions={
  ...record({interactive:{type:'boolean'},recording:{type:'boolean'},sound:{type:'boolean'}}),
  required:[],description:'Enable the Fireworks Director, timeline recording and sound controls. Each defaults to true. Audio starts muted.'
}
const moduleDefinition={
  ...record({
    version:exact(1),title:text(48),description:text(240),credit:text(240),
    controls:{type:'object',propertyNames:targetName,additionalProperties:text(32),minProperties:1,maxProperties:12,
      description:'Button labels by control name. Bind every button once using world.onAction.'},
    targets:script.properties.targets,source:script.properties.source
  }),
  required:['version','title','controls','source']
}
export const apps={
  type:'object',propertyNames:targetName,maxProperties:8,
  properties:{fireworks:fireworksOptions},additionalProperties:moduleDefinition,
  description:'Portable app modules by name. Use world.openApp("fireworks") for the built-in Fireworks Director or pass the name of a declared module.'
}
const joints = [
  'Hips','Spine','Spine1','Spine2','Neck','Head',
  ...['Left','Right'].flatMap(side=>
    ['Shoulder','Arm','ForeArm','Hand','UpLeg','Leg','Foot','ToeBase'].map(name=>side+name))
]
const objectIndex = {...integer,minimum:0}
const skin = {
  ...record({object:objectIndex,joints:{...list({enum:joints},joints.length,1),uniqueItems:true},gaussian:id}),
  required:['object']
}
const character = {
  ...record({
    id,rig:exact('humanoid-v1'),position:tuple(n,n,n),yaw:n,
    height:num(.35,5),build:num(.75,1.3),legs:num(.85,1.15),
    motion:{enum:['idle','walk','run','jump','sit','wave']},speed:num(0,3),phase:num(0,60),
    player:{type:'boolean'},body:{type:'boolean',description:'Defaults to false with skins and true otherwise.'},
    colors:{...record({skin:color,hair:color,top:color,pants:color,shoes:color,accent:color}),required:[]},
    hair:{enum:['crop','bob','bun','bald']},outfit:{enum:['jacket','tunic','tee']},
    accessories:{...list({enum:['glasses','cap','scarf','backpack']},4),uniqueItems:true},
    attachments:list(tuple(objectIndex,{enum:joints}),128),
    skins:list(skin,16,1)
  }),
  required:['id','rig','position'],
  if:{required:['body'],properties:{body:exact(false),skins:false}},
  then:{required:['attachments'],properties:{attachments:{minItems:1}}}
}
const characters = {
  ...list(character,24),
  contains:{required:['player'],properties:{player:exact(true)}},minContains:0,maxContains:1
}
const environment = record({
  sun:color,sky:color,haze:num(0,.2),ambient:num(0,10),exposure:num(.1,4)
})
const style = record({
  preset:{enum:Object.keys(presets)},version:exact(1),palette:{enum:Object.keys(palettes)}
})
style.properties.treatment = exact('playhouse')
style.properties.framing = tuple(num(30,100),num(-.5,.5))
style.properties.focus = tuple(num(.1,500),unit)
// JSON Schema consumers and the local semantic check share this restriction.
const treatmentPreset = exact('cinematic')
const cinematicOnly = {properties:{preset:treatmentPreset}}
style.dependentSchemas = {treatment:cinematicOnly,focus:cinematicOnly}
const files = (forms,scene) => ({
  ...record({'forms.pipe':forms,'scene.pipe':scene}), required:['forms.pipe']
})
const sha256 = pattern('^[a-f0-9]{64}$')
const aiCredit = {...record({
  name:text(120),model:text(120),role:text(200),totalTokens:boundedInt(1,Number.MAX_SAFE_INTEGER)
}),required:['name']}
const citation = {
  ...record({authors:list(text(120),16,1),ai:list(aiCredit,8,1),year:{...integer,minimum:1000,maximum:9999}}),
  required:[],anyOf:[{required:['authors']},{required:['ai']}]
}
const creation = {
  ...record({
    prompt:text(2000),
    conversation:list(record({role:{enum:['user','assistant']},text:text(600)}),12,1),
    source:{enum:['excerpt','paraphrase']}
  }),
  required:['prompt'],
  description:'Optional public prompt and selected creative turns. Include only text the creator has reviewed and chosen to share. Omit private details, credentials, links and session history.'
}
const referenceUrl = {...pattern('^https://'),maxLength:1024}
const referenceImage = {
  ...record({kind:exact('image'),mimeType:{enum:['image/png','image/jpeg']},
    width:boundedInt(1,99999),height:boundedInt(1,99999),digest:sha256}),
  required:['kind'],dependentRequired:{width:['height'],height:['width']}
}
const references = {
  ...list(choice(record({kind:{enum:['github','website']},url:referenceUrl}),referenceImage),32,1),
  uniqueItems:true
}
const packedMesh=record({
  encoding:exact('gzip-f32-v1'),vertices:boundedInt(3,packedMeshLimits.vertices),
  triangles:boundedInt(1,packedMeshLimits.triangles),channels:boundedInt(0,7),
  data:{...pattern('^[A-Za-z0-9+/]+={0,2}(?![\\s\\S])'),minLength:4,maxLength:packedMeshLimits.encodedBytes}
})
const textureSet=record({
  encoding:exact('gzip-u8-v1'),width:boundedInt(1,textureSetLimits.dimension),
  height:boundedInt(1,textureSetLimits.dimension),channels:boundedInt(1,15),
  data:{...pattern('^[A-Za-z0-9+/]+={0,2}(?![\\s\\S])'),minLength:4,maxLength:textureSetLimits.encodedBytes}
})
const inlineSet = record({
  encoding:{enum:inlineGaussianEncodings},
  count:boundedInt(1,gaussianSetLimits.count),
  data:{...pattern('^[A-Za-z0-9+/]+={0,2}(?![\\s\\S])'),minLength:4,maxLength:gaussianSetLimits.encodedBytes}
})
const pagedSet = record({
  encoding:{enum:pagedGaussianEncodings},count:boundedInt(1,gaussianSetLimits.pagedCount),
  repository:pattern(gaussianRepositoryPattern),revision:pattern('^[a-f0-9]{40}$'),overview:sha256,
  pages:list(record({
    sha256,count:boundedInt(1,gaussianSetLimits.pageSize),samples:boundedInt(1,gaussianSetLimits.pageSize),
    bounds:tuple(n,n,n,n,n,n)
  }),gaussianSetLimits.pages,1)
})
// Keep the encoding list discoverable at the original schema path.
const gaussianSets = {
  ...dict({...choice(inlineSet,pagedSet),properties:{encoding:{enum:gaussianEncodings}}},
    gaussianSetLimits.sets),minProperties:0
}
const fields = {
  version:exact(1), coord, title:text(120), description:text(2000), credit:text(300), citation, creation, references,
  rights:text(500), editPolicy:{enum:['owner','open']},
  parent:choice(exact(null),record({coord,rev:pattern('^[a-f0-9]{40}(?:[a-f0-9]{24})?$')})),
  seed:integer,engine:{enum:['wne-forms-v1','sculta@0.4.7']},units:exact('m'),
  sources:files({type:'string',maxLength:32768},{type:'string',maxLength:65536}),
  hashes:files(sha256,sha256),entry:exact('forms.pipe'),
  materials:dict(choice(color,tuple(color,num(0,100)),tuple(color,num(0,100),num(0,1))),150),
  slots:{...dict(list(id,16,1),16+packedMeshLimits.parts),propertyNames:meshName,minProperties:0},
  programs:{...dict({type:'string',maxLength:131072},16),propertyNames:meshName,minProperties:0},
  packedMeshes:{...dict(packedMesh,packedMeshLimits.parts),propertyNames:meshName,minProperties:0},
  textureSets:{...dict(textureSet,textureSetLimits.sets),minProperties:0},
  gaussianSets,
  surfaces:{...dict(surface,150),minProperties:0},environment,lighting,fixtures,physics,style,
  objects:list(choice(tuple(...shape),tuple(...shape,n,n,n)),24000,1),
  lights:list(tuple(n,n,n,color,num(0,1e5),num(0)),30),
  animation:list(tuple({...integer,minimum:0},{enum:['spin','bob']},n,n),24000),
  characters,behaviors,interactions,script,apps,
  navigation:{enum:['walk','fly']},spawn:pose,
  floors:list(choice(tuple(n,n,positive,positive,n),tuple(n,n,positive,positive,n,n)),24000),
  walls:list(choice(tuple(n,n,positive,positive,n,n),tuple(n,n,positive,positive,n,n,n)),24000),
  views:dict(pose,64),mini:tuple(n,n,n,positive,n,n)
}
const variant = record({label:text(60)})
for(const key of ['programs','slots','materials','surfaces','floors','walls','style','lighting','fixtures','physics']){
  variant.properties[key]=fields[key]
}
fields.variants = {...dict(variant,3),minProperties:0}
fields.renderBranches = renderBranchesSchema
export const schema = {$schema:'https://json-schema.org/draft/2020-12/schema',...record(fields)}
schema.required = schema.required.filter(k=>!['citation','creation','references','animation','characters','behaviors','interactions','script','apps','programs','packedMeshes','textureSets','gaussianSets','slots','surfaces','environment','lighting','fixtures','physics','style','variants','renderBranches'].includes(k))

// Evaluate only the keywords in the fixed schema above, never a contributor schema.
function issue(s,v,path){
  if(s.anyOf&&!s.type) return s.anyOf.some(o=>!issue(o,v,path)) ? null : path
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
    if(s.anyOf&&!s.anyOf.some(o=>o.required.every(key=>Object.hasOwn(v,key)))) return path
    for(const key of keys){
      if(s.propertyNames && issue(s.propertyNames,key,path)) return path+' key'
      const child=s.properties&&Object.hasOwn(s.properties,key)?s.properties[key]:s.additionalProperties
      if(!child) return path+' unknown field'
      const error=issue(child,v[key],path+'.'+key)
      if(error) return error
    }
  }else if(s.type==='boolean'){
    if(typeof v!=='boolean') return path
  }else if(s.type==='string'){
    if(typeof v!=='string'||!v.trim()||!v.isWellFormed()||v.length>s.maxLength||
       (s.pattern&&!new RegExp(s.pattern).test(v))) return path
  }else if(!Number.isFinite(v)||v<s.minimum||v>s.maximum||v<=s.exclusiveMinimum||
           (s.type==='integer'&&!Number.isSafeInteger(v))) return path
  return null
}

// Catch common accidental disclosures without echoing them in errors. These
// checks cannot replace creator review of the exact text before publication.
const privateDetails = [
  /:\/\/|\b(?:mailto|data|file|tel):|www\.|@\S|\b[\w-]+\.(?:[a-z]{2,}\/|(?:com|net|org|app|dev|io|ai|co|me|edu|gov|internal|local|test)\b)/i,
  /(?:^|[\s("'=])(?:[a-z]:[\\/]|\\\\|(?:~|\.{1,2})?\/\S)/i,
  /(?:\b|_)(?:password|passwd|secret|api[_ -]?key|token|authorization)["']?\s*[:=]|\bbearer\s+[\w.-]{8,}/i,
  /\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|ASIA|AIza)[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /[a-f0-9]{32,}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i,
  /(?:^|\s)(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}\b/
]
export function validateCreation(value){
  const error=issue(creation,value,'recipe.creation')
  if(error) throw Error('Invalid '+error)
  for(const text of [value.prompt,...(value.conversation??[]).map(turn=>turn.text)]){
    const plain=text.normalize('NFKC').replace(/\p{Cf}/gu,'')
    if(!plain.trim()||privateDetails.some(pattern=>pattern.test(plain)))
      throw Error('Invalid recipe.creation. Use public text without links, contact details, paths, credentials or private IDs.')
  }
  return value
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
// Exact trusted digest is mandatory. Lexical checks are defense in depth only.
async function validateScene(recipe,reviewed) {
  const scene=recipe.sources['scene.pipe'], expected=recipe.hashes['scene.pipe']
  if(scene===undefined&&expected===undefined) return
  if(!scene||!expected||encode(scene).length>65536||await hash(scene)!==expected)
    throw Error('Scene declaration, size or SHA-256 mismatch')
  if(!reviewed.has(expected)) throw Error('Scene requires independent review')
  const external=/\b(?:read|write|save|open|load|import|export|include|require|fetch|embed|file|texture|image|asset|decode)(?:_[a-z0-9_]+)?\s*\(/i
  if(external.test(scene)||/\b(?:include|import|require)\s|\b(?:base64|data\s*:)|\b[a-z][a-z0-9+.\-]*:|[\x00-\x08\x0b\x0c\x0e-\x1f]/i.test(scene))
    throw Error('External or embedded data is forbidden')
}
function validatePools({physics,floors,walls}){
  if(!physics?.pools.length)return
  const supported=(x,z,y)=>floors.some(([a,b,w,d,h,H=h])=>
    Math.abs(x-a)<=w/2&&Math.abs(z-b)<=d/2&&Math.abs(y-h-(H-h)*(.5+(z-b)/d))<=.04)
  const clear=(x,z,y)=>!walls.some(([a,b,w,d,l,h,r=0])=>{
    if(y+.1>=h||y+1.67<=l)return false
    const u=x-a,v=z-b
    if(Math.max(Math.abs(u),Math.abs(v))>(w+d)/2+.41)return false
    const c=Math.cos(r),s=Math.sin(r)
    return Math.abs(u*c-v*s)<w/2+.205&&Math.abs(u*s+v*c)<d/2+.205
  })
  for(const [i,{bounds,exits,boards}] of physics.pools.entries()){
    const [x,z,w,d,top,bottom]=bounds
    const fail=message=>{throw Error('recipe.physics.pools['+i+'] '+message)}
    if(top-bottom<.8||top-bottom>40)fail('depth must be 0.8 to 40 metres')
    for(const {bounds:[a,b,W,D]} of physics.pools.slice(0,i)){
      if(Math.abs(a-x)<(W+w)/2&&Math.abs(b-z)<(D+d)/2)fail('overlaps another pool')
    }
    const inset=(a,b)=>Math.min(w/2-Math.abs(a-x),d/2-Math.abs(b-z))
    const edge=(a,b,y)=>{
      const dx=Math.max(0,Math.abs(a-x)-w/2),dz=Math.max(0,Math.abs(b-z)-d/2)
      if(inset(a,b)>.001||Math.hypot(dx,dz)>1.5||y<top||y>top+1.5||
        !supported(a,b,y)||!clear(a,b,y))fail('needs a clear deck landing on a floor within 1.5 m of the rim')
    }
    for(const exit of exits)edge(...exit)
    for(const [a,b,y,c,e,h,u,v] of boards){
      edge(a,b,y)
      if(inset(u,v)<.25||h<y||h-y>20||Math.hypot(c-a,e-b)>10||
        Math.hypot(u-c,v-e)>10||Math.hypot(u-c,v-e)<.2)fail('needs a reachable board with its tip inside the pool')
    }
  }
}

// A placement can follow one joint, deform with a skeleton or animate in
// world space. Only the player can check the generated vertices and weights.
function validateCharacters({characters,objects,animation,programs={},slots,surfaces}){
  if(!characters?.length) return
  const ids=new Set(), attached=new Set(), animated=new Set(animation?.map(([i])=>i))
  let players=0,skinCount=0
  function claim(i,path){
    if(i>=objects.length) throw Error('Unknown object '+i+' in '+path)
    if(attached.has(i)) throw Error('Object '+i+' already attached in recipe.characters')
    if(animated.has(i)) throw Error('Remove animation for object '+i+' in '+path)
    attached.add(i)
    return objects[i]
  }
  for(const [index,c] of characters.entries()){
    const path='recipe.characters['+index+']'
    if(ids.has(c.id)) throw Error('Duplicate character id at '+path+'.id')
    ids.add(c.id)
    if(c.player&&++players>1) throw Error('Only one player allowed in recipe.characters')
    if(c.accessories&&new Set(c.accessories).size!==c.accessories.length)
      throw Error('Duplicate item in '+path+'.accessories')
    if(c.body===false&&!c.attachments?.length&&!c.skins)
      throw Error(path+' requires attachments or skins when body is false')
    for(const [i] of c.attachments??[]) claim(i,path+'.attachments')
    for(const [j,{object,joints}] of (c.skins??[]).entries()){
      const binding=path+'.skins['+j+']'
      if(++skinCount>24) throw Error('Use at most 24 skinned objects across recipe.characters')
      if(joints&&new Set(joints).size!==joints.length) throw Error('Duplicate joint in '+binding+'.joints')
      const [shape,material]=claim(object,binding)
      if(!Object.hasOwn(programs,shape)) throw Error(binding+' requires an indexed mesh program')
      if([material,...(slots?.[shape]??[])].some(name=>surfaces?.[name]?.kind==='water'))
        throw Error(binding+' cannot use a water material')
    }
  }
}
// All variants share the same placement indices.
function checkInteractionReferences({objects,interactions=[]}){
  const seen=new Set()
  for(const [i,{object,trigger,radius,actions}] of interactions.entries()){
    const path='recipe.interactions['+i+']'
    if(!Array.isArray(objects)||object>=objects.length)throw Error('Unknown object in '+path)
    if(trigger!=='use'&&radius===undefined)throw Error('Missing radius in '+path)
    const key=object+':'+trigger
    if(seen.has(key))throw Error('Duplicate object and trigger in '+path)
    seen.add(key)
    for(const [j,action] of actions.entries()){
      if(action.object!==undefined&&action.object>=objects.length)
        throw Error('Unknown object in '+path+'.actions['+j+']')
    }
  }
}

// Draft writes and the player compile the exact same source. Saving checks
// syntax and references without running a handler or recording visit state.
export function checkScript(recipe){
  if(!('script' in recipe))return
  if(!Object.hasOwn(recipe,'script'))throw Error('Invalid recipe.script')
  const error=issue(script,recipe.script,'recipe.script')
  if(error)throw Error('Invalid '+error)
  return compileBoundScript(recipe,recipe.script,'recipe.script')
}

function compileBoundScript(recipe,{targets={},source,controls},path,appNames=Object.keys(recipe.apps??{})){
  const seen=new Set()
  for(const [name,indices] of Object.entries(targets)){
    for(const index of indices){
      if(!Array.isArray(recipe.objects)||index>=recipe.objects.length)
        throw Error('Unknown object '+index+' in '+path+'.targets.'+name)
      if(seen.has(index))throw Error('Duplicate object '+index+' in '+path+'.targets.'+name)
      seen.add(index)
      if(seen.size>1024)throw Error('Use at most 1024 objects in '+path+'.targets')
    }
  }
  try{
    return compileScript(source,{targets:Object.keys(targets),views:Object.keys(recipe.views??{}),
      apps:appNames,controls:controls&&Object.keys(controls)})
  }catch(error){
    throw Error('Invalid '+path+'.source. '+error.message)
  }
}

export function checkApps(recipe){
  const programs=new Map()
  if(!('apps' in recipe))return programs
  if(!Object.hasOwn(recipe,'apps'))throw Error('Invalid recipe.apps')
  const error=issue(apps,recipe.apps,'recipe.apps')
  if(error)throw Error('Invalid '+error)
  for(const [id,definition] of Object.entries(recipe.apps)){
    if(id!=='fireworks')programs.set(id,compileBoundScript(recipe,definition,'recipe.apps.'+id))
  }
  return programs
}

// Preview a standalone module with this world's bindings. It does not
// consume a slot in the recipe unless the author saves it there.
export function checkApp(id,definition,recipe={}){
  if(typeof id!=='string')throw Error('Invalid recipe.apps key')
  const error=issue(apps,{[id]:definition},'recipe.apps')
  if(error)throw Error('Invalid '+error)
  const appNames=new Set(Object.keys(recipe.apps??{})).add(id)
  if(id!=='fireworks')return compileBoundScript(recipe,definition,'recipe.apps.'+id,appNames)
}

function validateBehaviors({behaviors=[],variants={}}){
  const types=new Set()
  for(const [i,action] of behaviors.entries()){
    const path='recipe.behaviors['+i+']'
    if(types.has(action.type))throw Error('Duplicate behavior type in '+path)
    types.add(action.type)
    const targets=action.type==='variantToggle'?action.variants:[action.when]
    if(targets.length===2&&targets[0]===targets[1])
      throw Error('Choose two different variants in '+path)
    for(const target of targets){
      if(target!==null&&!Object.hasOwn(variants,target))throw Error('Unknown variant in '+path)
    }
  }
}

async function validateVersion(recipe,reviewed){
  if(encode(JSON.stringify(recipe)).length>5242880) throw Error('Package exceeds 5 MiB')
  const error=issue(schema,recipe,'recipe')
  if(error) throw Error('Invalid '+error)
  if(recipe.creation) validateCreation(recipe.creation)
  if(recipe.references) checkInputReferenceDetails(recipe.references)
  if(recipe.style?.treatment && recipe.style.preset!==treatmentPreset.const)
    throw Error('Invalid recipe.style.treatment. Playhouse requires the cinematic preset.')
  if(recipe.style?.focus && recipe.style.preset!==treatmentPreset.const)
    throw Error('Invalid recipe.style.focus. Focus requires the cinematic preset.')
  coordinate(recipe.coord)
  if(recipe.parent) coordinate(recipe.parent.coord)
  const source=recipe.sources[recipe.entry]
  if(encode(source).length>32768||await hash(source)!==recipe.hashes[recipe.entry])
    throw Error('Source size or SHA-256 mismatch')
  await validateScene(recipe,reviewed)
  if(recipe.renderBranches && !await isRavineWorld(recipe))
    throw Error('Invalid recipe.renderBranches. Use the reviewed Ravine scene without variants or remove renderBranches.')
  const inputs=new Set(validatePipe(source))
  const names=new Set(inputs)
  const programs=Object.entries(recipe.programs??{})
  let bytes=0
  for(const [name,code] of programs){
    if(names.has(name)) throw Error('Mesh program shadows a Pipe shape')
    names.add(name)
    bytes+=encode(code).length
    if(bytes>131072) throw Error('Mesh programs exceed 128 KiB')
  }
  for(const [,code] of programs) {
    if(checkMesh(code).inputs.some(name=>!inputs.has(name))) throw Error('Unknown Pipe input')
  }
  for(const [name] of packedMeshEntries(recipe.packedMeshes)){
    if(names.has(name)) throw Error('Packed mesh shadows an existing shape')
    names.add(name)
  }
  for(const [name,slots] of Object.entries(recipe.slots??{})){
    if(!Object.hasOwn(recipe.programs??{},name)&&!Object.hasOwn(recipe.packedMeshes??{},name))
      throw Error('Material slots require a mesh program or a packed mesh')
    if(slots.some(id=>!Object.hasOwn(recipe.materials,id))) throw Error('Unknown material in slots')
  }
  let glass=0
  for(const [name,surface] of Object.entries(recipe.surfaces??{})){
    if(!Object.hasOwn(recipe.materials,name)) throw Error('Unknown material in surfaces')
    if(surface.kind==='water'&&(surface.physical||surface.layer))
      throw Error('Water uses a dedicated surface. Remove physical and layer from '+name)
    if(surface.physical?.transmission>0&&++glass>8)
      throw Error('Use at most eight transmissive surfaces')
  }
  for(const [i,{position,target}] of (recipe.fixtures??[]).entries()){
    if(Math.hypot(...position.map((x,j)=>x-target[j]))<.001)
      throw Error('Aim recipe.fixtures['+i+'] at least 1 mm away from its position')
  }
  recipe.objects.forEach(([shape,material],i)=>{
    if(!names.has(shape)||!Object.hasOwn(recipe.materials,material))
      throw Error('Unknown shape or material at objects['+i+']')
  })
  validateTextureSets(recipe)
  if(recipe.animation?.some(([i])=>i>=recipe.objects.length)) throw Error('Unknown animated object')
  validateCharacters(recipe)
  validatePools(recipe)
  if(recipe.walls.some(w=>w[4]>=w[5])) throw Error('Inverted wall')
}

export async function validate(recipe,{reviewed=new Set()}={}){
  await validateVersion(recipe,reviewed)
  // Check cross-references once, before variation removes the catalogue.
  validateBehaviors(recipe)
  checkInteractionReferences(recipe)
  checkScript(recipe)
  checkApps(recipe)
  for(const id of Object.keys(recipe.variants??{})){
    await validateVersion(variation(recipe,id),reviewed)
  }
  // A variant may change surface bindings but always uses the same bytes.
  await verifyGaussianSets(recipe)
  await verifyTextureSets(recipe.textureSets)
  return recipe
}
