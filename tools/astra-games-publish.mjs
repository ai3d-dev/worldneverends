import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {astraGamesClient} from './astra-games-client.mjs'
import {createAstraGamesQuota} from './astra-games-quota.mjs'

const atlas='ai3d-dev/worldneverends',repoId=1501158252
const github='https://api.github.com/repos/'+atlas
const raw='https://raw.githubusercontent.com/'+atlas+'/'
const player='https://worldneverends.com'
const deliveryRef='refs/heads/delivery'
const sha=/^[a-f0-9]{40}$/
const digest=/^[a-f0-9]{64}$/
const coordinate=/^(?:0|-?[1-9]\d*),(?:0|-?[1-9]\d*)$/
const mib=1024*1024
const validSha=value=>typeof value==='string'&&sha.test(value)
const validDigest=value=>typeof value==='string'&&digest.test(value)
const validCoord=value=>typeof value==='string'&&coordinate.test(value)&&value.split(',').every(part=>Number.isSafeInteger(Number(part)))
const positiveInteger=value=>Number.isSafeInteger(value)&&value>0
const canonicalRepo=repo=>repo?.id===repoId&&repo.full_name===atlas&&repo.private===false
const worldUrl=coord=>`${player}/go/${coord}`
const consentModes=new Map([
  ['World-Never-Ends-Astra-Games: authorized-v1','legacy'],
  ['World-Never-Ends-Astra-Games: submit-or-update-v2','upsert'],
  ['World-Never-Ends-Astra-Games: share-prompt-v3','submitOrUpdateWithPrompt']
])
const deliveryDelays=[0,1000,2500,4500,7000]
const pullDelays=[0,1000,3000,6000]
const retryableStatuses=[429,502,503,504]
const pendingStatuses=[404,...retryableStatuses]

function eligible(manifest) {
  const product=/^(?:OpenAI\s+)?(?:Astra|Codex|ChatGPT)$/i
  const model=/^(?:gpt[ -]+6\.3[ -]+astra|astra[ -]+6\.3)$/i
  const recognized=value=>typeof value==='string'&&(product.test(value.trim())||model.test(value.trim()))
  const credits=manifest.citation?.ai
  if(credits!==undefined)
    return Array.isArray(credits)&&credits.some(credit=>recognized(credit?.name)||recognized(credit?.model))
  return typeof manifest.credit==='string'&&manifest.credit.split(/[·•|]/).some(part=>
    recognized(part.trim().replace(/\s*\([^()]*\)$/,'')))
}

function atlasLink(link) {
  try {
    const value=typeof link==='string'?link.trim():''
    const address=/^(?:www\.)?worldneverends\.com\//i.test(value)?'https://'+value:
      value.startsWith('//')?'https:'+value:value
    const url=new URL(address)
    if(!['http:','https:'].includes(url.protocol)||url.port||url.username||url.password||
      !['worldneverends.com','www.worldneverends.com'].includes(url.hostname))return
    const coord=/^\/go\/([^/]+)\/?$/.exec(decodeURIComponent(url.pathname))?.[1]
    if(validCoord(coord))return {coord,followsLatest:!url.searchParams.has('rev')}
  } catch {}
}

function submissionPrompt(creation) {
  if(typeof creation?.prompt!=='string'||!creation.prompt.trim())return
  const {prompt,source,conversation=[]}=creation
  const heading=source==='paraphrase'?'Creator-approved creation prompt paraphrase':
    source==='excerpt'?'Creator-approved creation prompt excerpt':'Creation prompt shared by the creator'
  const sections=[
    `To build or remix with World Never Ends MCP, follow the setup at ${player}/?studio=connect. The MCP server URL is ${player}/mcp.`,
    `${heading}\n${prompt}`
  ]
  if(conversation.length) {
    const turns=conversation.map(({role,text})=>`${role==='user'?'Creator':'Assistant'}\n${text}`)
    sections.push(['Selected creation conversation shared by the creator',...turns].join('\n\n'))
  }
  return sections.join('\n\n')
}

