// JavaScript-shaped notation for game logic. Parse only this grammar. The
// private instruction stream cannot load code, reference host objects or
// dispatch a command. The player decides what to apply after a successful run.
const events=new Map(Object.entries({
  onStart:'start',onClick:'click',onEnter:'enter',onLeave:'leave',onTimer:'timer',onAction:'action'
}))
const commands=new Map(Object.entries({
  message:['text'],addScore:['points'],travel:['view'],after:['seconds','timer'],cancel:['timer'],
  firework:['horizontal','altitude','horizontal','shell','color','radius'],openApp:['app'],
  move:['target','offset','offset','offset'],rotate:['target','degrees'],
  show:['target'],hide:['target'],toggle:['target'],reset:['target']
}))
const inputs=new Set(['score','object','x','y','z'])
const reserved=new Set('let const if else function return true false world state null undefined this var for while new import export async await class eval Function'.split(' '))
const validName=k=>/^[A-Za-z_]\w{0,63}$/.test(k)&&k!=='prototype'&&!Object.hasOwn(Object.prototype,k)
const plain=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/
const precedence=new Map([['||',1],['&&',2],['==',3],['!=',3],['===',3],['!==',3],
  ['<',4],['<=',4],['>',4],['>=',4],['+',5],['-',5],['*',6],['/',6],['%',6]])
function check(ok,message,line){
  if(!ok)throw Error('World script'+(line?' line '+line:'')+': '+message)
}
function scalar(value,line){
  check(typeof value==='boolean'||Number.isFinite(value)&&Math.abs(value)<=1e12||
    typeof value==='string'&&value.length<=256&&value.isWellFormed()&&!plain.test(value)&&!/[\t\r\n]/.test(value),
    'expected boolean, number within ±1e12 or plain string up to 256 characters',line)
  return value
}
function argument(kind,value,line){
  const n=Number.isFinite(value)
  switch(kind){
    case 'text':check(typeof value==='string'&&value.trim()&&value.length<=160,'message needs 1–160 characters',line);break
    case 'points':check(Number.isInteger(value)&&Math.abs(value)<=1000,'points must be an integer within ±1000',line);break
    case 'seconds':check(n&&value>=.1&&value<=3600,'delay must be 0.1–3600 seconds',line);break
    case 'offset':check(n&&Math.abs(value)<=100,'move offsets must be within ±100 metres',line);break
    case 'degrees':check(n&&Math.abs(value)<=360,'rotation must be within ±360 degrees',line);break
    case 'horizontal':check(n&&Math.abs(value)<=10000,'firework x and z must be within ±10000 metres',line);break
    case 'altitude':check(n&&value>=10&&value<=240,'firework y must be 10–240 metres',line);break
    case 'shell':check(['peony','willow','ring','palm','crackle','heart'].includes(value),'expected peony, willow, ring, palm, crackle or heart',line);break
    case 'color':check(typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value),'expected a #RRGGBB firework color',line);break
    case 'radius':check(n&&value>=15&&value<=85,'firework radius must be 15–85 metres',line);break
  }
}

function tokenize(source){
  check(typeof source==='string'&&source.length<=16384&&source.isWellFormed()&&!plain.test(source),
    'expected well-formed source up to 16384 characters')
  source=source.replace(/\r\n?/g,'\n')
  const re=/\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_]\w*|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|"(?:[^"\\\n]|\\["'\\])*"|'(?:[^'\\\n]|\\["'\\])*'|===|!==|=>|==|!=|<=|>=|\+\+|--|[-+*/%]=|&&|\|\||./sy
  const tokens=[]
  let line=1
  while(re.lastIndex<source.length){
    const raw=re.exec(source)[0]
    if(/^(?:\s|\/\/|\/\*)/.test(raw))line+=raw.split('\n').length-1
    else {
      check(raw!=='"'&&raw!=="'","invalid string (escape only quotes and backslashes)",line)
      tokens.push({raw,line})
      check(tokens.length<=8192,'too many tokens',line)
    }
  }
  tokens.push({raw:'',line})
  return tokens
}

