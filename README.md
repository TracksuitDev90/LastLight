# Last Light

*Build their sanctuary. Protect their freedom.*

A cozy settlement builder with night defence. Two elementals find a glowing crystal in an overgrown clearing. You help them make a home there, more of them hear about it, and after dark people with cages come up the road.

This is the first playable version: one valley, about fourteen days, runs in a browser on a phone or a computer.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # type-checks, then writes a static site to dist/
```

`dist/` uses relative paths, so it can be hosted from any folder on any static host.

## Play it

| | Touch | Mouse and keyboard |
|---|---|---|
| Look around | drag, pinch | drag, wheel, `WASD` or arrows |
| Turn the valley | twist with two fingers, or the turn button while paused | `Q` `E` |
| Meet someone | tap them | click them |
| Give them a job or a place to stand | drag them onto it | drag them onto it |
| Build | Build button | `B` |
| Just watch | eye button | `V` |
| Journal | Journal button | `J` |
| Build the wall | hold the wall button | hold the wall button |
| Fight: choose a friend, then a move | tap a portrait, tap a move | `1` to `8`, then `Z` `X` `C` |
| Aim a move yourself | drag it off the button | drag it off the button |
| Pause, speed | bar at the bottom | `Space`, `1` `2` `3` (outside a fight) |
| Settings | gear, while paused | gear, while paused |

It saves by itself, in this browser only.

## What is in it

- **Eight elementals.** Fire, Water, Earth and Wind can be chosen at the start. Nature, Fog, Storm and Magma, and whichever two you did not pick, turn up when the valley suits them. Each has a passive, an everyday attack, two chosen moves, an ultimate at level 5, and specialities at 8 and 15.
- **Friendships and moods** that come from what they do together: splashing, naps, sheltering from rain, sulking on a roof, standing at the bridge when someone has been taken.
- **Eight buildings**, eight small comforts, four settlement levels, and a wall that plans itself around the edge of the light and goes up as you bring supplies to it.
- **Combinations.** Everyday attacks leave their element on people. A move from a different element sets the pair off: 28 pairs, each with its own effect. Three different elements in a row end in a finale, and there are 336 named runs to find. Repeating a pair makes it weaker for a while, new ones are stronger, and people prepare for whatever hurt them most last time. Keep up to four runs and replay them with one tap, or try things out on straw folk by day.
- **Five kinds of raider and the Warden.** People are only ever sent home. Creatures are only ever caught, never killed, and you can go and get them back.

A day and night last about five and a half minutes.

## How it is put together

| | |
|---|---|
| `src/sim` | The whole game with no graphics: fixed 30 Hz step, seeded randomness, plain JSON state. `bot.ts` plays it by itself. |
| `src/data` | Numbers and words for species, moves, buildings, people and combinations. Balance lives here. |
| `src/render` | three.js. Models are generated in code (`models/`), lighting is in `paint.ts`, `world.ts` turns the simulation into a picture. |
| `src/ui` | HTML and CSS over the canvas. Everything it says is in `words.ts`. |
| `src/audio` | Music and sound, synthesised as it plays. There are no audio files. |

Rapier handles boulders, debris and people being thrown about. If WebAssembly is blocked, a small built-in solver takes over.

```sh
npm test                    # rules, saving, retrying, what the interface asks for
npm run balance -- 13 1     # the bot plays all six starting pairs for 13 days
npm run balance -- 13 1 --moves=none   # the same, never choosing a move
```

For looking at things: `gallery.html` shows the models, and `stage.html?pair=fire,water&day=6&phase=night&t=30` opens the valley at any moment.

## Not in it yet

The other eight elementals, further valleys, seasons, and hand-made GLB models. To swap a model in, replace what its builder in `src/render/models` returns; the bones it needs are named there.

## Credits

[three.js](https://threejs.org) and [Rapier](https://rapier.rs). Type is Kiwi Maru and Zen Maru Gothic, both under the SIL Open Font License.
