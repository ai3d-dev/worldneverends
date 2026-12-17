import { library } from './library.js'

// Carving and profile operations are only allowed in the reviewed literal
// lines from this release. No recursive expressions or expansion in user data.
const reviewed = new Set(library.trim().split('\n').slice(1))
const limits = new Map(Object.entries({
  box:3, cyl:2, cone:3, sphere:1, torus:2, scale:3, move:3, rot:3
}))

function requireValid(ok) {
  if (!ok) throw new Error('Outside bounded Sculta-Pipe subset')
}
function check(token, i) {
  const match = /^([a-z]+)\(([^()]*)\)$/.exec(token.trim())
  requireValid(match)
  const [,op,list] = match
  requireValid(limits.has(op) && (i > 0) === ['rot','scale','move'].includes(op))
  const args = list.split(',').map(s => s.trim())
  const arity = limits.get(op)
  requireValid(args.length >= arity && args.length <= arity + 2)
  const numeric = args.splice(0, arity)
  numeric.forEach((s,k) => {
    requireValid(/^-?(0|[1-9][0-9]{0,6})(\.[0-9]{1,9})?$/.test(s))
    const n = Number(s)
    requireValid(Math.abs(n) <= 100000 && (
      op === 'move' || op === 'rot' || (op === 'cone' && k===1 && n===0) ||
      (n >= 0.001 && (op !== 'scale' || n <= 100))))
  })
  if (args.length) {
    requireValid(['cone','cyl','sphere','torus'].includes(op))
    if (args.length > 1) requireValid(['sphere','torus'].includes(op))
    args.forEach((s,k) => {
      const [label,value,...rest] = s.split('=')
      requireValid(!rest.length && label.trim() === (k ? 'rings':'segs') &&
        /^[0-9]{1,2}$/.test(value?.trim()) && +value >= 3 && +value <= 32)
    })
  }
}

export function validatePipe(source) {
  requireValid(typeof source === 'string' && source.length <= 32768 &&
    !/[^\x20-\x7e\n\r]/.test(source) && !/\r(?!\n)/.test(source))
  const lines = source.split('\n').map(s => s.trim()).filter(Boolean)
  requireValid(lines.shift() === 'units("mm")' && lines.length && lines.length <= 96)
  const names = new Set()
  for (const line of lines) {
    const match = /^([a-zA-Z][a-zA-Z0-9_]{0,47}) *= *(.+)$/.exec(line)
    requireValid(match && !names.has(match[1]) && !(match[1] in Object.prototype))
    names.add(match[1])
    if (reviewed.has(line)) continue
    const ops = match[2].split('|')
    requireValid(ops.length <= 4)
    ops.forEach(check)
  }
  return [...names]
}
