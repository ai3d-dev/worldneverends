// Shared by the player and recipe kit. Records are in actor rest metres,
// Y up. LBS adds four palette indices then four weight bytes per splat.
export const gaussianSetLimits = Object.freeze({
  sets: 8,
  bindings: 8,
  // The original inline codec inflates eagerly. Paged sources are streamed.
  count: 100000,
  pageSize: 32768,
  pages: 8192,
  overview: 65536,
  pagedCount: 8192 * 32768,
  joints: 22,
  position: 100000,
  scale: 1000,
  encodedBytes: 5 * 1024 * 1024,
})
export const inlineGaussianEncodings = Object.freeze(['gzip-splat-v1', 'gzip-splat-lbs-v1'])
export const pagedGaussianEncodings = Object.freeze(['paged-splat-v1', 'paged-splat-lbs-v1'])
export const gaussianEncodings = Object.freeze([...inlineGaussianEncodings,...pagedGaussianEncodings])
export const gaussianRepositoryPattern = '^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/(?!\\.{1,2}$)[a-zA-Z0-9_.-]{1,100}(?![\\s\\S])'
const repository = new RegExp(gaussianRepositoryPattern)
const digest = /^[0-9a-f]{64}(?![\s\S])/
const commit = /^[0-9a-f]{40}(?![\s\S])/
const pageFields = ['count','samples','sha256','bounds']
const manifestFields = ['encoding','count','repository','revision','overview','pages']
const exactFields = (obj,keys) => record(obj) && Object.keys(obj).length === keys.length &&
  keys.every(key => Object.hasOwn(obj,key))
const positiveInt = (n,max) => Number.isSafeInteger(n) && n > 0 && n <= max
const match = (re,text) => typeof text === 'string' && re.test(text)
export const isPagedGaussian = set => pagedGaussianEncodings.includes(set?.encoding)
export const weightedGaussian = set => set?.encoding === 'gzip-splat-lbs-v1' || set?.encoding === 'paged-splat-lbs-v1'

// Check all metadata offline. External bytes never enter recipe validation,
// geometry reconstruction, storage, or automatic thumbnail generation.
export function gaussianOverviewCount(set) {
  if (!exactFields(set,manifestFields) || !isPagedGaussian(set) ||
      !positiveInt(set.count,limits.pagedCount) || !match(repository,set.repository) ||
      !match(commit,set.revision) || !match(digest,set.overview) ||
      !Array.isArray(set.pages) || !positiveInt(set.pages.length,limits.pages))
    throw Error('Invalid paged Gaussian manifest')
  let count=0, samples=0
  for (const page of set.pages) {
    if (!exactFields(page,pageFields) || !positiveInt(page.count,limits.pageSize) ||
        !positiveInt(page.samples,page.count) || !match(digest,page.sha256) ||
        !Array.isArray(page.bounds) || page.bounds.length!==6)
      throw Error('Invalid Gaussian page descriptor')
    for (let j=0;j<6;j++) {
      const n=page.bounds[j]
      if (!Number.isFinite(n) || Math.abs(n)>=limits.position || j<3 && n>page.bounds[j+3])
        throw Error('Invalid Gaussian page bounds')
    }
    count+=page.count
    samples+=page.samples
  }
  if (count!==set.count || samples>limits.overview) throw Error('Invalid Gaussian page totals')
  return samples
}

const limits = gaussianSetLimits
const id = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}(?![\s\S])/
const fields = ['encoding', 'count', 'data']
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const stride = encoding => weightedGaussian({encoding}) ? 40 : 32

function canonicalBase64(value) {
  if (value.length < 4 || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(value)) return false
  // Unused bits of the last sextet must be zero, even on permissive decoders.
  if (value.endsWith('==')) return 'AQgw'.includes(value.at(-3))
  if (value.endsWith('=')) return 'AEIMQUYcgkosw048'.includes(value.at(-2))
  return true
}

