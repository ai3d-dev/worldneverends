import {worldSourceUrl} from './world-source.js'

function referenceKey(reference) {
  const {kind,url,mimeType,width,height,digest}=reference
  return JSON.stringify(kind==='image'?[kind,mimeType,width,height,digest]:[kind,url])
}

export function mergeInputReferences(...lists) {
  const references=new Map()
  for(const list of lists) {
    for(const reference of list??[]) {
      const key=referenceKey(reference)
      if(!references.has(key))references.set(key,reference)
    }
  }
  if(references.size)return [...references.values()]
}

export function checkInputReferenceDetails(references) {
  if(mergeInputReferences(references).length!==references.length)
    throw Error('Invalid recipe.references. Record each input once.')
  for(const reference of references) {
    const {kind,url,width,height}=reference
    if(kind==='image') {
      if((width===undefined)!==(height===undefined))
        throw Error('Invalid recipe.references. Give both image dimensions or omit them.')
      continue
    }
    let source
    try {source=worldSourceUrl(url)} catch {}
    if(source?.kind!==kind||source.url!==url||kind==='github'&&!/\/tree\/[a-f0-9]{40}$/.test(url))
      throw Error('Invalid recipe.references. Use normalized public HTTPS links and pin GitHub references to an exact commit.')
  }
}
