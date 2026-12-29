import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {pageGaussians,pinGaussians,verifyGaussianPages} from './page-gaussians.mjs'
import {decodeGaussianPage} from '../gaussian-sets.js'
import {validate} from '../validate.mjs'
import {local} from '../recipe.mjs'

const pin=['--repo','sample/avatar','--rev','0123456789abcdef'.repeat(2)+'01234567']
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'wne-pages-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const write=(name,bytes)=>{
    const path=join(dir,name)
    writeFileSync(path,bytes)
    return path
  }
  const out=join(dir,'repository')
  const read=sha=>readFileSync(join(out,'gaussians',sha+'.bin'))
  const palette=write('joints.json','["Hips","Spine"]')
  const pack=(file,...options)=>pageGaussians(['coat',file,'--out',out,...options])
  return {dir,out,read,write,palette,pack}
}

function records(n=1){
  const raw=Buffer.alloc(n*40)
  for(let i=0;i<n;i++){
    const at=40*i
    // Scatter consecutive records in two distinct spatial clusters.
    raw.writeFloatLE(i%2?1:-1,at)
    raw.writeFloatLE(1,at+4)
    for(let k=12;k<24;k+=4)raw.writeFloatLE(.01,at+k)
    raw.writeUIntLE(i,at+24,3)
    raw.set([212,255,128,128,128,i%2,1-i%2,255,255,128,127,0,0],at+27)
  }
  return raw
}

test('CLI stages a local index, then pins and validates a weighted skin without source files',async t=>{
  const {out,write,palette,read}=fixture(t)
  const file=write('small.splat40',records(2))
  const cli=(...args)=>JSON.parse(execFileSync(process.execPath,['cli.mjs',...args]))
  const result=cli('page-gaussians','coat',file,'--out',out,'--joints',palette)
  assert.deepEqual(result,{index:join(out,'coat.pages.json'),count:2,pages:1,samples:2})
  assert(!readFileSync(result.index,'utf8').includes('revision'))
  rmSync(file)
  rmSync(palette)
  const fragment=cli('pin-gaussians',result.index,...pin)
  const set=fragment.gaussianSets.coat
  assert.equal(set.repository,pin[1])
  assert.equal(set.revision,pin[3])
  assert.equal(set.encoding,'paged-splat-lbs-v1')
  assert.deepEqual(fragment.skin,{gaussian:'coat',joints:['Hips','Spine']})
  assert.deepEqual(read(set.overview),records(2))
  assert.equal(set.pages[0].sha256,set.overview)
  assert.deepEqual(set.pages[0].bounds,[-1,1,0,1,1,0])
  const base=await local('1,-1',true)
  await validate({...base,gaussianSets:fragment.gaussianSets,animation:[],
    objects:[['coat','stone',0,0,0,1,1,1]],programs:{coat:'vertex(0,0,0);vertex(1,0,0);vertex(0,1,0);tri(0,1,2);'},
    characters:[{id:'Walker',rig:'humanoid-v1',position:[0,0,0],skins:[{object:0,...fragment.skin}]}]})
})

test('the documented Studio courier palette preserves the rig order and both toe indices',t=>{
  const {write,pack,read}=fixture(t)
  const palette='tools/courier-joints.json'
  const names=JSON.parse(readFileSync(palette))
  const docs=readFileSync('CHARACTERS.md','utf8').split("**For Studio's visiting courier**")[1]
  assert.deepEqual(JSON.parse(docs.split('```json')[1].split('```')[0]),names)
  assert.equal(names.length,22)
  const row=records()
  row.set([14,15,20,21,64,64,64,63],32)
  const fragment=pack(write('courier.splat40',row),'--joints',palette,...pin)
  const set=fragment.gaussianSets.coat
  const cloud=decodeGaussianPage(read(set.overview),set.encoding)
  assert.deepEqual([...cloud.jointIndices].map(i=>fragment.skin.joints[i]),
    ['RightArm','RightForeArm','LeftToeBase','RightToeBase'])
})

