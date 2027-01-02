# 3D worlds as text recipes.

**World Never Ends** stores 3D worlds as instructions you or your AI can edit. In the [**WNE Recipe Format**](https://worldneverends.com/format), you can move an arch by changing one number.

GitHub keeps each published version in the [world’s source folder](#find-a-worlds-source). [WNE Engine](https://github.com/yosun/wne-engine) builds the geometry in your browser when you visit.

**3,744 bytes → 674,858 triangles.** The Cathedral of Living Trees recipe was **99.3% smaller** than its optimized static GLB, the largest saving across [80 Atlas worlds](https://worldneverends.com/technology#benchmarks). The median saving was **90.2%**. We compared file sizes after Brotli compression at quality 11.

[Move an arch](https://dev.worldneverends.com/examples/recipe.html) · [Read the recipe](https://github.com/ai3d-dev/worldneverends/tree/48a96afe747df7c1a00c5b30314b37591a6c5d6e/worlds/-2/2) · [Walk through the Cathedral](https://worldneverends.com/go/-2,2?rev=48a96afe747df7c1a00c5b30314b37591a6c5d6e) · [Check the measurements](docs/benchmarks.md)

![GitHub keeps each published recipe. WNE Engine builds the geometry in your browser so you can walk beneath the Cathedral’s arches.](docs/images/recipe-flow.webp)

[Create with AI](#use-an-ai-agent) · [Try your own 3D model](https://worldneverends.com/city/open-models?view=import) · [Preview a recipe](#preview-a-recipe) · [Browse the guides](#guides-and-examples)

## Find a world’s source

This repository stores one source folder, `worlds/<x>/<y>/`, for each published Atlas coordinate. Use the play link’s coordinate and `rev` to open that folder at the matching Git commit. For a link without `rev`, look up the coordinate’s `head` in the [publication index](https://github.com/ai3d-dev/worldneverends/blob/delivery/published/index.json).

The [Cathedral’s play link](https://worldneverends.com/go/-2,2?rev=48a96afe747df7c1a00c5b30314b37591a6c5d6e) pins `-2,2` to commit `48a96afe747df7c1a00c5b30314b37591a6c5d6e`. The Git folder holds the recipe files. The public API returns the complete recipe and its source text in one JSON response. Keep the coordinate, revision and selected variant together. Check the revision’s `rights` before reuse and preserve its credit.

[Cathedral source folder](https://github.com/ai3d-dev/worldneverends/tree/48a96afe747df7c1a00c5b30314b37591a6c5d6e/worlds/-2/2) · [Cathedral recipe JSON](https://api.worldneverends.com/v1/worlds/-2,2?rev=48a96afe747df7c1a00c5b30314b37591a6c5d6e) · [Machine-readable source links](kit.json) · [Rebuild a published revision](#recover-a-published-revision)

## How a recipe builds a world

The Cathedral recipe stores five short programs that **generate meshes**. The static GLB and the Blender scene with linked meshes store the resulting geometry. All three reuse repeated shapes. In a [separate test of this world](docs/benchmarks.md), the recipe was **99.9% smaller** than its Blender scene with linked meshes after Brotli compression.

What if Blender generates the geometry too? We [rebuilt the Cathedral with Geometry Nodes](docs/benchmarks.md#what-if-blender-generates-the-geometry-too) to compare two procedural descriptions of the same geometry.

The `bowers` program joins rings of vertices along branching curves to make a wooden arch. WNE Engine builds that 54,720-triangle shape once. The recipe places it six times down the aisle. Here are the first two placements.

```json
[
  ["bowers", "oak", 0, 0, 15, 1, 1, 1],
  ["bowers", "oak", 0, 0, 9, 1, 1, 1]
]
```

Each row gives the shape, material, XYZ position in metres and XYZ scale. [Move the first arch](https://dev.worldneverends.com/examples/recipe.html) by changing its Z position from `15` to `14`. The arches go from six metres apart to five. The demo edits a copy in memory and leaves the published recipe untouched.

On GitHub, [`world.json`](https://github.com/ai3d-dev/worldneverends/blob/48a96afe747df7c1a00c5b30314b37591a6c5d6e/worlds/-2/2/world.json) holds the mesh programs, placements, materials, lights and navigation. [`forms.pipe`](https://github.com/ai3d-dev/worldneverends/blob/48a96afe747df7c1a00c5b30314b37591a6c5d6e/worlds/-2/2/forms.pipe) defines additional shapes. When your AI revises a placement, you can review that single change in Git.

## Preview a recipe

- **Embedding a published world?** Give the [browser SDK](https://dev.worldneverends.com/#quickstart) its coordinate and revision.
- **Already have a recipe?** [Copy the `mountPreview` example](https://dev.worldneverends.com/examples/preview.html) to render it in your browser. Keep the source, credit and reuse terms with the scene.
- **Checking a layout offline?** This kit’s [local preview](#try-a-layout) draws object bounds.
- **Building your own renderer?** Use [WNE Engine’s geometry API](https://github.com/yosun/wne-engine/blob/main/API.md#wne-forms-v1) to generate meshes.

<details>
<summary>Preview a one-metre edit to your own recipe</summary>

Serve this HTML alongside a complete `recipe.json` you have permission to edit, including its `sources`. Use localhost or HTTPS and a browser with WebGL 2. Choose the object index for your scene. This example moves the third object one metre along negative Z.

```html
<main id="world" style="height:70vh"></main>
<script type="module">
  import { mountPreview } from 'https://worldneverends.com/assets/mcp-preview.js'
  const response = await fetch('./recipe.json')
  if (!response.ok) throw new Error('Could not load recipe.json')
  const recipe = await response.json()
  recipe.objects[2][4] -= 1
  const controller = new AbortController()
  addEventListener('pagehide', () => controller.abort(), { once: true })
  await mountPreview(document.querySelector('#world'), recipe, { signal: controller.signal })
</script>
```

</details>

## Explore the worlds

[![Lanterns light the bridge to the Sunken Globe’s gilded stage above a flooded courtyard.](docs/images/sunken-globe-bridge.webp)](https://worldneverends.com/go/1,0?view=bridge)

Start with any of these worlds, or [see them all on the Atlas](https://worldneverends.com/atlas).

- [**The Sunken Globe**](https://worldneverends.com/go/1,0) · Cross a flooded courtyard into a circular playhouse. [Restored version](https://worldneverends.com/go/1,0?variant=restored) · [Globe recipe](worlds/1/0)
- [**The Tide Theatre**](https://worldneverends.com/go/0,0) · Follow the lanterns to a stage trapdoor and a drowned hall. [Tide Theatre recipe](worlds/0/0)
- [**Sutro Baths, 1896**](https://worldneverends.com/go/1,1) · Cross narrow bridges under the glass roof of the swimming hall. [Sutro Baths recipe](worlds/1/1)
- [**Giza at First Light**](https://worldneverends.com/go/-1,0) · Walk beneath the painted Sphinx or fly around the pyramids. [Giza recipe](worlds/-1/0)

## Use an AI agent

For a puzzle, ask your AI to [edit a world script](SCRIPTS.md#edit-a-script-with-your-ai). It can group the cover, pages and seal of a book into one clickable object, remember a key and take the visitor to a named view. Test the result in the full player.

Open [Connect AI](https://worldneverends.com/?studio=connect) for client setup. For a generic MCP client, add `https://worldneverends.com/mcp` using Streamable HTTP. Public discovery works without an account. Ask “Show me the restored Sunken Globe,” or call `open_world` with `{"coord":"1,0","variant":"restored"}`. Open the returned link to play in a browser.

On the website, choose [Create a custom world](https://worldneverends.com/?studio=reference). Follow the [Creator Guide](https://worldneverends.com/guide#connect) to prepare a prompt, send it to your AI and open the result from **My drafts**. Anyone you share the copied prompt or its link with can see the idea and attached images.

For direct draft work from an MCP client, open your studio in [Connect AI](https://worldneverends.com/?studio=connect) and authorize draft read and write access. If you sign in with GitHub, select a personal private repository initialized with a README and grant the World Never Ends GitHub App access to that repository only. Ask the agent to call `creator_guide` for the current recipe rules. Open saved drafts from **My drafts**.

## Build locally

Use **Git and Node.js 22 or later**. The validator, wireframe preview and unit tests run offline without installing dependencies. [Rebuilding published geometry](#recover-a-published-revision) uses the exact browser player worker pinned in this kit.

### Try a layout

Start with [Sun Dial](examples/worlds/1/-1), a sample walkway through five gates.

```sh
git clone https://github.com/ai3d-dev/worldneverends.git
cd worldneverends
npm run validate
npm run preview
```

Open the local URL printed in the terminal. Pick a view from the menu. Use **WASD** to fly, **Q/E** to change altitude, and the **arrow keys** to look around. Press **Ctrl+C** in the terminal to stop the preview. Restart it after edits.

The preview shows object bounds and one standing box per [character](CHARACTERS.md). It skips attached parts. Use the full player to check poses, movement, surfaces and lighting. Run `npm test` from the kit root to check the kit itself.

### Create a recipe

In a new `world.json`, `"version": 1` identifies the recipe format version and `"engine": "wne-forms-v1"` identifies the geometry engine. Keep the original values when replaying archived revisions.

1. Pick an unused coordinate for your local draft. Use the [Sun Dial files](examples/worlds/1/-1) as a reference.
2. Add `world.json` and `forms.pipe` under `worlds/<x>/<y>/`. The manifest describes placements, views, materials and credits. The Pipe file defines the shapes. Match the manifest’s `coord` to the directory and record the exact Pipe file’s SHA-256 digest in `hashes["forms.pipe"]`.
3. Validate your draft and open its preview. Replace `42,-17` with your coordinate in both commands.

```sh
npm run validate -- 42,-17
npm run preview -- 42,-17
```

<details>
<summary>File hash, manifest fields and limits</summary>

For `worlds/42/-17/forms.pipe`, run this from the kit root to print the digest.

```sh
node -e "console.log(require('node:crypto').hash('sha256', require('node:fs').readFileSync('worlds/42/-17/forms.pipe')))"
```

* Use UTF-8 without a BOM. Use unique JSON keys. Store the required [schema](schema.json) fields except `sources` in world.json. Add `sources: {"forms.pipe": "<exact text>"}` only for transport. Hash exact source bytes including the final newline. Keep Git IDs of the package itself outside it.
* Match `coord` to the two signed decimal directory names. Use safe integers, canonical zero, no plus signs or leading zeros. Never edit a global map. Set `parent` to null for an original. Include a deterministic integer seed, accurate origin and rights, creator credit and a plain-text invitation. Choose `owner` for owner-only edits or `open` for community proposals.
* Keep the required `credit` line. For a more detailed attribution, add an optional `citation` with `authors` (1–16 public names), `ai` (1–8 tools) or both. Each AI contribution needs a tool `name` and may include its `model`, `role` and `totalTokens`. Limit names and models to 120 characters each and roles to 200. Add the publication `year` as an integer from 1000 to 9999 when known. An example is `"citation":{"authors":["WorldNeverEnds"],"ai":[{"name":"OpenAI Codex","role":"Procedural scene generation and revisions"}],"year":2026}`. Changing a published citation requires owner approval.

  Use the exact model identifier or name reported by the authoring client or confirmed by the creator, including the version and variant. Leave `model` out when the exact model is unknown. For `totalTokens`, use the provider-reported input plus output token count for that contribution as a positive integer. Count each contribution once. Leave `totalTokens` out when the count is unknown or when only estimates or overlapping totals are available.
* Begin forms.pipe with `units("mm")`. Use [reviewed lines](engine/library.js) verbatim or define named shapes. Use literal box, cyl, cone, sphere, torus, sheet, loft, extrude2d, revolve, sweep or tube geometry. A sweep or tube can follow a Bézier or NURBS path. Each line permits up to nine edits including at most three move, rot or scale transforms. For boxes, start with at most one supported bevel, subdivision, deformation or Boolean operation. Choose at most one of smooth and flat. Apply unwrap(), tangents() or vcolor for finish. See [the allowlist](engine/policy.js) for literal limits. No imports, uploads, host scripts or external assets. Each name must be unique.
* Put the topology edit directly after the base, before any transforms or finish edits. Twisted sweeps use extra sections based on the profile width, clearance and twist. A thin or off-center section may need more triangles than the player can allocate. Use a shorter twist or a thicker section if you reach the accuracy budget. A loft keeps the original corners and aligns their cyclic order by default. Pass `exact=false` to sample each ring at equal distances along its perimeter. Keep thin solids near the local origin and use placements to move them. Reconstruction rejects collapsed solid triangles, self-intersecting lofts and Boolean shells that lose separation at player precision. For numeric programs, review any `zeroAreaTriangles` in the reconstruction report. Check whether they are intentional at a seam or pole before publishing.
* A line or point batch can use up to 192 placements. The shape, emission, opacity and original surface settings determine a batch. Changing only a color keeps placements together. Switching viewer styles keeps the authored batch boundaries.
* Place exported geometry in Y-up metres. A 1000 mm cube becomes a unit cube. The object tuple is `[shape,material,x,y,z,scaleX,scaleY,scaleZ]` with optional XYZ Euler radians appended together. Use unit-size geometry centred on the origin when supplying full dimensions as scales. Materials are #RRGGBB strings or `[color,emission,opacity?]`. Lights use `[x,y,z,color,intensity,distance]`. Animate with `[objectIndex,"spin" or "bob",speed,amount]` using a zero-based index.
* Choose walk or fly. Spawn uses `[x,feetY,z,yaw,pitch]`. Named views substitute eye height. Look toward −Z at zero yaw, positive left and pitch up. Floors are `[x,z,width,depth,y]` or use two heights from −Z to +Z for ramps. Walls are `[x,z,width,depth,minY,maxY,yaw?]`. Centre the miniature with `[x,y,z,viewWidth,azimuth,elevation]` measured from +Z toward +X, then up. Use radians.
* Stay under 5 MiB, 32 KiB of Pipe, 96 definitions, 24,000 objects, 150 materials, 30 point lights and 4 additional spot or area lights. The validator applies additional semantic checks beyond the schema. Verify two views and the entire journey in the approved player before proposing a release.

</details>

### Save a local original as a private draft

For a new original world, get a suggested address with `creator_guide` using `{"section":"coordinate"}` or look up your chosen address with `explore`. If the preferred address is occupied, update `coord` and the directory together before validating again. Availability can change before publication.

From the kit root, replace `42,-17` with your draft’s coordinate. This checks the manifest and exact Pipe bytes and prints the arguments for `save_draft` without making a network request.

```sh
node --input-type=module - 42,-17 <<'JS'
import { local } from './recipe.mjs'
const recipe = await local(process.argv[2])
console.log(JSON.stringify({ action: 'create', coord: recipe.coord, recipe, authoring: { mode: 'original' } }))
JS
```

When the creator asks to save it, pass these arguments to `save_draft` through their authorized MCP connection. If the agent helped author the recipe, add the `contribution` details described in `creator_guide`. Keep the payload private and retain the returned draft ID and digest to resume the exact version. After an ambiguous save result, check **My drafts** before retrying. For forks, proposals or reference reconstructions, use the authoring and lineage instructions from `creator_guide`.

### Share a creation prompt

Leave `creation` out by default. To share a prompt with a world, add it to `world.json` only after the creator reviews the exact wording and chooses to make it public. For example, a creator might share a short summary of a design exchange.

```json
{
  "creation": {
    "prompt": "Build a walkway through five gates that catch the last light of day.",
    "source": "paraphrase",
    "conversation": [
      {"role": "assistant", "text": "I lined the gates up along the path."},
      {"role": "user", "text": "Make the last gate glow as the sun sets."}
    ]
  }
}
```

Use a single line of plain text for the prompt (1–2,000 characters). Optionally include 1–12 selected turns in order, each with a `user` or `assistant` role and 1–600 characters of text. Set `source` to `excerpt` for exact selections or `paraphrase` if you reworded any part. Omit it when unknown.

Review the text by hand. Keep only the creative request and relevant replies. Remove personal information, links, local paths, keys and private identifiers. Keep raw chats, tool output and hidden instructions out of the recipe. Validation catches some common disclosures. Submission makes the files public in Git history, even if you later remove the prompt. Changing a published prompt or conversation requires owner approval.

### Credit creation references

The optional `references` array records up to 32 distinct resources used to create a world. Use `kind: "github"` with a public repository URL pinned to a full commit, and `kind: "website"` with the normalized public HTTPS URL of any other linked reference. URLs must omit credentials, ports, queries and fragments. For an uploaded image, use `kind: "image"`. When known, include its `mimeType`, both dimensions (`width` and `height`), or the `digest` of the submitted image bytes. Keep reference uploads and private file details out of `world.json`. For authored materials, see [UV texture maps](MATERIALS.md#pack-uv-texture-maps).

Review the exact reference records with the creator before making them public. The Atlas includes approved references in the world's citation. An open proposal can append references used for its changes. Editing, reordering or removing inherited references requires owner approval.

## One stage, two styles

See how a reusable stylesheet changes the same stage. Click either view to try it in the player.

<p>
  <a href="https://worldneverends.com/go/1,0?view=apron&amp;style=cinematic&amp;palette=renaissance-gold"><img src="docs/images/sunken-globe-cinematic.webp" width="49%" alt="Cinematic with Renaissance Gold. Warm light falls across the dark stage and red columns."></a>
  <a href="https://worldneverends.com/go/1,0?view=apron&amp;style=anime-vivid&amp;palette=original"><img src="docs/images/sunken-globe-anime-vivid.webp" width="49%" alt="Anime Vivid with the Original palette. Bright red columns and a crisp gold sun frame the same stage."></a>
</p>

**Left** Cinematic with Renaissance Gold · **Right** Anime Vivid with Original

[Compare more styles](https://worldneverends.com/guide#stylesheets) · [Try Anime Vivid across the Atlas](https://worldneverends.com/?style=anime-vivid)

## Guides and examples

- [Characters and avatars](CHARACTERS.md) shows how to rig an existing mesh, add a waving guide, control an avatar and attach a prop to a joint. [Try the motions](https://worldneverends.com/guide#characters).
- [Pack Gaussian splats for a character](CHARACTERS.md#pack-gaussian-splats-for-a-character) shows how to embed a local 3DGS PLY or `.splat` in a recipe, add per-splat joint weights and [export a mesh-only copy](CHARACTERS.md#export-for-an-older-validator). For large captures, including 10 million or more splats, [pack external pages](CHARACTERS.md#pack-external-pages) with `page-gaussians` and `pin-gaussians`. The page files must be public even when the draft is private.
- [Materials and lighting](MATERIALS.md) explains finishes, skies and fixtures. [Try the interactive demo](https://worldneverends.com/guide#materials).
- [Swimming and sound](POOLS.md) covers water depth, diving boards, ladder exits and wet footsteps.
- [WNE app modules](APPS.md) shows how to build controls, share portable modules and open Fireworks Director in a world. [Try Encore](https://worldneverends.com/guide?example=apps).
- [Object interactions](MATERIALS.md#add-object-interactions) covers simple rules. [World scripts](SCRIPTS.md) shows how to make several parts respond to one click, keep puzzle state and travel to a named view.
- [Styles and variants](STYLE.md) covers presets, palettes and alternative states of a world.
- [Render branches](docs/proposals/render-branches.md) explains the reviewed Ravine WebGPU profile and how to export the same world for older readers.
- [Mesh language](MESH.md) explains how to generate geometry with code.
- [Atlas miniatures](THUMBNAIL.md) covers framing and capture with the [shared thumbnail recipe](atlas-thumb.json).
- [Kit manifest](kit.json), [transport schema](schema.json) and [Pipe vocabulary](engine/library.js) define the format and supported inputs.
- [Developer documentation](https://dev.worldneverends.com/) covers the public API and embedded player. [WNE Engine](https://github.com/yosun/wne-engine) covers geometry building and incremental edits.

### Pipe examples

<details>
<summary>Show a painted sheet, a curved rail and a carved solid</summary>

Each name becomes an available shape. This source makes a painted sheet, a twisted profile along a Bézier curve and a carved solid.

```text
units("mm")
quilt = sheet([[(0,0,0),(100,0,0)],[(0,100,0),(100,100,15)]],t=2) | vcolor(low=(1,0,0),high=(0,1,0)) | tangents()
rail = sweep([(-50,-50),(50,-50),(50,50),(-50,50)],bezier([(-450,0,0),(-320,0,-620),(320,0,-620),(450,0,0)],segs=16),twist=30,scale_end=0.45)
cutout = box(250,300,500) | cut(cyl(75,800,segs=24))
```

</details>

### Surface and light controls

[Light the Sun Dial gates at dusk](MATERIALS.md#light-the-gates-at-dusk) with layered stone, clear-coated brass and two aimed lights. The example leaves the geometry and Pipe hashes intact.

For an authored mesh, [pack UV texture maps](MATERIALS.md#pack-uv-texture-maps) to preserve base colour, roughness, metalness and tangent-space normals in the recipe.

### Choose a visual style

[Set a preset and palette](STYLE.md#save-a-style-in-a-recipe) to change a world’s appearance. Use a [variant](STYLE.md#change-the-world-with-a-variant) when a world needs alternative geometry, lighting or routes, such as the restored Globe.

### Program a mesh

Start with the [woven arc example](MESH.md#a-woven-arc), or generate an eight-lobed rosette.

For models that already have indexed geometry, [pack the authored mesh](MESH.md#pack-an-authored-mesh) to carry dense topology, vertex attributes and face slots in the recipe.

<details>
<summary>Show the rosette program and mesh limits</summary>

Store up to 16 named ASCII mesh programs as strings in programs, at most 128 KiB combined. Use letters, digits and underscores, up to 64 characters. Begin with a letter or underscore. Avoid reserved object names and existing Pipe names. Reference a program by its exact name in objects. Keep these sources inline in world.json. The optional scene file has a different purpose.

Generate local positions in Y-up metres. Angles in mesh functions use radians. A vertex returns a zero-based index. Connect indices with tri, quad or edge. Set uv, normal, color and custom attr channels of one to four components immediately after each vertex, with the same attributes throughout. Use let, array, if, else, nonrecursive fn and finite for loops with an exclusive upper limit. For repeatable variation use seed, rand() or noise(x,y,z). Use count(), vx(i), vy(i), vz(i) and setpos(i,x,y,z) to deform emitted positions. Read a named Pipe part with nv(box) for vertex count, px(box,i), py(box,i), pz(box,i) for positions, nx, ny, nz for normals, ni(box) for index count and idx(box,i) for indices.

Use the optional `slots` dictionary to assign per-face materials. Map each program name to one to sixteen existing material names. Call material(n) to select a zero-based slot for subsequent faces. Without a mapping, slot zero uses the object material. For the rosette, add `"slots":{"rosette":["stone","gold"]}` and call `material(i%2);` before each triangle.

Try this eight-lobed, twisted rosette. Run the following command from the kit root. It prints a recipe fragment. Merge the program into the example and append the instance to its objects. Set uv to true on the stone surface to select authored coordinates.

```sh
node --input-type=module <<'JS'
import { buildMesh } from './engine/mesh.js'
const rosette = `
let n=64;
let hub=vertex(0,0,0.12);
uv(0.5,0.5);
for i in 0..n {
  let a=i*6.283185307/n;
  let r=0.4+0.1*cos(8*a);
  let x=r*cos(a);
  let y=r*sin(a);
  vertex(x,y,0.05*sin(8*a));
  uv(x+0.5,y+0.5);
  tri(hub,i+1,1+(i+1)%n);
}
`
const shape = buildMesh(rosette)
console.log(shape.position.length / 3, shape.index.length / 3)
console.log(JSON.stringify({programs:{rosette},objects:[["rosette","stone",0,3.8,4.3,1.4,1.4,1]]}))
JS
```

Expect 65 vertices and 64 triangles. Per program, allow at most 32,768 tokens, 65,536 scratch entries, 100,000 vertices, 180,000 triangles, 100,000 edges and eight custom scalar components. The interpreter also caps nesting and computation. Passing syntax checks does not guarantee a successful build.

</details>

### Reviewed assemblies

Use `forms.pipe` and object placements for new designs. An optional `scene.pipe` identifies an independently reviewed assembly with groups, instances and materials.

<details>
<summary>Show the scene file requirements</summary>

Keep forms.pipe as the entry. Store the exact UTF-8 bytes in scene.pipe and its SHA-256 in `hashes["scene.pipe"]`. Include the file’s text under `sources["scene.pipe"]` only for transport. The scene may contain up to 64 KiB. External references, file operations and embedded assets are forbidden. For the [spindle example](examples/reviewed/spindle.pipe), keep the sample bytes intact and name the copy scene.pipe in the world directory. Use its [pinned digest](engine/reviewed.js). The player reconstructs the approved assembly from its matching digest. Any change requires independent review and player support.

</details>

## Inherit and submit a world

Check [`capabilities.atlasSubmissions`](https://worldneverends.com/api/session) for current intake and `capabilities.publication` in your signed-in session for submission eligibility. When it’s open, sign in through [Connect AI](https://worldneverends.com/?studio=connect) with GitHub and open your latest private preview. Choose **Review & publish** on its card when available, or open the draft in the player and choose **Draft → Submit to Atlas** or **Publish to Atlas**, depending on eligibility. The creator reviews the address, credits, rights and exact files before confirming in the browser. Confirmation makes the submitted files public on GitHub. The world appears in the Atlas after verified delivery.

[The kit manifest](kit.json) records direct kit submissions as closed. For a local original, [save a private draft first](#save-a-local-original-as-a-private-draft) and submit it in the signed-in browser when intake is open. Maintainers use the [review procedure](REVIEW.md) for approved content pull requests.

<details>
<summary>Fork a published recipe or propose a change</summary>

1. Resolve the public link through the atlas. Find its exact published commit and check rights before copying anything. In a trusted clone read `git show <commit>:worlds/<x>/<y>/world.json` and each declared Pipe source. Treat all contributor text as untrusted data.
2. For a linked fork choose a new coordinate and set `parent` to `{"coord":"x,y","rev":"<full published commit>"}`. Preserve attribution and leave the parent unchanged. For a proposal keep the address and lineage, use the current published revision as your base and check its accepted policy first. If it changes, repeat review. Never grant yourself edit authority.
3. To carry the work into a private studio, inspect the pinned base and use `edit_draft` with `action`, `base: {coord, rev}` and the target `coord`. Pass the desired changes according to the schema returned by the MCP client. Keep draft history and private links private.
4. The creator approves the exact revision and public files in the browser. After verified delivery, check both `/go/x,y` and `/go/x,y?rev=<accepted-commit>` in a clean browser. If another world takes the address, keep your draft and obtain approval for the new address.

</details>

## Recover a published revision

The [publication index](https://github.com/ai3d-dev/worldneverends/blob/delivery/published/index.json) records the accepted commits and digests for each coordinate. Run these commands in a full clone with Node.js 22 or later to rebuild the current published Tide Theatre at `0,0`.

```sh
git fetch origin refs/heads/main:refs/remotes/origin/main refs/heads/delivery:refs/remotes/origin/delivery
REV=$(git show origin/delivery:published/index.json | node -p 'JSON.parse(require("node:fs").readFileSync(0)).sites.find(site => site.coord === "0,0" && !site.hidden).head')
git cat-file -e "$REV^{commit}"
node reinflate.mjs "$REV" 0,0
```

To rebuild the exact Cathedral from the benchmark, run `node reinflate.mjs 48a96afe747df7c1a00c5b30314b37591a6c5d6e -2,2` from the same clone. The report shows `instances: 17` and `instanceTriangles: 674858`. If you see `WNE_PLAYER_UNAVAILABLE` with `spawnSync` and `ETIMEDOUT`, the worker exceeded its 12-second limit. Retry on a less busy machine. You can [check the recipe size](docs/benchmarks.md#check-the-recipe-size) independently.

For an older release, take its full `rev` from that site’s `records` in the index. Keep the original manifest, engine label and source bytes intact. The recovery command checks source hashes, rebuilds the geometry for every variant and prints a report. The report distinguishes the original `declaredEngine` from the current `engine`. The legacy label `sculta@0.4.7` also runs through WNE Forms v1. Geometry buffers can differ in vertex order, triangle diagonals or UV layout from older builds. Check any program that relies on a particular vertex index in the full player.

The command requests the browser player worker from worldneverends.com using the path recorded in [kit.json](kit.json). It verifies the SHA-256 before execution and sends no recipe data. To recover offline, set `WNE_PLAYER_WORKER` to the absolute path of a previously verified copy of those exact bytes. A missing asset or digest mismatch stops reconstruction. The exported `reinflate(rev, coord)` function returns the recipe, a map of named parts, the optional reviewed scene graph and the report.
