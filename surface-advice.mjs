// Keep this advisory separate from acceptance and public recipe hashes.
export function surfaceAdvice({surfaces,variants}){
  const warnings=[]
  function check(set,label){
    const names=Object.entries(set??{}).filter(([,s])=>s.kind==='plain'&&s.bump>0).map(([name])=>name)
    if(!names.length)return
    const list=names.slice(0,5).join(', ')+(names.length>5?' and '+(names.length-5)+' more':'')
    warnings.push(label+' ('+list+'). Plain surfaces have no base bump map. Set bump to zero or choose a mapped finish. Layer relief is independent.')
  }
  check(surfaces,'Base recipe')
  for(const [id,variant] of Object.entries(variants??{}))check(variant.surfaces,'Variant '+id)
  return warnings
}
