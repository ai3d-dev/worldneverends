import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {runAstraGamesPublish,verifyPublishedAtlasPlayback} from './astra-games-publish.mjs'

const atlas='ai3d-dev/worldneverends',repo={id:1501158252,full_name:atlas,private:false}
const github='https://api.github.com/repos/'+atlas,raw='https://raw.githubusercontent.com/'+atlas
const player='https://worldneverends.com',coord='-3,1',url=`${player}/go/${coord}`
const botId=370614743,ownerId=909246
const bot={id:botId,type:'Bot'},owner={id:ownerId,type:'User'}
const sha=number=>number.toString(16).padStart(40,'0')
const rev=sha(2),head=sha(3),delivery=sha(4),oldDelivery=sha(5),digest='c'.repeat(64)
const marker='World-Never-Ends-Astra-Games: authorized-v1'
const upsert='World-Never-Ends-Astra-Games: submit-or-update-v2'
const sharePrompt='World-Never-Ends-Astra-Games: share-prompt-v3'
const upsertCommit=`Submit world at ${coord}\n\n${upsert}`
const sharingCommit=`Submit world at ${coord}\n\n${sharePrompt}`
const taggedCommit=`Submit world at ${coord}\n\n${marker}`
const refUrl=`${github}/git/ref/heads/delivery`
const worldApi=`${player}/api/worlds/${coord}?history=0`
const deliveryApi=`${player}/api/atlas-delivery`
const association=`${github}/commits/${rev}/pulls?per_page=100`

function fixture({first=true,actor=bot,commitMessage=taggedCommit,verified=true,remote=[],title='Atlas world',creation,
  description='Walk around',prHead=head,citation={ai:[{name:'OpenAI Codex',model:'gpt-6.3-astra'}]}}={}) {
  let time=0
  const edits=[],submissions=[],prompts=[],reports=[],scheduledWaits=[],calls=[],authorized=[]
  const manifest=JSON.stringify({coord,title,description,citation,creation})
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
    [association,()=>[pr]],
    [`${github}/pulls/9`,()=>pr],
    [`${github}/commits/${head}`,()=>({sha:head,author:actor,
      commit:{verification:{verified,reason:verified?'valid':'unsigned'},message:commitMessage}})],
    [`${raw}/${rev}/worlds/-3/1/world.json`,()=>manifest],
    [deliveryApi,()=>({mode:'r2',commit:delivery,generation:10})],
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
  const client={async submissions(){return remote},async submit(value,prompt){submissions.push(value);prompts.push(prompt)},
    async edit(id,options){edits.push({id,...options})}}
  return {submissions,prompts,edits,reports,scheduledWaits,calls,responses,site,ref,client,pr,authorized,request,now:()=>time,
    run:options=>runAstraGamesPublish({rev,botId,ownerId,client,request,quota:{reserve:async()=>true},report:message=>reports.push(message),
      onAuthorized:async ()=>{authorized.push(rev)},pause:async delay=>{scheduledWaits.push(delay);time+=delay},now:()=>time,...options})}
}

test('an authorized first release submits the stable Atlas player link and skips a repeated run',async()=>{
  const remote=[],f=fixture({remote})
  assert.deepEqual(await f.run(),{status:'success',message:'Astra Games: submitted for review'})
  assert.deepEqual(f.submissions,[url])
  assert.deepEqual(f.prompts,[undefined])
  remote.push({id:'1',url})
  await f.run()
  assert.deepEqual(f.submissions,[url])
  assert.deepEqual(f.edits,[])
})

test('the daily limit blocks only new submissions and is reserved once for a retry',async()=>{
  let reservations=0
  const blocked=fixture()
  const denied=await blocked.run({quota:{reserve:async()=>{reservations++;return false}}})
  assert.equal(denied.message,'Astra Games: daily submission limit reached')
  assert.equal(reservations,1)
  assert.deepEqual(blocked.submissions,[])

  const editing=fixture({first:false,remote:[{id:'2',url}]})
  await editing.run({quota:{reserve:async()=>{throw Error('Edits must not reserve a submission')}}})
  assert.equal(editing.edits.length,1)

  const retry=fixture()
  let sends=0
  await retry.run({quota:{reserve:async()=>{reservations++;return true}},
    client:{submissions:async()=>[],submit:async()=>{
      if(++sends===1)throw Object.assign(Error('rate limited'),{status:429,retryAfter:2})
      return {id:'3',review:'in_review'}
    }}})
  assert.equal(sends,2)
  assert.equal(reservations,2)
})

