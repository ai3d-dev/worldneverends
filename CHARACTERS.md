# Characters and avatars

Use your own mesh or [start with a built-in body](#add-a-guide-to-sun-dial). Both use the same `humanoid-v1` rig with 22 joints and six looping motions.

## Rig an existing mesh

Try this request in the World Never Ends plugin.

> Rig the avatar in my draft. Keep the original mesh, face, outfit and materials. Make it the playable character. Check a walk and a wave in the preview.

The `skins` field lets a skeleton bend an existing [mesh program](MESH.md). Keep the program, materials, face slots and object index in the recipe. For example, suppose the avatar is the fourth placement in `objects` and uses a program named `courier`. Its zero-based index is 3. Add this entry to `characters`, replacing the example position with the world location of the avatar’s feet.

```json
{
  "id": "courier",
  "rig": "humanoid-v1",
  "position": [2, 0, -3],
  "player": true,
  "skins": [{"object": 3}]
}
```

1. **Set the rest pose.** Move the world position and heading to the character. The object transform places the mesh in the standing rig’s local frame, with feet at the origin, Y up and the face toward +Z. For a mesh already built that way at 1.8 m, use `["courier","cloth",0,0,0,1,1,1]` with your own material name. Adjust the transform for other source units or origins. Set final world height with `height`.
2. **Choose the joints.** Without vertex weights, the player binds the mesh to nearby bones. This works best with lowered arms clear of the torso and separated legs. Omit `joints` to use all 22 bones. To keep a sculpted face together, use `{"object": 4, "joints": ["Head"]}`. To keep a jacket away from the arms, restrict its torso panel to `["Spine", "Spine1", "Spine2"]`.
3. **Check the motion.** Inspect shoulders, elbows and knees through a full cycle. If limbs touch or clothing moves with the wrong bone, [supply vertex weights](#supply-vertex-weights). Use [rigid attachments](#attach-a-gold-cuff) for accessories whose offsets you know relative to a single joint.

Supplying `skins` hides the built-in body by default. Set `"body": true` to layer a custom garment over it. Each skin requires an indexed triangle mesh from `programs`. Keep water out of the object material and every material slot. Use each object index once across all skins and attachments. Remove `spin` and `bob` animations for those indices.

Each character supports up to 16 skins. A world supports at most 24 skinned placements and 65,536 deformed vertices. Reusing a program counts once per placement. The player checks generated geometry and weights during playback.

### Supply vertex weights

Set a skin’s ordered joint list, for example `{"object": 3, "joints": ["RightArm", "RightForeArm"]}`. After every `vertex`, provide four indices into the list and four matching weights. Indices start at zero and must be valid even where the weight is zero. Weights are nonnegative and sum to one. These two channels use all eight custom components available to the mesh program.

```mesh
// A point near the shoulder follows the upper arm.
vertex(-0.26,1.27,0.07);
attr(joints,0,0,0,0);
attr(weights,1,0,0,0);

// A point near the elbow shares the bend.
vertex(-0.26,1.04,0.07);
attr(joints,0,1,0,0);
attr(weights,0.5,0.5,0,0);
```

This fragment shows two vertices of a sleeve. Keep the program’s triangle or quad connections. If either attribute is present, both attributes and the joint list are required. Omit both attributes for automatic binding.

## Pack Gaussian splats for a character

Start with a working [skinned mesh](#rig-an-existing-mesh). The full player can display a Gaussian capture in place of the mesh as the character moves. Keep the indexed mesh program, object and materials in the recipe. The mesh supplies the fallback on unsupported devices and can drive the splats even if your capture has no joint weights.

Use `pack-gaussians` to embed a small capture in the recipe. For larger captures, [pack external pages](#pack-external-pages) to keep every source record.

Use a capture you have permission to animate and redistribute, including permission from the person depicted. The packed points and colours travel with the recipe. A public revision makes the data downloadable.

### Align and pack a capture

Export one standing rest pose. Match the mesh **after** its object transform, in the same 1.8 m actor frame with feet at the origin, +Y up and face toward +Z. Leave the character’s world position, yaw, final height and motion out of the file. The player applies them to the whole actor. A walk or run loops in place unless the visitor moves the player character.

From the kit root, run one of these commands. The first assumes the file already matches the mesh. The second converts a Z-up capture in millimetres, turns it half a revolution and lifts it 2 cm.

```sh
node cli.mjs pack-gaussians coat coat.splat > coat-set.json
node cli.mjs pack-gaussians coat scan.ply --up z --scale 0.001 --yaw 180 --offset 0,0.02,0 > coat-set.json
```

The command writes a JSON fragment with a top-level `gaussianSets` map to standard output. Merge its `coat` entry into `world.json` under `gaussianSets`, keeping any other sets. The terminal also shows the fields to add to the matching skin. For example, the fourth object in `objects` could have this binding.

```json
{"object":3,"gaussian":"coat"}
```

Without a weights file, each splat follows the nearest surface triangle in the rest pose. Separate the arms from the torso before capture so the elbow cannot accidentally follow the ribs. Check the back of the knees, sleeve cuffs and shoulders through a full motion cycle.

| Option | Effect |
| --- | --- |
| `--up` | Rotate the source up axis to +Y. Choose `y` (default), `-y`, `z` or `-z`. For `z`, XYZ becomes X, Z, −Y. |
| `--yaw` | Turn around +Y in degrees after aligning up. Positive 90° turns +Z toward +X. Both rotations also turn the ellipsoids. |
| `--scale` | Multiply centres and radii by a positive number to convert source units to metres. Default 1. |
| `--offset` | Add a final comma-separated XYZ displacement in metres. Default `0,0,0`. |
| `--count` | Keep a requested number of evenly spaced records in file order. The default keeps all records and rejects more than 100,000. |
| `--weights` | Supply a JSON file of joint indices and weights in the same order as the source file. |

### Bring per-splat weights

If your exporter provides linear blend skinning (LBS), map the source skeleton to the [22 rig names](#attach-a-gold-cuff) first. For example, this crosswalk maps a right sleeve. Left and right are the actor’s own sides.

| Source bone | `humanoid-v1` name | Index in this example |
| --- | --- | --- |
| `upper_arm.R` | `RightArm` | 0 |
| `forearm.R` | `RightForeArm` | 1 |

For a two-splat file, save the following as `sleeve-weights.json`. The first point follows the upper arm. The second shares movement between both bones.

```json
{
  "joints": ["RightArm", "RightForeArm"],
  "indices": [[0], [0, 1]],
  "weights": [[1], [0.35, 0.65]]
}
```

Supply one row per **original** splat in both arrays, including rows later skipped by `--count`. Each row has one to four zero-based indices and the same number of finite, nonnegative weights with a positive sum. The packer normalizes each row and quantizes the weights to bytes totalling 255. If the exporter sorts splats by importance, apply that same permutation to the weights before packing.

```sh
node cli.mjs pack-gaussians sleeve sleeve.splat --weights sleeve-weights.json > sleeve-set.json
```

The `joints` order must match the skin exactly. If the mesh already has vertex weights, remap the incoming indices into its existing joint order. Changing that order changes how the mesh bends.

```json
{"object":3,"joints":["RightArm","RightForeArm"],"gaussian":"sleeve"}
```

### Validate and save

For a programmatic example, this reads the weight file and an existing original recipe, then writes a separate candidate manifest for review. Replace the coordinate, character ID and object index with your own. Keep source files and intermediate JSON outside the world directory.

```sh
node --input-type=module <<'JS'
import {readFile, writeFile} from 'node:fs/promises'
import {packGaussianFile} from './tools/pack-gaussians.mjs'
const world = JSON.parse(await readFile('worlds/42/-17/world.json', 'utf8'))
const {gaussianSets, skin} = await packGaussianFile(['sleeve', 'sleeve.splat', '--weights', 'sleeve-weights.json'])
const actor = world.characters.find(c => c.id === 'courier')
const target = actor.skins.find(s => s.object === 3)
if (target.joints && JSON.stringify(target.joints) !== JSON.stringify(skin.joints))
  throw Error('Remap the sleeve weights into the mesh joint order first.')
world.gaussianSets = {...world.gaussianSets, ...gaussianSets}
Object.assign(target, skin)
await writeFile('candidate.json', JSON.stringify(world), {flag:'wx'})
JS
```

Review the candidate, then use it as the world’s `world.json`. Keep the exact Pipe files. Run `npm run validate -- 42,-17` and follow [Save a local original as a private draft](README.md#save-a-local-original-as-a-private-draft). The kit’s layout preview draws a standing box. Check both the capture and a [mesh-only copy](#export-for-an-older-validator) in the full player. The [packing tests](tools/pack-gaussians.test.mjs) build a complete example with an original two-splat badge.

### Formats and limits

The following limits apply to inline `pack-gaussians` output.

- Supply standard 32-byte `.splat` records or an uncompressed ASCII or little-endian binary 3DGS PLY 1.0 with one nonempty vertex table. PLY needs XYZ, log scales `scale_0…2`, DC colour `f_dc_0…2`, logit `opacity` and WXYZ rotation `rot_0…3`. The packer keeps the constant colour term. Higher spherical harmonics, cameras and motion clips stay out of the recipe.
- The output descriptor contains `encoding`, `count` and a gzip payload in canonical base64 `data`. Each `gzip-splat-v1` record holds six little-endian float32 values (XYZ centre and three positive standard deviations), RGBA bytes and four biased WXYZ quaternion bytes. `gzip-splat-lbs-v1` appends four joint index bytes and four weight bytes, padded with zeros.
- Each local input file can be up to 64 MiB. The packer accepts up to one million source records. The world supports up to eight named sets, eight bound skins and 100,000 splats in total. Every set needs a binding. Reusing a set counts its splats once per binding toward the playback limit. The **whole recipe** must fit in 5 MiB, including base64 and the fallback mesh. Lower `--count` if necessary.

### Pack external pages

Use `page-gaussians` for large, aligned captures. It groups nearby splats into files and builds a small overview for streaming. All full-resolution records remain available. The number displayed at once depends on the player and device.

**Prepare the rest pose first.** Place feet at the origin in the same 1.8 m actor frame as the transformed fallback mesh, with arms down, +Y up and +Z forward. Convert units, pose and heading before packing. Joint names alone cannot convert a T-pose or a different skeleton's bind pose.

| Input | Joint data |
| --- | --- |
| Standard 32-byte `.splat` or binary little-endian 3DGS `.ply` | Omit both flags for the mesh to drive the splats. PLY uses the named Gaussian channels above and retains DC colour. |
| Either of those files plus `--weights skin.bin --joints joints.json` | Supply exactly eight bytes per original row in source order. The first four bytes are palette indices and the last four are unsigned weights totalling 255. Every positive weight needs an in-range index. |
| Interleaved `.splat40` plus `--joints joints.json` | Each 32-byte splat already has its eight joint bytes appended. |

For either weighted format, `joints.json` is the skin's ordered array of unique `humanoid-v1` names. A custom sleeve mesh whose own palette is `["RightArm","RightForeArm"]` can use indices 0 and 1. Keep the same order on the mesh. The binary sidecar uses the same row order as the original capture. The packer moves each row with its weights.

**For Studio's visiting courier**, export indices using [the courier palette](tools/courier-joints.json) and pass `--joints tools/courier-joints.json`. The right upper arm and forearm use indices **14 and 15** on this rig. Remap indices in your exporter before packing. Swapping the palette file alone changes the motion. A shorter list works only if it matches the beginning of the selected skin's list in exactly the same order.

```json
[
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
  "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "LeftUpLeg", "LeftLeg", "LeftFoot",
  "RightShoulder", "RightArm", "RightForeArm", "RightHand", "RightUpLeg", "RightLeg", "RightFoot",
  "LeftToeBase", "RightToeBase"
]
```

#### Write the page files locally

Choose one command. Give `--out` the root directory where you want the page files. Use a new directory for each revision to avoid confusing old and new captures.

```sh
node cli.mjs page-gaussians coat scan.ply --out capture
node cli.mjs page-gaussians coat scan.splat --weights skin.bin --joints joints.json --out capture
node cli.mjs page-gaussians coat scan.splat40 --joints joints.json --out capture
node cli.mjs page-gaussians coat courier.splat40 --joints tools/courier-joints.json --out capture
```

The command writes `capture/coat.pages.json` and `capture/gaussians/<sha256>.bin`. Keep the local index for the next step. A stable Morton sort groups centres in space using temporary disk files. Allow space beyond the source for about two copies of the converted rows plus the overview. For ten million weighted rows that is about 803 MB. The packer reads and writes in blocks.

Each set supports up to 8,192 pages of 32,768 splats each, or 268,435,456 records. The overview samples at most 65,536 rows across all pages. Samples come from the midpoints of evenly spaced intervals within each page and retain the original radii. Each descriptor records the page's SHA-256 digest, row and sample counts, and XYZ centre minima followed by XYZ maxima. The complete recipe, including page descriptors and fallback geometry, still needs to fit in 5 MiB.

At least one sampled splat must have nonzero opacity for playback to start. Individual detail pages may be transparent. If the overview has no visible samples, check the source opacity or remove transparent rows and their corresponding weight rows together.

#### Pin the page revision

The commands run locally and never upload a capture. **Only publish files you have permission to make public.** A public page repository exposes the underlying capture independently of the world's visibility. Keep private captures local. For a cleared public asset, put just the binary files under `gaussians/` at the root of a public GitHub repository. Keep the filenames unchanged and store the bytes directly in Git. Git LFS pointers fail the digest check. Keep page files outside the Atlas world directory.

Set `PAGE_REPO` to the GitHub `owner/repository` pair and `PAGE_REV` to the full 40-character lowercase commit ID that contains the files. Run this from the kit root.

```sh
node cli.mjs pin-gaussians capture/coat.pages.json --repo "$PAGE_REPO" --rev "$PAGE_REV" > coat-fragment.json
```

Pinning reads the local files again and verifies every byte count, digest, joint reference, bounding box and overview sample. It leaves the source and packed files alone. This offline check cannot confirm that the remote repository serves those same bytes. Check playback against the pinned revision before publishing the world. If you already know the final commit, you can pass the same `--repo` and `--rev` flags directly to `page-gaussians`.

**In Studio**, choose the matching character skin or visiting courier, select **Open paged JSON**, then choose **`coat-fragment.json`** from `pin-gaussians`. Studio fetches the public overview to preview the capture. Keep `capture/coat.pages.json` locally for pinning. It lacks the repository and revision needed for playback.

**For manual recipe editing**, the resulting fragment contains `gaussianSets` and `skin`. Merge the named set into the world's `gaussianSets` dictionary. Merge the `skin` fields into the matching `characters[].skins[]` entry, keeping its `object` index and palette order. The encodings are `paged-splat-v1` for mesh binding and `paged-splat-lbs-v1` for weighted rows. Validate the world as above and keep the animated mesh for devices or visits where the capture is unavailable.

### Export for an older validator

If a tool supports skinned characters but rejects the Gaussian fields, use `mesh-only` on a full recipe JSON file with inline `sources`. To assemble one from a local world, replace `42,-17` with its coordinate and run both commands from the kit root. Keep the output files outside the world directory.

```sh
node --input-type=module -e "import {local} from './recipe.mjs'; console.log(JSON.stringify(await local('42,-17')))" > recipe.json
node cli.mjs mesh-only recipe.json > mesh-only.json
```

The second command drops `gaussianSets` and every skin’s `gaussian` reference, validates the result and prints the complete JSON recipe. It preserves the mesh, ordered joints, character motion, credits and source hashes. Use separate input and output paths so shell redirection keeps the original intact. Check the result against the target validator if it also predates other recipe features.

### Propose a new Gaussian encoding

Open an [issue in the public recipe kit](https://github.com/ai3d-dev/worldneverends/issues/new) to discuss the format. Use a tiny original synthetic sample or a public sample cleared for redistribution. Leave private scans and identities out of the issue. Include these details.

- Explain the use case, proposed versioned encoding ID and how to reproduce a decoded example.
- Specify byte order, record layout, compression, colour space, opacity, scale and rotation conventions. Report the encoded size, maximum decoded size, memory cost and count limits within the recipe budget.
- Show how to convert units, axes, handedness and rest pose to the actor frame. Include the joint-name mapping, influence ordering and weight normalization when applicable.
- Supply an ordinary skinned mesh for fallback. Describe how older readers can keep the character playable.
- Include expected results for a round trip, malformed and oversized payload rejection, a standing pose and a moving joint. Compare the capture and mesh fallback from the same views.

New encodings require code review and support in the kit validator and player before use. An issue or a recipe cannot register a decoder. Follow the separate [world submission process](README.md#inherit-and-submit-a-world) for content.

## Add a guide to Sun Dial

In a local copy of [Sun Dial](examples/worlds/1/-1/world.json), add the `characters` field below at the top level of `world.json`. Keep the existing objects, route, `forms.pipe` and hashes.

```json
{
  "characters": [
    {
      "id": "guide",
      "rig": "humanoid-v1",
      "position": [-1.1, 0, 1],
      "yaw": 0.32,
      "motion": "wave",
      "hair": "bun",
      "outfit": "tunic",
      "colors": {"top": "#2facad", "accent": "#ffc04e"},
      "accessories": ["glasses", "scarf"]
    },
    {
      "id": "traveller",
      "rig": "humanoid-v1",
      "position": [1.15, 0, 1.95],
      "yaw": -1.97,
      "player": true,
      "colors": {"top": "#9280ee"},
      "accessories": ["backpack"]
    }
  ]
}
```

Run `npm run validate` and `npm run preview` from the kit root. These commands use the bundled Sun Dial example by default. Restart the preview after edits. Select **Spawn** to see a teal box to the left and a violet box to the right. Each box shows the nominal standing size at the authored position, even for a seated character or a custom body. The wireframe preview skips attached parts.

In the full player, Sun Dial starts in walking mode. The camera follows the traveller from `spawn`. Move with **WASD** or the joystick and hold **Left Shift** to run. The guide waves as you pass. Press **F** to fly or **1** to open the first named view. The camera detaches and the traveller returns to the position and motion in the recipe. Resume walking to follow the avatar again. **R** resets the visit.

## Character fields

The optional `characters` array takes up to 24 entries. Each needs only `id`, `rig` and `position`. Keep at least one ordinary placement in `objects`, such as the walkway.

| Field | Default | Meaning |
| --- | --- | --- |
| `id` | Required | Unique character name. Start with an ASCII letter and use up to 64 letters, digits, hyphens or underscores. See the [schema](schema.json) for reserved names. |
| `rig` | Required | `"humanoid-v1"` |
| `position` | Required | `[x,y,z]` at the feet in world metres. Y points up. |
| `yaw` | `0` | Radians around Y. At zero the character faces +Z and its left side is +X. A quarter turn of about 1.571 faces +X. |
| `height` | `1.8` | Nominal standing height in metres, 0.35–5. Hair and hats may extend above it. |
| `build` | `1` | Body width multiplier, 0.75–1.3. |
| `legs` | `1` | Leg length multiplier, 0.85–1.15. The torso adjusts to keep the same standing height. |
| `motion` | `"idle"` | `idle`, `walk`, `run`, `jump`, `sit` or `wave`. |
| `speed` | `1` | Playback multiplier, 0–3. Zero holds the pose at `phase`. |
| `phase` | `0` | Offset into the motion in seconds, 0–60. |
| `player` | `false` | Set to `true` on at most one character for third-person walking. |
| `hair` | `"crop"` | `crop`, `bob`, `bun` or `bald`. |
| `outfit` | `"jacket"` | `jacket`, `tunic` or `tee`. |
| `accessories` | `[]` | Any combination of `glasses`, `cap`, `scarf` and `backpack`, each at most once. |
| `colors` | Built-in colours | Override any of `skin`, `hair`, `top`, `pants`, `shoes` and `accent` with `"#RRGGBB"` strings. |
| `body` | `false` with skins, otherwise `true` | Show the built-in body. Hiding it requires a skin or a rigid attachment. |
| `skins` | Omitted | 1–16 entries with an `object` index, an optional `joints` list of 1–22 distinct names and an optional [`gaussian` set name](#pack-gaussian-splats-for-a-character). |
| `attachments` | `[]` | Up to 128 pairs of `[objectIndex, jointName]`. |

Authored motions loop in place, including `walk` and `run`. To freeze a jump near its peak, set `"motion": "jump", "speed": 0, "phase": 0.79`. While the visitor controls an avatar, navigation drives its position, direction and stride. The authored motion settings apply again when the camera detaches.

## Attach a gold cuff

Sun Dial has 16 placements. Append the following cylinder to the end of its `objects` array. It uses the existing `post` shape and `gold` material.

```json
["post", "gold", 0, -0.005, 0, 0.14, 0.045, 0.14]
```

Add this field to the `guide` entry. The cuff now moves with the waving wrist. If you already changed the object list, use the cuff’s actual zero-based index.

```json
{"attachments": [[16, "RightHand"]]}
```

An attached placement uses the joint as its origin. Specify offsets in metres on the 1.8 m rig and optional XYZ rotations in radians. A 0.9 m character halves both the offset and the size of the cuff. Each object follows one joint rigidly. You can bind several objects to the same joint, including [procedural meshes](MESH.md). Each object index may appear only once across all characters and must stay out of the world’s `spin` and `bob` animations.

Joint names are case-sensitive. Left and right are the character’s own sides.

| Region | Joints |
| --- | --- |
| Centre | `Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head` |
| Left arm | `LeftShoulder`, `LeftArm`, `LeftForeArm`, `LeftHand` |
| Right arm | `RightShoulder`, `RightArm`, `RightForeArm`, `RightHand` |
| Left leg | `LeftUpLeg`, `LeftLeg`, `LeftFoot`, `LeftToeBase` |
| Right leg | `RightUpLeg`, `RightLeg`, `RightFoot`, `RightToeBase` |

For a body made entirely from rigid pieces, set `"body": false` and attach each piece to one joint. For a continuous sleeve that bends at the elbow, use a [skin](#rig-an-existing-mesh).
