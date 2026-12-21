import assert from 'node:assert/strict'
import test from 'node:test'
import {commitStatus, publishAstraRelease, runConfiguredAstraRelease} from './astra-games-release.mjs'

const rev = 'a'.repeat(40)
const runUrl = 'https://github.com/ai3d-dev/worldneverends/actions/runs/123'

test('records an exact pending and provider outcome, with no status for an unrelated release', async () => {
  const statuses = []
  const record = async (...args) => { statuses.push(args) }
  await publishAstraRelease({
    rev, record,
    run: async ({onAuthorized}) => {
      await onAuthorized()
      return {status:'success',message:'Astra Games: submitted for review'}
    },
  })
  assert.deepEqual(statuses, [
    ['pending', 'Astra Games: waiting for Atlas playback'],
    ['success', 'Astra Games: submitted for review', undefined],
  ])
  await publishAstraRelease({
    rev, record,
    run: async () => ({status:'skipped',message:'Astra Games: not authorized'}),
  })
  assert.equal(statuses.length, 2)
})

test('records a safe failure message and preserves the original release error', async () => {
  const statuses = []
  const error = new Error('Provider error detail')
  await assert.rejects(publishAstraRelease({
    rev,
    record: async (...args) => { statuses.push(args) },
    run: async () => { throw error },
  }), { message:error.message })
  assert.deepEqual(statuses, [['failure', 'Astra Games: publication failed']])
})

test('records statuses only on the canonical GitHub commit and accepts trusted target links', async () => {
  const targets = []
  const request = async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/ai3d-dev/worldneverends/statuses/' + rev)
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.authorization, 'Bearer test-github-token')
    const payload = JSON.parse(options.body)
    assert.equal(payload.context, 'Astra Games')
    targets.push(payload.target_url)
    return new Response(null, {status:201})
  }
  const record = commitStatus({rev,githubToken:'test-github-token',runId:'123',request})
  await record('success','Astra Games: listed','https://astra-games.ycombinator.com/g/example')
  await record('success','Astra Games: listed','https://astra-games.ycombinator.com.evil.invalid/g/example')
  assert.deepEqual(targets,['https://astra-games.ycombinator.com/g/example',runUrl])
})

test('verification authenticates to Astra and reads the mirror without mutating either service', async () => {
  const operations = []
  const digest = 'b'.repeat(64)
  const gitRoot='https://api.github.com/repos/ai3d-dev/worldneverends/git/'
  const quotaCommit='c'.repeat(40),quotaTree='d'.repeat(40),quotaBlob='e'.repeat(40)
  const quotaData=Buffer.from(JSON.stringify([{at:Date.now(),id:'ba5eba11-0000-4000-8000-000000000001'}])+'\n')
  await runConfiguredAstraRelease(rev,{
    verifyOnly:true,
    env:{ASTRA_GAMES_TOKEN:'test-astra-token',GITHUB_TOKEN:'test-github-token'},
    report:()=>{},
    request:async (url,options)=>{
      if (url==='https://worldneverends.com/api/atlas-delivery') {
        assert.equal(options.headers,undefined)
        operations.push('read mirror')
        return Response.json({mode:'r2',commit:rev,generation:1})
      }
      if (url==='https://api.github.com/repos/ai3d-dev/worldneverends/git/ref/heads/delivery') {
        assert.equal(options.headers.authorization,'Bearer test-github-token')
        operations.push('read GitHub ref')
        return Response.json({ref:'refs/heads/delivery',object:{sha:rev,type:'commit'}})
      }
      if (url==='https://raw.githubusercontent.com/ai3d-dev/worldneverends/'+rev+'/published/index.json') {
        assert.equal(options.headers,undefined)
        operations.push('read approved index')
        return Response.json({version:2,generation:1,sites:[{
          coord:'1,0',head:rev,hidden:false,records:[{rev,digest,blobs:{manifest:digest}}],
        }]})
      }
      if (url==='https://worldneverends.com/api/worlds/1,0?history=0') {
        operations.push('read live revision')
        return Response.json({coord:'1,0',rev,digest})
      }
      if (url==='https://worldneverends.com/go/1,0') {
        assert.equal(options.method,'HEAD')
        operations.push('check live link')
        return new Response(null,{status:200})
      }
      if (url===gitRoot+'ref/heads/astra-submission-quota') {
        operations.push('read quota ref')
        return Response.json({ref:'refs/heads/astra-submission-quota',object:{sha:quotaCommit,type:'commit'}})
      }
      if (url===gitRoot+'commits/'+quotaCommit) {
        operations.push('read quota commit')
        return Response.json({sha:quotaCommit,tree:{sha:quotaTree}})
      }
      if (url===gitRoot+'trees/'+quotaTree) {
        operations.push('read quota tree')
        return Response.json({sha:quotaTree,truncated:false,tree:[{path:'quota.json',mode:'100644',type:'blob',sha:quotaBlob}]})
      }
      if (url===gitRoot+'blobs/'+quotaBlob) {
        operations.push('read quota records')
        return Response.json({sha:quotaBlob,encoding:'base64',size:quotaData.length,content:quotaData.toString('base64')})
      }
      assert.equal(url,'https://astra-games.ycombinator.com/mcp')
      const rpc=JSON.parse(options.body)
      assert.equal(rpc.params.name,'my_games')
      operations.push('read submissions')
      return Response.json({jsonrpc:'2.0',id:rpc.id,result:{structuredContent:{games:[]}}})
    },
  })
  assert.deepEqual(operations,['read submissions','read mirror','read GitHub ref','read approved index','read live revision','check live link',
    'read quota ref','read quota commit','read quota tree','read quota records'])
})
