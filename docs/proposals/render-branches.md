# Render branches in the WNE Recipe Format

Start with a complete playable world recipe. An optional top-level `renderBranches` field requests a renderer installed by the player. A visitor without WebGPU can still open the world with WebGL 2 and the standard CPU/WebAssembly geometry worker.

## Ravine

The first supported profile is `ravine-v1`. Add the following field only to the reviewed Ravine world recipe.

```json
{
  "renderBranches": {
    "version": 1,
    "webgpu": { "profile": "ravine-v1" }
  }
}
```

The [original Ravine project](https://github.com/diffusionstudio/procedural-webgpu-vegitation/tree/0aa45e9ddb3008472da2518be7f75d680aa9022c) simulates the river, waterfall, spray and underwater flow together with procedural terrain and vegetation. The profile selects that entire implementation. The player supplies the code. A recipe cannot name a URL, include a script or shader, request device limits or combine this profile with other effects.

The [transport schema](../../schema.json) includes the [branch declaration](render-branches.schema.json). The [validator](../../validate.mjs) also checks the [reviewed scene fingerprint](../../engine/render-profile.js). A matching profile name or seed alone is insufficient. The branch contributes to the ordinary 5 MiB package limit and the reviewed recipe digest. The same placement, program and draw limits apply to standard geometry. The player budgets the simulation separately.

### Editing

You can edit the coordinate, title, description, credit, citation, creation notes, references, rights, edit policy, parent, spawn, named views and miniature subject to the usual validation and approval rules. Test new viewpoints against both renderers, especially near the cliffs and streambed.

If you change scene data, remove `renderBranches` first. The reviewed scene binds the engine, seed, exact Pipe hash, programs, placements, materials, lighting, physics, style and all other scene fields. Object keys are sorted for the fingerprint. Array order matters. Variants are unsupported with this profile. A new simulation or different scene needs a separately reviewed implementation and pairing. Ordinary recipes continue to work without a branch.

### Validation and compatibility

In a trusted kit checkout with Node 22 or later, run the ordinary validator for a world under `worlds/<x>/<y>`. The following commands also accept an independent directory containing just the world recipe files.

```sh
node tools/render-branches.mjs validate /path/to/world
node tools/render-branches.mjs export /path/to/world /path/to/new-legacy-world
```

Both commands run offline. They validate the complete input before removing any field. The export command writes a separately validated copy without `renderBranches` to a new or empty directory and preserves the exact Pipe bytes. Keep the original version intact and distribute its notices alongside both copies. Use this copy with readers whose schema predates render branches.

To check actual placements and draw groups, set `WNE_PLAYER_WORKER` to a local copy of the worker pinned in [kit.json](../../kit.json). The tool verifies its digest and reconstructs the world in an isolated process. Look for `geometryChecked: true` in the result. The kit does not run the optional GPU simulation.

If the full Ravine package is available locally, include it in the kit tests.

```sh
WNE_RAVINE_WORLD=/path/to/world node --test tools/render-branches.test.mjs
```

### Player behavior to verify

- Start with the standard scene. Keep it usable while the compute renderer prepares. Display the enhanced image only after a successful frame at the current camera.
- Keep the standard path when the implementation, hardware device or required limits are missing, or when the visitor selects Standard. Do not require GPU setup to build geometry.
- On an error, timeout or lost device, release the compute worker and restore the standard view at a valid position. Ignore late replies. Check navigation after switching underwater, over a shallow shelf and close to a wall.
- Record the initial load time, the time to a full frame, sustained performance and peak memory on target devices. Compare views on both paths. Standard uses simplified geometry and water effects.
