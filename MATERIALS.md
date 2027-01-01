# Materials and lighting

[Open the materials demo](https://worldneverends.com/guide#materials) · [Read the Meridian Room recipe](https://worldneverends.com/orrery.json) · [Check the schema](schema.json)

A material supplies the base colour. A surface describes how it catches light. You can mix a second finish into the surface with a procedural pattern, add a reflective coat or make light pass through glass. The sky and local lights are part of the same recipe. All of these controls are optional in version 1.

## Light the gates at dusk

Start with a local copy of [Sun Dial](examples/worlds/1/-1/world.json). Replace or add the top-level fields below. Keep the rest of the manifest and the original `forms.pipe`. The brass bars in this example have zero emission, so you can judge the reflected light.

```json
{
  "style": {"version": 1, "preset": "cinematic", "palette": "original"},
  "materials": {"clay": "#874635", "stone": "#dac9ae", "gold": "#c99240"},
  "surfaces": {
    "clay": {
      "kind": "masonry", "scale": 1.5, "roughness": 0.85, "metalness": 0, "bump": 0.3
    },
    "stone": {
      "kind": "stone", "scale": 1, "roughness": 0.58, "metalness": 0, "bump": 0.16,
      "layer": {
        "mask": "veins", "color": "#635047", "scale": 0.8,
        "coverage": 0.18, "softness": 0.06,
        "roughness": 0.28, "metalness": 0, "relief": -0.08
      }
    },
    "gold": {
      "kind": "brass", "scale": 0.5, "roughness": 0.32, "metalness": 0.9, "bump": 0.05,
      "physical": {"clearcoat": 0.6, "clearcoatRoughness": 0.14}
    }
  },
  "lighting": {"preset": "dusk", "ev": 0.3, "fill": 70, "bloom": 45},
  "fixtures": [
    {
      "type": "area", "position": [-3, 4.8, 4], "target": [0, 2, 1],
      "color": "#ffe4b8", "intensity": 6, "width": 3, "height": 1.2
    },
    {
      "type": "spot", "position": [1, 3.4, 2], "target": [0, 0, -2],
      "color": "#ffb660", "intensity": 70, "distance": 10, "angle": 21, "penumbra": 0.6
    }
  ],
  "variants": {
    "morning": {
      "label": "Morning",
      "lighting": {"preset": "day"},
      "fixtures": [],
      "surfaces": {
        "stone": {"kind": "stone", "scale": 1, "roughness": 0.7, "metalness": 0, "bump": 0.16}
      }
    }
  }
}
```

Run `npm run validate` from the kit root to check the local Sun Dial example. The kit preview shows layout only. In a compatible player, compare the `approach` and `reverse` views. Look for the wide reflection on the brass, the darker veins on the posts and the pool of light on the path. To isolate the effect of the area light, halve its width and watch how the reflection narrows.

Select the `morning` [variant](STYLE.md#change-the-world-with-a-variant) to remove the two fixtures and the veins. It replaces the entire `lighting` object and the complete `stone` surface. The clay, coated brass and the original point light in `lights` carry over.

## Set the base finish

Each key in `surfaces` names an existing entry in `materials`. Supply all five base fields. Colours throughout the recipe use `#RRGGBB`.

| Field | Allowed values | What to adjust |
| --- | --- | --- |
| `kind` | `plain`, `timber`, `bronze`, `limewash`, `masonry`, `shingles`, `fabric`, `glass`, `stone`, `brass`, `water` | Start with `plain` to build a finish from a solid colour. |
| `scale` | 0.005–5000 | Size of the projected pattern in metres. |
| `roughness` | 0–1 | Raise it for a broader, softer reflection. |
| `metalness` | 0–1 | Try 0 for stone or paint and 1 for bare metal. |
| `bump` | 0–1 | Strength of the base texture’s apparent relief. |

A `plain` base has no bump map. Set its `bump` to zero or choose a mapped finish such as `stone` if the surface needs relief. The layer’s `relief` works independently. The local validator flags unused plain base bump settings without rejecting the recipe.

Set `uv` to `true` to use texture coordinates supplied by the mesh, or `false` to project the pattern in metres. The `water` surface has its own reflection treatment and accepts neither `physical` nor `layer`.

## Pack UV texture maps

Use `textureSets` to keep an authored finish on a [packed mesh](MESH.md#pack-an-authored-mesh), a mesh program or a Pipe shape. Every mapped shape needs triangles and a UV pair for each vertex. Split vertices where UVs differ across a seam. UVs increase to the right and upwards. The player clamps coordinates at the image edges.

Export one or more sets as raw pixel arrays in a JSON file. Each set needs a width, a height and at least one map. This tiny `maps.json` example places a dull patch at the top left of a brass surface.

```json
{
  "brassWear": {
    "width": 2, "height": 2, "origin": "top-left",
    "baseColor": [99,68,39, 213,169,84, 221,179,90, 205,161,80],
    "roughness": [203,72,65,84],
    "metalness": [66,233,241,225],
    "normal": [121,132,255, 128,128,255, 128,128,255, 128,128,255]
  }
}
```

Each sample is an integer from 0 to 255. Use interleaved RGB or RGBA for colour and normals. The converter ignores alpha. For roughness and metalness, use one byte per pixel. Supply rows left to right, starting at the bottom by default. Set `origin` to `top-left` for a top-down export. Convert DirectX normals to OpenGL by inverting the green channel before packing.

```sh
node cli.mjs pack-textures maps.json > texture-fragment.json
```

Merge the resulting `textureSets` field into `world.json`. Assign the set by name through a material’s surface. For example, add these entries to the existing `materials` and `surfaces` dictionaries and use `castBrass` on the mesh or one of its slots.

```json
{
  "materials": {"castBrass": "#ffffff"},
  "surfaces": {
    "castBrass": {
      "kind": "plain", "scale": 1, "roughness": 1, "metalness": 1, "bump": 0,
      "textureSet": "brassWear"
    }
  }
}
```

Use `kind: "plain"`, zero bump and no layer. Omit `uv` or set it to `true`. The required `scale` field has no effect on these UVs. You can still use `physical` for clearcoat and other properties. Colour multiplies the material tint and any vertex colour, so use white to preserve the baked colour. Roughness and metalness multiply their corresponding surface values. Set these to 1 to preserve the maps and use the desired constant for any missing map. A variant can replace an existing surface to point at another set declared in the base recipe.

Run `npm run validate -- 42,-17` with your coordinate. The validator checks compressed data, surface references and packed UV declarations. Publication reconstructs each version and verifies that every mapped placement has UVs and triangles. Review the finish in the full player with the original palette. Orbit around a seam and change the lighting to check that scratches stay in place and highlights move across them.

### Texture encoding and limits

Each named descriptor has `encoding` set to `gzip-u8-v1`, integer `width` and `height`, a nonzero `channels` bit mask and `data` containing standard base64 of the gzip payload. For a custom exporter, add the selected bit values and concatenate the corresponding byte planes in table order. Each plane has width × height bytes and starts at the bottom left. Store all red samples before all green samples, then all blue samples.

| Bit value | Input map | Planes |
| ---: | --- | --- |
| 1 | `baseColor` | sRGB red, green, blue |
| 2 | `roughness` | Linear roughness |
| 4 | `metalness` | Linear metalness |
| 8 | `normal` | Tangent-space X, Y, Z, positive green up, with −1 to +1 encoded as 0 to 255 |

A set can be up to 2048 pixels on either axis. The combined limits are 16 sets, 4,194,304 pixels, 24 MiB of decoded planes and 4 MiB of base64 text. Geometry, textures and all other recipe data together must fit in 5 MiB. Only include texture data you have permission to publish. Check even unused sets, as their pixels are part of the public recipe.

## Mix two finishes

Add one `layer` to a surface. The example above mixes smooth dark veins into rough pale stone. Each layer needs all eight fields.

* Choose a `mask` of `noise` for patches, `veins` for thin seams, `strata` for bands or `speckle` for grains. The pattern uses the recipe’s shared `seed`.
* Set `scale` from 0.005 to 5000. The player projects the layer along three axes in metres. With authored UVs enabled, the layer uses UV units instead.
* Raise `coverage` from 0 to 1 to reveal more of the second finish. Set `softness` from 0.001 to 1 to blend across the edges.
* Set the second finish’s `color`, `roughness` and `metalness` using the base ranges. Use `relief` from −1 to 1 for recessed or raised detail. This changes the shading only. Silhouettes and collision stay the same.

## Control reflections, fabric and glass

Add `physical` with at least one of the fields below. The defaults apply when the player draws the scene. The validator leaves omitted values out of the saved recipe.

| Field | Range | Default | Effect |
| --- | --- | --- | --- |
| `clearcoat` | 0–1 | 0 | Strength of a clear outer finish. |
| `clearcoatRoughness` | 0–1 | 0 | Blur of the outer reflection. |
| `ior` | 1–2.5 | 1.5 | Index of refraction for nonmetals. |
| `specularIntensity`, `specularColor` | 0–1, colour | 1, white | Strength and tint of highlights on nonmetals. |
| `sheen`, `sheenColor` | 0–1, colour | 0, white | Soft light along the edges of cloth. |
| `sheenRoughness` | 0–1 | 1 | Spread of that sheen. |
| `transmission` | 0–1 | 0 | Amount of light passing through the surface. |
| `thickness` | 0–10 | 0 | Optical thickness in local mesh units. |
| `attenuationColor`, `attenuationDistance` | colour, 0.01–100 m | white, no attenuation | Colour of white light after travelling the specified distance through the material. |

For blue glass, use a light base colour, opacity 1, metalness 0 and low roughness. Try `"physical":{"transmission":0.95,"ior":1.5,"thickness":0.1,"attenuationColor":"#75c5ec","attenuationDistance":0.3}`. Positive thickness and a finite attenuation distance let thicker regions absorb more colour. A recipe can use up to eight surfaces with positive transmission, including in each expanded variant.

## Set the sky and directional light

An optional `environment` takes all five base values. Set `sun` and `sky` to colours, `haze` to 0–0.2, `ambient` to 0–10 and `exposure` to 0.1–4.

Use `lighting` to save a preset and selected adjustments. Start with `{"preset":"world"}` for the style’s own lighting or choose `day`, `golden`, `dusk`, `night` or `cloud`. Only `preset` is required. The other values default to the chosen setup. All numeric controls except `ev` take integers.

| Controls | Values |
| --- | --- |
| `azimuth`, `elevation` | 0–360° clockwise from −Z toward +X, 1–89° above the horizon |
| `ev` | −3 to 3 in steps of 0.1. Each extra stop doubles exposure. |
| `key`, `fill` | 0–220% of the style’s main light and fill |
| `tint`, `zenith`, `horizon` | Colours for the directional light, overhead sky and horizon |
| `clouds`, `stars`, `haze` | 0–100%. Here `haze` is a percentage, distinct from the base fog density in `environment`. |
| `shadow`, `softness` | 0–100% strength, 0–250% softness with filtered shadows |
| `bloom`, `contact`, `rays` | 0–250% bloom, 0–180% contact darkening, 0–100% light shafts |

Press **L** in the player to try a different setup. **Reset** returns to the authored lighting. Visitor adjustments leave the recipe unchanged. To keep a look, choose **Copy lighting JSON** and paste the result as the value of `lighting` in the manifest. For fixed Cinematic shots you can also [set the focus distance](STYLE.md#frame-a-view) in `style`.

In general Cinematic worlds on supported hardware, `fog` sets volumetric density from 0 to 100, with 0 off. `fogAltitude` sets the base elevation from −1000 to 1000 metres in world coordinates, and `fogHeight` sets the vertical falloff from 1 to 120 metres. Set `rays` to control directional scattering through the fog. The existing `haze` controls the sky and remains available on devices without volumetric fog. These controls can also be saved inside variant lighting.

## Aim local lights

Keep the required `lights` array for up to 30 point lights. Use `[x,y,z,color,intensity,distance]` for each. The player draws a subset near the camera. Use the separate `fixtures` array for up to four aimed lights in total. Each needs a `type`, a `color`, an `intensity` from 0 to 10000 and two XYZ positions in Y-up metres. Aim from `position` toward `target`. Keep them at least 1 mm apart.

* A `spot` also needs `angle` from 1 to 89 degrees, measured from the centre to the edge of the cone, `penumbra` from 0 for a hard edge to 1 for a full fade, and `distance` from 0 to 500 metres. Zero removes the distance cutoff. Intensity is in candela.
* An `area` also needs `width` and `height` from 0.01 to 100 metres. It emits from one side. Intensity is in candela per square metre. Enlarge the rectangle to broaden highlights.

The main directional light casts shadows. The fixtures add light without casting additional shadows or drawing a lamp model. Use [Classic or Cinematic](STYLE.md#combine-a-style-with-authored-materials-and-lighting) to review physical materials and rectangular reflections. Stylised presets simplify surfaces and use a broad spotlight for area lights. Check the finished scene from both sides of a light before relying on it to mark a route.

## Switch between day and night

Add the following fields to a daylight recipe. The full player shows a **Day / Night** button. Press **N** or use the button to visit the night [variant](STYLE.md#change-the-world-with-a-variant) and start the fireworks. Switch back to return to the original lighting. To open directly at night, append `?variant=night` to the world address.

```json
{
  "variants": {
    "night": { "label": "Night", "lighting": { "preset": "night" } }
  },
  "behaviors": [
    { "type": "variantToggle", "variants": [null, "night"], "key": "N", "button": "Day / Night" },
    { "type": "fireworks", "when": "night", "origin": [0, 30, -25], "interval": 1.2, "seed": 117 }
  ]
}
```

Use either behavior on its own or one of each. Keep `behaviors` at the top level of the recipe. Use `[]` to clear it. The player provides both actions. Scripts, external resources and extra fields are forbidden.

- `variantToggle` switches between two different variant IDs. The first can be `null` for the base world. From a third state the first press selects the first entry. The optional `button` is plain text up to 24 characters and defaults to **Switch variant**. The only supported `key` is **N**, also the default.
- `fireworks` runs only in the named `when` variant. Set `origin` to the centre of the bursts in Y-up metres, with each coordinate between −10000 and 10000. Leave about 30 metres below for launches. Set `interval` to the average seconds per shell from 1 to 30. Use an integer `seed` from 0 to 4294967295 to repeat the pattern. Check the sightline and clearance in the full player.

## Add object interactions

Turn [Sun Dial](examples/worlds/1/-1/world.json) into a puzzle by adding this top-level field to its manifest. In the full player, click or tap the left post of the middle arch, then the right post. The first post hides its beam. The second restores it. Walk under the far arch to finish. Choose **Return to start** to play again.

```json
{
  "interactions": [
    {
      "object": 15, "trigger": "enter", "radius": 3, "once": true,
      "actions": [{"type":"message","text":"One post on the left hides a beam. Find it."}]
    },
    {
      "object": 7, "trigger": "use", "label": "Hide the beam", "once": true,
      "actions": [
        {"type":"hide","object":9},
        {"type":"score","points":1},
        {"type":"message","text":"Touch the opposite post to restore the beam."}
      ]
    },
    {
      "object": 8, "trigger": "use", "label": "Restore the beam", "once": true, "minScore": 1,
      "actions": [
        {"type":"show","object":9},
        {"type":"score","points":1},
        {"type":"message","text":"Walk under the last arch."}
      ]
    },
    {
      "object": 3, "trigger": "enter", "radius": 2.7, "once": true, "minScore": 2,
      "actions": [{"type":"message","text":"You restored all five arches!"}]
    }
  ]
}
```

Each `object` is a zero-based index in `objects`. In this example, posts 7 and 8 control beam 9, even though the other arches use the same shapes. When you reorder placements, update the indices in both the rules and their actions. All variants share the same rules.

- Add up to 64 rules, each with a unique pair of `object` and `trigger` and 1–8 actions in order. An empty list clears the rules.
- Use `use` for a click, tap or **Enter** while aiming. Add a `radius` to limit reach. Use `enter` and `leave` with a required `radius` for crossing a boundary. Distances run from 0.25 to 50 metres, measured from the visitor’s eye to the object’s centre. Starting inside counts as entering.
- Optionally give the rule a plain-text `label` of 1–32 characters. Set `once` to `true` for a single successful activation, or require a `minScore` from 0 to 999999.

Placement actions affect the triggering object unless you specify another `object` in the action. Use `hide`, `show` or `toggle` for visibility and `reset` to restore the authored pose and visibility. Use `{"type":"move","by":[0,2,0]}` to raise a placement two metres or `{"type":"rotate","degrees":90}` to turn it about Y. Both set offsets from the original pose. Each axis can move up to 100 metres in either direction and the turn can range from −360° to 360°. Floors and walls stay fixed.

A `message` displays 1–160 characters of plain text. A `score` action adds an integer from −1000 to 1000 to the visit’s score, which starts at zero and stays between 0 and 999999. These actions take no object target. Each rule accepts only the built-in actions above. For grouped objects, conditions, timers or travel to a named view, see [World scripts](SCRIPTS.md). Test in the full player after [saving a private draft](README.md#save-a-local-original-as-a-private-draft). The local wireframe preview omits gameplay.
