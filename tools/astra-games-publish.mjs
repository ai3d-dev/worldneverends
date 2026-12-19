import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {astraGamesClient} from './astra-games-client.mjs'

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
const consentMarker='World-Never-Ends-Astra-Games: authorized-v1'
const verificationDelays=[0,1000,2500]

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
    const url=new URL(link)
    if(!['http:','https:'].includes(url.protocol)||url.port||url.username||url.password||
      !['worldneverends.com','www.worldneverends.com'].includes(url.hostname))return
    const coord=/^\/go\/([^/]+)\/?$/.exec(decodeURIComponent(url.pathname))?.[1]
    if(validCoord(coord))return {coord,followsLatest:!url.searchParams.has('rev')}
  } catch {}
}

async function download(request,url,{headers,limit=2*mib,method='GET',pendingStatuses=[]}={}) {
  const response=await request(url,{headers,method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)})
  if(pendingStatuses.includes(response.status))return null
  assert(response.ok,`HTTP ${response.status} from ${new URL(url).hostname} while checking an Atlas release`)
  if(method==='HEAD')return true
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

function api(request,token) {
  const headers={accept:'application/vnd.github+json','x-github-api-version':'2022-11-28',
    'user-agent':'WorldNeverEnds-AstraGames',...(token?{authorization:'Bearer '+token}:{})}
  return async path=>JSON.parse(await download(request,github+path,{headers}))
}

