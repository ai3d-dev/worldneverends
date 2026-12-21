import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const github = 'https://api.github.com/repos/ai3d-dev/worldneverends'
const branch = 'heads/astra-submission-quota'
const ref = 'refs/' + branch
const filename = 'quota.json'
const dailyLimit = 5
const day = 24 * 60 * 60 * 1000
const maxFileBytes = 2048
const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)
const validTime = value => Number.isSafeInteger(value) && value >= 0
const validId = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)

function refHead(data) {
  assert(data?.ref === ref && data.object?.type === 'commit' && validSha(data.object.sha),
    'Invalid Astra Games quota ref.')
  return data.object.sha
}

function readRecords(blob, sha) {
  assert(blob?.sha === sha && blob.encoding === 'base64' && typeof blob.content === 'string' &&
    validTime(blob.size) && blob.size <= maxFileBytes, 'Invalid Astra Games quota file.')
  const encoded = blob.content.replace(/\r?\n/g, '')
  const bytes = Buffer.from(encoded, 'base64')
  assert(bytes.length === blob.size && bytes.toString('base64') === encoded, 'Invalid Astra Games quota file.')
  let records
  try {
    records = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw Error('Invalid Astra Games quota file.')
  }
  assert(Array.isArray(records) && records.length > 0 && records.length <= dailyLimit &&
    records.every(record => record && Object.keys(record).length === 2 && validTime(record.at) && validId(record.id)) &&
    new Set(records.map(record => record.id)).size === records.length, 'Invalid Astra Games quota records.')
  return records
}

export function createAstraGamesQuota({ token, request = fetch, now = Date.now } = {}) {
  assert(typeof token === 'string' && token.length > 0 && !/\s/.test(token),
    'Set a GitHub token with write access to the Atlas quota branch.')

  async function api(path, { method = 'GET', body, missing = false, conflict = false } = {}) {
    let response
    try {
      response = await request(github + path, {
        method,
        headers: {
          authorization: 'Bearer ' + token,
          accept: 'application/vnd.github+json',
          'content-type': 'application/json',
          'x-github-api-version': '2022-11-28'
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000)
      })
    } catch {
      throw Error('Could not reach GitHub to reserve the Astra Games quota.')
    }
    if (missing && response.status === 404) return null
    if (conflict && [409, 422].includes(response.status)) return null
    assert(response.ok, 'Astra Games quota request failed (GitHub HTTP ' + response.status + ').')
    try {
      const result = await response.json()
      assert(result && typeof result === 'object')
      return result
    } catch {
      throw Error('GitHub returned an invalid Astra Games quota response.')
    }
  }

  async function recordsAt(head) {
    const commit = await api('/git/commits/' + head)
    assert(commit.sha === head && validSha(commit.tree?.sha), 'Invalid Astra Games quota commit.')
    const tree = await api('/git/trees/' + commit.tree.sha)
    assert(tree.sha === commit.tree.sha && tree.truncated === false && Array.isArray(tree.tree) && tree.tree.length === 1,
      'Invalid Astra Games quota tree.')
    const [file] = tree.tree
    assert(file?.path === filename && file.mode === '100644' && file.type === 'blob' && validSha(file.sha),
      'Invalid Astra Games quota tree.')
    return readRecords(await api('/git/blobs/' + file.sha), file.sha)
  }

  async function quotaHead() {
    const data = await api('/git/ref/' + branch, { missing: true })
    return data ? refHead(data) : null
  }

  function currentTime() {
    const at = now()
    assert(validTime(at), 'Invalid clock for Astra Games quota.')
    return at
  }

  async function readActiveRecords() {
    const head = await quotaHead()
    assert(head, 'The Astra Games quota branch is missing. Restore or initialize it before submitting.')
    const records = await recordsAt(head)
    const at = currentTime()
    return { head, at, active: records.filter(record => record.at > at - day) }
  }

  async function writeReservation(head, records) {
    const blob = await api('/git/blobs', { method: 'POST', body: { content: JSON.stringify(records) + '\n', encoding: 'utf-8' } })
    assert(validSha(blob.sha), 'GitHub did not create the Astra Games quota blob.')
    const tree = await api('/git/trees', {
      method: 'POST',
      body: { tree: [{ path: filename, mode: '100644', type: 'blob', sha: blob.sha }] }
    })
    assert(validSha(tree.sha), 'GitHub did not create the Astra Games quota tree.')
    const commit = await api('/git/commits', {
      method: 'POST',
      body: { message: 'Record Astra Games submission attempt', tree: tree.sha, parents: head ? [head] : [] }
    })
    assert(validSha(commit.sha), 'GitHub did not create the Astra Games quota commit.')
    try {
      // A non-forced update is rejected if another child of the old head won.
      const updated = head
        ? await api('/git/refs/' + branch, { method: 'PATCH', body: { sha: commit.sha, force: false }, conflict: true })
        : await api('/git/refs', { method: 'POST', body: { ref, sha: commit.sha }, conflict: true })
      if (!updated) return false
      assert(refHead(updated) === commit.sha, 'GitHub did not confirm the Astra Games quota reservation.')
      return true
    } catch (error) {
      // A dropped reply can follow a successful write. Only a durable match
      // for our own new UUID is enough to grant this reservation.
      const latest = await quotaHead().catch(() => null)
      const saved = latest && await recordsAt(latest).catch(() => null)
      if (saved?.some(record => record.id === records.at(-1).id)) return true
      throw error
    }
  }

  return {
    async inspect() {
      const { active } = await readActiveRecords()
      return active.length
    },
    async initialize() {
      const existing = await quotaHead()
      if (existing) {
        await recordsAt(existing)
        return false
      }
      const at = currentTime()
      const records = Array.from({ length: dailyLimit }, () => ({ at, id: randomUUID() }))
      if (await writeReservation(null, records)) return true
      const winner = await quotaHead()
      assert(winner, 'GitHub did not confirm initialization of the Astra Games quota branch.')
      await recordsAt(winner)
      return false
    },
    async reserve() {
      const id = randomUUID()
      for (let attempt = 0; attempt < 8; attempt++) {
        const { head, at, active } = await readActiveRecords()
        if (active.some(record => record.id === id)) return true
        if (active.length >= dailyLimit) return false
        if (await writeReservation(head, [...active, { at, id }])) return true
      }
      throw Error('Astra Games quota reservation conflicted repeatedly. Retry after other runs finish.')
    }
  }
}
