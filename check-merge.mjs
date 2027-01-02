// Run from trusted base with an isolated Git object store. Never check out PR files.
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import { execFileSync } from 'node:child_process'
import { basicFiles,filenames,limit,unpack,worldPath } from './recipe.mjs'
import { coordinate } from './validate.mjs'

function git(...args){
  return execFileSync('git',['--no-replace-objects',...args],{timeout:8000,maxBuffer:limit,stdio:['ignore','pipe','pipe']})
}
function records(...args){
  const bytes=git(...args)
  if(bytes.some(b=>b>127)) throw Error('Non-ASCII path')
  return bytes.toString().split('\0').slice(0,-1)
}

// Maintainer approvals for exact Sunken Globe revisions. The trusted base
// carries the approval and the content branch carries only the revised recipe.
const globeRevisions = [
  {
    head:'02c4a8d7010026dfead60d25ce71dbc3f3a85a20',
    priorTree:'07314bc9b2498eb2f53f86aa0cc982c71bf22e66',
    nextTree:'b6a2561c23747d382372c0629bc3b4222796c011'
  },
  {
    head:'a667e9e7cd78eddb81cb8ebe968da223f66adc5e',
    priorTree:'b6a2561c23747d382372c0629bc3b4222796c011',
    nextTree:'4f27e91f052fbce696c2d14aa42bb49a97f12864'
  },
  {
    head:'47c8d0fd6c523a673848832df08eaed90c737131',
    priorTree:'4f27e91f052fbce696c2d14aa42bb49a97f12864',
    nextTree:'d8d946165101fbf3d8e7ba1d8d5c1c5a910f5c6a'
  }
]
// Owner-approved model corrections for the exact published recipe trees.
const citationRevisions = {
  '1,2':{
    head:'f11ff9a5b7bbab881987cfdded5600b8aba5bcbb',
    priorTree:'6e53726139e87f8f9a191fa7566b5e718532c2dd',
    nextTree:'3605ab3828e3b9dc61e9438bea1291836896f833'
  },
  '1,3':{
    head:'f90a7e7390f1f7fdd30030d828275da5aa8159e3',
    priorTree:'aa4efda119a7d5b08c3c29dd2f6b213feb07000b',
    nextTree:'aa2a737d4f372cc609e5644f67da38951a53e0c3'
  },
  '12,25':{
    head:'0b92a58d9ae185e6f474f5dd2285b543dc150051',
    priorTree:'aa73c5b20d00b24c6c4bb93e0b618230edc33d01',
    nextTree:'17573ef7a2f5a054fe61e9d4017cb842cd79eb6a'
  },
  '-1,-1':{
    head:'dcd1f07fce10fb646493829b090b0c1e0336c08c',
    priorTree:'4b3d82f41fb777c2b9ff1f27d47d130974e9b0bc',
    nextTree:'3c9811af18bad6df0fda7e7c377e62825d674222'
  },
  '-2,0':{
    head:'cba71ca6864c4a2e7ceef42e3a658a53cc29a2ac',
    priorTree:'1252ee33ab92a925db36c5ce9276debec8cf1b2c',
    nextTree:'b5dc269a8f09080f1b4c6e6ce7f4fdbcb7920188'
  }
}
// Owner-approved report links and descriptions for the four Malachite exhibits.
const malachiteReportRevisions = {
  "10000,10000": {
    "head": "508e5216b159e0805d6cdee816437940e18a3a07",
    "priorTree": "902fb787f5efd2de5353dbd733741a88a9f1e8b9",
    "nextTree": "4808b4c29cf835578696307142d5d7b75d6f3f50"
  },
  "10001,10000": {
    "head": "d27a99ef015a6333beb96e16666543e8e24c7005",
    "priorTree": "80e565b2bbcf5b0654736bfad2763b353bd6dc8f",
    "nextTree": "40e2ef94f6ac588d15b9203c2f35d94398178527"
  },
  "10002,10000": {
    "head": "6d60a17a6441a1b19422931772e83e6e792957e9",
    "priorTree": "344b280de6ad911221fd054497e91bbb3218f184",
    "nextTree": "780cc301c9147fda49a9d0575877ddc4a3adf53b"
  },
  "10003,10000": {
    "head": "6a73362e7a3cf5e65800c4a9b556f934cd009979",
    "priorTree": "d0843dbb5f553ba1c97c3c0cb9cdd9fe12eedef3",
    "nextTree": "0d4f6d968fb99740a4cfe1e4fd90fe5258b8c0fe"
  }
}

