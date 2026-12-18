const r=await (await fetch('/recipe')).json()
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
const menu=document.querySelector('select')
document.querySelector('h1').textContent=r.title
const {sin,cos}=Math
function rotate(v,a,b,angle){
  const c=cos(angle),s=sin(angle),x=v[a],y=v[b]
  v[a]=x*c-y*s
  v[b]=x*s+y*c
}
const corners=Array.from({length:8},(_,i)=>[i&1?1:-1,i&2?1:-1,i&4?1:-1])
function bounds(color,x,y,z,w,h,d,a=0,b=0,c=0){
  return [color,corners.map(([i,j,k])=>{
    const v=[i*w/2,j*h/2,k*d/2]
    rotate(v,0,1,c)
    rotate(v,2,0,b)
    rotate(v,1,2,a)
    return [x+v[0],y+v[1],z+v[2]]
  })]
}
const models=[]
// Attachments use joint-local coordinates. Show the whole character at its
// authored position instead of drawing those offsets at the world origin.
const attached=new Set()
for(const {position:[x,y,z],height=1.8,build=1,yaw=0,colors,attachments=[],skins=[]} of r.characters??[]){
  for(const {object} of skins)attached.add(object)
  for(const [index] of attachments)attached.add(index)
  const scale=height/1.8
  models.push(bounds(colors?.top??'#197372',x,y+height/2,z,.68*build*scale,height,.36*scale,0,yaw))
}
for(const [index,[,material,...transform]] of r.objects.entries()){
  if(attached.has(index))continue
  const m=r.materials[material]
  models.push(bounds(typeof m==='string'?m:m[0],...transform))
}
const views=[['Miniature',r.mini],['Spawn',r.spawn],...Object.entries(r.views)]
views.forEach(([name],i)=>menu.add(new Option(name,i)))
let x,y,z,yaw,pitch,ortho
function reset(){
  const i=menu.selectedIndex, v=views[i][1]
  ;[x,y,z,yaw,pitch]=v
  ortho=!i
  if(ortho){yaw=v[4];pitch=-v[5]}
  if(i===1)y+=1.65
  draw()
}
function draw(){
  const W=canvas.width=innerWidth,H=canvas.height=innerHeight
  const scale=ortho?Math.min(W,H)/r.mini[3]:H*.8
  for(const [color,vertices] of models){
    const p=vertices.map(([a,b,c])=>{
      const q=[a-x,b-y,c-z]
      rotate(q,2,0,-yaw)
      rotate(q,1,2,-pitch)
      const f=ortho?scale:scale/-q[2]
      return ortho||q[2]<-.02?[W/2+f*q[0],H/2-f*q[1]]:null
    })
    ctx.strokeStyle=color
    ctx.beginPath()
    for(let i=0;i<8;i++) for(const j of [1,2,4]){
      if((i&j)||!p[i]||!p[i+j]) continue
      ctx.moveTo(...p[i])
      ctx.lineTo(...p[i+j])
    }
    ctx.stroke()
  }
}
menu.onchange=reset
window.onresize=draw
window.onkeydown=e=>{
  if(e.target===menu) return
  const k=e.key.toLowerCase()
  const forward=((k==='w')-(k==='s'))*.25, right=((k==='d')-(k==='a'))*.25
  x+=right*cos(yaw)-forward*sin(yaw)
  z-=right*sin(yaw)+forward*cos(yaw)
  y+=((k==='e')-(k==='q'))*.25
  yaw+=((k==='arrowleft')-(k==='arrowright'))*.08
  pitch+=((k==='arrowup')-(k==='arrowdown'))*.08
  draw()
}
menu.addEventListener('change',()=>menu.blur())
reset()
