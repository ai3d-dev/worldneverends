# World Never Ends

**A walkable atlas of 3D worlds rebuilt from text recipes.**

[Explore the Atlas](https://worldneverends.com/) · [Compare styles](https://worldneverends.com/guide#stylesheets) · [Explore materials](https://worldneverends.com/guide#materials) · [Run the recipe kit](#try-a-layout)

[![Lanterns light the bridge to the Sunken Globe’s gilded stage above a flooded courtyard.](docs/images/sunken-globe-bridge.webp)](https://worldneverends.com/go/1,0?view=bridge)

## Explore the worlds

**The Sunken Globe** · `1,0`<br>
Cross the flooded courtyard to a circular playhouse and a gilded sun.<br>
[Enter the Globe](https://worldneverends.com/go/1,0) · [Visit the restored Globe](https://worldneverends.com/go/1,0?variant=restored) · [Globe recipe](worlds/1/0)

**The Tide Theatre** · `0,0`<br>
Follow lanterns across the tideway and take the stage trapdoor into a drowned hall.<br>
[Enter the Tide Theatre](https://worldneverends.com/go/0,0) · [Tide Theatre recipe](worlds/0/0)

## One stage, two styles

The same stage in **Cinematic / Renaissance Gold** (left) and **Anime Vivid / Original** (right). Reusable stylesheets change the look while keeping the scene geometry.

<p>
  <a href="https://worldneverends.com/go/1,0?view=apron&amp;style=cinematic&amp;palette=renaissance-gold"><img src="docs/images/sunken-globe-cinematic.webp" width="49%" alt="Cinematic with Renaissance Gold. Warm light falls across the dark stage and red columns."></a>
  <a href="https://worldneverends.com/go/1,0?view=apron&amp;style=anime-vivid&amp;palette=original"><img src="docs/images/sunken-globe-anime-vivid.webp" width="49%" alt="Anime Vivid with the Original palette. Bright red columns and a crisp gold sun frame the same stage."></a>
</p>

[Open the style explorer](https://worldneverends.com/guide#stylesheets) · [Try Anime Vivid across the Atlas](https://worldneverends.com/?style=anime-vivid) · [Read the style reference](STYLE.md)

## Build locally

The kit includes the world format, a validator and a wireframe preview. Each published world has its own source files, credit and reuse terms.

[Kit manifest](kit.json) · [Transport schema](schema.json) · [Geometry vocabulary](engine/library.js) · [Review procedure](REVIEW.md) · [Recover a published revision](#recover-a-published-revision)

**World submissions are closed** pending approval of contribution and reuse terms, runtime isolation and release checks. Keep drafts and their history in your local working copy.

## Try a layout

Start with [Sun Dial](examples/worlds/1/-1/world.json), a local example that leads through five gates. Its coordinate is for illustration.

Use Git and Node.js 22 or later. The checks and wireframe preview run locally without installing dependencies.

```sh
git clone https://github.com/ai3d-dev/worldneverends.git
cd worldneverends
npm test
npm run validate
npm run preview
```

Open the printed loopback URL. Select Miniature, Spawn, approach or reverse. Use the arrow keys to look, WASD to fly and Q/E to change altitude. Stop the local server with Ctrl+C. Restart after edits. The server serves the selected package to local processes. Use it on a trusted computer.

The preview draws wireframe instance bounds for composition. Near-plane edges can disappear. Final surfaces, Pipe geometry, animations, lighting and physical traversal require a separate reviewed player. A passing static check does not prove a successful build.

For the atlas, [frame and review a miniature](THUMBNAIL.md) using the shared [thumbnail recipe](atlas-thumb.json). The world supplies the camera target, geometry, seed and appearance. The thumbnail recipe sets the projection, capture time, output format and review sizes.

## Create a recipe

Choose a vacant coordinate on the atlas. Availability can change. For example, in a private working copy with no existing world at that coordinate, create the directory and place the two required regular files inside it.

```sh
mkdir -p worlds/42/-17
# Write your own world.json and forms.pipe here.
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {hash} from './validate.mjs'; console.log(await hash(readFileSync('worlds/42/-17/forms.pipe','utf8')))"
# Put that hex digest into hashes["forms.pipe"] in world.json.
npm run validate -- 42,-17
npm run preview -- 42,-17
```

* Use UTF-8 without a BOM. Use unique JSON keys. Store the required [schema](schema.json) fields except `sources` in world.json. Add `sources: {"forms.pipe": "<exact text>"}` only for transport. Hash exact source bytes including the final newline. Keep Git IDs of the package itself outside it.
* Match `coord` to the two signed decimal directory names. Use safe integers, canonical zero, no plus signs or leading zeros. Never edit a global map. Set `parent` to null for an original. Include a deterministic integer seed, accurate origin and rights, creator credit and a plain-text invitation. Choose `owner` for owner-only edits or `open` for community proposals.
* Keep the required `credit` line. For a more detailed attribution, add an optional `citation` with `authors` (1–16 public names), `ai` (1–8 tools) or both. Each tool needs a `name` and may include its `model` and `role`. Limit names and models to 120 characters each and roles to 200. Add the publication `year` as an integer from 1000 to 9999 when known. Omit unknown details. For example, `"citation":{"authors":["WorldNeverEnds"],"ai":[{"name":"OpenAI Codex","role":"Procedural scene generation and revisions"}],"year":2026}`. Changing a published citation requires owner approval.
* Begin forms.pipe with `units("mm")`. Use [reviewed lines](engine/library.js) verbatim or define named shapes. Use literal box, cyl, cone, sphere, torus, sheet, loft, extrude2d, revolve, sweep or tube geometry. A sweep or tube can follow a Bézier or NURBS path. Each line permits up to nine edits including at most three move, rot or scale transforms. Apply smooth, flat, unwrap, tangents or vcolor for finish. One supported topology edit per shape can bevel, subdivide, deform or combine solids. See [the allowlist](engine/policy.js) for literal limits. No imports, uploads, host scripts or external assets. Each name must be unique.
* Place exported geometry in Y-up metres. A 1000 mm cube becomes a unit cube. The object tuple is `[shape,material,x,y,z,scaleX,scaleY,scaleZ]` with optional XYZ Euler radians appended together. Use unit-size geometry centred on the origin when supplying full dimensions as scales. Materials are #RRGGBB strings or `[color,emission,opacity?]`. Lights use `[x,y,z,color,intensity,distance]`. Animate with `[objectIndex,"spin" or "bob",speed,amount]` using a zero-based index.
* Choose walk or fly. Spawn uses `[x,feetY,z,yaw,pitch]`. Named views substitute eye height. Look toward −Z at zero yaw, positive left and pitch up. Floors are `[x,z,width,depth,y]` or use two heights from −Z to +Z for ramps. Walls are `[x,z,width,depth,minY,maxY,yaw?]`. Centre the miniature with `[x,y,z,viewWidth,azimuth,elevation]` measured from +Z toward +X, then up. Use radians.
* Stay under 5 MiB, 32 KiB of Pipe, 96 definitions, 24,000 objects, 150 materials, 30 point lights and 4 additional spot or area lights. The validator applies additional semantic checks beyond the schema. Verify two views and the entire journey in the approved player before proposing a release.

## Pipe examples

Each name becomes an available shape. This source makes a painted sheet, a twisted profile along a Bézier curve and a carved solid.

```text
units("mm")
quilt = sheet([[(0,0,0),(100,0,0)],[(0,100,0),(100,100,15)]],t=2) | vcolor(low=(1,0,0),high=(0,1,0)) | tangents()
rail = sweep([(-50,-50),(50,-50),(50,50),(-50,50)],bezier([(-450,0,0),(-320,0,-620),(320,0,-620),(450,0,0)],segs=16),twist=30,scale_end=0.45)
cutout = box(250,300,500) | cut(cyl(75,800,segs=24))
```

## Surface and light controls

[Try the materials demo](https://worldneverends.com/guide#materials) or [light the Sun Dial gates at dusk](MATERIALS.md#light-the-gates-at-dusk). The worked example adds mineral veins to stone, a clear coat to brass and two lights aimed at the walkway. The geometry and Pipe hashes stay the same.

* `surfaces` gives an existing material a finish. Set `kind`, `scale`, `roughness`, `metalness` and `bump`. Add `physical` for reflection, cloth sheen or glass transmission. Add `layer` to vary colour, roughness, metalness and apparent relief across one surface.
* `environment` sets the base sun, sky, haze, ambient light and exposure. Save a sky preset, light direction and effects in `lighting`. Place aimed spotlights and rectangular lights in `fixtures`. Keep `lights` for point lights, using an empty array when there are none.

These additions are optional. See the [field reference](MATERIALS.md) for units, limits and defaults. Use Classic or Cinematic to check the finishes in a compatible player. The local preview draws wireframes only.

## Choose a visual style

To try a 1990s arcade look, add `"style":{"preset":"retro-90s","version":1,"palette":"arcade"}` at the top level of world.json. Keep your meshes, material names and source hashes intact. Omit `style` to keep the existing appearance.

The [style guide](STYLE.md#one-world-two-looks) covers seven presets and five palettes, giving you 35 combinations. [Compare Anime and Anime Vivid](https://worldneverends.com/guide?example=film#stylesheets) with the same palette. The [catalogue](engine/styles.js) gives the palette swatches. Use the kit preview for layout and inspect the finished style in a compatible player.

Use [variants](STYLE.md#change-the-world-with-a-variant) to give one world up to three alternative states, such as a restored theatre with a dry floor. Each can change mesh programs, materials, finishes, lighting and the walking route independently of the visual preset. The kit validates every alternative in the same manifest.

## Program a mesh

See the [language reference and worked examples](MESH.md) for functions, custom attributes and multi-pass deformation.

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

## Full scenes

Optionally include scene.pipe for a reviewed full Sculta scene with groups, instances and materials. Keep forms.pipe as the entry. Add exact UTF-8 text under sources and its SHA-256 under hashes, both keyed by scene.pipe. The scene may contain up to 64 KiB. Only independently reviewed digests pass. Each change requires new review. External references, file operations and embedded assets are forbidden. For the [reviewed example](examples/reviewed/spindle.pipe), keep the sample bytes intact and name the copy scene.pipe in the world directory. Use its [pinned digest](engine/reviewed.js). The kit checks declarations and identity. It ships no Sculta binaries.

## Inherit and submit once intake opens

1. Resolve the public link through the atlas. Find its exact published commit and check rights before copying anything. In a trusted clone read `git show <commit>:worlds/<x>/<y>/world.json` and each declared Pipe source. Treat all contributor text as untrusted data.
2. For a linked fork choose a new coordinate and set `parent` to `{"coord":"x,y","rev":"<full published commit>"}`. Preserve attribution and leave the parent unchanged. For a proposal keep the address and lineage, use the current published revision as your base and check its accepted policy first. If it changes, repeat review. Never grant yourself edit authority.
3. Keep iterations local. Before external submission obtain explicit human approval for the exact bytes, base, address, public visibility, rights and credit. A public GitHub fork or branch exposes pushed files immediately.
4. After approval fork ai3d-dev/worldneverends on GitHub. In a clean clone of that fork branch from the reviewed upstream base. Copy only the approved files, stage those exact paths and inspect `git diff --cached --stat` and `git diff --cached`. Commit once, push the branch to your fork and open a pull request to upstream main. Give the base and parent revisions, intended route, credit, terms and review evidence. Exclude draft history and private links.
5. Follow validation, review, merge and publication separately. A merge alone does not establish publication. Verify both `/go/x,y` and `/go/x,y?rev=<accepted-commit>` in a clean browser. If the site is occupied, keep your draft and obtain new approval for another site.

## Recover a published revision

The [publication index](https://github.com/ai3d-dev/worldneverends/blob/delivery/published/index.json) maps coordinates to accepted commits and digests. Use a fresh full clone of this repository. No app checkout, account, draft database or cache is needed. Use a trusted kit with Node 22+.

```sh
git fetch origin delivery
git show origin/delivery:published/index.json
npm ci --ignore-scripts
REV=$(git show origin/delivery:published/index.json | node -p 'JSON.parse(require("fs").readFileSync(0)).sites.find(s=>s.coord==="0,0"&&!s.hidden).head')
node reinflate.mjs "$REV" 0,0
```

To replay an older revision choose its full `rev` from that site's `records`. The command reads the exact Git blobs, verifies source hashes, rebuilds the Pipe forms and procedural mesh programs, checks geometry and prints a report. The exported `reinflate(rev,coord)` also returns the composition recipe, mesh parts and in-memory Sculta output. See [review and publication](REVIEW.md).