// Owner-approved Malachite panel and camera updates.
const malachiteFidelityRevisions = {
  "10000,10000": {
    "head": "cd612673231dbec18ef45e711a225eeb90e3011e",
    "priorTree": "4808b4c29cf835578696307142d5d7b75d6f3f50",
    "nextTree": "896c330656e825cd23f4d0f36847da53f1331a23"
  },
  "10001,10000": {
    "head": "e0f80df9c320c8aeeb6ab2650c2d657d5d697253",
    "priorTree": "40e2ef94f6ac588d15b9203c2f35d94398178527",
    "nextTree": "bb39d212f2d5371a0d7edaf220b5714e86f531a4"
  },
  "10002,10000": {
    "head": "4f720edaa6cc5690710896485f8ddddf4a53c167",
    "priorTree": "780cc301c9147fda49a9d0575877ddc4a3adf53b",
    "nextTree": "f8071e27821ccf4caecf9f48ae9169c3ca8c23c2"
  },
  "10003,10000": {
    "head": "1d14611809704be48669aa0c99be5d1285a050f3",
    "priorTree": "0d4f6d968fb99740a4cfe1e4fd90fe5258b8c0fe",
    "nextTree": "e13d5dc0bf29a9fc69e1c8e0c3737aacbde74fd8"
  }
}

// Full-detail R4 at the same address, bound to this exact replacement.
const malachiteMaterialRevision = {
  "head": "ad6c53c9b12bd21057a632fe0856c49b4ef3805f",
  "priorTree": "e13d5dc0bf29a9fc69e1c8e0c3737aacbde74fd8",
  "nextTree": "39c632ff2e1bbfd4a09094e3498329a538e58849"
}

function ownerRevisionApproved(coord,base,head,merge){
  const sutroRevision={
    head:'a487195209f345fcef8967d05172e2baab3cc185',
    priorTree:'f314f20a059693358eb0c6834f8eb9375c8e1359',
    nextTree:'c657d724a2f6ccaaa0297d4a68c8081e4b5f873b'
  }
  const lincolnRevisions=[{
    head:'10f10e423e251222e2b547e236d6bce275fa5fc1',
    priorTree:'3b9cbff95126c75f6c47d54a468db38532b724d3',
    nextTree:'42e798283013c740f0d69c9e0ab178e2290fc705'
  },{
    head:'f331ecd798202730de835a2d2d5e608fb10ecf44',
    priorTree:'42e798283013c740f0d69c9e0ab178e2290fc705',
    nextTree:'491c570a0b786cc9dc4bb242d5c39bcbfd2c3422'
  }]
  const hamburgRevision={
    head:'36b1ade8b73b4938399978c1c728bf5ff9c1fd33',
    priorTree:'ccb48cf26b7706e9f9f8a848f4e7cded3caf7c44',
    nextTree:'8892796771ffab5cab99eef2f90ce6aad4ad6cc2'
  }
  const cathedralRevision={
    head:'01a18faa4d6c8841b0a4e1c0ec87730bc0ff4aed',
    priorTree:'4db7ecd89453ab9b313df71979afad7f7a6385d6',
    nextTree:'150f05ff1591e7f065fd0e5fe2ff5f1487971292'
  }
  const tajMahalRevision={
    head:'925bd91c080f41a6d8499d8c3e475bbbf8df024d',
    priorTree:'0c19f05485c1bf33b5063cf8e3c5832ae0875322',
    nextTree:'6590dd04ecd2e35585f0f773c2b0961ef46dd629'
  }
  const approved=coord==='12,3'?tajMahalRevision:
    coord==='-2,2'?cathedralRevision:
    coord==='10003,10000'&&head===malachiteMaterialRevision.head?malachiteMaterialRevision:
    coord==='1,0'?globeRevisions.find(item=>item.head===head):
    coord==='0,1'&&head===sutroRevision.head?sutroRevision:
    coord==='-1,1'?lincolnRevisions.find(item=>item.head===head):
    coord==='-2,-2'?hamburgRevision:(malachiteFidelityRevisions[coord]?.head===head?malachiteFidelityRevisions[coord]:
     citationRevisions[coord]??malachiteReportRevisions[coord])
  if(!approved||approved.head!==head) return false
  const treeAt=commit=>git('rev-parse',commit+':'+worldPath(coord)).toString().trim()
  return treeAt(base)===approved.priorTree&&treeAt(merge)===approved.nextTree
}

