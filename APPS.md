# WNE app modules

[Try Encore in Sun Dial](https://worldneverends.com/guide?example=apps) and tap **Cheer** three times. The [Fireworks Director](https://worldneverends.com/go/-2,0?view=lagoon&app=fireworks) opens in the world you are visiting. Choose **Explore** to keep the show running as you walk or fly. Select **Fireworks** to return to the same timeline, or use the controls beside it to pause, play or stop the show.

## Build and share a module

1. Open a world in the full WNE player. Choose **Apps** or press **J**, then **New module**. No account is required.
2. Give it a title and a unique ID. In **Button builder**, add a message, a tap counter or a button that opens the director. Choose **WNE script** for custom behavior. Keep the original credit when remixing.
3. Choose **Save & open** to try it. Your personal library stays in this browser on this device and holds up to 24 modules, subject to storage limits. A visit has its own game state. Saving here leaves the world's recipe untouched.
4. Choose **Download** to keep a portable `.wne-app.json` file. In another browser, choose **Apps → Import JSON**, review the definition and choose **Save & open**. Review credit and permission before sharing or adapting another creator's work. The file contains the module definition, without visitor progress or a copy of the world.

The [Encore module](examples/encore.wne-app.json) works in any full player world. Choose **Remix** to change it. For a module with object targets or named views, update those bindings for the destination before you save it.

## Include it in a world recipe

Choose **Copy for recipe** and merge the entry into the recipe's `apps` field. Keep existing entries. In a downloaded file, the top-level `id` becomes the key in `apps`. The other fields are its value. For example, this module gives visitors a hint and opens the director.

```json
{
  "apps": {
    "welcome": {
      "version": 1,
      "title": "Welcome desk",
      "controls": {"hint": "Hint", "show": "Direct show"},
      "source": "world.onAction(\"hint\", () => world.message(\"Find a clear view of the sky.\"));\nworld.onAction(\"show\", () => world.openApp(\"fireworks\"));"
    }
  }
}
```

Visitors can open it from **Apps**. To open it on arrival, add this to your [world script](SCRIPTS.md). If the script already has an `onStart` handler, add the command there.

```js
world.onStart(() => { world.openApp("welcome"); });
```

You can also call `world.openApp("welcome")` from a click, proximity or timer handler. Add `?app=welcome` to the public world URL or `&app=welcome` after existing parameters. Only built-ins and entries declared in that world can be launched by scripts or links. If a world and a personal module use the same ID, the world entry takes precedence in that world.

For AI editing, read `creator_guide({section:"script"})` and inspect the current `apps`, `script`, `views` and `objects`. On an existing draft, send the complete map in `edit_draft` with `changes.apps`, the ID and the current digest as `previous`. Use `changes.apps: null` to remove all entries. Update any references in the same edit. For collaborative remix, put the map in `changes.apps` in Recipe JSON.

## Controls and behavior

- A recipe can include eight entries. IDs, control names and target names start with an ASCII letter or underscore. Continue with letters, digits or underscores, up to 48 characters. Avoid Object prototype names. The built-in ID `fireworks` is reserved.
- Each creator module specifies `version: 1`, a title of 1–48 characters, 1–12 named `controls` with labels of 1–32 characters, and `source`. Optional `description` and `credit` are up to 240 characters each. Optional `targets` uses the same groups of placement numbers as a [world script](SCRIPTS.md#events-and-actions).
- Write one `world.onAction("name", () => {...})` handler per control. Modules can use `onStart` and `onTimer`. Put object clicks and proximity handlers in the world's script. The module can show messages, schedule timers, transform bound objects, change the shared score, travel to named views, launch shells or open another declared module.
- Each module has separate variables and timers. **Minimize app** keeps its timers running as you explore or use another module. A minimized module can change the shared score and objects. It cannot open another app. A timer that requests travel waits for you to reopen the module while other timers continue.
- Closing a creator module pauses it until you reopen it in the same visit. **Stop** ends that module's session. **Return to start** resets the visit. Only one app opens per event. Automatic events may open each app once before a reset. Manual clicks and actions can open it again.
- The [script limits](SCRIPTS.md#syntax-and-limits) apply, including a 16,384-character source limit. The player provides the controls. Modules cannot import JavaScript, access the DOM, read personal storage or make network requests. Embedded previews and the kit's layout preview omit apps.

## Fireworks Director

The built-in `world.openApp("fireworks")` works without a declaration. Optional settings are shown below with their defaults.

```json
{"apps":{"fireworks":{"interactive":true,"recording":true,"sound":true}}}
```

Turn off `interactive` for a show visitors can watch. Turn off `recording` for live launches without the editor. Sound starts muted and requires a gesture when enabled. Reduced motion starts the show paused. **Explore** restores your camera and sky. The launch site stays in place while you move. If scenery blocks the sky, try **Aerial** or move to an open area before launching.

The director's **Script** control exchanges a timed show as a world script. **Apps → Import JSON** accepts a complete module definition. The Ferry Building's barges and water lighting belong to that scene.
