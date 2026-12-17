// Mesh language v1. No dynamic code generation, object access, imports or I/O.
// Only numeric values cross expression boundaries. Source names use Map keys.
export const meshLimits = Object.freeze({
  source:131072, tokens:32768, depth:32, fuel:5000000, scratch:65536,
  vertices:100000, triangles:180000, edges:100000, channels:8
})
const L=meshLimits
function requireMesh(ok,why) { if(!ok) throw Error('Mesh: '+why) }
function number(x) {
  requireMesh(Number.isFinite(x)&&Math.abs(x)<=1e12,'non-finite or oversized value')
  return x
}
function integer(x,min,max) {
  requireMesh(Number.isInteger(x)&&min<=x&&x<=max,'integer out of range')
  return x
}
function mix(a) {
  a=Math.imul(a^(a>>>16),0x7feb352d)
  a=Math.imul(a^(a>>>15),0x846ca68b)
  return (a^(a>>>16))>>>0
}
const lerp=(a,b,t)=>a+(b-a)*t
function noise(seed,x,y,z) {
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
  const smooth=t=>t*t*(3-2*t)
  const u=smooth(x-i),v=smooth(y-j),w=smooth(z-k)
  const at=(a,b,c)=>mix(seed^Math.imul(a,73856093)^Math.imul(b,19349663)^Math.imul(c,83492791))/4294967296
  const row=(b,c)=>lerp(at(i,b,c),at(i+1,b,c),u)
  const plane=c=>lerp(row(j,c),row(j+1,c),v)
  return lerp(plane(k),plane(k+1),w)
}
const math=new Map([
  ...'sin cos tan asin acos atan sqrt cbrt abs floor ceil round sign exp log'.split(' ').map(k=>[k,Math[k]]),
  ['atan2',Math.atan2],['pow',Math.pow],['min',Math.min],['max',Math.max],
  ['lerp',lerp],['clamp',(x,a,b)=>Math.max(a,Math.min(x,b))],
  ['fract',x=>x-Math.floor(x)],['hypot',(x,y,z)=>Math.hypot(x,y,z)]
])
const calls=new Map(Object.entries({
  material:1,vertex:3,count:0,vx:1,vy:1,vz:1,setpos:4,edge:2,tri:3,quad:4,normal:3,uv:2,color:3,rand:0,noise:3,
  px:1,py:1,pz:1,nx:1,ny:1,nz:1,idx:1,nv:0,ni:0
}))
const inputNames=new Set('px py pz nx ny nz idx nv ni'.split(' '))
const reserved=new Set(['let','array','for','in','if','else','fn','return','pi','seed','attr',...math.keys(),...calls.keys()])
const prec=new Map([['||',1],['&&',2],['==',3],['!=',3],['<',4],['<=',4],['>',4],['>=',4],['+',5],['-',5],['*',6],['/',6],['%',6]])
const identifier=/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/
function parse(source) {
  requireMesh(typeof source==='string'&&source.length<=L.source&&!/[^\t\r\n -~]/.test(source),'source format or size')
  const re=/\s+|\/\/[^\r\n]*|#[^\r\n]*|[a-zA-Z_]\w*|(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?|\.\.|==|!=|<=|>=|&&|\|\||./g
  const ts=[]
  for(const [t] of source.matchAll(re)) {
    if(!/^\s|^\/\/|^#/.test(t)) ts.push(t)
    requireMesh(ts.length<=L.tokens,'token limit')
  }
  let i=0,slots=0,depth=0,channels=0
  const functions=new Map(), attrs=new Map(), inputs=new Set()
  const scopes=[new Map()]
  const peek=()=>ts[i]
  function need(ok,msg) { if(!ok) throw Error('Mesh token '+(i+1)+': '+msg) }
  function eat(t) {if(peek()===t){i++;return true}return false}
  function take(t) {need(eat(t),'expected '+t)}
  function name() {need(i<ts.length&&identifier.test(peek()),'expected identifier');return ts[i++]}
  function declare(k,type='value') {
    const scope=scopes.at(-1)
    need(!reserved.has(k)&&!functions.has(k)&&!scope.has(k),'reserved or duplicate name '+k)
    const v={id:slots++,type}
    scope.set(k,v)
    return v.id
  }
  function lookup(k) {
    for(let j=scopes.length-1;j>=0;j--) if(scopes[j].has(k))return scopes[j].get(k)
    need(false,'unknown variable '+k)
  }
  function enter() { need(++depth<=L.depth,'nesting limit') }
  function args(read) {
    const a=[]
    if(!eat(')')) {
      do {need(a.length<16,'argument limit');a.push(read())}while(eat(','))
      take(')')
    }
    return a
  }
  function call(k) {
    const f=functions.get(k), mathFn=math.get(k)
    let key
    if(inputNames.has(k)||k==='attr') {
      key=name()
      if(k==='attr') need(!Object.hasOwn(Object.prototype,key)&&!['prototype','position','normal','uv','color','index','instanceMatrix','instanceColor'].includes(key),'reserved attribute')
      else inputs.add(key)
      if(peek()!==')'){take(',');need(peek()!==')','empty argument')}
    }
    const a=args(()=>expr())
    if(k==='attr') {
      need(a.length>=1&&a.length<=4,'attribute width')
      if(!attrs.has(key)) {
        channels+=a.length
        need(channels<=L.channels,'attribute budget')
        attrs.set(key,a.length)
      }
      need(attrs.get(key)===a.length,'inconsistent attribute')
    } else need(a.length===(f?.params.length??mathFn?.length??calls.get(k)),'unknown function or wrong argument count: '+k)
    return {op:'call',k,key,f,mathFn,a}
  }
  function atom() {
    if(eat('(')){const a=expr();take(')');return a}
    if(eat('-'))return {op:'neg',a:expr(7)}
    if(eat('!'))return {op:'not',a:expr(7)}
    if(eat('+'))return expr(7)
    if(i<ts.length&&/^[\d.]/.test(peek()))return {op:'num',x:number(Number(ts[i++]))}
    const k=name()
    if(k==='pi')return {op:'num',x:Math.PI}
    if(k==='seed')return {op:'seed'}
    if(eat('('))return call(k)
    const {id,type}=lookup(k)
    if(type==='array'){take('[');const a=expr();take(']');return {op:'read',id,a}}
    return {op:'get',id}
  }
  function expr(min=1) {
    enter()
    let node=atom(), chain=0
    while(prec.get(peek())>=min) {
      need(++chain<=L.depth,'expression too long')
      const op=ts[i++]
      node={op,a:node,b:expr(prec.get(op)+1)}
    }
    depth--
    return node
  }
  function block(inFn) {
    enter()
    take('{')
    scopes.push(new Map())
    const body=[]
    while(!eat('}')) body.push(statement(inFn))
    scopes.pop()
    depth--
    return body
  }
  function statement(inFn) {
    if(eat('let')) {
      const k=name();take('=');const a=expr();take(';')
      return {op:'set',id:declare(k),a}
    }
    if(eat('array')) {
      const k=name();take('[');const a=expr();take(']');take(';')
      return {op:'array',id:declare(k,'array'),a}
    }
    if(eat('if')) {
      take('(');const a=expr();take(')')
      const yes=block(inFn),no=eat('else')?block(inFn):[]
      return {op:'if',a,yes,no}
    }
    if(eat('for')) {
      const k=name();take('in');const a=expr();take('..');const b=expr()
      scopes.push(new Map())
      const id=declare(k,'counter'),body=block(inFn)
      scopes.pop()
      return {op:'for',id,a,b,body}
    }
    if(eat('return')) {
      need(inFn,'return outside function')
      const a=expr();take(';')
      return {op:'return',a}
    }
    const k=name()
    if(eat('(')){const node=call(k);take(';');return node}
    const {id,type}=lookup(k)
    need(type!=='counter','immutable loop counter')
    let at
    if(type==='array'){take('[');at=expr();take(']')}
    take('=');const a=expr();take(';')
    return {op:at?'write':'set',id,at,a}
  }
  const body=[]
  while(i<ts.length) {
    if(!eat('fn')){body.push(statement(false));continue}
    const k=name()
    need(!reserved.has(k)&&!functions.has(k)&&!scopes[0].has(k),'reserved function name')
    take('(')
    scopes.push(new Map())
    const params=args(()=>declare(name()))
    const fnBody=block(true)
    scopes.pop()
    // Register after parsing. The call graph is acyclic.
    functions.set(k,{params,body:fnBody})
  }
  need(body.length,'empty program')
  return {body,slots,attrs,inputs}
}

export function checkMesh(source) {
  const {inputs}=parse(source)
  return {inputs:[...inputs]}
}

export function buildMesh(source,{seed=0,inputs=[]}={}) {
  const program=parse(source)
  const parts=new Map(inputs.map(p=>[p.name,p]))
  for(const key of program.inputs) requireMesh(parts.has(key),'unknown input '+key)
  let fuel=L.fuel, scratch=0, callDepth=0
  const vars=new Float64Array(program.slots), arrays=[]
  let slot=0, faceMaterials
  const position=[], index=[], edges=[], normal=[], uv=[], color=[]
  const attrs=new Map(Array.from(program.attrs.keys(),k=>[k,[]]))
  let state=seed>>>0
  const charge=(n=1)=>{fuel-=n;requireMesh(fuel>=0,'fuel exhausted')}
  function access(id,at) {
    const buf=arrays[id]
    requireMesh(buf,'array unavailable')
    return integer(at,0,buf.length-1)
  }
  function append(buf,a) {
    requireMesh(buf.length===a.length*(position.length/3-1),'provide attributes once per vertex in order')
    buf.push(...a)
    return 0
  }
  function invoke(node) {
    const {k,key,f,mathFn}=node
    const a=node.a.map(value)
    if(f) {
      requireMesh(++callDepth<=L.depth,'call depth')
      for(let i=0;i<a.length;i++)vars[f.params[i]]=a[i]
      const out=run(f.body)
      callDepth--
      return out??0
    }
    if(mathFn)return number(mathFn(...a))
    if(inputNames.has(k)) {
      const p=parts.get(key)
      if(k==='nv')return p.position.length/3
      if(k==='ni')return p.index.length
      if(k==='idx')return number(p.index[integer(a[0],0,p.index.length-1)])
      const data=k[0]==='p'?p.position:p.normal
      requireMesh(data,'input has no normals')
      return number(data[integer(a[0],0,data.length/3-1)*3+'xyz'.indexOf(k[1])])
    }
    switch(k) {
      case 'rand': return mix(state=state+1>>>0)/4294967296
      case 'noise': charge(15);return noise(seed,...a)
      case 'count':return position.length/3
      case 'vx':
      case 'vy':
      case 'vz':return position[3*integer(a[0],0,position.length/3-1)+'xyz'.indexOf(k[1])]
      case 'setpos': {
        const i=3*integer(a[0],0,position.length/3-1)
        for(let j=0;j<3;j++){
          requireMesh(Math.abs(a[j+1])<=10000,'vertex bounds')
          position[i+j]=a[j+1]
        }
        return a[0]
      }
      case 'vertex': {
        const id=position.length/3
        requireMesh(id<L.vertices&&a.every(v=>Math.abs(v)<=10000),'vertex budget or bounds')
        position.push(...a)
        return id
      }
      case 'normal': {
        const len=Math.hypot(...a)
        requireMesh(len>1e-12,'zero normal')
        return append(normal,a.map(t=>t/len))
      }
      case 'uv':return append(uv,a)
      case 'color':
        requireMesh(a.every(v=>v>=0&&v<=1),'color outside 0..1')
        return append(color,a)
      case 'attr':return append(attrs.get(key),a)
      case 'material':
        slot=integer(a[0],0,15)
        faceMaterials??=new Uint8Array(L.triangles)
        return slot
      case 'edge':
      case 'tri':
      case 'quad':
        for(const i of a)integer(i,0,L.vertices-1)
        if(k==='edge'){
          requireMesh(edges.length<2*L.edges,'edge budget')
          edges.push(...a)
        } else {
          requireMesh(index.length+(k==='tri'?3:6)<=3*L.triangles,'triangle budget')
          if(faceMaterials) {
            faceMaterials[index.length/3]=slot
            if(k==='quad')faceMaterials[index.length/3+1]=slot
          }
          index.push(a[0],a[1],a[2])
          if(k==='quad')index.push(a[0],a[2],a[3])
        }
        return 0
      default:throw Error('Invalid mesh instruction')
    }
  }
  let valueDepth=0
  function value(n) {
    requireMesh(++valueDepth<=128,'expression depth')
    const x=evaluate(n)
    valueDepth--
    return x
  }
  function evaluate(n) {
    charge()
    switch(n.op) {
      case 'call':return invoke(n)
      case 'num':return n.x
      case 'seed':return seed>>>0
      case 'get':return vars[n.id]
      case 'read':return arrays[n.id][access(n.id,value(n.a))]
      case 'neg':return -value(n.a)
      case 'not':return +!value(n.a)
    }
    const a=value(n.a)
    if(n.op==='&&')return +(!!a&&!!value(n.b))
    if(n.op==='||')return +(!!a||!!value(n.b))
    const b=value(n.b)
    switch(n.op) {
      case '+':return number(a+b)
      case '-':return number(a-b)
      case '*':return number(a*b)
      case '/':return number(a/b)
      case '%':return number(a%b)
      case '>':return +(a>b)
      case '<':return +(a<b)
      case '<=':return +(a<=b)
      case '>=':return +(a>=b)
      case '==':return +(a===b)
      case '!=':return +(a!==b)
      default:throw Error('Invalid mesh expression')
    }
  }
  function run(list) {
    for(const n of list) {
      charge()
      switch(n.op) {
        case 'array': {
          const size=integer(value(n.a),1,L.scratch)
          scratch+=size
          requireMesh(scratch<=L.scratch,'scratch budget')
          charge(size)
          arrays[n.id]=new Float64Array(size)
          break
        }
        case 'set':vars[n.id]=value(n.a);break
        case 'write':arrays[n.id][access(n.id,value(n.at))]=value(n.a);break
        case 'call':invoke(n);break
        case 'return':return value(n.a)
        case 'if': {
          const out=run(value(n.a)?n.yes:n.no)
          if(out!==undefined)return out
          break
        }
        case 'for': {
          const start=integer(value(n.a),-L.fuel,L.fuel),end=integer(value(n.b),-L.fuel,L.fuel)
          requireMesh(end-start<=fuel,'loop exceeds fuel')
          for(let j=start;j<end;j++){
            charge()
            vars[n.id]=j
            const out=run(n.body)
            if(out!==undefined)return out
          }
        }
      }
    }
  }
  requireMesh(Number.isSafeInteger(seed),'invalid seed')
  run(program.body)
  const count=position.length/3
  requireMesh(count&&index.every(i=>i<count)&&edges.every(i=>i<count),'empty geometry or invalid index')
  const out={position:new Float32Array(position),index:new Uint32Array(index),fuel:L.fuel-fuel}
  if(faceMaterials)out.faceMaterials=faceMaterials.slice(0,index.length/3)
  if(edges.length)out.edges=new Uint32Array(edges)
  function channel(buf,size) {
    requireMesh(buf.length===count*size,'incomplete vertex attributes')
    return new Float32Array(buf)
  }
  if(uv.length)out.uv=channel(uv,2)
  if(color.length)out.color=channel(color,3)
  out.normal=normal.length?channel(normal,3):computeNormals(out.position,index)
  if(attrs.size)out.attributes=Object.fromEntries([...attrs].filter(([,buf])=>buf.length).map(([key,buf])=>{
    const size=program.attrs.get(key)
    return [key,{size,array:channel(buf,size)}]
  }))
  return out
}

function computeNormals(p,index) {
  const normals=new Float32Array(p.length)
  for(let i=0;i<index.length;i+=3) {
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    for(const j of [a,b,c]){normals[j]+=nx;normals[j+1]+=ny;normals[j+2]+=nz}
  }
  for(let i=0;i<p.length;i+=3){
    const len=Math.hypot(normals[i],normals[i+1],normals[i+2])
    if(!len)normals[i+1]=1
    else for(let j=i;j<i+3;j++)normals[j]/=len
  }
  return normals
}
