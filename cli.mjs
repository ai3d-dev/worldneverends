import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {local} from './recipe.mjs'
import {surfaceAdvice} from './surface-advice.mjs'

const [, ,command,coord]=process.argv
if(command==='pack-meshes'){
  if(!coord||process.argv.length!==4)throw Error('Use pack-meshes input.json')
  const {packMeshes}=await import('./tools/pack-meshes.mjs')
  const meshes=JSON.parse(await readFile(coord,'utf8'))
  console.log(JSON.stringify({packedMeshes:await packMeshes(meshes)}))
}else if(command==='pack-textures'){
  if(!coord||process.argv.length!==4)throw Error('Use pack-textures input.json')
  const {packTextures}=await import('./tools/pack-textures.mjs')
  const sets=JSON.parse(await readFile(coord,'utf8'))
  console.log(JSON.stringify({textureSets:await packTextures(sets)}))
}else if(command==='pack-gaussians'){
  const {packGaussianFile}=await import('./tools/pack-gaussians.mjs')
  const {gaussianSets,skin}=await packGaussianFile(process.argv.slice(3))
  console.log(JSON.stringify({gaussianSets}))
  console.error('Merge into the matching characters[].skins[] entry and keep its object index',JSON.stringify(skin))
}else if(command==='page-gaussians'||command==='pin-gaussians'){
  const {pageGaussians,pinGaussians}=await import('./tools/page-gaussians.mjs')
  const pack=command==='page-gaussians'?pageGaussians:pinGaussians
  console.log(JSON.stringify(pack(process.argv.slice(3))))
}else if(command==='mesh-only'){
  if(!coord||process.argv.length!==4)throw Error('Use mesh-only recipe.json')
  const {validate}=await import('./validate.mjs')
  const {reviewed}=await import('./engine/reviewed.js')
  const recipe=JSON.parse(await readFile(coord,'utf8'))
  if(!recipe?.sources)throw Error('Supply the full recipe with its Pipe sources.')
  // A mesh export never needs to unpack the capture.
  delete recipe.gaussianSets
  for(const actor of recipe.characters??[]){
    for(const skin of actor.skins??[])delete skin.gaussian
  }
  console.log(JSON.stringify(await validate(recipe,{reviewed})))
}else{
  if(!['preview','validate'].includes(command)) throw Error('Expected preview, validate, pack-meshes, pack-textures, pack-gaussians, page-gaussians, pin-gaussians or mesh-only')
  const recipe=coord ? await local(coord) : await local('1,-1',true)
  console.log('Valid',recipe.coord)
  for(const warning of surfaceAdvice(recipe))console.warn(warning)
  if(command==='preview')await preview(recipe)
}

async function preview(recipe){
  const html=await readFile(new URL('./preview.html',import.meta.url))
  const script=await readFile(new URL('./preview.js',import.meta.url))
  const server=createServer((req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+server.address().port) return res.writeHead(403).end()
    const asset=new Map([
      ['/',['text/html',html]],['/preview.js',['text/javascript',script]],
      ['/recipe',['application/json',JSON.stringify(recipe)]]
    ]).get(req.url)
    if(!asset||req.method!=='GET') return res.writeHead(404).end()
    res.writeHead(200,{
      'Content-Type':asset[0]+'; charset=utf-8',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff'
    }).end(asset[1])
  })
  server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
}
