import assert from 'node:assert/strict'
import test from 'node:test'
import { createAstraGamesQuota } from './astra-games-quota.mjs'

const api = 'https://api.github.com/repos/ai3d-dev/worldneverends'
const branch = 'heads/astra-submission-quota'
const ref = 'refs/' + branch
const day = 24 * 60 * 60 * 1000
const start = Date.parse('2026-12-21T04:00:00Z')
const token = 'quota-test-token'

function fixture() {
  const state = { at: start, head: null, calls: [], conflicts: [], lostReply: null }
  const blobs = new Map(), trees = new Map(), commits = new Map()
  const unavailable = status => new Response(null, { status })
  let sequence = 0
  const sha = () => (++sequence).toString(16).padStart(40, '0')
  const refData = () => ({ ref, object: { type: 'commit', sha: state.head } })
  const conflict = () => {
    const status = state.conflicts.length % 2 === 0 ? 422 : 409
    state.conflicts.push(status)
    return unavailable(status)
  }
  function update(next) {
    const lost = state.lostReply
    state.lostReply = null
    if (lost === 'before') throw Error('Network connection dropped: ' + token)
    state.head = next
    if (lost === 'after') throw Error('Network connection dropped: ' + token)
    return Response.json(refData())
  }
  state.request = async (url, options) => {
    assert.ok(url.startsWith(api + '/'))
    assert.equal(options.headers.authorization, 'Bearer ' + token)
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    const path = url.slice(api.length), method = options.method
    const body = options.body && JSON.parse(options.body)
    state.calls.push({ method, path, body })
    if (method === 'GET') {
      if (path === '/git/ref/' + branch) return state.head ? Response.json(refData()) : unavailable(404)
      if (path.startsWith('/git/commits/')) return Response.json(commits.get(path.slice(13)))
      if (path.startsWith('/git/trees/')) return Response.json(trees.get(path.slice(11)))
      if (path.startsWith('/git/blobs/')) {
        const id = path.slice(11), content = Buffer.from(blobs.get(id))
        return Response.json({ sha: id, encoding: 'base64', size: content.length, content: content.toString('base64') + '\n' })
      }
    }
    if (method === 'POST' && path === '/git/blobs') {
      assert.equal(body.encoding, 'utf-8')
      const id = sha()
      blobs.set(id, body.content)
      return Response.json({ sha: id })
    }
    if (method === 'POST' && path === '/git/trees') {
      const [{ path, type, mode, sha: blob }] = body.tree
      assert.equal(body.tree.length, 1)
      assert.deepEqual([path, type, mode], ['quota.json', 'blob', '100644'])
      assert.ok(blobs.has(blob))
      const id = sha()
      trees.set(id, { sha: id, tree: body.tree, truncated: false })
      return Response.json({ sha: id })
    }
    if (method === 'POST' && path === '/git/commits') {
      assert.equal(body.message, 'Record Astra Games submission attempt')
      assert.ok(trees.has(body.tree))
      assert.ok(body.parents.length <= 1 && body.parents.every(parent => commits.has(parent)))
      const id = sha()
      commits.set(id, { sha: id, tree: { sha: body.tree }, parents: body.parents })
      return Response.json({ sha: id })
    }
    if (method === 'POST' && path === '/git/refs') {
      assert.equal(body.ref, ref)
      assert.deepEqual(commits.get(body.sha).parents, [])
      return state.head ? conflict() : update(body.sha)
    }
    if (method === 'PATCH' && path === '/git/refs/' + branch) {
      assert.equal(body.force, false)
      return commits.get(body.sha).parents[0] === state.head ? update(body.sha) : conflict()
    }
    assert.fail(method + ' ' + path)
  }
  const fileId = () => trees.get(commits.get(state.head).tree.sha).tree[0].sha
  state.records = () => JSON.parse(blobs.get(fileId()))
  state.damage = () => blobs.set(fileId(), '{"metadata":"unexpected"}')
  state.makeQuota = () => createAstraGamesQuota({ token, request: state.request, now: () => state.at })
  return state
}