async function read(commit,coord){
  const dir=worldPath(coord)
  const files=records('ls-tree','-z','-r','-l',commit,'--',dir)
  if(!files.length) return null
  const expected=files.length===2?basicFiles:filenames
  if(files.length!==expected.length) throw Error('Unexpected file count')
  const buffers=files.map((file,i)=>{
    const m=/^100644 blob ([a-f0-9]{40}) +([0-9]+)\t([^\n]+)$/.exec(file)
    if(!m||+m[2]>limit||m[3]!==dir+'/'+expected[i]) throw Error('Unsafe recipe file')
    return git('cat-file','blob',m[1])
  })
  return unpack(coord,buffers.at(-1),buffers[0],buffers.length===3?buffers[1]:undefined)
}
export async function check(base,head,merge){
  if(![base,head,merge].every(s=>/^[0-9a-f]{40}$/.test(s))) throw Error('Need exact commits')
  if(git('show','-s','--format=%P',merge).toString().trim()!==base+' '+head) throw Error('Stale merge')
  const paths=records('diff-tree','-r','--no-renames','--name-only','-z',base,merge)
  const [,x,y]=(paths[0]??'').split('/')
  const coord=coordinate(x+','+y)
  const allowed=filenames.map(file=>worldPath(coord)+'/'+file)
  if(paths.some(path=>!allowed.includes(path))) throw Error('One recipe only')
  const next=await read(merge,coord)
  if(!next) throw Error('Deletion denied')
  const prior=await read(base,coord)
  if(prior) {
    const retainsReferences=(prior.references??[]).every((reference,i)=>isDeepStrictEqual(reference,next.references?.[i]))
    const needsOwner=prior.editPolicy!=='open'||!isDeepStrictEqual(prior.citation,next.citation)||
      !isDeepStrictEqual(prior.creation,next.creation)||!retainsReferences
    if(needsOwner&&!ownerRevisionApproved(coord,base,head,merge))
      throw Error('Owner-only change requires separate authorization')
    for(const key of ['editPolicy','credit','rights','parent']){
      if(JSON.stringify(prior[key])!==JSON.stringify(next[key])) throw Error('Protected field changed')
    }
  } else if(next.parent) {
    if(next.parent.coord===coord||next.parent.rev.length!==40) throw Error('Invalid fork')
    git('merge-base','--is-ancestor',next.parent.rev,base)
    if(!await read(next.parent.rev,next.parent.coord)) throw Error('Missing parent')
  }
  return next
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const {coord}=await check(...process.argv.slice(2))
    console.log('Static checks passed for '+coord)
  } catch { console.error('Rejected. Check files, policy, ancestry and exact merge parents.'); process.exitCode=1 }
}
