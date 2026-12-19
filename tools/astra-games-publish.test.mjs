import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {runAstraGamesPublish} from './astra-games-publish.mjs'

const atlas='ai3d-dev/worldneverends',repo={id:1501158252,full_name:atlas,private:false}
const github='https://api.github.com/repos/'+atlas,raw='https://raw.githubusercontent.com/'+atlas
const player='https://worldneverends.com',coord='-3,1',url=`${player}/go/${coord}`
const botId=370614743,ownerId=909246
const bot={id:botId,type:'Bot'},owner={id:ownerId,type:'User'}
const sha=number=>number.toString(16).padStart(40,'0')
const rev=sha(2),head=sha(3),delivery=sha(4),oldDelivery=sha(5),digest='c'.repeat(64)
const marker='World-Never-Ends-Astra-Games: authorized-v1'
const taggedCommit=`Submit world at ${coord}\n\n${marker}`
const refUrl=`${github}/git/ref/heads/delivery`
const worldApi=`${player}/api/worlds/${coord}?history=0`

function fixture({first=true,actor=bot,commitMessage=taggedCommit,verified=true,remote=[],title='Atlas world',
  description='Walk around',prHead=head,citation={ai:[{name:'OpenAI Codex',model:'gpt-6.3-astra'}]}}={}) {
  const edits=[],submissions=[],reports=[],scheduledWaits=[],calls=[]
  const manifest=JSON.stringify({coord,title,description,citation})
  const manifestDigest=createHash('sha256').update(manifest).digest('hex')
  const record={rev,digest,blobs:{manifest:manifestDigest}}
  const site={coord,hidden:false,head:rev,records:first?[record]:[{rev:sha(1)},record]}
  const pr={number:9,state:'closed',merged:true,merged_at:'2026-12-19T00:00:00Z',merge_commit_sha:rev,user:actor,
    head:{ref:actor===bot?'submissions/'+digest:'worlds/example',repo,sha:prHead},base:{ref:'main',repo}}
  const index=(generation,sites)=>({version:2,generation,accepted:rev,sites})
  const ref=sha=>({ref:'refs/heads/delivery',object:{sha,type:'commit'}})
  const responses=new Map([
    [`${raw}/${delivery}/published/index.json`,()=>index(10,[site])],
    [`${raw}/${oldDelivery}/published/index.json`,()=>index(9,[])],
    [refUrl,()=>ref(delivery)],
    [`${github}/git/commits/${rev}`,()=>({sha:rev,parents:[{sha:sha(1)},{sha:head}]})],
    [`${github}/commits/${rev}/pulls?per_page=100`,()=>[pr]],
    [`${github}/pulls/9`,()=>pr],
    [`${github}/commits/${head}`,()=>({sha:head,author:bot,
      commit:{verification:{verified,reason:verified?'valid':'unsigned'},message:commitMessage}})],
    [`${raw}/${rev}/worlds/-3/1/world.json`,()=>manifest],
    [worldApi,()=>({coord,rev,digest})],
    [url,({method})=>{assert.equal(method,'HEAD');return new Response(null)}]
  ])
  const request=async (address,options)=>{
    assert.equal(options.redirect,'error')
    assert(!options.headers?.authorization)
    calls.push(address)
    const respond=responses.get(address)
    assert(respond,`Unexpected request to ${address}`)
    const payload=respond(options)
    return payload instanceof Response?payload:new Response(typeof payload==='string'?payload:JSON.stringify(payload))
  }
  const client={async submissions(){return remote},async submit(value){submissions.push(value)},
    async edit(id,options){edits.push({id,...options})}}
  return {submissions,edits,reports,scheduledWaits,calls,responses,site,ref,client,
    run:options=>runAstraGamesPublish({rev,botId,ownerId,client,request,report:message=>reports.push(message),
      pause:async delay=>{scheduledWaits.push(delay)},...options})}
}

