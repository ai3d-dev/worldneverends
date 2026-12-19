import {library} from './library.js'

// This accepts literal model data only. No evaluator macros, paths, user
// variables, imports, dynamic counts, comprehensions, or executable callbacks.
export class GeometryInputError extends Error {}

const reviewed=new Set(library.trim().split('\n').slice(1))
function check(ok){
  if(!ok)throw new GeometryInputError('Outside bounded WNE Forms subset')
}

function validateLine(expression,budget){
  // Tokenize at the current offset. Whitespace never merges two tokens.
  const lex=/ *(?:-?(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,9})?|[a-z][a-z0-9_]*|"[a-z]+"|[(),=\[\]|])/y
  let i=0,tokens=[]
  while(i<expression.length){
    lex.lastIndex=i
    const token=lex.exec(expression)
    check(token)
    tokens.push(token[0].trim())
    i=lex.lastIndex
  }
  i=0
  const accept=t=>tokens[i]===t&&!!(++i)
  const take=t=>check(accept(t))
  function choice(...options){
    const t=tokens[i++]
    check(options.includes(t))
    return t
  }
  function num(min=-100000,max=100000){
    const n=Number(tokens[i++])
    check(n>=min&&n<=max)
    return n
  }
  const pos=()=>num(.001)
  function count(lo,hi){
    const n=num(lo,hi)
    check(Number.isInteger(n))
    return n
  }
  function option(key,fn){
    if(tokens[i]!==','||tokens[i+1]!==key)return
    i+=2
    take('=')
    return fn()
  }
  function list(min,max,item){
    take('[')
    let n=0
    do{ check(++n<=max); item() }while(accept(','))
    check(n>=min)
    take(']')
    return n
  }
  function vector(fn=num,size=3){
    take('(')
    fn()
    for(let j=1;j<size;j++){take(',');fn()}
    take(')')
  }
  const point=()=>vector(), pair=()=>vector(num,2)
  const rgb=()=>vector(()=>num(0,1))
  const flag=()=>choice('true','false')
  function path(){
    if(tokens[i]==='[')return list(2,48,point)
    const op=choice('bezier','nurbs')
    take('(')
    list(op==='bezier'?2:4,12,point)
    if(op==='nurbs')option('degree',()=>count(2,3))
    option('segs',()=>count(3,48))
    take(')')
  }
  function solid(){
    const shape=choice('box','cyl','cone','sphere','torus')
    take('(')
    pos()
    if(shape!=='sphere'){
      take(',')
      if(shape==='cone')num(0)
      else pos()
    }
    if(shape==='box'||shape==='cone'){take(',');pos()}
    if(shape!=='box')option('segs',()=>count(3,32))
    if(shape==='sphere'||shape==='torus')option('rings',()=>count(3,32))
    take(')')
    return shape
  }
  function primitive(){
    const shape=tokens[i]
    if(!['sheet','loft','extrude2d','revolve','sweep','tube'].includes(shape))return solid()
    i++
    take('(')
    if(shape==='sheet'||shape==='loft'){
      let columns
      const sheet=shape==='sheet'
      list(2,sheet?24:16,()=>{
        if(!sheet){take('(');num();take(',')}
        const n=list(sheet?2:3,sheet?24:48,sheet?point:pair)
        check(!columns||columns===n)
        columns=n
        if(!sheet)take(')')
      })
      if(sheet){
        take(',');choice('t','thickness');take('=');pos()
        option('wrap_u',flag)
      }else option('exact',flag)
    }else if(shape==='tube'){
      path();take(',');take('r');take('=');pos()
      option('segs',()=>count(6,16))
    }else if(shape==='sweep'){
      list(3,16,pair);take(',');path()
      option('twist',()=>num(-360,360))
      option('scale_end',()=>num(.01,10))
    }else if(shape==='extrude2d'){
      list(3,64,pair);take(',');num();take(',');num()
    }else{
      list(2,32,pair)
      option('segs',()=>count(3,32))
    }
    take(')')
    return shape
  }
  const shape=primitive()
  let edits=0,transforms=0
  const used=new Set()
  while(accept('|')){
    const op=choice('rot','scale','move','smooth','flat','unwrap','vcolor','tangents',
      'bevel','subsurf','cut','add','intersect','deform')
    check(++edits<=9)
    take('(')
    if(['rot','scale','move'].includes(op)){
      check(++transforms<=3)
      const value=op==='scale'?()=>num(.001,100):num
      value();take(',');value();take(',');value()
    }else{
      if((op==='flat'&&used.has('smooth'))||(op==='smooth'&&used.has('flat')))
        throw new GeometryInputError('Choose either smooth or flat shading')
      check(!used.has(op));used.add(op)
      if(op==='smooth'){
        num(0,180)
        option('weighted',flag)
      }else if(op==='unwrap'){
        check(++budget.unwrap<=8)
        optionArgs()
      }else if(op==='vcolor'){
        if(accept('color')){take('=');rgb()}
        else{
          take('low');take('=');rgb();take(',');take('high');take('=');rgb()
          option('axis',()=>choice('x','y','z'))
        }
      }else if(op!=='flat'&&op!=='tangents'){
        if(edits!==1)throw new GeometryInputError('Place one topology operation directly after the base shape')
        check(['box','cyl','cone'].includes(shape))
        if(op==='bevel'){
          check(shape==='box')
          choice('all','vertical','top_rim','bottom_rim');take(',');pos()
          option('segs',()=>count(1,4))
        }else if(op==='subsurf'){
          check(shape==='box')
          count(1,2)
          option('crease',flag)
        }else if(op==='deform'){
          const mode=choice('"twist"','"bend"','"taper"')
          option('axis',()=>choice('x','y','z'))
          if(mode==='"taper"')option('factor',()=>num(-.85,2))
          else option('angle',()=>num(-180,180))
          option('subdivs',()=>count(1,5))
        }else{
          check(++budget.booleans<=8&&shape==='box')
          check(['box','cyl','cone'].includes(solid()))
          option('at',point)
        }
      }
    }
    take(')')
  }
  check(i===tokens.length)
  function optionArgs(){
    if(tokens[i]===')')return
    take('angle');take('=');num(1,179)
    option('margin',()=>num(0,.2))
  }
}

export function validatePipe(source){
  check(typeof source==='string'&&source.length<=32768&&!/[^\x20-\x7e\n\r]/.test(source)&&!/\r(?!\n)/.test(source))
  const lines=source.split('\n').map(s=>s.trim()).filter(Boolean)
  check(lines.shift()==='units("mm")'&&lines.length&&lines.length<=96)
  const names=new Set(),budget={booleans:0,unwrap:0}
  for(const line of lines){
    const match=/^([a-zA-Z][a-zA-Z0-9_]{0,47}) *= *(.+)$/.exec(line)
    check(match&&!names.has(match[1])&&!(match[1] in Object.prototype))
    names.add(match[1])
    if(!reviewed.has(line))validateLine(match[2],budget)
  }
  return [...names]
}
