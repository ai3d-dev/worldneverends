# Writing mesh programs

The [Spiffy recipe format](README.md#how-a-recipe-builds-a-world) can store mesh programs that WNE Engine runs during reconstruction. Each source string creates **one indexed mesh**. Set `recipe.programs.ribbon` to a source string, then instantiate it with `["ribbon","silk",0,2,0,1,1,1]` in `objects`. Create the material in the recipe. Use separate instances of the same mesh for repeated parts. The app stores the program in the recipe digest and rebuilds the mesh on the visitor’s computer. The interpreter does not evaluate JavaScript.

## A woven arc

This complete source generates a double-curved surface whose outer edge ripples. A second pass perturbs its positions using seeded noise. The same algorithm can produce an awning, a sail, or a sculptural canopy by changing the parameters. Winding faces upward exposes its top side. To render both sides select a two-sided material where supported.

```mesh
let across=48;
let deep=12;
fn arch(u,v) {
  let wave=sin(10*pi*u)*v*v;
  return 1.6*sin(pi*u)-0.35*sin(pi*v)+0.22*wave;
}
for j in 0..deep+1 {
  let v=j/deep;
  for i in 0..across+1 {
    let u=i/across;
    let k=vertex(6*u-3,arch(u,v),3*v-1.5);
    uv(u,v);
    color(0.55+0.4*u,0.23+0.4*v,0.15);
    attr(weave,u,v);
    if(i>0 && j>0) {
      let a=k-across-2;
      quad(a,a+across+1,k,a+1);
    }
    if(i>0 && j==deep) { edge(k-1,k); }
  }
}
for i in 0..count() {
  let d=noise(vx(i)*3,0,vz(i)*3)-0.5;
  setpos(i,vx(i),vy(i)+0.04*d,vz(i));
}
```

The result has 637 vertices, 1,152 triangles and 48 explicit edges. No tessellation routine is built into the language. The author decides which vertices connect, the winding and seams. General attributes and explicit edges are data for tools and renderers. They do not automatically produce a shader or line overlay.

## Reading WNE Forms

This example transforms the positions and copies the topology of a named WNE Forms part `box`. The buffers are already in Y-up metres. Avoid applying a second coordinate conversion.

```mesh
for i in 0..nv(box) {
  let a=py(box,i)*1.2;
  let x=px(box,i);
  let z=pz(box,i);
  vertex(x*cos(a)-z*sin(a),py(box,i),x*sin(a)+z*cos(a));
}
for f in 0..ni(box)/3 {
  let i=f*3;
  tri(idx(box,i),idx(box,i+1),idx(box,i+2));
}
```

Use `nv(part)` for vertex count, `ni(part)` for index count, `idx(part,i)` for one index and `px/py/pz(part,i)` or `nx/ny/nz(part,i)` for vertex coordinates and normals. The part name is a bare identifier. Inputs are read-only. A program cannot request files, URLs or arbitrary objects.

## Language reference

- Program text is ASCII, with `//` or `#` line comments. Names use letters, digits and underscores, up to 64 characters, and cannot start with a digit. Numbers support decimals and exponents. Use semicolons after calls, assignments, declarations and returns.
- `let x=2;` declares a mutable scalar. `x=x+1;` assigns it. `array a[32]; a[0]=x;` declares zero-filled scratch memory. Array indices must be in range and integral. Names have lexical block scope. Each execution of an array declaration consumes its full allocation from the program budget.
- `for i in 0..n { ... }` evaluates integer endpoints once, walks upward and excludes the end. The counter is read-only. `if(x<0){ ... }else{ ... }` branches on nonzero values. There is no unbounded loop construct.
- `fn sq(x){ return x*x; }` declares a top-level function. Declare functions and variables before use. Functions can update earlier globals. Falling through returns zero. Recursive calls and forward calls are unavailable. Functions support up to 16 numeric arguments.
- Operators from high to low precedence are unary `- + !`, then `* / %`, then `+ -`, comparisons `< > <= >=`, equality `== !=`, short-circuit `&&`, and short-circuit `||`. Comparisons and logical results are numeric 0 or 1. Use `pow(x,y)` for powers.
- Math uses radians and doubles. Constants are `pi` and the unsigned low 32 bits of `seed`. Unary functions include `sin cos tan asin acos atan sqrt cbrt abs floor ceil round sign exp log fract`. Other functions include `atan2(y,x)`, `min(a,b)`, `max(a,b)`, `hypot(x,y,z)`, `lerp(a,b,t)`, `clamp(x,lo,hi)`, `rand()` for a seeded sequence and `noise(x,y,z)` for seeded smooth value noise in [0,1).
- `vertex(x,y,z)` emits a point and returns its zero-based index. `count()`, `vx(i)`, `vy(i)`, `vz(i)`, `setpos(i,x,y,z)` access previously emitted vertices. `edge(i,j)`, `tri(i,j,k)`, and `quad(a,b,c,d)` add topology. A quad splits along a–c. Indices can reference later vertices but must resolve by the end.
- Use `material(slot);` to select an integer slot 0 through 15 for subsequent triangles and quads. The default slot is 0. For example, with `recipe.slots.ribbon=["silk","brass"]`, use `material(1); tri(0,1,2); material(0);` to make one brass triangle and switch back to silk. Slot selection persists across function calls.
- After each vertex, optionally call `normal(x,y,z)`, `uv(u,v)`, `color(r,g,b)` in linear [0,1], or `attr(name,x,...)` for one to four scalar components. Each channel you use must be set once for every vertex, in order. Normals are normalized. Omit them to generate area-weighted smooth normals. Duplicate vertices for sharp seams.

## Integration and limits

Use `checkMesh(source)` for static syntax, scope and call checks. It returns `{inputs}` containing referenced part names. Use `buildMesh(source,{seed,inputs})` in a disposable worker with an external timeout. Pass an array of named WNE Forms parts with position, index and optional normal buffers. The function returns Float32 position and normal arrays, Uint32 triangle indices under index, optional per-triangle Uint8 slot indices under faceMaterials, optional UVs under uv, RGB under color, Uint32 pairs under edges, custom attributes as `{name:{size,array}}`, and fuel used. A static pass cannot prove a program will finish within its budget.

Per program, the interpreter caps ASCII source at 131,072 bytes, tokens at 32,768, syntactic nesting and function calls at depth 32, runtime expressions at depth 128, cumulative scratch at 65,536 numbers, and work at 5,000,000 fuel units. Expressions, statements, loop iterations and scratch allocations consume fuel. Noise costs 15 additional units. Numeric results must be finite with magnitude at most 10¹². Position components must stay within ±10,000 metres. Output is bounded at 100,000 vertices, 180,000 triangles, 100,000 edges and eight custom components per vertex.

The [reconstruction checks](engine/budgets.js) run for the base world and every variant. Run the [recovery command](README.md#recover-a-published-revision) on the exact commit. Static validation alone cannot count the generated geometry.

- Combined mesh programs may use up to 12,000,000 fuel units, 250,000 vertices, 320,000 triangles, 120,000 edges and 24 MiB of output buffers. Pipe forms have separate limits of 200,000 triangles and 16 MiB of geometry buffers.
- Aim for a `geometryCost` of 1,400,000 or less. The hard limit is 1,800,000 primitives for the base world and each variant, checked separately. The total counts triangles, explicit edges and vertices of meshes without faces for every placement, plus built-in character geometry. Reuse a static mesh across placements to share its geometry buffers. Each instance still counts toward the limit. Skins have a separate combined limit of 65,536 vertices.
- Keep `drawGroups` at or below 320. Each shape and material pair counts once. Each skin counts separately, and built-in characters share their body groups. Line and point batches are limited to 192 placements each. Check the intended style in the player as surface overrides can combine batches.

## Pack an authored mesh

Use `packedMeshes` in `world.json` to preserve dense indexed geometry from an external model. Each key names a shape that `objects` can place in metres, just like a Pipe form or a mesh program. The existing `slots` map assigns up to sixteen material names to its optional face material indices. Packed meshes participate in the same placement budget and share geometry buffers across placements. They remain fixed across variants and can be used as rigid geometry or character attachments.

Export the indexed mesh from your modeling tool as a JSON object keyed by shape name. For each shape, supply flat arrays named `position`, `normal` and `index`. Include `uv`, `color` or `faceMaterials` arrays when available. This command writes a fragment to merge into `world.json`.

```sh
node cli.mjs pack-meshes indexed-model.json > packed-fragment.json
```

To preserve surface detail between vertices, supply UVs and [pack texture maps](MATERIALS.md#pack-uv-texture-maps) for the corresponding materials. Split vertices where the surface needs different UVs or normals at the same position.

Each value has five keys. Set `encoding` to `gzip-f32-v1`, `vertices` to the vertex count, `triangles` to the triangle count, `channels` to a bit mask, and `data` to a standard base64 string containing the gzip payload. The payload consists of these fields in order.

| Field | Element type | Elements |
| --- | --- | ---: |
| Positions in Y-up metres | Float32 | 3 per vertex |
| Normals | Float32 | 3 per vertex |
| UVs, when `channels & 1` | Float32 | 2 per vertex |
| Linear RGB, when `channels & 2` | Float32 | 3 per vertex |
| Triangle indices, zero-based | Uint32 | 3 per triangle |
| Face material slot, when `channels & 4` | Uint8 | 1 per triangle |

Within each Float32 or Uint32 field, form complete little-endian words first. Append the bytes from lane zero for every word, then lane one, lane two and lane three. Begin the next field with its own lane zero. Append slot bytes directly, then gzip the whole sequence. The format preserves the supplied vertex and index order and the original Float32 values, including optional UVs and colors.

The combined limit is 32 packed meshes, 400,000 vertices, 750,000 triangles, 24 MiB of decoded buffers and 4 MiB of base64 text. The complete recipe must also fit the existing 5 MiB limit. A packed mesh needs at least three vertices and one triangle. The reconstruction checks the declared length, indices, attributes and slot bounds before publication. The packed budget is separate from Pipe and mesh program budgets.
