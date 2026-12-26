# Malachite viewer fidelity

**Historical comparison.** These measurements cover the original four exhibits. [The updated R4](R4.md#updated-atlas-exhibit) preserves the full closed mesh and adds texture maps. R1 through R3 retain the earlier conversion.

The Atlas export kept the lighter’s overall shape. Fine relief, texture and the fitted response of the metal to light lost detail in the conversion. Across all four published revisions, the live player rebuilt the reviewed JSON with the pinned geometry worker. The largest losses were already present in what the export wrote to JSON.

## Walkable lighter

All counts are for the closed lighter at Blender frame 127. They exclude the flame, plinth, comparison panels and room.

| Feature | Blender source | Atlas mesh |
| --- | ---: | ---: |
| Lighter vertices | 248,364 | 8,542 |
| Lighter triangles | 491,990 | 14,754 |
| Dome triangles | 108,430 | 970 |
| Woven band and knot triangles | 200,976 | 2,944 |

The projected silhouettes overlap by **99.62% from the front** and **98.58% from the side**, measured as intersection over union at matched scale. The converted model simplifies the stamped lettering and cord relief. The lever stays in the closed pose.

Atlas samples base color onto vertices. The lighter retains version-specific color, with a mean difference of 13.34 sRGB levels per channel between corresponding dome vertices in R3 and R4. The Atlas material uses fixed base roughness and metalness and procedural speckle. The spatial variation in R4’s fitted roughness, metalness and normal slopes is absent. The full-resolution Cycles render in each report preserves that revision’s Blender shading under its selected lighting.

## Photograph and Cycles comparison

The first published wall panels reduced a 642 × 463 crop of each source to 72 × 52 color samples and a palette of 64 colors. R4’s source pair was already the closest. The original panels reduced its image difference by another quarter, before room illumination and shadows washed across the panels.

| Revision | Source crop photo-to-render difference | First Atlas panel difference |
| --- | ---: | ---: |
| [R1](R1.md) | 45.77 | 42.74 |
| [R2](R2.md) | 30.15 | 26.27 |
| [R3](R3.md) | 29.02 | 25.31 |
| [R4](R4.md) | 18.22 | 13.55 |

These are mean absolute sRGB differences per channel on a 0–255 scale, measured on aligned crops. This measures the detail in the panels. The fixed metal windows in [the R4 study](R4.md) measure the material fit separately.

The revised wall panels use 136 × 98 samples for R1 and 128 × 93 for R2–R4, with interpolated colors and a finish that gives the displayed colors a consistent exposure in the room. The report images provide the original photo and Cycles pixels for inspecting individual scratches and patina.

Original photographs and model © 2026 Steve Talkowski / Sketchbot Studios. [Pinned source study](https://github.com/stevetalkowski/malachite-lighter/tree/2255a32471b71e4c378f4f359be2d65baa0ae542) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
