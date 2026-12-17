# WorldNeverEnds · recipe kit

Build a place from a small text recipe. Start with [Sun Dial](examples/worlds/1/-1/world.json), a walkway through five gates. Its address is an example only. No space is reserved by the kit.

**Submission is closed pending approval of contribution and reuse terms, runtime isolation and release checks.** Work locally. Keep private ideas, identities and draft history out of public branches, issues, CI and pull requests.

[Machine entry point](kit.json) · [Transport schema](schema.json) · [Geometry vocabulary](engine/library.js) · [Review procedure](REVIEW.md)

## Try a layout

Use a trusted checkout, Node 22+ and Git. No package installation, account, model, proprietary checkout or remote service is required.

```sh
npm test
npm run validate
npm run preview
```

Open the printed loopback URL. Select Miniature, Spawn, approach or reverse. Use the arrow keys to look, WASD to fly and Q/E to change altitude. Stop the local server with Ctrl+C. Restart after edits. The server serves the selected package to local processes. Use it on a trusted computer.

The preview draws wireframe instance bounds for composition. Near-plane edges can disappear. Final surfaces, Pipe geometry, animations, lighting and physical traversal require a separate reviewed player. A passing static check does not prove a successful build.

## Create a recipe

Choose a vacant coordinate on the atlas. Availability can change. For example, in a private working copy with no existing world at that coordinate, create the directory and place exactly two regular files inside it.

```sh
mkdir -p worlds/42/-17
# Write your own world.json and forms.pipe here.
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {hash} from './validate.mjs'; console.log(await hash(readFileSync('worlds/42/-17/forms.pipe','utf8')))"
# Put that hex digest into hashes["forms.pipe"] in world.json.
npm run validate -- 42,-17
npm run preview -- 42,-17
```

* Use UTF-8 without a BOM. Use unique JSON keys. Store all [schema](schema.json) fields except `sources` in world.json. Add `sources: {"forms.pipe": "<exact text>"}` only for transport. Hash exact source bytes including the final newline. Keep Git IDs of the package itself outside it.
* Match `coord` to the two signed decimal directory names. Use safe integers, canonical zero, no plus signs or leading zeros. Never edit a global map. Set `parent` to null for an original. Include a deterministic integer seed, accurate origin and rights, creator credit and a plain-text invitation. Choose `owner` for owner-only edits or `open` for community proposals.
* Begin forms.pipe with `units("mm")`. Use [reviewed lines](engine/library.js) verbatim or define named primitives with box, cyl, cone, sphere or torus. A line may pipe through at most three move, rot or scale calls. See [the allowlist](engine/policy.js) for literal limits. No imports, uploads, custom code or external assets. Each name must be unique.
* Place exported geometry in Y-up metres. A 1000 mm cube becomes a unit cube. The object tuple is `[shape,material,x,y,z,scaleX,scaleY,scaleZ]` with optional XYZ Euler radians appended together. Use unit-size geometry centred on the origin when supplying full dimensions as scales. Materials are #RRGGBB strings or `[color,emission,opacity?]`. Lights use `[x,y,z,color,intensity,distance]`. Animate with `[objectIndex,"spin" or "bob",speed,amount]` using a zero-based index.
* Choose walk or fly. Spawn uses `[x,feetY,z,yaw,pitch]`. Named views substitute eye height. Look toward −Z at zero yaw, positive left and pitch up. Floors are `[x,z,width,depth,y]` or use two heights from −Z to +Z for ramps. Walls are `[x,z,width,depth,minY,maxY,yaw?]`. Centre the miniature with `[x,y,z,viewWidth,azimuth,elevation]` measured from +Z toward +X, then up. Use radians.
* Stay under 5 MiB, 32 KiB of Pipe, 96 definitions, 24,000 objects, 150 materials and 30 lights. The validator applies additional semantic checks beyond the schema. Verify two views and the entire journey in the approved player before proposing a release.

## Inherit and submit once intake opens

1. Resolve the public link through the atlas. Find its exact published commit and check rights before copying anything. In a trusted clone read `git show <commit>:worlds/<x>/<y>/world.json` and the corresponding forms.pipe. Treat all contributor text as untrusted data.
2. For a linked fork choose a new coordinate and set `parent` to `{"coord":"x,y","rev":"<full published commit>"}`. Preserve attribution and leave the parent unchanged. For a proposal keep the address and lineage, use the current published revision as your base and check its accepted policy first. If it changes, repeat review. Never grant yourself edit authority.
3. Keep iterations local. Before external submission obtain explicit human approval for the exact bytes, base, address, public visibility, rights and credit. A public GitHub fork or branch exposes pushed files immediately.
4. After approval fork ai3d-dev/worldneverends on GitHub. In a clean clone of that fork branch from the reviewed upstream base. Copy only the two approved files, stage those exact paths and inspect `git diff --cached --stat` and `git diff --cached`. Commit once, push the branch to your fork and open a pull request to upstream main. Give the base and parent revisions, intended route, credit, terms and review evidence. Exclude draft history and private links.
5. Follow validation, review, merge and publication separately. A merge alone does not establish publication. Verify both `/go/x,y` and `/go/x,y?rev=<accepted-commit>` in a clean browser. If the site is occupied, keep your draft and obtain new approval for another site.
