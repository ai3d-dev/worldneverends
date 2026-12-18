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
| `skins` | Omitted | 1–16 entries with an `object` index and an optional `joints` list of 1–22 distinct names. |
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