// Compile references to local slots and direct jumps. There are no computed
// property reads, dynamic calls, closures, or exposed instruction addresses.
export function compileScript(source,{targets=[],views=[],apps=[],controls}={}){
  const tokens=tokenize(source),code=[],handlers=[],entries=[],calls=[],timers=[],seen=new Set()
  const functions=new Map(),fields=new Set(),names={target:new Set(targets),view:new Set(views),timer:new Set()}
  // Only a module has controls. App references resolve to literal names in
  // the recipe, never a URL, file, expression or platform object.
  names.app=new Set(['fireworks',...apps])
  const actions=controls&&new Set(controls),openApps=new Set(),transforms=new Map()
  let i=0,depth=0,scopes,slots,usesScore=false,usesFireworks=false
  const peek=()=>tokens[i].raw
  const line=()=>tokens[i].line
  function need(ok,message){check(ok,message,line())}
  function eat(t){if(peek()!==t)return false;i++;return true}
  function take(t){need(eat(t),'expected '+t)}
  function enter(){need(++depth<=40,'nesting limit exceeded')}
  function emit(op,arg,count,at=line()){
    const ins={op,arg,count,line:at}
    code.push(ins)
    return ins
  }
  function identifier(){
    const k=peek()
    need(validName(k)&&!reserved.has(k),'expected a non-reserved identifier')
    i++
    return k
  }
  function literal(){
    const s=peek()
    need(/^['"]/.test(s),'expected a string literal')
    i++
    return scalar(s.slice(1,-1).replace(/\\(.)/g,'$1'),line())
  }
  function declare(name,constant){
    const scope=scopes.at(-1)
    need(!scope.has(name),'duplicate variable '+name)
    need(slots<128,'too many local variables')
    scope.set(name,{slot:slots,constant})
    return slots++
  }
  function reference(write){
    if(eat('state')){
      take('.')
      const key=identifier()
      fields.add(key)
      need(fields.size<=128,'too many state fields')
      return ['state',key]
    }
    const key=identifier()
    for(let n=scopes.length-1;n>=0;n--){
      const item=scopes[n].get(key)
      if(item){
        need(!write||!item.constant,'cannot assign to const '+key)
        return ['local',item.slot]
      }
    }
    need(false,'unknown variable '+key)
  }
  function call(){
    const at=line(),key=identifier()
    take('(')
    let count=0
    if(!eat(')')){
      do {
        need(++count<=8,'too many arguments')
        expression()
      }while(eat(','))
      take(')')
    }
    calls.push(emit('call',key,count,at))
  }
  function atom(){
    const token=peek(),at=line()
    if(eat('(')){expression();take(')')}
    else if(eat('-')||eat('+')||eat('!')){expression(7);emit('unary',token,0,at)}
    else if(/^['"]/.test(token))emit('value',literal())
    else if(/^[\d.]/.test(token)){i++;emit('value',scalar(Number(token),at))}
    else if(eat('true')||eat('false'))emit('value',token==='true')
    else if(eat('world')){
      take('.')
      need(inputs.has(peek()),'expected world.score, object, x, y or z')
      usesScore||=peek()==='score'
      emit('input',tokens[i++].raw)
    }else if(tokens[i+1]?.raw==='(')call()
    else emit(...reference(false))
  }
  function expression(min=1){
    enter()
    atom()
    while(precedence.get(peek())>=min){
      const at=line(),op=tokens[i++].raw
      const branch=op==='&&'||op==='||'?emit(op):null
      expression(precedence.get(op)+1)
      if(branch)branch.arg=code.length
      else emit('binary',op,0,at)
    }
    if(min===1&&eat('?')){
      const no=emit('unless')
      expression()
      take(':')
      const end=emit('jump')
      no.arg=code.length
      expression()
      end.arg=code.length
    }
    depth--
  }
  function command(){
    const at=line()
    take('world');take('.')
    const key=identifier(),signature=commands.get(key)
    need(signature,'unknown command world.'+key)
    usesScore||=key==='addScore'
    usesFireworks||=key==='firework'
    take('(')
    let target
    const distances=[]
    for(const [index,kind] of signature.entries()){
      if(index)take(',')
      if(kind==='timer'||kind==='target'||kind==='view'||kind==='app'){
        const name=literal()
        if(kind==='timer')timers.push({name,line:at})
        else need(names[kind].has(name),'unknown '+kind+' '+name)
        if(kind==='target')target=name
        if(kind==='app')openApps.add(name)
        emit('value',name)
      }else {
        const start=code.length
        expression()
        // Check literals early and reserve worst-case travel for expressions.
        // At runtime we check every computed argument before accepting it.
        let value
        if(code[start].op==='value'){
          if(code.length===start+1)value=code[start].arg
          else if(code.length===start+2&&code[start+1].op==='unary'&&code[start+1].arg==='-')value=-code[start].arg
        }
        if(value!==undefined)argument(kind,value,at)
        if(kind==='offset')distances.push(value??100)
      }
    }
    if(target)transforms.set(target,Math.max(transforms.get(target)??0,Math.hypot(...distances)))
    take(')')
    emit('command',key,signature.length,at)
  }
  function assignment(){
    const at=line(),first=peek(),prefix=eat('++')||eat('--')
    const [kind,key]=reference(true)
    const op=prefix?first:peek()
    if(prefix||eat('++')||eat('--')){
      emit(kind,key)
      emit('unary','+',0,at)
      emit('value',1)
      emit('binary',op[0],0,at)
    }else {
      need(['=','+=','-=','*=','/=','%='].includes(op),'expected an assignment')
      i++
      if(op!=='=')emit(kind,key)
      expression()
      if(op!=='=')emit('binary',op[0],0,at)
    }
    emit(kind==='state'?'setState':'setLocal',key)
  }
  function endStatement(){
    need(eat(';')||peek()==='}'||!peek()||line()>tokens[i-1].line,'expected a semicolon or new line')
  }
  function action(){
    if(peek()==='world')command()
    else if(tokens[i+1]?.raw==='('){call();emit('drop')}
    else assignment()
  }
  function block(){
    take('{')
    scopes.push(new Map())
    while(!eat('}')){
      need(peek(),'unclosed block')
      statement(true)
    }
    scopes.pop()
  }
  function statement(inBlock=false){
    enter()
    if(peek()==='{')block()
    else if(eat('if')){
      take('(');expression();take(')')
      const no=emit('unless')
      statement()
      if(eat('else')){
        const end=emit('jump')
        no.arg=code.length
        statement()
        end.arg=code.length
      }else no.arg=code.length
    }else {
      if(eat('return')){
        if(peek()===';'||peek()==='}'||line()>tokens[i-1].line)emit('value',0)
        else if(peek()==='world'&&tokens[i+3]?.raw==='('){command();emit('value',0)}
        else expression()
        emit('return')
      }else if(peek()==='const'||peek()==='let'){
        need(inBlock,'declare variables inside a block')
        const constant=eat('const')
        if(!constant)take('let')
        const key=identifier()
        take('=')
        expression()
        emit('setLocal',declare(key,constant))
      }else action()
      endStatement()
    }
    depth--
  }
  function handler(){
    take('world');take('.')
    const event=events.get(identifier())
    need(event,'unknown world event')
    if(actions)need(['start','timer','action'].includes(event),'modules use onStart, onTimer and onAction')
    else need(event!=='action','onAction requires an app module')
    const h={event}
    take('(')
    if(event!=='start'){
      h.target=literal()
      if(event==='timer'){
        need(/^[A-Za-z][\w-]{0,63}$/.test(h.target)&&validName(h.target.replaceAll('-','_')),'invalid timer name')
        names.timer.add(h.target)
      }else if(event==='action')need(actions.has(h.target),'unknown control '+h.target)
      else need(names.target.has(h.target),'unknown target '+h.target)
      take(',')
      if(event==='enter'||event==='leave'||event==='click'&&peek()!=='('){
        h.radius=Number(peek())
        need(h.radius>=.25&&h.radius<=50,'expected radius between 0.25 and 50')
        i++;take(',')
      }
    }
    const id=event+':'+h.target
    need(!seen.has(id),'duplicate handler '+id)
    seen.add(id)
    need(handlers.length<128,'too many handlers')
    handlers.push(h)
    entries.push(code.length)
    take('(');take(')');take('=>')
    if(peek()==='{')block()
    else action()
    take(')')
    endStatement()
  }
  while(peek()){
    scopes=[new Map()]
    slots=0
    if(eat('function')){
      const name=identifier()
      need(!functions.has(name),'duplicate function '+name)
      take('(')
      if(!eat(')')){
        do {
          need(slots<8,'too many parameters')
          declare(identifier(),false)
        }while(eat(','))
        take(')')
      }
      functions.set(name,{entry:code.length,count:slots})
      block()
      eat(';')
    }else handler()
    emit('value',0);emit('return')
  }
  need(handlers.length,'expected a world event handler')
  if(actions)for(const name of actions)need(seen.has('action:'+name),'missing onAction handler for '+name)
  for(const ins of calls){
    const fn=functions.get(ins.arg)
    check(fn,'unknown function '+ins.arg,ins.line)
    check(fn.count===ins.count,'wrong argument count for '+ins.arg,ins.line)
    ins.arg=fn.entry
  }
  for(const item of timers)check(names.timer.has(item.name),'unknown timer '+item.name,item.line)
  return {handlers,usesScore,usesFireworks,transforms,openApps:[...openApps],run(index,state={},context={}){
    check(Number.isInteger(index)&&index>=0&&index<entries.length,'invalid handler index')
    return execute(code,entries[index],state,context)
  }}
}

function binary(op,a,b){
  switch(op){
    case '+':return a+b
    case '-':return a-b
    case '*':return a*b
    case '/':return a/b
    case '%':return a%b
    case '===':case '==':return a===b
    case '!==':case '!=':return a!==b
    case '<':return a<b
    case '<=':return a<=b
    case '>':return a>b
    case '>=':return a>=b
  }
}

// The state and output queue are transactional. Even a recursive helper
// cannot grow the native stack or commit partial work after a limit error.
function execute(code,pc,initial,context){
  const values=[],frames=[],out=[],state=new Map(),world=new Map()
  for(const [k,v] of Object.entries(initial)){
    check(validName(k)&&state.size<128,'invalid state field or field count')
    state.set(k,scalar(v))
  }
  for(const k of inputs){
    const v=Object.hasOwn(context,k)?context[k]:k==='object'?-1:0
    check(Number.isFinite(v),'invalid world input '+k)
    world.set(k,scalar(v))
  }
  let locals=[],fuel=4096,travel=false,opened=false
  for(;;){
    const {op,arg,count,line}=code[pc++]
    check(--fuel>=0,'instruction limit exceeded',line)
    switch(op){
      case 'value':values.push(arg);break
      case 'input':values.push(world.get(arg));break
      case 'state':values.push(state.get(arg)??0);break
      case 'setState':
        state.set(arg,values.pop())
        check(state.size<=128,'too many state fields',line)
        break
      case 'local':values.push(locals[arg]);break
      case 'setLocal':locals[arg]=values.pop();break
      case 'drop':values.pop();break
      case 'unary':{
        const a=values.pop()
        values.push(scalar(arg==='!'?!a:arg==='-'?-a:+a,line))
        break
      }
      case 'binary':{
        const b=values.pop(),a=values.pop()
        values.push(scalar(binary(arg,a,b),line))
        break
      }
      case 'jump':pc=arg;break
      case 'unless':if(!values.pop())pc=arg;break
      case '&&':case '||':
        if(Boolean(values.at(-1))===(op==='||'))pc=arg
        else values.pop()
        break
      case 'call':
        check(frames.length<16,'call depth limit exceeded',line)
        frames.push({pc,locals})
        locals=values.splice(values.length-count,count)
        pc=arg
        break
      case 'return':{
        if(!frames.length)return {state:Object.fromEntries(state),commands:out}
        const caller=frames.pop()
        locals=caller.locals
        pc=caller.pc
        break
      }
      case 'command':{
        check(out.length<32,'command limit exceeded',line)
        const args=values.splice(values.length-count,count)
        commands.get(arg).forEach((kind,j)=>argument(kind,args[j],line))
        if(arg==='addScore')world.set('score',Math.max(0,Math.min(999999,world.get('score')+args[0])))
        if(arg==='travel'){
          check(!travel,'only one travel per event',line)
          travel=true
        }
        if(arg==='openApp'){
          check(!opened,'only one openApp per event',line)
          opened=true
        }
        out.push({type:arg,args})
        break
      }
    }
  }
}