test('an invisible overview fails packing and pinning while transparent detail pages remain valid',t=>{
  const {write,out,pack,palette}=fixture(t)
  const bytes=records(65537)
  for(let at=0;at<bytes.length;at+=40){
    bytes.writeFloatLE(0,at) // one Morton cell preserves input order
    bytes[at+27]=0
  }
  const plain=bytes.subarray(0,32)
  assert.throws(()=>pack(write('blank.splat',plain)),/No visible splats/)
  // The first full page gets 32,767 samples. Its middle row is skipped.
  bytes[40*16383+27]=255
  assert.throws(()=>pack(write('sparse.splat40',bytes),'--joints',palette),/No visible splats/)
  assert.deepEqual(readdirSync(join(out,'gaussians')),[])
  const sha256=hash(plain)
  writeFileSync(join(out,'gaussians',sha256+'.bin'),plain)
  const index=write('repository/invalid.pages.json',JSON.stringify({name:'old',encoding:'paged-splat-v1',
    count:1,overview:sha256,pages:[{sha256,count:1,samples:1,bounds:[0,1,0,0,1,0]}]}))
  assert.throws(()=>pinGaussians([index,...pin]),/No visible splats/)
  bytes[40*16383+27]=0
  bytes[40*65536+27]=255
  const result=pack(write('visible.splat40',bytes),'--joints',palette,...pin)
  assert.equal(result.gaussianSets.coat.count,65537)
})

test('Morton paging keeps every record, including sidecars, and samples each page in midpoint order',t=>{
  const {out,write,read,palette,pack}=fixture(t)
  const n=65537,raw=records(n),source=Buffer.alloc(n*32),weights=Buffer.alloc(n*8)
  for(let i=0;i<n;i++){
    raw.copy(source,32*i,40*i,40*i+32)
    raw.copy(weights,8*i,40*i+32,40*i+40)
  }
  const result=pack(write('test.splat',source),'--joints',palette,'--weights',write('skin.bin',weights),...pin)
  const set=result.gaussianSets.coat
  assert.deepEqual(set.pages.map(p=>p.count),[32768,32768,1])
  assert.deepEqual(set.pages[0].bounds,[-1,1,0,-1,1,0])
  assert.deepEqual(verifyGaussianPages(out,set,result.skin.joints),{count:n,pages:3,samples:65536})
  const overview=read(set.overview),seen=new Uint8Array(n)
  let position=0
  for(const page of set.pages){
    const bytes=read(page.sha256)
    assert.equal(hash(bytes),page.sha256)
    for(let k=0;k<page.count;k++){
      const id=bytes.readUIntLE(40*k+24,3)
      seen[id]++
      assert.ok(bytes.subarray(k*40,k*40+40).equals(raw.subarray(id*40,id*40+40)))
    }
    for(let j=0;j<page.samples;j++){
      const at=40*Math.floor((j+.5)*page.count/page.samples)
      assert.ok(bytes.subarray(at,at+40).equals(overview.subarray(position,position+40)))
      position+=40
    }
  }
  assert.ok(seen.every(value=>value===1))
  assert.equal(position,65536*40)
  assert.deepEqual(pack(write('test.splat40',raw),'--joints',palette,...pin),result)
})