async function responseBytes(response,limit) {
  assert(response.body&&Number(response.headers.get('content-length'))<=limit,'Oversized or missing Atlas release response')
  const reader=response.body.getReader(),chunks=[]
  let size=0
  for(;;) {
    const {done,value}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>limit) {
      await reader.cancel()
      throw Error('Oversized Atlas release response')
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks,size)
}

function networkPending(error) {
  if(error?.name==='TimeoutError'||error?.name==='AbortError')return true
  return error?.name==='TypeError'&&error.cause?.message!=='unexpected redirect'&&
    (error.message==='fetch failed'||error.message==='terminated')
}

async function download(request,url,{headers,limit=2*mib,method='GET',pendingStatuses=[],retryNetwork=false}={}) {
  try {
    const response=await request(url,{headers,method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)})
    if(pendingStatuses.includes(response.status))return null
    assert(response.ok,`HTTP ${response.status} from ${new URL(url).hostname} while checking an Atlas release`)
    return method==='HEAD'?true:await responseBytes(response,limit)
  } catch(error) {
    if(retryNetwork&&networkPending(error))return null
    throw error
  }
}

function api(request,token) {
  const headers={accept:'application/vnd.github+json','x-github-api-version':'2022-11-28',
    'user-agent':'WorldNeverEnds-AstraGames',...(token?{authorization:'Bearer '+token}:{})}
  return async (path,{allowMissing=false,readiness=false}={})=>{
    const bytes=await download(request,github+path,{headers,retryNetwork:readiness,
      pendingStatuses:[...(allowMissing?[404]:[]),...(readiness?retryableStatuses:[])]})
    if(bytes!==null)return JSON.parse(bytes)
  }
}

async function deliveryWorld(request,commit,rev,{allowMissing=false,readiness=false}={}) {
  const bytes=await download(request,`${raw}${commit}/published/index.json`,{
    limit:8*mib,retryNetwork:readiness,pendingStatuses:[...(allowMissing?[404]:[]),...(readiness?retryableStatuses:[])]
  })
  if(!bytes)return
  const index=JSON.parse(bytes)
  assert(index?.version===2&&positiveInteger(index.generation)&&Array.isArray(index.sites),'Invalid Atlas delivery index')
  const sites=index.sites.filter(site=>site?.head===rev&&site.hidden===false)
  assert(sites.length<=1,'The Atlas release has more than one visible address')
  if(!sites.length)return {generation:index.generation}
  const site=sites[0],record=site.records?.at(-1)
  assert(validCoord(site.coord)&&record?.rev===rev&&validDigest(record.digest)&&validDigest(record.blobs?.manifest),
    'The Atlas index does not contain verified files for this release')
  return {generation:index.generation,world:{coord:site.coord,record,first:site.records.length===1,generation:index.generation}}
}

async function currentDelivery(request,send,rev,options) {
  const ref=await send('/git/ref/heads/delivery',{readiness:options?.readiness})
  if(ref===undefined&&options?.readiness)return
  assert(ref?.ref===deliveryRef&&ref.object?.type==='commit'&&validSha(ref.object.sha),'Unable to verify the Atlas delivery ref')
  return deliveryWorld(request,ref.object.sha,rev,options)
}

async function initialWorld(request,send,rev,publishedCommit,{pause,now}) {
  let published
  const deadline=now()+15000
  const propagation={allowMissing:true,readiness:true}
  for(const delay of deliveryDelays) {
    if(delay) {
      const remaining=deadline-now()
      if(remaining<=0)break
      await pause(Math.min(delay,remaining))
    }
    const [expected,current]=await Promise.all([
      publishedCommit&&(published??deliveryWorld(request,publishedCommit,rev,propagation)),
      currentDelivery(request,send,rev,propagation)
    ])
    if(!current)continue
    if(!publishedCommit)return current.world
    if(!expected)continue
    published=expected
    if(current.generation<expected.generation)continue
    assert(expected.world,'The just-published delivery did not include this Atlas revision')
    if(current.world)assert(current.world.coord===expected.world.coord&&
      current.world.record.digest===expected.world.record.digest,'Atlas release identity changed')
    if(current.world)return {...current.world,generation:expected.generation}
    return
  }
  throw Error('The just-published Atlas delivery is not available yet. Rerun the publish job after it propagates.')
}

