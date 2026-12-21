const endpoint='https://astra-games.ycombinator.com/mcp'
const timeout=15000

export class AstraGamesError extends Error {
  constructor(code,message,{status=null,retryAfter=null,uncertain=false}={}) {
    super(message)
    this.name='AstraGamesError'
    this.code=code
    this.status=status
    this.retryAfter=retryAfter
    this.uncertain=uncertain
  }
}

function retryDelay(header) {
  if(!header)return null
  if(/^\d+$/.test(header)) {
    const seconds=Number(header)
    return Number.isSafeInteger(seconds)?seconds:null
  }
  const when=Date.parse(header)
  return Number.isFinite(when)?Math.max(0,Math.ceil((when-Date.now())/1000)):null
}

function httpError(status,retryAfter) {
  const details={status,retryAfter}
  if(status===401||status===403)return new AstraGamesError('auth','Astra Games credentials require attention.',details)
  if(status===429) {
    const timing=retryAfter===null?'Retry later.':`Retry after ${retryAfter} second${retryAfter===1?'':'s'}.`
    return new AstraGamesError('rate_limit',`Astra Games limited requests. ${timing}`,details)
  }
  return new AstraGamesError('request',`Astra Games returned HTTP ${status}.`,{...details,uncertain:true})
}

function replyError() {
  return new AstraGamesError('response','Astra Games returned an unrecognized response.',{uncertain:true})
}

function toolError() {
  return new AstraGamesError('tool','Astra Games reported a tool error.',{uncertain:true})
}

async function readReply(response,id) {
  if(!response.headers.get('content-type')?.startsWith('text/event-stream'))return response.json()

  let pending=''
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending+=chunk
    const events=pending.split(/\r?\n\r?\n/)
    pending=events.pop()
    for(const event of events) {
      const data=event.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5)).join('\n')
      if(!data)continue
      const reply=JSON.parse(data)
      if(reply?.id===id)return reply
    }
  }
}

function toolData(result) {
  if(result.structuredContent&&typeof result.structuredContent==='object')return result.structuredContent
  const text=Array.isArray(result.content)&&result.content.find(item=>item?.type==='text'&&typeof item.text==='string')?.text
  if(!text?.trim())throw replyError()
  try {return JSON.parse(text)}catch {return text}
}

const nonemptyString=value=>typeof value==='string'&&value.trim()?value:null

function reviewState(status,stillChecking) {
  if(status==='listed')return 'listed'
  if(stillChecking||['checking','in_review','pending_review'].includes(status))return 'in_review'
  if(status==='not_listed')return 'not_listed'
  return 'unknown'
}

function submissionRecord(row,fallbackUrl=null) {
  const recordId=row?.id??row?.game_id
  const status=nonemptyString(row?.state)??nonemptyString(row?.review_status)??nonemptyString(row?.status)
  const stillChecking=row?.still_checking===true
  return {
    url:nonemptyString(row?.link)??nonemptyString(row?.play_url)??nonemptyString(row?.url)??fallbackUrl,
    id:Number.isSafeInteger(recordId)?String(recordId):nonemptyString(recordId),
    pageUrl:nonemptyString(row?.page_url),
    status,
    stillChecking,
    review:reviewState(status,stillChecking),
  }
}

function changedRecord(data,fallbackUrl) {
  if(!data||typeof data!=='object'||Array.isArray(data))throw replyError()
  if(data.error||data.ok===false||data.success===false)throw toolError()
  return submissionRecord({...data,...data.game},fallbackUrl)
}

export function astraGamesClient(token,request=fetch) {
  const credential=typeof token==='string'?token.trim():''
  if(!credential||/\s/.test(credential))throw new AstraGamesError('credentials','Set a valid Astra Games bearer token.')

  let sequence=0
  async function call(name,args={}) {
    const id=++sequence
    let response
    try {
      response=await request(endpoint,{
        method:'POST',
        headers:{Authorization:`Bearer ${credential}`,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
        body:JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}}),
        signal:AbortSignal.timeout(timeout),
        redirect:'error',
      })
    } catch {
      throw new AstraGamesError('request','The Astra Games request did not complete.',{uncertain:true})
    }
    if(!response.ok)throw httpError(response.status,retryDelay(response.headers.get('retry-after')))

    let reply
    try {reply=await readReply(response,id)}catch {throw replyError()}
    if(reply?.jsonrpc!=='2.0'||reply.id!==id)throw replyError()
    if(reply.error||reply.result?.isError===true)throw toolError()
    if(!reply.result||typeof reply.result!=='object')throw replyError()
    return toolData(reply.result)
  }

  return {
    async submissions() {
      const data=await call('my_games')
      if(!Array.isArray(data?.games))throw replyError()
      const records=data.games.map(row=>submissionRecord(row))
      if(records.some(record=>typeof record.url!=='string'||!record.url))throw replyError()
      return records
    },
    async submit(url,prompt) {
      const record=changedRecord(await call('submit_game',{url,...(nonemptyString(prompt)?{prompt}:{})}),url)
      if(!record.id&&!record.pageUrl)throw replyError()
      return record
    },
    async edit(game,{title,description}) {
      return changedRecord(await call('edit_game',{game:String(game),title,description}))
    },
  }
}