export function gaussianSetEntries(sets) {
  if (sets === undefined) return []
  if (!record(sets)) throw Error('Expected a Gaussian set map')
  const entries = Object.entries(sets)
  if (entries.length > limits.sets) throw Error('Too many Gaussian sets')
  let count = 0, encoded = 0
  for (const [name, set] of entries) {
    if (!id.test(name) || name === 'prototype' || Object.hasOwn(Object.prototype, name))
      throw Error('Invalid Gaussian set name')
    if (isPagedGaussian(set)) {
      gaussianOverviewCount(set)
      continue
    }
    if (!record(set) || Object.keys(set).length !== fields.length ||
        !fields.every(key => Object.hasOwn(set, key)) || !gaussianEncodings.includes(set.encoding) ||
        !Number.isSafeInteger(set.count) || set.count < 1 || typeof set.data !== 'string')
      throw Error('Invalid Gaussian set descriptor for ' + name)
    count += set.count
    encoded += set.data.length
    if (count > limits.count || encoded > limits.encodedBytes) throw Error('Gaussian set budget exceeded')
    if (!canonicalBase64(set.data)) throw Error('Invalid Gaussian set base64 for ' + name)
  }
  return entries
}

async function unpack({encoding, count, data}) {
  const binary = atob(data)
  const expected = count * stride(encoding)
  if (binary.length < 18 || !binary.startsWith('\x1f\x8b\x08')) throw Error('Invalid Gaussian set gzip')
  // Some gzip decoders concatenate members, while browsers reject them.
  // The last member must account for every byte of the declared payload.
  const end = binary.length
  const size = binary.charCodeAt(end-4) | binary.charCodeAt(end-3) << 8 |
    binary.charCodeAt(end-2) << 16 | binary.charCodeAt(end-1) << 24
  if (size !== expected) throw Error('Gaussian set size does not match its descriptor')
  // An empty leading member has a zero checksum and length. Confirm a
  // candidate boundary by inflating just the prefix to avoid false matches.
  const boundary = binary.indexOf('\0'.repeat(8) + '\x1f\x8b\x08', 10)
  if (boundary >= 0 && await inflate(binary.slice(0, boundary + 8), 0).catch(() => null))
    throw Error('Gaussian set must contain one gzip member')
  return inflate(binary, expected)
}

// Feed small chunks, stop at the declared byte count and require a clean
// end of stream. Never allocate based on the untrusted gzip trailer.
async function inflate(binary, expected) {
  let cursor = 0
  const stream = new ReadableStream({
    pull(controller) {
      const chunk = new Uint8Array(Math.min(4096, binary.length - cursor))
      for (let i = 0; i < chunk.length; i++) chunk[i] = binary.charCodeAt(cursor++)
      controller.enqueue(chunk)
      if (cursor === binary.length) controller.close()
    },
  }).pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  const bytes = new Uint8Array(expected)
  let offset = 0
  const overflow = Error('Gaussian set expands beyond its declared size')
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      if (offset + value.length > bytes.length) {
        await reader.cancel()
        throw overflow
      }
      bytes.set(value, offset)
      offset += value.length
    }
  } catch (error) {
    if (error === overflow) throw error
    throw Error('Invalid Gaussian set gzip')
  } finally {
    reader.releaseLock()
  }
  if (offset !== bytes.length) throw Error('Gaussian set size does not match its descriptor')
  return bytes
}

// Validate every record during both packing and loading. Recipe verification
// needs no second copy of the records in renderer layout.
function readRecords(bytes, encoding, jointCount, keep) {
  const step = stride(encoding), count = bytes.length / step
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const result = keep && {
    count, positions: new Float32Array(3 * count), scales: new Float32Array(3 * count),
    rotations: new Float32Array(4 * count), colors: new Uint8Array(4 * count),
  }
  if (keep && step === 40) {
    result.jointIndices = new Uint8Array(4 * count)
    result.jointWeights = new Uint8Array(4 * count)
  }
  let visible = false
  for (let i = 0, at = 0; i < count; i++, at += step) {
    for (let k = 0; k < 3; k++) {
      const position = view.getFloat32(at + 4 * k, true)
      const scale = view.getFloat32(at + 12 + 4 * k, true)
      if (!(Math.abs(position) < limits.position)) throw Error('Invalid Gaussian position at record ' + i)
      if (!(scale > 0 && scale <= limits.scale)) throw Error('Invalid Gaussian scale at record ' + i)
      if (keep) {
        result.positions[3 * i + k] = position
        result.scales[3 * i + k] = scale
      }
    }
    if (bytes[at + 27]) visible = true
    // Standard .splat stores biased quaternion bytes in WXYZ order.
    const w = bytes[at + 28] - 128, x = bytes[at + 29] - 128
    const y = bytes[at + 30] - 128, z = bytes[at + 31] - 128
    const norm = Math.hypot(w, x, y, z)
    if (!norm) throw Error('Invalid Gaussian rotation at record ' + i)
    let total = 0
    for (let k = 0; k < 4; k++) {
      const dst = 4 * i + k
      if (keep) {
        result.colors[dst] = bytes[at + 24 + k]
        result.rotations[dst] = (bytes[at + 28 + (k + 1) % 4] - 128) / norm
      }
      if (step === 40) {
        const joint = bytes[at + 32 + k], weight = bytes[at + 36 + k]
        if (weight && joint >= jointCount) throw Error('Gaussian joint index out of range at record ' + i)
        total += weight
        if (keep) {
          result.jointIndices[dst] = joint
          result.jointWeights[dst] = weight
        }
      }
    }
    if (step === 40 && total !== 255) throw Error('Gaussian weights must sum to 255 at record ' + i)
  }
  if (!visible && !pagedGaussianEncodings.includes(encoding)) throw Error('Gaussian set contains no visible splats')
  return result
}