function canonicalPull(pr,head) {
  return positiveInteger(pr?.number)&&pr.base?.ref==='main'&&canonicalRepo(pr.base.repo)&&
    canonicalRepo(pr.head?.repo)&&pr.head.sha===head
}

function exactPull(pr,rev,head) {
  return canonicalPull(pr,head)&&pr.state==='closed'&&Number.isFinite(Date.parse(pr.merged_at))&&pr.merge_commit_sha===rev
}

function signedIntake(submission,head,botId) {
  if(submission?.sha!==head||submission.author?.id!==botId||submission.author.type!=='Bot'||
    submission.commit?.verification?.verified!==true||submission.commit.verification.reason!=='valid'||
    typeof submission.commit.message!=='string')return
  const lines=submission.commit.message.replace(/\r?\n$/,'').split(/\r?\n/)
  const mode=lines.length===3&&lines[0].startsWith('Submit world at ')&&
    validCoord(lines[0].slice('Submit world at '.length))&&lines[1]===''&&consentModes.get(lines[2])
  return {mode:mode||undefined}
}

function atlasPullActor(pr,botId,ownerId) {
  const branch=pr.head.ref
  if(typeof branch!=='string'||!branch)return
  if(pr.user?.id===ownerId&&pr.user.type==='User'&&!branch.startsWith('submissions/'))return 'owner'
  if(pr.user?.id===botId&&pr.user.type==='Bot'&&/^submissions\/[a-f0-9]{64}$/.test(branch))return 'intake'
}

const pullNumber=message=>{
  const subject=typeof message==='string'?message.split('\n',1)[0]:''
  const match=/^Publish checked Atlas submission #(\d+)$/.exec(subject)||/^Merge pull request #(\d+) from ai3d-dev\//.exec(subject)
  const number=Number(match?.[1])
  if(positiveInteger(number))return number
}

async function relatedPull(send,rev,head,hint,ownerId) {
  const exactDetail=pr=>pr?.merged===true&&exactPull(pr,rev,head)
  const owner=pr=>canonicalPull(pr,head)&&atlasPullActor(pr,undefined,ownerId)==='owner'
  const hinted=hint&&await send('/pulls/'+hint,{allowMissing:true})
  if(hinted?.number===hint&&exactDetail(hinted))return {pr:hinted}

  const pulls=await send(`/commits/${rev}/pulls?per_page=100`)
  assert(Array.isArray(pulls)&&pulls.length<100,'Unexpected Atlas pull-request results')
  const exact=pulls.filter(pr=>exactPull(pr,rev,head))
  assert(exact.length<=1,'The Atlas release has ambiguous pull-request provenance')
  const number=exact[0]?.number
  const detail=number&&(number===hint?hinted:await send('/pulls/'+number,{allowMissing:true}))
  if(detail?.number===number&&exactDetail(detail))return {pr:detail}
  return {knownOwner:owner(hinted)||owner(detail)||pulls.some(owner)}
}

async function authorizedRelease(send,rev,botId,ownerId,pause) {
  const merge=await send('/git/commits/'+rev)
  assert(merge?.sha===rev&&Array.isArray(merge.parents),'Invalid Atlas merge identity')
  const [base,head]=merge.parents.map(parent=>parent.sha)
  if(merge.parents.length!==2||!validSha(base)||!validSha(head)||base===head)return

  const hint=pullNumber(merge.message)
  let submission,intake,knownOwner=false,unresolvedIntake=false
  for(const delay of pullDelays) {
    if(delay)await pause(delay)
    submission??=await send('/commits/'+head,{allowMissing:true})
    intake=signedIntake(submission,head,botId)
    if(intake&&!intake.mode)return
    const result=await relatedPull(send,rev,head,hint,ownerId)
    const pr=result.pr
    if(pr) {
      const actor=atlasPullActor(pr,botId,ownerId)
      if(actor==='owner')return 'submitOrUpdateWithPrompt'
      if(actor==='intake') {
        if(submission)return intake?.mode
        unresolvedIntake=true
        continue
      }
      if(!intake?.mode)return
    }
    knownOwner||=result.knownOwner===true
  }
  assert(!intake?.mode&&!knownOwner&&!unresolvedIntake,'GitHub has not confirmed the exact Astra Games publication authorization for this Atlas revision.')
}

