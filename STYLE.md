# Choosing a style

## One world, two looks

We’re exploring **AI-generated, reusable stylesheets for procedurally reconstructed web worlds**. Imagine asking for weathered wood and lantern light once, then seeing that look on a theatre stage, a harbour pier and a forest footbridge.

[Compare Anime and Anime Vivid](https://worldneverends.com/guide?example=film#stylesheets) on the Sunken Globe. Both presets use the Original palette by default. Drag the divider across the red banners and the water to see how Anime Vivid deepens the colours. These matched stills come from the player. Choose **Walk in 3D** to explore either look.

The [style explorer](https://worldneverends.com/guide#stylesheets) offers seven built-in presets and five palettes. All 35 combinations keep the geometry and walking route intact within a world state. Switch among five views or choose Wireframe to inspect the mesh. Choose Restored to see how a [variant](#change-the-world-with-a-variant) changes the courtyard itself.

## Choose an Atlas style

Open the [Atlas in Anime Vivid](https://worldneverends.com/?style=anime-vivid) or choose **Try on Atlas** in the style explorer. The map, search thumbnails and published worlds you enter all use that look. You can share the link without changing anyone’s saved preference.

1. Select the palette icon in the Atlas header to open **Atlas style**.
2. Choose **Anime Vivid** for Style and **Original** for Palette. Original keeps each world’s material colours.
3. Choose **Apply to Atlas** to remember the pair in this browser. No sign-in is required.

To clear the preference, choose **As authored** and **Apply to Atlas**. Each world then uses its own look. Your preference leaves published recipes and private drafts unchanged. **Compare looks** inside a world affects only that visit.

## Save a style in a recipe

Each recipe can store a default look. Add a single top-level `style` object to a local copy of `world.json`. Keep the materials, mesh programs, Pipe sources and walking route in place so you can compare the same scene. All examples below are fragments to merge into a complete recipe.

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
| `anime` | `original` | Follow the bands of light and shade across the columns and timber. |
| `anime-vivid` | `original` | Compare the stronger colours in the banners and water with Anime. |

For example, keep the storybook preset and use the original material colours.

```json
{"style":{"preset":"storybook","version":1,"palette":"original"}}
```

The [catalogue](engine/styles.js) exports `presets` and `palettes` keyed by ID. Each preset provides a display label and suggested palette. Each palette provides a label and `colors` in dark-to-light order. The empty list for `original` preserves authored colours. Swatches guide colour selection. Lighting, surface relief and shadows also affect the pixels you see.

## Preview a style by URL

Append `?style=retro-90s` to an Atlas or world address to preview the preset with its suggested palette. Add `&palette=original` to try another combination. A valid style or palette in a published world link takes precedence over your browser preference. Use `?style=authored` to see the creator’s look for one visit.

| URL | Preview |
| --- | --- |
| [`/?style=retro-90s&palette=original`](https://worldneverends.com/?style=retro-90s&palette=original) | Atlas in Retro 90s with each world’s original colours |
| `/go/0,0?style=retro-90s` | Latest revision with Arcade colours |
| `/go/0,0?style=retro-90s&palette=original` | Same preset with authored colours |
| `/go/1,0?style=anime` | Sunken Globe in Anime with authored colours |
| `/go/1,0?style=anime-vivid` | Sunken Globe in Anime Vivid with the same palette |
| `/go/1,0?variant=restored&style=anime&palette=watercolour` | Restored Globe in Anime with the Watercolour palette |
| `/go/0,0?rev=<full-commit-id>&style=storybook` | A specific revision with the Storybook preset |

For a direct comparison, start with the exact version link and append `&style=` followed by a preset ID. Remove `style` and `palette` to return to your browser preference or, if none is set, the creator’s look. To keep a choice in a recipe, save both IDs in `world.json`.

## Frame a view

The optional `framing` pair holds the vertical field of view in degrees and a horizontal shift in normalized device coordinates. The allowed ranges are 30 to 100 and −0.5 to 0.5, inclusive. A smaller angle narrows the view. At spawn, zero shift centres the camera axis. A shift of 0.2 moves the image one tenth of its width to the right. A player can ease the shift away as you turn or walk. Yaw and pitch in `spawn` and `views` still use radians.

```json
{"style":{"preset":"cinematic","version":1,"palette":"renaissance-gold","framing":[48,0.2]}}
```

For a theatre with a raised stage and galleries, try the optional `playhouse` shading treatment. It is specific to the cinematic preset. Omit it for general scenes and remove it before switching to another preset.

```json
{"style":{"preset":"cinematic","version":1,"palette":"original","treatment":"playhouse","framing":[42,0]}}
```

For a fixed Cinematic shot, add `"focus":[4,0.35]` inside `style`. The pair sets the focus distance in metres (0.1–500) and the blur strength (0–1). The focus distance stays fixed as you walk. Leave it out for worlds designed around walking and remove it before changing to any other preset.

These six keys are the complete version 1 vocabulary for `style`. Keep base colours in `materials`. The style object does not accept extra settings, code, shaders, texture files or URLs. Omit the whole object for an older recipe. Validation never adds defaults to saved data.

## Combine a style with authored materials and lighting

Use `surfaces` for details tied to one material, such as a coat of varnish or a vein in stone. Use `lighting` for the sky and directional light, and `fixtures` for lights aimed at a particular part of the scene. These are separate top-level fields. [Follow the worked example](MATERIALS.md#light-the-gates-at-dusk) or [open the materials demo](https://worldneverends.com/guide#materials).

Start with Classic or Cinematic and the Original palette to see the full finish. Other palettes can also recolour a procedural layer and local lights. Stylised presets simplify the shading and approximate rectangular lights with broad spotlights. Check whether the shape still reads when the fine surface detail disappears.

## Try every suggested pairing

Run this from the kit root to validate seven versions of the Sun Dial example in memory. The example on disk stays unchanged.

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

## Change the world with a variant

Use a variant when the scene itself changes. In a flooded theatre, a `restored` variant can replace the water mesh with paving, repair torn banners and open a walkable floor. A visitor can then choose the retro preset independently.

| Query | Result for a world with a restored variant |
| --- | --- |
| `?variant=restored&style=authored` | Restored geometry with its saved appearance |
| `?style=retro-90s` | Default geometry with the arcade look |
| `?variant=restored&style=retro-90s` | Restored geometry with the arcade look |

For an exact revision use `?rev=<full-commit-id>&variant=restored&style=retro-90s`. Removing the variant or supplying an unknown ID selects the default world.

Add an optional `variants` map to `world.json` with up to three IDs. Use the material naming rules. Each entry needs a plain-text `label` of 1 to 60 characters. For a simple example, add `"variants":{"restored":{"label":"Restored","materials":{"stone":"#dab984"}}}` to the Sun Dial example to recolour its stone.

* `programs`, `slots`, `materials` and `surfaces` replace individual entries by existing key. Supply the entire entry. Replacing a stone finish drops any `physical` or `layer` settings you leave out of the new entry. Other finishes stay intact.
* `floors`, `walls`, `style`, `lighting` and `fixtures` each replace the whole field. Supply all walkable areas, barriers and fixtures you want to keep in the fields you replace. For a daylight version, use `"lighting":{"preset":"day"}` and `"fixtures":[]` to remove the aimed lights. The original point lights and base environment still apply.
* Omitted fields inherit the base. No other overrides or nested variants are allowed. All versions share the same title, coordinate, authorship, Pipe sources, hashes and review.

The [selector](engine/variants.js) exports `variation(recipe,id)`. It returns a selected recipe without the variants map or display label, or the original recipe for an absent or unknown ID. The complete package must fit 5 MiB. The default world and every expanded version must each meet all recipe limits, including 128 KiB of mesh code. Validate the complete manifest. During review, `node reinflate.mjs <commit> <x,y>` rebuilds all variants and reports their geometry under `variants`.

## Review the result

1. Save your chosen fragment in the local manifest. Run `npm run validate -- 42,-17` with your own coordinate. The wireframe preview checks layout only.
2. In a compatible player, compare the same two named views before and after the change. Look at one distant silhouette and one close surface. Try a narrow display and check that the focal point remains visible.
3. Walk the route from spawn. Check steps, edges, exits and landmarks in shadow. Review the miniature at its intended size.
4. Record the coordinate, base revision, exact recipe digest, style version, preset, palette, optional treatment, framing and focus, view names and route result. Follow the [review procedure](REVIEW.md) for the exact revision.