async function deliveryWorld(request,commit,rev,{allowMissing=false}={}) {
  const bytes=await download(request,`${raw}${commit}/published/index.json`,{
    limit:8*mib,pendingStatuses:allowMissing?[404]:[]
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
  return {generation:index.generation,world:{coord:site.coord,record,first:site.records.length===1}}
}

async function currentDelivery(request,send,rev,options) {
  const ref=await send('/git/ref/heads/delivery')
  assert(ref?.ref===deliveryRef&&ref.object?.type==='commit'&&validSha(ref.object.sha),'Unable to verify the Atlas delivery ref')
  return deliveryWorld(request,ref.object.sha,rev,options)
}

async function initialWorld(request,send,rev,publishedCommit,pause) {
  if(!publishedCommit)return (await currentDelivery(request,send,rev)).world
  let published
  for(const delay of verificationDelays) {
    if(delay)await pause(delay)
    const propagation={allowMissing:true}
    const [expected,current]=await Promise.all([
      published??deliveryWorld(request,publishedCommit,rev,propagation),currentDelivery(request,send,rev,propagation)
    ])
    if(!expected||!current)continue
    published=expected
    if(current.generation<expected.generation)continue
    assert(expected.world,'The just-published delivery did not include this Atlas revision')
    if(current.world)assert(current.world.coord===expected.world.coord&&
      current.world.record.digest===expected.world.record.digest,'Atlas release identity changed')
    return current.world
  }
  throw Error('The just-published Atlas delivery is not available yet. Rerun the publish job after it propagates.')
}

function exactPull(pr,rev,head) {
  return positiveInteger(pr?.number)&&pr.state==='closed'&&Number.isFinite(Date.parse(pr.merged_at))&&
    pr.merge_commit_sha===rev&&pr.base?.ref==='main'&&canonicalRepo(pr.base.repo)&&
    canonicalRepo(pr.head?.repo)&&pr.head.sha===head
}

async function authorizedRelease(send,rev,botId,ownerId) {
  const merge=await send('/git/commits/'+rev)
  assert(merge?.sha===rev&&Array.isArray(merge.parents),'Invalid Atlas merge identity')
  const [base,head]=merge.parents.map(parent=>parent.sha)
  if(merge.parents.length!==2||!validSha(base)||!validSha(head)||base===head)return false

  const pulls=await send(`/commits/${rev}/pulls?per_page=100`)
  assert(Array.isArray(pulls)&&pulls.length<100,'Unexpected Atlas pull-request results')
  const exact=pulls.filter(pr=>exactPull(pr,rev,head))
  if(exact.length!==1)return false
  const number=exact[0].number
  const pr=await send('/pulls/'+number)
  if(pr?.number!==number||pr.merged!==true||!exactPull(pr,rev,head))return false

  const intake=/^submissions\/[a-f0-9]{64}$/.test(pr.head.ref)
  if(pr.user?.id===ownerId&&pr.user.type==='User')
    return typeof pr.head.ref==='string'&&pr.head.ref.length>0&&!pr.head.ref.startsWith('submissions/')
  if(pr.user?.id!==botId||pr.user.type!=='Bot'||!intake)return false

  const submission=await send('/commits/'+head)
  if(submission?.sha!==head||submission.author?.id!==botId||submission.author.type!=='Bot'||
    submission.commit?.verification?.verified!==true||submission.commit.verification.reason!=='valid'||
    typeof submission.commit.message!=='string')return false
  const lines=submission.commit.message.replace(/\r?\n$/,'').split(/\r?\n/)
  return lines.length===3&&lines[0].startsWith('Submit world at ')&&
    validCoord(lines[0].slice('Submit world at '.length))&&lines[1]===''&&lines[2]===consentMarker
}

async function verifyLiveWorld(request,{coord,record:{rev,digest}}) {
  const pendingStatuses=[404,502,503,504]
  const [world,playable]=await Promise.all([
    download(request,`${player}/api/worlds/${coord}?history=0`,{limit:6*mib,pendingStatuses}),
    download(request,worldUrl(coord),{method:'HEAD',pendingStatuses})
  ])
  if(!world||!playable)return false
  const details=JSON.parse(world)
  return details?.coord===coord&&details.rev===rev&&details.digest===digest
}

const listingText=(value,max)=>value.length<=max?value:value.slice(0,max-1).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+'…'

export async function runAstraGamesPublish({rev,deliveryCommit,botId,ownerId,client,githubToken,request=fetch,report=console.log,pause=wait}) {
  assert(validSha(rev),'Specify an exact released Atlas revision')
  assert(deliveryCommit===undefined||validSha(deliveryCommit),'Invalid just-published Atlas delivery commit')
  assert(positiveInteger(botId)&&positiveInteger(ownerId)&&botId!==ownerId,'Configure the Atlas intake bot and owner IDs')
  const send=api(request,githubToken)
  const world=await initialWorld(request,send,rev,deliveryCommit,pause)
  if(!world)return report('This revision is no longer the visible Atlas head. Skipped Astra Games.')
  const {coord,record,first}=world
  if(!await authorizedRelease(send,rev,botId,ownerId))return report('This release has no verified Astra Games authorization.')
  const manifestBytes=await download(request,`${raw}${rev}/worlds/${coord.replace(',','/')}/world.json`,{limit:5*mib})
  assert.equal(createHash('sha256').update(manifestBytes).digest('hex'),record.blobs.manifest,'Atlas manifest digest changed')
  const manifest=JSON.parse(manifestBytes)
  if(manifest?.coord!==coord||!eligible(manifest))return report('This release has no eligible AI credit for Astra Games.')

  const url=worldUrl(coord)
  const existing=(await client.submissions()).filter(entry=>atlasLink(entry.url)?.coord===coord)
  if(first&&existing.length)return report('Astra Games already has a submission for this Atlas address.')
  if(!first&&(existing.length!==1||!atlasLink(existing[0].url).followsLatest||!existing[0].id))
    return report('This update has no unique Astra Games listing with the current Atlas link.')

  let live=false
  for(const delay of verificationDelays) {
    if(delay)await pause(delay)
    live=await verifyLiveWorld(request,world)
    if(live)break
  }
  const {world:latest}=await currentDelivery(request,send,rev)
  if(!latest)return report('A newer Atlas revision was released. Skipped the prior Astra Games change.')
  assert(latest.coord===coord&&latest.first===first&&latest.record.digest===record.digest,'Atlas release identity changed')
  assert(live,'This exact Atlas release is not yet playable. Rerun the publish job after verifying public playback.')
  if(first) {
    await client.submit(url)
    report('Submitted Atlas world at '+coord+' for Astra Games review.')
  } else {
    assert(typeof manifest.title==='string'&&manifest.title.trim()&&typeof manifest.description==='string'&&manifest.description.trim(),
      'Missing Atlas listing title or description')
    await client.edit(existing[0].id,{title:listingText(manifest.title,80),description:listingText(manifest.description,200)})
    report('Updated the Astra Games listing at '+coord+'.')
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const token=process.env.ASTRA_GAMES_TOKEN
  if(!token){
    console.error('Set ASTRA_GAMES_TOKEN in the protected Astra Games environment.')
    process.exitCode=1
  }else runAstraGamesPublish({rev:process.argv[2],deliveryCommit:process.env.ATLAS_DELIVERY_COMMIT||undefined,botId:Number(process.env.WNE_ATLAS_INTAKE_BOT_ID),
    ownerId:Number(process.env.WNE_ASTRA_GAMES_OWNER_ID),client:astraGamesClient(token),githubToken:process.env.GITHUB_TOKEN}).catch(error=>{
    console.error(error.message)
    process.exitCode=1
  })
}