test('prompt sharing consent sends MCP setup followed by the exact public prompt and all selected turns',async()=>{
  const creation={source:'paraphrase',prompt:'Build a theatre with a vaulted roof.',
    conversation:[
      {role:'user',text:'Select a view from the balcony.'},
      {role:'assistant',text:'I saved the balcony and stage views.'},
      {role:'user',text:'Open at the balcony.'}
    ]}
  const expected=[
    'To build or remix with World Never Ends MCP, follow the setup at https://worldneverends.com/?studio=connect. '+
    'The MCP server URL is https://worldneverends.com/mcp.\n\n'+
    'Creator-approved creation prompt paraphrase\nBuild a theatre with a vaulted roof.\n\n'+
    'Selected creation conversation shared by the creator\n\n'+
    'Creator\nSelect a view from the balcony.\n\n'+
    'Assistant\nI saved the balcony and stage views.\n\n'+
    'Creator\nOpen at the balcony.'
  ]
  for(const authorization of [{commitMessage:sharingCommit,first:false},{actor:owner}]) {
    const f=fixture({creation,...authorization})
    assert.equal((await f.run()).status,'success')
    assert.deepEqual(f.prompts,expected)
  }
  for(const commitMessage of [taggedCommit,upsertCommit]) {
    const f=fixture({creation,commitMessage})
    assert.equal((await f.run()).status,'success')
    assert.deepEqual(f.prompts,[undefined])
  }
})

test('prompt sharing consent accepts a public prompt without conversation turns',async()=>{
  const f=fixture({commitMessage:sharingCommit,creation:{prompt:'Build a theatre.'}})
  assert.equal((await f.run()).status,'success')
  assert.equal(f.prompts[0],
    'To build or remix with World Never Ends MCP, follow the setup at https://worldneverends.com/?studio=connect. '+
    'The MCP server URL is https://worldneverends.com/mcp.\n\n'+
    'Creation prompt shared by the creator\nBuild a theatre.')
})

test('schemeless Atlas links already in review prevent a second write',async()=>{
  for(const link of ['worldneverends.com/go/-3,1','//www.worldneverends.com/go/-3%2C1?style=cinematic']) {
    const f=fixture({first:false,commitMessage:upsertCommit,remote:[{url:link,review:'in_review'}]})
    assert.deepEqual(await f.run(),{status:'success',message:'Astra Games: submitted for review'})
    assert.deepEqual(f.submissions,[])
    assert.deepEqual(f.edits,[])
  }
})

test('a promptless tool failure tells release operators how to provide a public prompt',async()=>{
  const f=fixture()
  f.client.submit=async ()=>{throw Object.assign(Error('Generic tool failure'),{code:'tool',uncertain:true})}
  await assert.rejects(f.run(),/If review requires a prompt, share it in Atlas and authorize sharing it with Astra Games/)
})

test('a latest authorized upsert recovers a missing first listing without upgrading legacy update consent',async()=>{
  const optedIn=fixture({first:false,commitMessage:upsertCommit})
  const ownerRelease=fixture({first:false,actor:owner})
  const updateOnly=fixture({first:false})
  for(const f of [optedIn,ownerRelease]) {
    assert.equal((await f.run()).status,'success')
    assert.deepEqual(f.submissions,[url])
    assert.deepEqual(f.authorized,[rev])
  }
  assert.deepEqual(await updateOnly.run(),{status:'skipped',message:'Astra Games: no matching listing'})
  assert.deepEqual(updateOnly.submissions,[])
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
    {commitMessage:'No consent'}, {verified:false},
    {actor:{id:42,type:'User'}}, {citation:{ai:[{name:'Other provider'}]}},
    {commitMessage:`${taggedCommit}\n\n${marker}`}
  ]) {
    const f=fixture({first:false,remote:[{id:'2',url}],...options})
    assert.deepEqual(await f.run(),{status:'skipped',message:'Astra Games: not authorized'})
    assert.deepEqual(f.edits,[])
    assert.deepEqual(f.authorized,[])
  }
})

test('retries signed consent when GitHub has not associated or finalized the exact pull request',async()=>{
  const f=fixture({commitMessage:upsertCommit})
  let queries=0
  f.responses.set(association,()=>++queries<2?[]:[f.pr])
  let pulls=0
  f.responses.set(`${github}/pulls/9`,()=>++pulls===1?{...f.pr,merged:false}:f.pr)
  assert.equal((await f.run()).status,'success')
  assert.deepEqual(f.scheduledWaits,[1000,3000])
  for(const overrides of [{prHead:sha(19)},{commitMessage:upsertCommit}]) {
    const unresolved=fixture(overrides)
    if(!overrides.prHead)unresolved.responses.set(association,()=>[])
    await assert.rejects(unresolved.run(),/has not confirmed the exact Astra Games publication authorization/)
    assert.deepEqual(unresolved.authorized,[])
  }
})

test('a merge message hint only replaces lookup discovery and still verifies the merged pull request',async()=>{
  const f=fixture({commitMessage:upsertCommit})
  f.responses.set(`${github}/git/commits/${rev}`,()=>({
    sha:rev,parents:[{sha:sha(1)},{sha:head}],message:'Publish checked Atlas submission #9'
  }))
  f.responses.delete(association)
  assert.equal((await f.run()).status,'success')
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
  assert.deepEqual(f.scheduledWaits,[1000,1000,2000])
  assert.deepEqual(f.submissions,[url])
})