async function verifyLiveWorld(request,{coord,record:{rev,digest}}) {
  const readiness={pendingStatuses,retryNetwork:true}
  const [world,playable]=await Promise.all([
    download(request,`${player}/api/worlds/${coord}?history=0`,{limit:6*mib,...readiness}),
    download(request,worldUrl(coord),{method:'HEAD',...readiness})
  ])
  if(!world||!playable)return false
  const details=JSON.parse(world)
  return details?.coord===coord&&details.rev===rev&&details.digest===digest
}

export async function verifyPublishedAtlasPlayback({rev,request=fetch,githubToken}) {
  assert(validSha(rev),'Specify an exact released Atlas revision')
  const {world}=await currentDelivery(request,api(request,githubToken),rev)
  assert(world&&await verifyLiveWorld(request,world),'This Atlas revision is not the exact live and visible head.')
  return {coord:world.coord,rev}
}

async function waitForLiveWorld(request,send,world,{pause,now,deadline}) {
  const {record:{rev,digest},coord,generation}=world
  const readiness={allowMissing:true,readiness:true}
  function current(expected) {
    assert(expected.coord===coord&&expected.first===world.first&&expected.record.digest===digest,'Atlas release identity changed')
  }
  let interval=1000
  for(;;) {
    const latest=await currentDelivery(request,send,rev,readiness)
    if(latest) {
      if(!latest.world)return false
      current(latest.world)
      const bytes=await download(request,`${player}/api/atlas-delivery`,{limit:4096,pendingStatuses,retryNetwork:true})
      const playerDelivery=bytes&&JSON.parse(bytes)
      if(bytes)assert(playerDelivery&&typeof playerDelivery==='object'&&!Array.isArray(playerDelivery),'Invalid Atlas mirror status')
      if(playerDelivery?.mode==='r2'&&(playerDelivery.commit!==undefined||playerDelivery.generation!==undefined))
        assert(validSha(playerDelivery.commit)&&positiveInteger(playerDelivery.generation),'Invalid Atlas mirror status')
      const mirrored=playerDelivery?.mode!=='r2'||
        validSha(playerDelivery.commit)&&positiveInteger(playerDelivery.generation)&&playerDelivery.generation>=generation
      if(mirrored&&await verifyLiveWorld(request,world)) {
        const confirmed=await currentDelivery(request,send,rev,readiness)
        if(confirmed) {
          if(!confirmed.world)return false
          current(confirmed.world)
          return true
        }
      }
    }
    const remaining=deadline-now()
    assert(remaining>0,'This exact Atlas release is not yet playable. Retry Astra Games after verifying the public Atlas revision.')
    await pause(Math.min(interval,remaining))
    interval=Math.min(interval*2,15000)
  }
}

const listingText=(value,max)=>value.length<=max?value:value.slice(0,max-1).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+'…'

const astraPage=value=>typeof value==='string'&&/^https:\/\/astra-games\.ycombinator\.com\/g\/[a-z0-9][a-z0-9-]*\/?$/i.test(value)?value:undefined

