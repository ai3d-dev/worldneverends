import {GeometryInputError} from './policy.js'

export const packedMeshLimits = Object.freeze({
  parts: 32,
  vertices: 400000,
  triangles: 750000,
  decodedBytes: 24 * 1024 * 1024,
  encodedBytes: 4 * 1024 * 1024,
})

const limits = packedMeshLimits
const meshName = /^(?!(?:__proto__|__defineGetter__|__defineSetter__|__lookupGetter__|__lookupSetter__|constructor|prototype|toString|valueOf|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$)[a-zA-Z_][a-zA-Z0-9_]{0,63}(?![\s\S])/
const base64 = /^[A-Za-z0-9+/]+={0,2}(?![\s\S])/
const descriptorKeys = ['encoding', 'vertices', 'triangles', 'channels', 'data']

const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max

function requirePacked(condition, message) {
  if (!condition) throw new GeometryInputError(message)
}

function expandedBytes({vertices, triangles, channels}) {
  const vertexBytes = 24 + (channels & 1 ? 8 : 0) + (channels & 2 ? 12 : 0)
  const triangleBytes = 12 + (channels & 4 ? 1 : 0)
  return vertices * vertexBytes + triangles * triangleBytes
}

export function packedMeshEntries(meshes) {
  if (meshes === undefined) return []
  requirePacked(meshes && typeof meshes === 'object' && !Array.isArray(meshes), 'Expected a packed mesh map')
  const entries = Object.entries(meshes)
  requirePacked(entries.length <= limits.parts, 'Too many packed meshes')
  let vertices = 0, triangles = 0, decoded = 0, encoded = 0
  for (const [name, part] of entries) {
    requirePacked(meshName.test(name), 'Invalid packed mesh name')
    requirePacked(part && typeof part === 'object' && !Array.isArray(part) &&
      Object.keys(part).length === descriptorKeys.length && descriptorKeys.every(key => Object.hasOwn(part, key)) &&
      part.encoding === 'gzip-f32-v1' && between(part.vertices, 3, limits.vertices) &&
      between(part.triangles, 1, limits.triangles) && between(part.channels, 0, 7) && typeof part.data === 'string',
      'Invalid packed mesh descriptor for ' + name)
    vertices += part.vertices
    triangles += part.triangles
    decoded += expandedBytes(part)
    encoded += part.data.length
    requirePacked(vertices <= limits.vertices && triangles <= limits.triangles &&
      decoded <= limits.decodedBytes && encoded <= limits.encodedBytes, 'Packed mesh budget exceeded')
    requirePacked(part.data.length >= 4 && part.data.length % 4 === 0 && base64.test(part.data),
      'Invalid packed mesh base64 for ' + name)
  }
  return entries
}

async function unpackBytes(part) {
  const input = atob(part.data)
  const compressed = new Uint8Array(input.length)
  for (let i = 0; i < input.length; i++) compressed[i] = input.charCodeAt(i)
  const output = new Uint8Array(expandedBytes(part))
  let compressedOffset = 0
  const stream = new ReadableStream({
    pull(controller) {
      const end = Math.min(compressedOffset + 4096, compressed.length)
      controller.enqueue(compressed.subarray(compressedOffset, end))
      compressedOffset = end
      if (end === compressed.length) controller.close()
    },
  }).pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  let offset = 0
  try {
    while (true) {
      const {value, done} = await reader.read()
      if (done) break
      if (offset + value.length > output.length) {
        // The declared size, not gzip metadata, bounds the expanded payload.
        await reader.cancel()
        throw new GeometryInputError('Packed mesh expands beyond its declared size')
      }
      output.set(value, offset)
      offset += value.length
    }
  } catch (error) {
    if (error instanceof GeometryInputError) throw error
    throw new GeometryInputError('Invalid packed mesh gzip')
  } finally {
    reader.releaseLock()
  }
  requirePacked(offset === output.length, 'Packed mesh expanded size does not match its descriptor')
  return output
}

// Descriptors are checked as a group before this function allocates geometry.
export async function decodePackedMesh(name, descriptor) {
  const bytes = await unpackBytes(descriptor)
  const {vertices, triangles, channels} = descriptor
  let offset = 0
  function words(count) {
    const result = new Uint32Array(count)
    for (let i = 0; i < count; i++) {
      const at = offset + i
      result[i] = bytes[at] | (bytes[at + count] << 8) |
        (bytes[at + 2 * count] << 16) | (bytes[at + 3 * count] << 24)
    }
    offset += count * 4
    return result
  }
  function floats(count, min, max, label) {
    const array = new Float32Array(words(count).buffer)
    requirePacked(array.every(value => value >= min && value <= max), 'Invalid packed mesh ' + label + ' for ' + name)
    return array
  }

  const position = floats(3 * vertices, -10000, 10000, 'position')
  const normal = floats(3 * vertices, -1.001, 1.001, 'normal')
  const uv = channels & 1 ? floats(2 * vertices, -1e6, 1e6, 'UV') : undefined
  const color = channels & 2 ? floats(3 * vertices, 0, 1, 'color') : undefined
  const index = words(3 * triangles)
  requirePacked(index.every(value => value < vertices), 'Packed mesh index outside vertices for ' + name)
  const faceMaterials = channels & 4 ? bytes.slice(offset) : undefined
  if (faceMaterials) requirePacked(faceMaterials.every(slot => slot < 16), 'Invalid packed mesh material index for ' + name)
  return {
    name, custom: true, packed: true, fuel: 0, position, normal, index,
    ...(uv && {uv}), ...(color && {color}), ...(faceMaterials && {faceMaterials}),
  }
}

export async function appendPackedMeshes(parts, meshes) {
  const entries = packedMeshEntries(meshes)
  const existing = new Set(parts.map(part => part.name))
  requirePacked(entries.every(([name]) => !existing.has(name)), 'Duplicate packed mesh name')
  for (const [name, descriptor] of entries) parts.push(await decodePackedMesh(name, descriptor))
  return parts
}
