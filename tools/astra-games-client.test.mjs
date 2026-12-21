import assert from 'node:assert/strict'
import test from 'node:test'
import {AstraGamesError,astraGamesClient} from './astra-games-client.mjs'

const world='https://worldneverends.com/go/1,2'
const listing='https://astra-games.ycombinator.com/g/atlas-world'
const token='private-test-token'

function envelope(id,result) {
  return {jsonrpc:'2.0',id,result}
}

test('Astra signed-in submissions expose the URL and machine review state',async()=>{
  const client=astraGamesClient(token,async (endpoint,request)=>{
    assert.equal(endpoint,'https://astra-games.ycombinator.com/mcp')
    assert.equal(request.method,'POST')
    assert.equal(request.headers.Authorization,`Bearer ${token}`)
    assert.equal(request.redirect,'error')
    assert.equal(request.signal.aborted,false)
    const rpc=JSON.parse(request.body)
    assert.equal(rpc.method,'tools/call')
    assert.deepEqual(rpc.params,{name:'my_games',arguments:{}})
    const games=[{id:48,link:world,state:'listed',status:'Listed. since December 19.',still_checking:false,page_url:listing},
      {id:49,link:`${world}?view=lagoon`,state:'checking',status:'Reviewing.',still_checking:true,page_url:null},
      {id:50,link:`${world}?view=bridge`,state:'not_listed',status:'Not listed.',still_checking:false,page_url:null},
      {link:'www.worldneverends.com/go/2,3',state:'in_review'}]
    return Response.json(envelope(rpc.id,{structuredContent:{games},isError:false}))
  })
  assert.deepEqual(await client.submissions(),[
    {url:world,id:'48',pageUrl:listing,status:'listed',stillChecking:false,review:'listed'},
    {url:`${world}?view=lagoon`,id:'49',pageUrl:null,status:'checking',stillChecking:true,review:'in_review'},
    {url:`${world}?view=bridge`,id:'50',pageUrl:null,status:'not_listed',stillChecking:false,review:'not_listed'},
    {url:'www.worldneverends.com/go/2,3',id:null,pageUrl:null,status:'in_review',stillChecking:false,review:'in_review'},
  ])
})

test('Astra submit passes an explicitly supplied public prompt verbatim',async()=>{
  const prompt='Public creation prompt\n\nUse https://worldneverends.com/?studio=connect to set up the MCP.'
  const client=astraGamesClient(token,async (endpoint,request)=>{
    const rpc=JSON.parse(request.body)
    assert.deepEqual(rpc.params,{name:'submit_game',arguments:{url:world,prompt}})
    return Response.json(envelope(rpc.id,{structuredContent:{game:{id:48,state:'in_review'}}}))
  })
  assert.equal((await client.submit(world,prompt)).review,'in_review')
})

test('Astra submit reads the first correlated event and sends only the URL',async()=>{
  const client=astraGamesClient(token,async (endpoint,request)=>{
    const rpc=JSON.parse(request.body)
    assert.deepEqual(rpc.params,{name:'submit_game',arguments:{url:world}})
    const body=JSON.stringify(envelope(rpc.id,{content:[{type:'text',text:JSON.stringify({game:{id:48,page_url:listing},state:'checking',still_checking:true})}]}))
    const encoder=new TextEncoder()
    const stream=new ReadableStream({start(controller){
      controller.enqueue(encoder.encode(`: ping\r\n\r\ndata: ${body}\r\n`))
      controller.enqueue(encoder.encode('\r\n'))
    }})
    return new Response(stream,{headers:{'Content-Type':'text/event-stream'}})
  })
  assert.deepEqual(await client.submit(world),{url:world,id:'48',pageUrl:listing,status:'checking',stillChecking:true,review:'in_review'})
})

test('Astra edits listing metadata without changing the play link or the prompt',async()=>{
  const client=astraGamesClient(token,async (endpoint,request)=>{
    const rpc=JSON.parse(request.body)
    assert.deepEqual(rpc.params,{name:'edit_game',arguments:{game:'48',title:'New name',description:'New description'}})
    return Response.json(envelope(rpc.id,{structuredContent:{game:{id:48,link:world,page_url:listing,state:'listed'}}}))
  })
  const edited=await client.edit(48,{title:'New name',description:'New description',url:'https://example.com',prompt:'Private notes'})
  assert.deepEqual(edited,{url:world,id:'48',pageUrl:listing,status:'listed',stillChecking:false,review:'listed'})
})

test('Astra preserves throttle or credential status and omits private provider details',async()=>{
  let attempts=0
  const limited=astraGamesClient(token,async()=>{
    attempts++
    return new Response(token,{status:429,headers:{'Retry-After':'90'}})
  })
  await assert.rejects(limited.submit(world),error=>error instanceof AstraGamesError&&error.status===429&&error.code==='rate_limit'&&
    error.retryAfter===90&&error.uncertain===false&&error.message.includes('90 seconds')&&!error.message.includes(token))
  assert.equal(attempts,1)
  const unauthorized=astraGamesClient(token,async()=>new Response(token,{status:401}))
  await assert.rejects(unauthorized.submissions(),{code:'auth',status:401,uncertain:false})
  const tool=astraGamesClient(token,async (endpoint,request)=>Response.json(envelope(JSON.parse(request.body).id,{isError:true,content:[{type:'text',text:token}]})))
  await assert.rejects(tool.submit(world),error=>error.code==='tool'&&error.uncertain&&!error.message.includes(token))
  const edit=astraGamesClient(token,async (endpoint,request)=>Response.json(envelope(JSON.parse(request.body).id,{structuredContent:{ok:false,error:token}})))
  await assert.rejects(edit.edit('48',{title:'New name'}),error=>error.code==='tool'&&!error.message.includes(token))
  const failed=astraGamesClient(token,async()=>{throw Error(token)})
  await assert.rejects(failed.submit(world),error=>error.code==='request'&&error.uncertain&&!error.message.includes(token))
  const unavailable=astraGamesClient(token,async()=>new Response(token,{status:503,headers:{'Retry-After':'10'}}))
  await assert.rejects(unavailable.submit(world),{code:'request',status:503,retryAfter:10,uncertain:true})
})

test('Astra rejects an unreadable submission list and leaves uncertain writes unresolved',async()=>{
  const client=astraGamesClient(token,async (endpoint,request)=>Response.json(envelope(JSON.parse(request.body).id,{structuredContent:{games:[{id:48}]}})))
  await assert.rejects(client.submissions(),{code:'response'})
  const mismatch=astraGamesClient(token,async()=>Response.json(envelope(50,{structuredContent:{game:{id:48}}})))
  await assert.rejects(mismatch.submit(world),{code:'response',uncertain:true})
  const unconfirmed=astraGamesClient(token,async (endpoint,request)=>Response.json(envelope(JSON.parse(request.body).id,{structuredContent:{}})))
  await assert.rejects(unconfirmed.submit(world),{code:'response',uncertain:true})
})
