import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {astraGamesClient} from './astra-games-client.mjs'
import {createAstraGamesQuota} from './astra-games-quota.mjs'
import {runAstraGamesPublish,verifyPublishedAtlasPlayback} from './astra-games-publish.mjs'

const repository = 'ai3d-dev/worldneverends'
const sha = /^[a-f0-9]{40}$/
const context = 'Astra Games'

function listingUrl(value) {
  if (typeof value !== 'string') return
  if (/^https:\/\/astra-games\.ycombinator\.com\/g\/[a-z0-9-]+\/?$/.test(value)) return value
}

export function commitStatus({ rev, githubToken, runId, request = fetch }) {
  assert(sha.test(rev) && githubToken, 'Configure a commit status token and exact release revision')
  const endpoint = 'https://api.github.com/repos/' + repository + '/statuses/' + rev
  const runUrl = /^\d+$/.test(runId ?? '') ? 'https://github.com/' + repository + '/actions/runs/' + runId : undefined
  return async (state, description, pageUrl) => {
    const target = listingUrl(pageUrl) ?? runUrl
    const response = await request(endpoint, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + githubToken,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'x-github-api-version': '2022-11-28',
      },
      body: JSON.stringify({
        state, context, description,
        ...(target ? { target_url: target } : {}),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    assert(response.ok, 'Could not record Astra Games status (GitHub HTTP ' + response.status + ').')
    await response.body?.cancel()
  }
}

export async function publishAstraRelease({
  rev, deliveryCommit, botId, ownerId, client, githubToken, quota,
  run = runAstraGamesPublish, record, request = fetch, report = console.log,
}) {
  assert(sha.test(rev), 'Specify an exact released Atlas revision')
  let authorized = false
  async function onAuthorized() {
    authorized = true
    try {
      await record?.('pending', 'Astra Games: waiting for Atlas playback')
    } catch {
      report('Could not record pending Astra Games status. Continuing publication.')
    }
  }
  let outcome
  try {
    outcome = await run({rev,deliveryCommit,botId,ownerId,client,githubToken,quota,onAuthorized,request,report})
  } catch (error) {
    try {
      await record?.('failure', 'Astra Games: publication failed')
    } catch {
      report('Could not record the failed Astra Games status.')
    }
    throw error
  }
  if (authorized || outcome?.status === 'success') {
    assert(outcome?.message?.startsWith('Astra Games: ') && outcome.message.length <= 140,
      'Invalid Astra Games publication status')
    await record?.('success', outcome.message, outcome.pageUrl)
  }
  return outcome
}

export async function runConfiguredAstraRelease(rev, {
  verifyOnly = false, deliveryCommit, env = process.env, request = fetch, report = console.log,
} = {}) {
  assert(sha.test(rev), 'Specify an exact released Atlas revision')
  const client = astraGamesClient(env.ASTRA_GAMES_TOKEN, request)
  if (verifyOnly) {
    await client.submissions()
    const response = await request('https://worldneverends.com/api/atlas-delivery', {
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    })
    assert(response.ok, 'Could not verify the live Atlas delivery status.')
    const delivery = await response.json()
    assert(delivery.mode === 'r2' && sha.test(delivery.commit) &&
      Number.isSafeInteger(delivery.generation) && delivery.generation > 0, 'Live Atlas mirror status is invalid.')
    const {coord} = await verifyPublishedAtlasPlayback({rev,request,githubToken:env.GITHUB_TOKEN})
    const quota = createAstraGamesQuota({token:env.GITHUB_TOKEN,request})
    const count = await quota.inspect()
    report('Verified the Astra Games daily submission counter (' + count + ' of 5 slots used).')
    report('Verified Astra Games authentication and exact live Atlas playback at ' + coord + '.')
    return
  }
  const githubToken = env.GITHUB_TOKEN
  const record = githubToken ? commitStatus({rev,githubToken,runId:env.GITHUB_RUN_ID,request}) : undefined
  const quota = {reserve:()=>createAstraGamesQuota({token:githubToken,request}).reserve()}
  return publishAstraRelease({
    rev,deliveryCommit,botId:Number(env.WNE_ATLAS_INTAKE_BOT_ID),ownerId:Number(env.WNE_ASTRA_GAMES_OWNER_ID),
    client,githubToken,quota,record,request,report,
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rev, operation] = process.argv.slice(2)
  runConfiguredAstraRelease(rev, {
    verifyOnly: operation === 'verify', deliveryCommit: process.env.ATLAS_DELIVERY_COMMIT || undefined,
  }).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
