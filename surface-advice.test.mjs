import test from 'node:test'
import assert from 'node:assert/strict'
import {surfaceAdvice} from './surface-advice.mjs'

test('plain base bump warnings are bounded and include variant overrides',()=>{
  const plain={kind:'plain',bump:.3}
  const surfaces={trim:plain,tile:{kind:'stone',bump:.3},floor:{kind:'plain',bump:0}}
  const overrides=Object.fromEntries(Array.from({length:7},(_,i)=>['paint'+i,plain]))
  const warnings=surfaceAdvice({surfaces,variants:{restored:{surfaces:overrides},day:{}}})
  assert.equal(warnings.length,2)
  assert.match(warnings[0],/Base recipe \(trim\)/)
  assert.match(warnings[1],/Variant restored .*and 2 more/)
  assert.deepEqual(surfaceAdvice({}),[])
})
