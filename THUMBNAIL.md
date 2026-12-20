# Atlas miniatures

The Atlas displays a transparent square WebP for each published world revision. The [shared export settings](atlas-thumb.json) use the world’s orthographic `mini` camera by default. For a published world, a maintainer can also [review a perspective portrait](#review-a-perspective-portrait) from the player.

Compare the [Atlas as authored](https://worldneverends.com/?style=authored) with [Anime Vivid](https://worldneverends.com/?style=anime-vivid). For a visitor’s [Atlas style](STYLE.md#choose-an-atlas-style), render the same scene with the selected preset and palette. Keep the approved framing, seed and capture time fixed. Check the map and search thumbnails, then enter the world to confirm the same look carries through. The approved miniature and recipe stay unchanged.

## The Sunken Globe at Atlas scale

<table>
<tr><th>Earlier water</th><th>Reflected stage and lamps</th></tr>
<tr>
<td><img width="260" alt="Straight streaks crossing turquoise water" src="https://raw.githubusercontent.com/ai3d-dev/worldneverends/a55d782690e3395af6f334881fc5617c3021347a/miniatures/4b0da54aecded36057675d6adff70f7d65532a079c05f24c5c9724d20925980c.webp"></td>
<td><img width="260" alt="Dark pilings, teal ripples and a broken lantern reflection beside the bridge" src="https://raw.githubusercontent.com/ai3d-dev/worldneverends/c323a6151586a91ce17528c518afd93711e44e70/miniatures/caf4676d7df0e8867d88abbde277966f958d60055ea3eef4a61c3d4dc88ec7df.webp"></td>
</tr>
</table>

Both views use the [same world revision](https://github.com/ai3d-dev/worldneverends/tree/f78b9f1e338573fe128dce6a1d1a4e18d7c7e5ab/worlds/1/0). The roof stays readable because pale bundles and darker areas of damp thatch span several pixels. The water reflects the real stage, with a short trail of warm light beside the bridge. Compare the [full-size result](https://raw.githubusercontent.com/ai3d-dev/worldneverends/c323a6151586a91ce17528c518afd93711e44e70/miniatures/caf4676d7df0e8867d88abbde277966f958d60055ea3eef4a61c3d4dc88ec7df.webp) with the small one before adjusting fine detail.

## Frame the world

The `camera` value in the export settings names the world’s `mini` field. Here are the relevant fields from [The Sunken Globe at 1,0](worlds/1/0/world.json).

```json
{
  "mini": [0, 4.25, 8.5, 41, -0.32, 0.76],
  "seed": 1601,
  "style": {"version":1,"preset":"cinematic","palette":"renaissance-gold","treatment":"playhouse","framing":[43,0.102]},
  "environment": {"sun":"#ffdcab","sky":"#fff0dd","haze":0.006,"ambient":1.29,"exposure":1.18}
}
```

Read `mini` as `[targetX, targetY, targetZ, viewWidth, azimuth, elevation]`. The first three numbers centre the image on a point in Y-up metres. The fourth spans the full square in metres. Increase it to leave more space around the silhouette. With orthographic projection, parallel edges stay parallel and moving the camera farther away keeps the same scale.

Measure both angles in radians. Azimuth starts on +Z and increases toward +X. Elevation rises from the horizon. The Globe’s camera looks down about 44° from slightly left of the bridge. Its 41 m square includes the gallery roofs, water and approach. The perspective `style.framing` controls apply during a visit. Use `mini` for the default Atlas composition.

Run `npm run preview -- 1,0` and choose **Miniature** to explore the angle. The wireframe draws a scaled unit box for each placement. Programmed meshes can extend far beyond those boxes. On a wide display, imagine a centred square as tall as the viewport. Check the actual silhouette in the final render.

## Render one square

1. Rebuild the default scene from the selected revision, including its Pipe sources, mesh programs, placements, material slots, surfaces and lights. Use the saved style and palette. Keep its seed and capture at time **0 seconds** so moving parts start at a consistent pose.
2. Light the roofs and upper walls with directional sunlight. Let the shadow under each balcony separate it from the floor below. Leave open space transparent so the atlas background shows around the model.
3. Give large surfaces variation that survives reduction. Try a darker band of weathering along the eaves, warmer ridges and deep joints between roof sections. Fine grain adds detail at full size. Broad changes in colour and brightness keep the roof legible on the map.
4. For wet reflections in a cinematic scene, group the principal water surface in a separate, flat horizontal mesh with its own water material. Keep piers and dry decking in other meshes. In the Globe, `slots.tide` is `["water"]` and `surfaces.water.kind` is `"water"`. The thumbnail uses one mirrored view for the largest suitable water batch. Mixed materials and water at multiple levels in one batch keep the ordinary finish. Place the most important lights first. Up to eight can break into short reflections along the viewing direction. Check the shade near the piers and the gaps between highlights. A continuous bright stripe competes with the bridge.
5. Export **1024 × 1024** pixels with alpha as `image/webp` at quality **0.97**. Keep the title, coordinates and controls outside the image.

## Review a perspective portrait

A view from inside a world can make its defining feature easier to recognise. For example, the [south gallery at Sutro Baths](https://worldneverends.com/go/1,1?view=Gallery) looks across the pools from under the glass roof.

1. Rebuild the current visible revision. Capture several viewpoints in the player at **0 seconds**, keeping the saved seed, style, palette and lighting. Leave the recipe and its `mini` camera unchanged.
2. Render a square perspective image. To fit the horizontal span of the chosen view across the circle, set the square camera’s vertical field of view to `2 * atan(tan(fov / 2) * aspect / (2 * radius))`. Use the original vertical `fov` in radians, the source width divided by height for `aspect`, and `0.455` for `radius`. Clip to a centred circle with that radius times the image width. Keep the outside transparent and export the same **1024 × 1024** WebP at quality **0.97**.
3. Give an independent agent the current thumbnail and the candidates in shuffled order with neutral labels. Ask which view best identifies the world at [Atlas sizes](#check-the-result) and why. Check foreground obstructions, depth, light and the circular crop. Keep the current image if it reads best.
4. For a chosen portrait, record the exact view or camera pose, field of view, aspect and mask radius against the final WebP’s SHA-256. Use that framing for style previews only while the image digest matches. A maintainer reviews the full image and approves the [refresh](REVIEW.md#refresh-one-published-miniature) separately. Agent selection never publishes a thumbnail.

## Check the result

Inspect the full square against light and dark backgrounds. Check for cut-off roof tips, opaque corners, halos and reflections outside the water. Then reduce the same image to the suggested widths below. These are viewing checks. Only the full-size WebP is published.

| Approximate width | What should still be visible |
| --- | --- |
| 260 px | The roof sections, the opening into the yard and the reflection beneath the stage |
| 156 px | A clear route from the bridge to the stage and separation between sunlit and shaded tiers |
| 54 px | A distinctive outline and one clear focal point, even without the title |

At 54 px the Globe’s 41 m frame gives just 1.3 pixels per metre across the image plane. Keep the defining shape near the centre, where the atlas edge fade has little effect.

## Verify and refresh

Use `npm run validate -- 1,0` for a local check. To reconstruct an accepted revision, follow the [recovery instructions](README.md#recover-a-published-revision) and run `node reinflate.mjs "$REV" 1,0` with that world’s full merge ID. The command reports geometry. A compatible renderer produces the WebP.

Record the revision, canonical recipe digest, export settings version, renderer version and SHA-256 of the final WebP so a reviewer can reproduce the view and identify the approved bytes. Encoders can produce different bytes from the same view.

If the source is unchanged, a maintainer can [refresh one published miniature](REVIEW.md#refresh-one-published-miniature) using the reviewed recipe digest and the previous and new image digests. Changing `mini`, the style or any other world field goes through [content review](REVIEW.md#review-a-content-only-pull-request).
