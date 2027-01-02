# World scripts

Use the optional `script` field in the WNE Recipe Format for a puzzle that needs to remember a choice, respond to several parts of one object, or move the visitor to a named view. For a single action on one placement, the simpler [object interactions](MATERIALS.md#add-object-interactions) also support clicks and taps.

## Edit a script with your AI

Ask the agent to call `creator_guide({section:"script"})`. For a new world, include `recipe.script` in the complete recipe. For a draft revision, read the current head, then read the script, placements and named views at that digest. Send the complete replacement in `edit_draft` with `changes.script` and use the current digest as `previous`. Preserve unrelated handlers. Use `changes.script: null` to remove the script.

If a client has an older tool list, read `creator_guide().script.compatibility`. In `read_draft` or `inspect`, omit `field` and use `path: "script"`. Use `key: "source"` or `key: "targets"` and follow `slice.next` for long results. With read and write access, a client missing `changes.script` can use `save_draft({id, previous, recipe:{scriptEdit:completeScript}, authoring})` for a script-only revision. Omit the coordinate and handoff. Confirm the result by reading the new digest.

When placements change order, check every group against the new object rows. Include all remapped targets and source in the same edit. The server can flag a placement moved into another group, but it cannot reliably recognize a row that was both moved and rewritten.

[Play a working puzzle](https://worldneverends.com/guide?example=script). Try a pillar, then a raised beam. Check that you can read each instruction in portrait and landscape.

## Make a whole arch clickable

Add this top-level field to a copy of [Sun Dial](examples/worlds/1/-1/world.json). Walk up to the middle arch and click or tap either post or the gold beam. All three pieces take you to the existing `reverse` view. Aim and press **Enter** to play with a keyboard.

```json
{
  "script": {
    "version": 1,
    "targets": { "arch": [7, 8, 9] },
    "source": "world.onClick(\"arch\", 4, () => { world.travel(\"reverse\"); });"
  }
}
```

The numbers are zero-based positions in `objects`. Update them if you reorder placements. For a book, group the cover, pages and clasp in the same target so they all respond to the same click. Keep the table separate. A click tests the visible placement under the pointer. A radius limits how far away you can stand.

Use a named view in this world with a clear landing. For a paired door, pass the **destination** name, such as `Door01_Out_Home`, while near the matching entrance. The **T** shortcut still works at paired doors. For a puzzle that requires a key, choose an ordinary view and check the key in the handler. A puzzle condition controls that interaction alone. Other routes or the view picker may still lead to the same place.

## Add a timed puzzle

Try this second version on Sun Dial. Replace the first script with the one below. The snippet builds the field in an authoring tool where `recipe` holds the parsed manifest. Save the resulting JSON in `world.json`. Only the text between the backticks goes in `source`.

```js
recipe.script = {
  version: 1,
  targets: { switchPost: [7], gate: [8, 9] },
  source: `
    function openFor(seconds) {
      state.open = true;
      world.move("gate", 0, 1, 0);
      world.after(seconds, "close");
    }

    world.onStart(() => {
      world.message("Find the left post of the middle arch.");
    });
    world.onClick("switchPost", 4, () => {
      if (!state.open) {
        openFor(8);
        world.message("Click the other post or the beam before it drops.");
      }
    });
    world.onClick("gate", 5, () => {
      if (state.open) {
        world.cancel("close");
        state.open = false;
        world.reset("gate");
        world.addScore(1);
        world.travel("reverse");
      } else {
        world.message("Try the left post first.");
      }
    });
    world.onTimer("close", () => {
      state.open = false;
      world.reset("gate");
      world.message("Time ran out. Try again.");
    });
  `
};
```

Visit state starts fresh. Press **R** to reset the scene, state and timers. Changes to placement visibility and pose leave authored floors and walls in place.

## Open an app

Call `world.openApp("fireworks")` in a handler to open the built-in Fireworks Director. Use another module ID from `recipe.apps` to open a creator app. See [WNE app modules](APPS.md) for button events, examples and how to share your own module.

## Launch fireworks

On Sun Dial, add a view beyond the last arch and replace the script with this example. Start from the approach view and touch the middle arch to watch two rings open on either side of a willow. Try night lighting for a clearer view.

```js
recipe.views.festival = [0, 1.65, -5, 0, 0.26];
recipe.script = {
  version: 1,
  targets: { arch: [7, 8, 9] },
  source: `
    world.onClick("arch", () => {
      world.travel("festival");
      world.message("Gold rings and a silver willow beyond the arches.");
      world.firework(-34, 48, -150, "ring", "#F6B551", 22);
      world.firework(34, 48, -150, "ring", "#F6B551", 22);
      world.after(1.2, "willow");
    });
    world.onTimer("willow", () => {
      world.firework(0, 62, -158, "willow", "#EFFAFF", 32);
    });
  `
};
```

The shell lifts from `(x, 0, z)` and bursts at `(x, y, z)` in world metres. Choose clear sky within the camera’s view. Lift takes about 0.32 times the square root of the height in seconds. The timer sets when to **launch** the next shell. A taller shell takes longer to reach its burst.

The full player allows three launches in any one second. It keeps up to twelve active shells including drifting smoke, retiring the oldest to make room for the next one. It skips excess launches and suppresses the effect when reduced motion is on. Pair any game outcome with a message. Press **R** outside orbit to clear the show and restart the script. Scripted launches work without a night variant or the looping [fireworks behavior](MATERIALS.md).

## Events and actions

| Event | When it runs |
| --- | --- |
| `world.onStart(() => { ... })` | At the start of the visit. |
| `world.onClick("arch", () => { ... })` | On a click, tap or aimed Enter. To limit reach, put a radius in metres before the handler. |
| `world.onEnter("arch", 3, () => { ... })` | When the visitor enters the radius. |
| `world.onLeave("arch", 3, () => { ... })` | When the visitor leaves the radius. |
| `world.onTimer("close", () => { ... })` | When the timer named `close` fires. |

A radius can be 0.25–50 metres. Use a single `onStart` handler and at most one handler per event and target. When an `onClick` handler and a `use` interaction share a placement, the handler takes priority. Proximity interactions can still run.

| Action | Effect |
| --- | --- |
| `world.message(text)` | Display 1–160 characters of plain text. Lines from one event appear in order. A new message event replaces the sequence. |
| `world.addScore(delta)` | Add an integer from −1000 to 1000. |
| `world.move("gate", x, y, z)` | Offset each placement by up to 100 metres per axis from its authored position. |
| `world.rotate("gate", degrees)` | Turn each placement about Y by −360° to 360°. |
| `world.hide("gate")`, `world.show("gate")`, `world.toggle("gate")` | Change visibility. |
| `world.reset("gate")` | Restore the original pose and visibility. |
| `world.travel("reverse")` | Move to a named view in this recipe after the player checks the landing. |
| `world.openApp("fireworks")` | Open the director or use the literal ID of a module declared in this recipe. One open per event. |
| `world.firework(x, y, z, style, color, radius)` | Launch one shell. Set x and z within ±10000 m and y from 10 to 240 m. Use `"peony"`, `"willow"`, `"ring"`, `"palm"`, `"crackle"` or `"heart"` with a `"#RRGGBB"` color and a burst radius from 15 to 85 m. |
| `world.after(seconds, "close")`, `world.cancel("close")` | Schedule a timer for 0.1–3600 seconds later or cancel it. |

Use quoted literal names for targets, views and timers. A timer name starts with an ASCII letter and can have up to 64 letters, digits, underscores or hyphens. Define an `onTimer` handler for every timer you schedule or cancel. The validator checks these references before a handler can run.

Moving a target across the visitor’s radius can trigger entry and departure even while the visitor stands still. Automatic travel waits for orbit mode or another trip to finish. Retry a manual click after leaving orbit. Failed landings preserve the event’s prior state. The player stops cycles after three successful automatic trips in two seconds.

## Syntax and limits

The player interprets a small language with JavaScript syntax. You can declare functions with parameters and `return`, initialize local `let` and `const` variables, branch with `if` and `else`, and use arithmetic, comparison and Boolean expressions. Use `state.count += 1;` to remember a number between events. Unset fields start at zero. The read-only event context provides `world.score`, `world.object`, `world.x`, `world.y` and `world.z`.

- Equality is strict. Both `==` and `===` require matching types, as do `!=` and `!==` for equality before negation. Use `!state.key` to test for a missing or false flag. A missing flag has the numeric value zero, so `state.key == false` evaluates to false.
- Supply `version: 1`, `targets` and `source`. Set `targets` to `{}` when no handler uses an object.
- Give each group a unique name of 1–48 ASCII letters, digits or underscores starting with a letter or underscore. See the [schema](schema.json) for reserved names. Use up to 128 groups of 1–256 placements. Each placement can belong to one group. Use at most 1,024 placements in total.
- Use at most 16,384 source characters, 8,192 tokens, 128 handlers and 128 state fields. Values can be numbers from −10¹² to 10¹², Booleans or strings of up to 256 characters.
- Each event gets 4,096 interpreter instructions, up to 16 nested function calls and up to 32 actions including one travel request. Functions take up to eight parameters. If an event exceeds its execution budget, the interpreter discards that event’s pending state changes and actions.
- Keep all logic in the top-level script. Variants share the same targets, views and script. The language has no imports, network access, browser APIs or arbitrary JavaScript execution.

Run `npm run validate -- 42,-17` with your local coordinate. Validation checks the syntax, references and recipe limits without running events. The wireframe preview skips gameplay. [Save a draft](README.md#save-a-local-original-as-a-private-draft) and test in the full player. Try every part of a group, a click from out of reach, a timeout, the success path and a restart.
