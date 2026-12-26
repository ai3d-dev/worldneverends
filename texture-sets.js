// Shared by the validator, player and recipe kit. Each gzip stream contains
// only 8-bit planes, in UV order (bottom row first). No image files or URLs.
export const textureSetLimits = Object.freeze({
  sets: 16,
  dimension: 2048,
  pixels: 4194304,
  decodedBytes: 24 * 1024 * 1024,
  encodedBytes: 4 * 1024 * 1024,
})

const limits = textureSetLimits
const fields = ['encoding', 'width', 'height', 'channels', 'data']
const id = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}(?![\s\S])/
const base64 = /^[A-Za-z0-9+/]+={0,2}(?![\s\S])/
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const positive = (n, max) => Number.isInteger(n) && n >= 1 && n <= max

function expandedBytes({width, height, channels}) {
  return width * height * ((channels & 1 ? 3 : 0) + (channels & 2 ? 1 : 0) +
    (channels & 4 ? 1 : 0) + (channels & 8 ? 3 : 0))
}

export function textureSetEntries(sets) {
  if (sets === undefined) return []
  if (!record(sets)) throw Error('Expected a texture set map')
  const entries = Object.entries(sets)
  if (entries.length > limits.sets) throw Error('Too many texture sets')
  let pixels = 0, decoded = 0, encoded = 0
  for (const [name, set] of entries) {
    if (!id.test(name) || name === 'prototype' || Object.hasOwn(Object.prototype, name))
      throw Error('Invalid texture set name')
    if (!record(set) || Object.keys(set).length !== fields.length ||
        !fields.every(key => Object.hasOwn(set, key)) || set.encoding !== 'gzip-u8-v1' ||
        !positive(set.width, limits.dimension) || !positive(set.height, limits.dimension) ||
        !positive(set.channels, 15) || typeof set.data !== 'string')
      throw Error('Invalid texture set descriptor for ' + name)
    pixels += set.width * set.height
    decoded += expandedBytes(set)
    encoded += set.data.length
    if (pixels > limits.pixels || decoded > limits.decodedBytes || encoded > limits.encodedBytes)
      throw Error('Texture set budget exceeded')
    if (set.data.length < 4 || set.data.length % 4 || !base64.test(set.data))
      throw Error('Invalid texture set base64 for ' + name)
  }
  return entries
}

// Bindings belong to resolved surfaces, so check each variant. Only packed
// meshes declare their UV channels before the player reconstructs the shape.
export function validateTextureSets(recipe) {
  textureSetEntries(recipe.textureSets)
  const textured = new Set()
  for (const [name, surface] of Object.entries(recipe.surfaces ?? {})) {
    if (surface.textureSet === undefined) continue
    if (!Object.hasOwn(recipe.textureSets ?? {}, surface.textureSet))
      throw Error('Unknown texture set on surface ' + name)
    if (surface.kind !== 'plain' || surface.bump !== 0 || surface.layer || surface.uv === false)
      throw Error('Use a plain UV surface with zero bump and no layer for texture set on ' + name)
    textured.add(name)
  }
  if (!textured.size) return
  for (const [shape, material] of recipe.objects) {
    const part = recipe.packedMeshes?.[shape]
    if (part && !(part.channels & 1) && (recipe.slots?.[shape] ?? [material]).some(key => textured.has(key)))
      throw Error('Texture sets require UV coordinates on packed mesh ' + shape)
  }
}

// Keep input chunks small even for highly compressible maps. Reject surplus
// output immediately, including when validation doesn't need to keep pixels.
async function unpack(set, keep) {
  const binary = atob(set.data)
  let cursor = 0
  const stream = new ReadableStream({
    pull(controller) {
      const size = Math.min(4096, binary.length - cursor)
      const bytes = new Uint8Array(size)
      for (let i = 0; i < size; i++) bytes[i] = binary.charCodeAt(cursor++)
      controller.enqueue(bytes)
      if (cursor === binary.length) controller.close()
    },
  }).pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  const expected = expandedBytes(set)
  const output = keep ? new Uint8Array(expected) : undefined
  let offset = 0
  const overflow = Error('Texture set expands beyond its declared size')
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      if (offset + value.length > expected) {
        await reader.cancel()
        throw overflow
      }
      output?.set(value, offset)
      offset += value.length
    }
  } catch (error) {
    if (error === overflow) throw error
    throw Error('Invalid texture set gzip')
  } finally {
    reader.releaseLock()
  }
  if (offset !== expected) throw Error('Texture set expanded size does not match its descriptor')
  return output
}

export async function verifyTextureSets(sets) {
  for (const [, set] of textureSetEntries(sets)) await unpack(set, false)
}

function rgba(pixels, planes, r, g, b) {
  const result = new Uint8Array(pixels * 4)
  for (let i = 0; i < pixels; i++) {
    result[4 * i] = r < 0 ? 255 : planes[r + i]
    result[4 * i + 1] = g < 0 ? 255 : planes[g + i]
    result[4 * i + 2] = b < 0 ? 255 : planes[b + i]
    result[4 * i + 3] = 255
  }
  return result
}

// Produce the native WebGL channel layout. A missing scalar contributes a
// neutral multiplier of one. Only the base color plane is sRGB.
export async function decodeTextureSets(sets) {
  const result = new Map()
  for (const [name, set] of textureSetEntries(sets)) {
    const {width, height, channels} = set
    const planes = await unpack(set, true)
    const maps = {width, height}
    const pixels = width * height
    let next = 0
    const plane = () => pixels * next++
    if (channels & 1) maps.baseColor = rgba(pixels, planes, plane(), plane(), plane())
    if (channels & 6) maps.roughnessMetalness = rgba(pixels, planes, -1,
      channels & 2 ? plane() : -1, channels & 4 ? plane() : -1)
    if (channels & 8) maps.normal = rgba(pixels, planes, plane(), plane(), plane())
    result.set(name, maps)
  }
  return result
}
