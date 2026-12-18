# Choosing a style

A style belongs to one recipe. To try a new look, add a single top-level `style` object to a local copy of `world.json`. Keep the materials, mesh programs, Pipe sources and walking route in place so you can compare the same scene. All examples below are fragments to merge into a complete recipe.

```json
{
  "style": {
    "preset": "retro-90s",
    "version": 1,
    "palette": "arcade"
  }
}
```

## Pick a preset and palette

Choose a preset for the overall look and a palette for the colours. The table gives starting combinations. You can pair any preset with any palette. Include both IDs explicitly, using the exact spelling shown. Set `version` inside `style` to the number `1`. The recipe's own `version` remains unchanged.

| Preset | Suggested palette | What to try |
| --- | --- | --- |
| `classic` | `original` | Inspect the colours you authored in the material table. |
| `retro-90s` | `arcade` | Frame a bold silhouette against bright cyan or yellow accents. |
| `cinematic` | `renaissance-gold` | Lead the eye from dark timber to warm brass and a bright focal point. |
| `storybook` | `watercolour` | Separate the foreground and distance with soft blues, greens and peach. |
| `minimal` | `monochrome` | Check whether the route still reads through changes in brightness alone. |

For example, keep the storybook preset and use the original material colours.

```json
{"style":{"preset":"storybook","version":1,"palette":"original"}}
```

The [catalogue](engine/styles.js) exports `presets` and `palettes` keyed by ID. Each preset provides a display label and suggested palette. Each palette provides a label and `colors` in dark-to-light order. The empty list for `original` preserves authored colours. Swatches guide colour selection. Lighting, surface relief and shadows also affect the pixels you see.

## Preview a style by URL

In the player, append `?style=retro-90s` to a world address. This selects the preset's suggested palette, even if the saved recipe uses another one. Add `&palette=original` to try another combination. These choices apply to the current visit only.

| Player URL | Preview |
| --- | --- |
| `/go/0,0?style=retro-90s` | Latest revision with Arcade colours |
| `/go/0,0?style=retro-90s&palette=original` | Same preset with authored colours |
| `/go/0,0?rev=<full-commit-id>&style=storybook` | A specific revision with the Storybook preset |

For a direct comparison, start with the exact version link and append `&style=` followed by a preset ID. Remove `style` and `palette` from the URL to return to the saved look. To keep a choice in a recipe, save both IDs in `world.json`.

## Frame a view

The optional `framing` pair holds the vertical field of view in degrees and a horizontal shift in normalized device coordinates. The allowed ranges are 30 to 100 and −0.5 to 0.5, inclusive. A smaller angle narrows the view. At spawn, zero shift centres the camera axis. A shift of 0.2 moves the image one tenth of its width to the right. A player can ease the shift away as you turn or walk. Yaw and pitch in `spawn` and `views` still use radians.

```json
{"style":{"preset":"cinematic","version":1,"palette":"renaissance-gold","framing":[48,0.2]}}
```

For a theatre with a raised stage and galleries, try the optional `playhouse` shading treatment. It is specific to the cinematic preset. Omit it for general scenes and remove it before switching to another preset.

```json
{"style":{"preset":"cinematic","version":1,"palette":"original","treatment":"playhouse","framing":[42,0]}}
```

These five keys are the complete version 1 vocabulary. Keep custom colour values in `materials`. The style object does not accept extra settings, code, shaders, texture files or URLs. Omit the whole object for an older recipe. Validation never adds defaults to saved data.

## Try every suggested pairing

Run this from the kit root to validate five versions of the Sun Dial example in memory. The example on disk stays unchanged.

```sh
node --input-type=module <<'JS'
import {local} from './recipe.mjs'
import {validate} from './validate.mjs'
import {presets} from './engine/styles.js'
const recipe = await local('1,-1',true)
for (const [preset,{palette}] of Object.entries(presets)) {
  const style = {preset,version:1,palette}
  await validate({...recipe,style})
  console.log(JSON.stringify({style}))
}
JS
```

## Review the result

1. Save your chosen fragment in the local manifest. Run `npm run validate -- 42,-17` with your own coordinate. The wireframe preview checks layout only.
2. In a compatible player, compare the same two named views before and after the change. Look at one distant silhouette and one close surface. Try a narrow display and check that the focal point remains visible.
3. Walk the route from spawn. Check steps, edges, exits and landmarks in shadow. Review the miniature at its intended size.
4. Record the coordinate, base revision, exact recipe digest, style version, preset, palette, optional treatment and framing, view names and route result. Follow the [review procedure](REVIEW.md) for the exact revision.
