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
| Turn the valley | turn button | `Q` `E` |
| Meet someone | tap them | click them |
| Give them a job or a place to stand | drag them onto it | drag them onto it |
| Build | Build button | `B` |
| Just watch | eye button | `V` |
| Journal | book button | `J` |
| Pause, speed | bar at the bottom | `Space`, `1` `2` `3` |

It saves by itself, in this browser only.

## What is in it

- **Eight elementals.** Fire, Water, Earth and Wind can be chosen at the start. Nature, Fog, Storm and Magma, and whichever two you did not pick, turn up when the valley suits them. Each has a passive, a combat ability, an ultimate at level 5, and specialities at 8 and 15.
- **Friendships and moods** that come from what they do together: splashing, naps, sheltering from rain, sulking on a roof, standing at the bridge when someone has been taken.
- **Eight buildings** (nine with gates), eight small comforts, four settlement levels.
- **Fourteen combinations** that follow from the physics of the valley, such as lightning in water or fire on roots. Nothing announces them until they happen.
- **Five kinds of raider and the Warden.** People are only ever sent home. Creatures are only ever caught, never killed, and you can go and get them back.

A day and night last about five and a half minutes.

## How it is put together

| | |
|---|---|
| `src/sim` | The whole game with no graphics: fixed 30 Hz step, seeded randomness, plain JSON state. `bot.ts` plays it by itself. |
| `src/data` | Numbers and words for species, buildings, people and combinations. Balance lives here. |
| `src/render` | three.js. Models are generated in code (`models/`), lighting is in `paint.ts`, `world.ts` turns the simulation into a picture. |
| `src/ui` | HTML and CSS over the canvas. Everything it says is in `words.ts`. |
| `src/audio` | Music and sound, synthesised as it plays. There are no audio files. |

Rapier handles boulders, debris and people being thrown about. If WebAssembly is blocked, a small built-in solver takes over.

```sh
npm test                    # rules, saving, retrying, what the interface asks for
npm run balance -- 13 1     # the bot plays all six starting pairs for 13 days
```

For looking at things: `gallery.html` shows the models, and `stage.html?pair=fire,water&day=6&phase=night&t=30` opens the valley at any moment.

## Not in it yet

The other eight elementals, further valleys, seasons, and hand-made GLB models. To swap a model in, replace what its builder in `src/render/models` returns; the bones it needs are named there.

## Credits

[three.js](https://threejs.org) and [Rapier](https://rapier.rs). Type is Kiwi Maru and Zen Maru Gothic, both under the SIL Open Font License.