test('missing state fails closed and explicit initialization conservatively seeds five records', async () => {
  const state = fixture(), quota = state.makeQuota()
  assert.deepEqual(state.calls, [])
  await assert.rejects(quota.reserve(), /quota branch is missing/)
  assert.ok(state.calls.every(call => call.method === 'GET'))
  assert.equal(await quota.initialize(), true)
  assert.equal(await quota.initialize(), false)
  const records = state.records()
  assert.equal(records.length, 5)
  assert.equal(new Set(records.map(record => record.id)).size, 5)
  for (const record of records) {
    assert.deepEqual(Object.keys(record).sort(), ['at', 'id'])
    assert.equal(record.at, start)
  }
  const writes = state.calls.filter(call => call.method !== 'GET')
  assert.equal(await quota.reserve(), false)
  assert.deepEqual(state.calls.filter(call => call.method !== 'GET'), writes)
  assert.equal(writes.filter(call => call.path === '/git/refs').length, 1)
})

test('branch creation races preserve a single set of initial quota records', async () => {
  const state = fixture()
  const results = await Promise.all([state.makeQuota().initialize(), state.makeQuota().initialize()])
  assert.deepEqual(results.sort(), [false, true])
  assert.deepEqual(state.conflicts, [422])
  assert.equal(state.records().length, 5)
})

test('the rolling window expires exactly at 24 hours and appends through a fast-forward ref', async () => {
  const state = fixture(), quota = state.makeQuota()
  await quota.initialize()
  state.at = start + day - 1
  assert.equal(await quota.reserve(), false)
  state.at++
  assert.equal(await quota.reserve(), true)
  assert.equal(state.records().length, 1)
  assert.equal(state.records()[0].at, start + day)
  state.at++
  assert.equal(await quota.reserve(), true)
  assert.deepEqual(state.records().map(record => record.at), [start + day, start + day + 1])
  assert.equal(state.calls.filter(call => call.method === 'PATCH').length, 2)
})

test('inspection verifies the rolling count without touching the journal', async () => {
  const state = fixture(), quota = state.makeQuota()
  await assert.rejects(quota.inspect(), /quota branch is missing/)
  assert.equal(state.head, null)
  await quota.initialize()
  const checkFrom = state.calls.length
  assert.equal(await quota.inspect(), 5)
  state.at += day
  assert.equal(await quota.inspect(), 0)
  assert.ok(state.calls.slice(checkFrom).every(call => call.method === 'GET'))
})

test('competing fast-forward updates reread state and grant at most five reservations', async () => {
  const state = fixture()
  await state.makeQuota().initialize()
  state.at += day
  const results = await Promise.all(Array.from({ length: 8 }, () => state.makeQuota().reserve()))
  assert.equal(results.filter(Boolean).length, 5)
  assert.ok(state.conflicts.includes(409) && state.conflicts.includes(422))
  assert.equal(state.records().length, 5)
  assert.equal(new Set(state.records().map(record => record.id)).size, 5)
})

test('a dropped reply after a ref write is reconciled by the reservation UUID', async () => {
  const state = fixture(), quota = state.makeQuota()
  state.lostReply = 'after'
  assert.equal(await quota.initialize(), true)
  state.at += day
  state.lostReply = 'after'
  assert.equal(await quota.reserve(), true)
  assert.equal(state.records().length, 1)
  assert.equal(state.calls.filter(call => call.method === 'PATCH').length, 1)
  const head = state.head
  state.lostReply = 'before'
  await assert.rejects(quota.reserve(), error => /Could not reach GitHub/.test(error.message) && !error.message.includes(token))
  assert.equal(state.head, head)
  assert.equal(state.calls.filter(call => call.method === 'PATCH').length, 2)
})

test('damaged state blocks reservation and reinitialization', async () => {
  const state = fixture(), quota = state.makeQuota()
  await quota.initialize()
  state.damage()
  const writes = state.calls.filter(call => call.method !== 'GET').length
  await assert.rejects(quota.reserve(), /Invalid Astra Games quota records/)
  await assert.rejects(quota.inspect(), /Invalid Astra Games quota records/)
  await assert.rejects(quota.initialize(), /Invalid Astra Games quota records/)
  assert.equal(state.calls.filter(call => call.method !== 'GET').length, writes)
})
