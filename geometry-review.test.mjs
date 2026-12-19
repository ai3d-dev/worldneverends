import test from 'node:test'
import assert from 'node:assert/strict'
import {collapsedTriangles} from './reinflate.mjs'

test('report coincident and collinear triangles without changing authored mesh indices',()=>{
  const position=new Float32Array([0,0,0,1,0,0,2,0,0,1,1e-9,0,0,0,0])
  const index=new Uint32Array([0,1,2,0,1,3,0,3,4,1,1,3])
  const before=index.slice()
  assert.equal(collapsedTriangles(position,index),3)
  assert.deepEqual(index,before)
  assert.equal(collapsedTriangles(position,index.subarray(3,6)),0)
  assert.equal(collapsedTriangles(position,new Uint32Array()),0)
})