test('binary little-endian 3DGS PLY streams by property name, including a partial final block',t=>{
  const {write,read,pack}=fixture(t)
  const names='y z x scale_1 scale_2 scale_0 f_dc_2 f_dc_0 f_dc_1 rot_3 rot_0 rot_2 rot_1 opacity f_rest_1'.split(' ')
  const header=n=>['ply','format binary_little_endian 1.0','element vertex '+n,...names.map(name=>
    'property float '+name),'end_header',''].join('\r\n')
  const row=Buffer.alloc(names.length*4)
  const values=[1,2,3,Math.log(2),Math.log(3),0,-2,0,2,0,3,0,0,0,9]
  values.forEach((value,i)=>row.writeFloatLE(value,4*i))
  const n=32769,bytes=Buffer.concat([Buffer.from(header(n)),Buffer.alloc(row.length*n,row)])
  const result=pack(write('model.ply',bytes),...pin)
  assert.deepEqual(result.skin,{gaussian:'coat'})
  const set=result.gaussianSets.coat
  assert.equal(set.encoding,'paged-splat-v1')
  assert.deepEqual(set.pages.map(page=>page.count),[32768,1])
  const cloud=decodeGaussianPage(read(set.pages[1].sha256),set.encoding)
  assert.deepEqual([...cloud.positions],[3,1,2])
  assert.deepEqual([...cloud.colors],[128,255,0,128])
  assert.deepEqual([...cloud.rotations],[0,0,0,1])
  for(const [i,x] of cloud.scales.entries())assert.ok(Math.abs(x-i-1)<1e-5)
  assert.throws(()=>pack(write('short.ply',bytes.subarray(0,-1))),/size/)
  assert.throws(()=>pack(write('many.ply',header(268435457))),/268,435,456/)
  assert.throws(()=>pack(write('ascii.ply',header(1).replace('binary_little_endian','ascii'))),/binary/)
})

test('local verification rejects bad bounds, swapped overview and corrupt data without overwriting files',t=>{
  const {write,pack,out}=fixture(t)
  const file=write('one.splat',records().subarray(0,32))
  const {index}=pack(file)
  const set=pinGaussians([index,...pin]).gaussianSets.coat
  assert.deepEqual(verifyGaussianPages(out,set),{count:1,pages:1,samples:1})
  const edited=structuredClone(set)
  edited.pages[0].bounds[0]-=1
  assert.throws(()=>verifyGaussianPages(out,edited),/bounds mismatch/)
  assert.throws(()=>verifyGaussianPages(out,{...set,overview:'0'.repeat(64)}),/overview/)
  const blob=join(out,'gaussians',set.overview+'.bin')
  const bad=Buffer.alloc(32,42)
  writeFileSync(blob,bad)
  assert.throws(()=>pinGaussians([index,...pin]),/digest mismatch/)
  assert.throws(()=>pack(file),/Refusing to replace/)
  assert.deepEqual(readFileSync(blob),bad)
  assert(!readdirSync(out).some(file=>file.startsWith('.wne-pages-')))
})

test('bad palette, pin, lengths and invalid final rows fail before any pages are published',t=>{
  const {write,out,palette,pack}=fixture(t)
  const file=write('pair.splat40',records(2))
  const single=write('plain.splat',records().subarray(0,32))
  const joints=['--joints',palette]
  assert.throws(()=>pack(file),/joints/)
  assert.throws(()=>pack(single,...joints),/joints/)
  assert.throws(()=>pack(file,...joints,'--weights',single),/already/)
  assert.throws(()=>pack(single,...joints,'--weights',single),/eight bytes/)
  assert.throws(()=>pack(write('short.splat40',Buffer.alloc(39)),...joints),/40-byte/)
  assert.throws(()=>pageGaussians(['constructor',file,'--out',out]),/valid/)
  for(const names of [[],['Alien'],['Head','Head']])
    assert.throws(()=>pack(file,'--joints',write('invalid.json',JSON.stringify(names))),/joint/)
  for(const args of [['--repo','owner/repo'],['--rev',pin[3]],['--repo','../bad','--rev',pin[3]],
    ['--repo','sample/avatar','--rev','main'],['--repo','sample/avatar','--rev','0'.repeat(40)]])
    assert.throws(()=>pack(file,...joints,...args),/commit ID/)
  const n=32769,raw=records(n),last=(n-1)*40
  for(const [edit,error] of [[b=>b.writeFloatLE(NaN,last),/position/],
    [b=>b.writeFloatLE(0,last+16),/scale/],[b=>b.fill(128,last+28,last+32),/rotation/],
    [b=>b[last+36]=121,/weight/],[b=>b[last+32]=2,/joint/]]){
    const bad=Buffer.from(raw)
    edit(bad)
    assert.throws(()=>pack(write('bad.splat40',bad),...joints),error)
  }
  assert.deepEqual(readdirSync(join(out,'gaussians')),[])
  assert.deepEqual(readdirSync(out),['gaussians'])
})