test('an authorized first release submits the stable Atlas player link and skips a repeated run',async()=>{
  const remote=[],f=fixture({remote})
  await f.run()
  assert.deepEqual(f.submissions,[url])
  remote.push({id:'1',url})
  await f.run()
  assert.deepEqual(f.submissions,[url])
  assert.deepEqual(f.edits,[])
})

test('a prior pinned or encoded Atlas submission prevents a duplicate',async()=>{
  const f=fixture({remote:[{id:'1',url:`https://www.worldneverends.com/go/-3%2C1?rev=${sha(1)}`}]})
  await f.run()
  assert.deepEqual(f.submissions,[])
  assert.deepEqual(f.edits,[])
})

test('an authorized revision edits only the existing stable listing with refreshed public metadata',async()=>{
  const long='x'.repeat(220),f=fixture({first:false,actor:owner,remote:[{id:'2',url}],description:long})
  await f.run()
  assert.deepEqual(f.submissions,[])
  assert.deepEqual(f.edits,[{id:'2',title:'Atlas world',description:'x'.repeat(199)+'…'}])
  for(const remote of [[],[{id:'2',url:`${url}?rev=${sha(1)}`}],[{id:'2',url},{id:'3',url}]]) {
    const noMatchingListing=fixture({first:false,remote})
    await noMatchingListing.run()
    assert.deepEqual(noMatchingListing.submissions,[])
    assert.deepEqual(noMatchingListing.edits,[])
  }
})

test('requires exact provenance and eligible AI attribution on every published revision',async()=>{
  for(const options of [
    {commitMessage:'No consent'}, {verified:false}, {prHead:sha(19)},
    {actor:{id:42,type:'User'}}, {citation:{ai:[{name:'Other provider'}]}},
    {commitMessage:`${taggedCommit}\n\n${marker}`}
  ]) {
    const f=fixture({first:false,remote:[{id:'2',url}],...options})
    await f.run()
    assert.deepEqual(f.edits,[])
  }
})

test('waits within the release run for a just-published delivery commit and exact live playback',async()=>{
  const f=fixture()
  let refs=0,plays=0
  f.responses.set(refUrl,()=>f.ref(++refs===1?oldDelivery:delivery))
  f.responses.set(worldApi,()=>{
    plays++
    if(plays===1)return new Response(null,{status:503})
    return {coord,rev:plays===2?sha(1):rev,digest}
  })
  await f.run({deliveryCommit:delivery})
  assert.deepEqual(f.scheduledWaits,[1000,1000,2500])
  assert.deepEqual(f.submissions,[url])
})

test('retries when the new delivery SHA is advertised before its index is served',async()=>{
  const f=fixture(),indexUrl=`${raw}/${delivery}/published/index.json`,loaded=f.responses.get(indexUrl)
  let reads=0
  f.responses.set(indexUrl,()=>++reads<=2?new Response(null,{status:404}):loaded())
  await f.run({deliveryCommit:delivery})
  assert.deepEqual(f.scheduledWaits,[1000])
  assert.deepEqual(f.submissions,[url])
})

test('will not edit a stale or hidden release, even if it changed after review lookup',async()=>{
  const f=fixture({first:false,remote:[{id:'2',url}]})
  f.responses.set(worldApi,()=>{f.site.hidden=true;return {coord,rev,digest}})
  await f.run()
  assert.deepEqual(f.edits,[])
})

test('fails visibly on release integrity, playback or provider errors',async()=>{
  const incorrect=fixture()
  incorrect.responses.set(`${raw}/${rev}/worlds/-3/1/world.json`,()=>'{}')
  await assert.rejects(incorrect.run(),/Atlas manifest digest changed/)
  const unavailable=fixture()
  unavailable.responses.set(worldApi,()=>new Response(null,{status:404}))
  await assert.rejects(unavailable.run(),/not yet playable/)
  assert.deepEqual(unavailable.scheduledWaits,[1000,2500])
  const provider=fixture()
  provider.client.submit=async ()=>{throw Error('Provider rejected submission')}
  await assert.rejects(provider.run(),/Provider rejected submission/)
})
