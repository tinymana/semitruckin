# Semi Truckin'

Isometric 2.5D semi-truck racer in the spirit of late-80s NES top-down racers. Plain HTML5 canvas, no libraries.

**Play:** open `index.html`. Everything (art, code, sound) is inside that one file.

| Key | Action |
| --- | --- |
| Left / Right, A / D | Steer through the 8 headings |
| Up, W | Accelerate |
| Down, S | Brake, then reverse |
| Space | Fire the selected weapon |
| X or Shift | Switch missile / bomb |
| H, M, P | Horn, mute, pause |

Phones get on-screen buttons. Finish in the top 3 to advance; you have 3 continues. Spell the bonus word to upgrade your rig (up to 3 times).

## Layout

- `src/game.js` - the game. Tweakables (bonus word, laps, speeds, rival behaviour) are at the top; tracks are the `TRACKS` list.
- `src/template.html` - page shell and touch buttons.
- `assets/semi_truck_spritesheet.png` - the sheet the game uses, 1344x756, 8 columns x 7 rows.
- `assets/semi_truck_spritesheet_original.png` - the sheet as supplied.
- `tools/fix_spritesheet.py` - draws the south-facing frames the original lacked (column 0 held SW and NE copies) and aligns the rows.
- `tools/build.py` - bundles everything into `index.html`.

## Build

```
pip install pillow numpy
python3 tools/build.py
```

Edit files in `src/`, not `index.html`.
