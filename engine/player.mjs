// Disposable child of reinflate.mjs. The trusted player digest is the
// execution boundary. No module imports, ambient credentials or network
// API are supplied to the worker. Run verification on an isolated host.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {serialize,deserialize} from 'node:v8'
import {createContext,SourceTextModule} from 'node:vm'

const {bytes,data}=deserialize(readFileSync(0))
const {playerWorker}=JSON.parse(readFileSync(new URL('../kit.json',import.meta.url)))
assert.equal(createHash('sha256').update(bytes).digest('hex'),playerWorker.sha256,
  'Player worker digest mismatch')
let reply
const self={postMessage(value){reply=value}}
const context=createContext({self,crypto,TextEncoder,TextDecoder,atob,btoa,ReadableStream,DecompressionStream},
  {codeGeneration:{strings:false,wasm:true}})
const worker=new SourceTextModule(bytes.toString('utf8'),{context})
await worker.link(()=>{throw Error('Unexpected player worker import')})
await worker.evaluate()
await self.onmessage({data})
assert(reply,'No response from player worker')
writeFileSync(1,serialize(reply))
