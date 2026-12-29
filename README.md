# rubik-experience

**The Turning** (working title): a first-person browser game about wonder, not
knowing what is in the next room, and not being alone in there.

You wake in a 5 × 5 × 5 cube of rooms. Every wall, floor and ceiling has a hatch
to another room. Every so often a slice of the maze turns a quarter, like a
Rubik's cube, with you inside it.

## Run it

    npm install
    npm run dev      # play locally
    npm test         # maze rules
    npm run build    # one self-contained file: dist/index.html

## How it plays

- **Hatches:** click or tap to open, again to climb through. White dots count
  the rooms beyond; no dots means the outer hull.
- **The other one:** knock (F) and listen for which side the answer comes from.
  Warm light round a hatch means they are right behind it. Handprints show
  where they went. They are shy until you have found each other a few times.
- **The way out:** a door made for two. Once you are together, gold dots count
  the rooms to it.

## Where things are

| File | What it holds |
| --- | --- |
| `src/maze.js` | The maze as pure data: rooms, slices, orientation. Tested. |
| `src/room.js` | Room shell, hatches and the wall shader |
| `src/wonders.js` | What each kind of room contains; add new ones here |
| `src/other.js` | The other one: behaviour and figure |
| `src/sky.js` | The view outside, and the ending |
| `src/audio.js` | Synthesised sound |
| `src/main.js` | Player, input, turns, game flow |

To add a kind of room, write a builder in `src/wonders.js` and give it a count
in `WONDERS` in `src/maze.js`.
