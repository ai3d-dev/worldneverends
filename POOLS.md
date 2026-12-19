# Swimming and sound

Try the [Sutro high dive](https://worldneverends.com/go/1,1?era=1896&view=HighDive). Use Space or the on-screen action to climb, then jump. Swim with the walking controls. Hold Q to dive, use Space to surface and follow the ladder indicator to climb out. Switch to flight or reset at any time.

## Add a pool

Merge these fields into a recipe. This example has one deck along the west edge. Model the visible deck and diving board to match the route. The player supplies a tiled basin and ladders. Check the result in the full player. The kit preview shows object bounds only.

```json
{
  "navigation": "walk",
  "spawn": [-5,0,0,-1.5708,0.4],
  "floors": [[-5,0,2,14,0]],
  "physics": {
    "pools": [{
      "bounds": [0,0,8,12,-0.25,-3],
      "exits": [[-4.5,2,0]],
      "boards": [[-4.5,0,0,-3,0,2,-2,0]]
    }],
    "wet": [[-4.6,2,1,3,0]],
    "sound": "hall",
    "footing": "tile"
  }
}
```

All distances are metres. Use separate, level rectangular pools. Each entry in `physics.pools` needs all three fields.

- `bounds` gives [centre X, centre Z, width, length, surface Y, bottom Y]. Use 2–500 m for each horizontal dimension and 0.8–40 m of water. Up to eight pools can share the scene. Their footprints must be separate.
- `exits` lists 1–12 clear landings [X, Z, deck Y] on a floor just outside the rim, within 1.5 m horizontally and 0–1.5 m above water. Keep the ladder approach clear. Author floors only where you can stand.
- `boards` lists up to 12 routes [deck X, deck Z, deck Y, platform X, platform Z, platform Y, tip X, tip Z]. Start on a clear landing. Climb at most 20 m. Keep each horizontal segment within 10 m and place the tip at least 0.25 m inside the water. Leave the jump arc free of obstacles. Use [] for a pool with no boards.

Optionally set `sound` to `hall`, `outdoors` or `quiet` and `footing` to `timber`, `tile`, `stone` or `metal`. Up to 32 `wet` patches mark damp floor areas [centre X, centre Z, width, length, floor Y]. Model the damp finish to match the patch. Each horizontal dimension is 0.1–100 m.

A variant replaces the complete physics field. Use `{"pools":[]}` to turn swimming off for a drained variant. Change the water geometry and floors to agree. Test every exit, including the return trip to the starting floor, in each variant.
