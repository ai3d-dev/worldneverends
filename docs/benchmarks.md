# How small is a world recipe?

The [WNE Recipe Format](../README.md#how-a-recipe-builds-a-world) describes an interactive 3D world in editable text.

For the [Cathedral of Living Trees](https://worldneverends.com/go/-2,2?rev=48a96afe747df7c1a00c5b30314b37591a6c5d6e), the [recipe](https://github.com/ai3d-dev/worldneverends/tree/48a96afe747df7c1a00c5b30314b37591a6c5d6e/worlds/-2/2) uses five mesh programs and 17 placements to describe how to build the geometry. The GLB and Blender files store the resulting meshes. All three reuse repeated shapes.

| Cathedral representation | Bytes before Brotli | Bytes at Brotli quality 11 | Recipe savings |
| --- | ---: | ---: | ---: |
| World recipe | 10,479 | 3,744 | — |
| Optimized static GLB | 1,210,540 | 570,916 | 99.3% |
| Blender 4.1.1 scene with linked meshes | 12,738,104 | 3,386,080 | 99.9% |

Savings are `100 × (1 − recipe bytes / mesh file bytes)` using the Brotli columns. These are file sizes. A first visit also loads the shared player and other assets.

## How typical is the Cathedral?

The Cathedral had the largest reduction in the [December 26, 2026 Atlas snapshot](https://github.com/ai3d-dev/worldneverends/blob/cd4e9a5a2fc4cf1482a607f63c3718700137521a/published/index.json). Recipes were smaller than optimized GLBs in **79 of 80 worlds**. The median of the individual reductions was **90.2%**. Malachite R4 stored a detailed model and texture maps, so its recipe was larger than its static geometry export. [Compare all 80 worlds and download the data](https://worldneverends.com/technology#benchmarks).

The Blender test covered only the Cathedral. A Blender artist working procedurally could store the same design differently.

## Try your own 3D model

[Open the converter](https://worldneverends.com/city/open-models?view=import) to choose a local GLB, glTF 2, OBJ or FBX file, or scan a public GitHub repository. In Blender, export a GLB with mesh compression off. The converter imports static geometry, so a converted recipe may be larger than the original file.

## Check the recipe size

Run this with Node.js 22 or later. The input is the API’s `recipe` field serialized as compact UTF-8 JSON, including the Pipe source. The Git files and the complete API response have different sizes.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { brotliCompressSync, constants } from 'node:zlib'

const rev = '48a96afe747df7c1a00c5b30314b37591a6c5d6e'
const response = await fetch('https://api.worldneverends.com/v1/worlds/-2,2?rev=' + rev)
assert.equal(response.status, 200)
const { recipe } = await response.json()
const bytes = Buffer.from(JSON.stringify(recipe))
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  'c93b5488aa633bb18bb97cfa96c25724196bb9fa7b509378b04d072365ad52be')
const br = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
console.log(bytes.length, br.length) // 10479 3744
JS
```

## Check the geometry

From a [full clone](../README.md#recover-a-published-revision), run the command below. The benchmark used [this kit and worker pin](https://github.com/ai3d-dev/worldneverends/blob/2546509128f166681f888f208fe6b3a992e2e6fd/kit.json).

```sh
node reinflate.mjs 48a96afe747df7c1a00c5b30314b37591a6c5d6e -2,2
```

Expect **17 instances** and **674,858 triangles** across those placements. This command rebuilds geometry and prints a report. The file measurements used separate exports.

- **GLB** — The test exported the default scene with instancing, optimized it with meshopt and decoded the result to check triangle counts and bounds. The Atlas **Download mesh** button uses a different exporter that captures the current pose and palette.
- **Blender** — Seven editable meshes hold 217,683 triangles before placement. Six bowers share one mesh and six groves share another. After reopening the saves, the test checked vertex positions, triangle indices, placements and material assignments. Brotli ran on the uncompressed `.blend` save. Blender’s own compressed save was 5,574,722 bytes.

Both exports omit generated textures, scene lighting and interactive behavior. The recipe retains instructions for those features. The comparison does not measure rendering speed or visual fidelity.

<details>
<summary>SHA-256 hashes of the measured files</summary>

These hashes identify the recorded files. Blender saves can vary across sessions and versions.

| File | SHA-256 |
| --- | --- |
| Recipe, Brotli | `d4a764b345baebe143ae7b04ee89984a3b26df827c7f42e24a8e588199e0bfb4` |
| Optimized GLB before Brotli | `911b8100d281038812e8d6bd17d532c097542d6098420a71eb86ad1176836168` |
| Blender before Brotli | `3d6f535d3798554bb3a019d10bad8a2e61312aa099d049fd34a08bd97a8b20d5` |
| Blender, Brotli | `753fe4448d75aeb16798c5e9c7726a7ac83b1baad1b5c87cd59e72c45fe8d0d1` |
| Blender, native compression | `4e7ed70f5f390a402ea798eeaccbc632f5ecdf2f05375d4527e8d1e5ed9ecda6` |

</details>