test('waits through the R2 reconciliation interval before verifying the exact public world',async()=>{
  const f=fixture()
  f.responses.set(deliveryApi,()=>f.now()<300000?{mode:'r2',commit:oldDelivery,generation:9}:
    {mode:'r2',commit:delivery,generation:10})
  f.responses.set(worldApi,()=>{
    assert(f.now()>=300000)
    return {coord,rev,digest}
  })
  assert.equal((await f.run()).status,'success')
  assert(f.now()>=300000&&f.now()<=330000)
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

test('waits up to fifteen seconds for the initial raw delivery index, without accepting other refs',async()=>{
  const f=fixture(),indexUrl=`${raw}/${delivery}/published/index.json`,loaded=f.responses.get(indexUrl)
  f.responses.set(indexUrl,()=>f.now()<12000?new Response(null,{status:503}):loaded())
  await f.run({deliveryCommit:delivery})
  assert.equal(f.now(),15000)
  assert.deepEqual(f.submissions,[url])

  const unavailable=fixture()
  unavailable.responses.set(refUrl,()=>new Response(null,{status:502}))
  await assert.rejects(unavailable.run(),/Atlas delivery is not available yet/)
  assert.equal(unavailable.now(),15000)
  assert.deepEqual(unavailable.authorized,[])
})

test('retries transient verifier network errors and GitHub responses without relaxing integrity checks',async()=>{
  const f=fixture(),normalRef=f.responses.get(refUrl)
  let refs=0,statuses=0,plays=0
  f.responses.set(refUrl,()=>++refs===2?new Response(null,{status:429}):normalRef())
  f.responses.set(deliveryApi,()=>{
    if(++statuses===1)throw new DOMException('The operation timed out','TimeoutError')
    return {mode:'r2',commit:delivery,generation:10}
  })
  f.responses.set(worldApi,()=>{
    if(++plays===1)throw new TypeError('fetch failed')
    if(plays===2)return new Response(null,{status:504})
    return {coord,rev,digest}
  })
  assert.equal((await f.run()).status,'success')
  assert.deepEqual(f.scheduledWaits,[1000,2000,4000])

  const denied=fixture()
  denied.responses.set(refUrl,()=>new Response(null,{status:401}))
  await assert.rejects(denied.run(),/HTTP 401/)
  assert.deepEqual(denied.scheduledWaits,[])
  const invalid=fixture()
  invalid.responses.set(refUrl,()=>invalid.ref('not-a-sha'))
  await assert.rejects(invalid.run(),/Unable to verify the Atlas delivery ref/)
  assert.deepEqual(invalid.scheduledWaits,[])
  const corruptMirror=fixture()
  corruptMirror.responses.set(deliveryApi,()=>({mode:'r2',commit:'not-a-sha',generation:10}))
  await assert.rejects(corruptMirror.run(),/Invalid Atlas mirror status/)
  assert.deepEqual(corruptMirror.scheduledWaits,[])
})

test('verifies a live exact head for a read-only production check',async()=>{
  const f=fixture()
  assert.deepEqual(await verifyPublishedAtlasPlayback({rev,request:f.request}),{coord,rev})
  f.site.hidden=true
  await assert.rejects(verifyPublishedAtlasPlayback({rev,request:f.request}),/exact live and visible head/)
  assert.deepEqual(f.submissions,[])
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
  await assert.rejects(unavailable.run({liveWaitMs:2500}),/not yet playable/)
  assert.deepEqual(unavailable.scheduledWaits,[1000,1500])
  const provider=fixture()
  provider.client.submit=async ()=>{throw Error('Provider rejected submission')}
  await assert.rejects(provider.run(),/Provider rejected submission/)
})

test('respects a short explicit provider throttle and reconciles an uncertain submit without replay',async()=>{
  const limited=fixture()
  let attempts=0
  limited.client.submit=async ()=>{
    if(++attempts===1)throw Object.assign(Error('retry later'),{status:429,retryAfter:2})
    return {review:'in_review'}
  }
  assert.equal((await limited.run()).status,'success')
  assert.deepEqual(limited.scheduledWaits,[2000])
  assert.equal(attempts,2)

  const remote=[],uncertain=fixture({remote})
  const pageUrl='https://astra-games.ycombinator.com/g/example-1'
  uncertain.client.submit=async value=>{
    uncertain.submissions.push(value)
    remote.push({url,id:'2',pageUrl,review:'listed'})
    throw Object.assign(Error('response lost'),{uncertain:true})
  }
  assert.deepEqual(await uncertain.run(),{status:'success',message:'Astra Games: listed',pageUrl})
  assert.deepEqual(uncertain.submissions,[url])
})