function pageRecords(bytes, encoding, jointCount, keep) {
  const step = stride(encoding)
  if (!pagedGaussianEncodings.includes(encoding) || !positiveInt(jointCount,limits.joints) ||
      !(bytes instanceof Uint8Array) || !positiveInt(bytes.length / step,limits.overview))
    throw Error('Invalid Gaussian page records')
  return readRecords(bytes,encoding,jointCount,keep)
}

export function validateGaussianPage(bytes,encoding,jointCount=limits.joints) {
  pageRecords(bytes,encoding,jointCount,false)
}

export function decodeGaussianPage(bytes,encoding,jointCount=limits.joints) {
  return pageRecords(bytes,encoding,jointCount,true)
}

// The ordinary skin validator checks each fallback mesh, including variants.
// Count every placement but inflate each payload once. A shared LBS set must
// fit the shortest ordered palette of all the skins that reference it.
export async function verifyGaussianSets({gaussianSets, characters = []}) {
  const entries = gaussianSetEntries(gaussianSets)
  const palettes = new Map()
  let bindings = 0, count = 0
  for (const {skins = []} of characters) {
    for (const {gaussian, joints} of skins) {
      if (gaussian === undefined) continue
      if (!Object.hasOwn(gaussianSets ?? {}, gaussian)) throw Error('Unknown Gaussian set ' + gaussian)
      const set = gaussianSets[gaussian]
      if (!isPagedGaussian(set)) count += set.count
      if (++bindings > limits.bindings || count > limits.count) throw Error('Gaussian binding budget exceeded')
      if (weightedGaussian(set) && !joints?.length)
        throw Error('Weighted Gaussian sets require explicit skin joints')
      const size = joints?.length ?? limits.joints
      palettes.set(gaussian, Math.min(size, palettes.get(gaussian) ?? limits.joints))
    }
  }
  for (const [name] of entries) {
    if (!palettes.has(name)) throw Error('Unreferenced Gaussian set ' + name)
  }
  for (const [name, set] of entries) {
    if (!isPagedGaussian(set)) readRecords(await unpack(set), set.encoding, palettes.get(name), false)
  }
}

export async function decodeGaussianSet(set) {
  gaussianSetEntries({cloud: set})
  if (isPagedGaussian(set)) throw Error('Use the Gaussian page loader for paged assets')
  return readRecords(await unpack(set), set.encoding, limits.joints, true)
}

export async function packGaussianSet(bytes, encoding = 'gzip-splat-v1') {
  if (!inlineGaussianEncodings.includes(encoding)) throw Error('Unknown Gaussian encoding')
  const step = stride(encoding)
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length % step || bytes.length / step > limits.count)
    throw Error('Expected 1 to 100000 complete ' + step + '-byte Gaussian records')
  readRecords(bytes, encoding, limits.joints, false)
  const stream = new Response(bytes).body.pipeThrough(new CompressionStream('gzip'))
  const packed = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < packed.length; i += 8192)
    binary += String.fromCharCode(...packed.subarray(i, i + 8192))
  const data = btoa(binary)
  if (data.length > limits.encodedBytes) throw Error('Gaussian set budget exceeded')
  return {encoding, count: bytes.length / step, data}
}