export async function runAstraGamesPublish({rev,deliveryCommit,botId,ownerId,client,githubToken,quota,request=fetch,report=console.log,
  onAuthorized=()=>{},pause=wait,now=()=>performance.now(),liveWaitMs=330000}) {
  assert(validSha(rev),'Specify an exact released Atlas revision')
  assert(deliveryCommit===undefined||validSha(deliveryCommit),'Invalid just-published Atlas delivery commit')
  assert(positiveInteger(botId)&&positiveInteger(ownerId)&&botId!==ownerId,'Configure the Atlas intake bot and owner IDs')
  assert(Number.isFinite(liveWaitMs)&&liveWaitMs>=0,'Invalid Atlas live-delivery wait duration')
  const finish=(status,message,entry)=>{
    const pageUrl=astraPage(entry?.pageUrl)
    report(message)
    return {status,message,...(pageUrl?{pageUrl}:{})}
  }
  const skipped=message=>finish('skipped',message)
  const submitted=entry=>finish('success',entry?.review==='listed'?'Astra Games: listed':
    entry?.review==='not_listed'?'Astra Games: submission recorded':'Astra Games: submitted for review',entry)
  const superseded=()=>skipped('Astra Games: revision superseded')
  const send=api(request,githubToken)
  const world=await initialWorld(request,send,rev,deliveryCommit,{pause,now})
  if(!world)return superseded()
  const {coord,record,first}=world
  const consent=await authorizedRelease(send,rev,botId,ownerId,pause)
  if(!consent)return skipped('Astra Games: not authorized')
  const manifestBytes=await download(request,`${raw}${rev}/worlds/${coord.replace(',','/')}/world.json`,{limit:5*mib})
  assert.equal(createHash('sha256').update(manifestBytes).digest('hex'),record.blobs.manifest,'Atlas manifest digest changed')
  const manifest=JSON.parse(manifestBytes)
  if(manifest?.coord!==coord||!eligible(manifest))return skipped('Astra Games: not authorized')
  const prompt=consent==='submitOrUpdateWithPrompt'?submissionPrompt(manifest.creation):undefined
  await onAuthorized()
  const playback={pause,now,deadline:now()+liveWaitMs}
  if(!await waitForLiveWorld(request,send,world,playback))return superseded()

  const url=worldUrl(coord)
  const matching=async ()=>(await client.submissions()).filter(entry=>atlasLink(entry.url)?.coord===coord)
  const noMatch=()=>skipped('Astra Games: no matching listing')
  const canSubmit=first||consent!=='legacy'
  let reserved=false
  for(let attempt=0;attempt<2;attempt++) {
    const existing=await matching()
    const [listing]=existing
    if(existing.length>1||listing&&!atlasLink(listing.url).followsLatest)return noMatch()
    if(listing&&(first||listing.review==='in_review'&&!listing.id))return submitted(listing)
    if(listing&&!listing.id)return noMatch()
    if(!listing&&!canSubmit)return noMatch()

    if(!await waitForLiveWorld(request,send,world,playback))return superseded()

    try {
      if(!listing) {
        assert(quota?.reserve,'Astra Games submission quota is unavailable.')
        if(!reserved) {
          if(!await quota.reserve())return skipped('Astra Games: daily submission limit reached')
          reserved=true
        }
        return submitted(await client.submit(url,prompt))
      }
      assert(typeof manifest.title==='string'&&manifest.title.trim()&&typeof manifest.description==='string'&&manifest.description.trim(),
        'Missing Atlas listing title or description')
      const result=await client.edit(listing.id,{title:listingText(manifest.title,80),description:listingText(manifest.description,200)})
      return finish('success','Astra Games: listing updated',result?.pageUrl?result:listing)
    } catch(error) {
      if(error?.status===429&&attempt===0&&error.retryAfter>0&&error.retryAfter<=20) {
        await pause(error.retryAfter*1000)
        continue
      }
      if(!listing&&error?.uncertain===true) {
        const observed=await matching().catch(()=>[])
        const [entry]=observed
        if(observed.length===1&&(entry.id||entry.review==='in_review')&&atlasLink(entry.url).followsLatest)return submitted(entry)
      }
      if(!listing&&prompt===undefined&&error?.code==='tool')
        throw Error('Astra Games did not confirm this submission. If review requires a prompt, share it in Atlas and authorize sharing it with Astra Games.',{cause:error})
      throw error
    }
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const token=process.env.ASTRA_GAMES_TOKEN
  if(!token){
    console.error('Set ASTRA_GAMES_TOKEN in the protected Astra Games environment.')
    process.exitCode=1
  }else runAstraGamesPublish({rev:process.argv[2],deliveryCommit:process.env.ATLAS_DELIVERY_COMMIT||undefined,botId:Number(process.env.WNE_ATLAS_INTAKE_BOT_ID),
    ownerId:Number(process.env.WNE_ASTRA_GAMES_OWNER_ID),client:astraGamesClient(token),githubToken:process.env.GITHUB_TOKEN,
    quota:{reserve:()=>createAstraGamesQuota({token:process.env.GITHUB_TOKEN}).reserve()}}).catch(error=>{
    console.error(error.message)
    process.exitCode=1
  })
}
