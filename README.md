# Blackwater: Last Stand

A round-based zombie survival shooter that runs in the browser (desktop and phone).

## What's in it
- Main menu with a live 3D scene, plus Loadout, Operator, Career, Clans, Leaderboard and Options screens
- Three maps: Blackwater Docks, the Starlite Motel and Halloway Asylum (later maps unlock with level)
- Leveling with XP, unlockable guns, gun camos, operator outfits and gear
- Career stats, clans and a leaderboard (shared through the game page's built-in storage)
- Graphics presets (low to ultra), touch controls, sound and HUD options

## Project layout
- `src/` game source (three.js, ES modules)
- `tools/gen_textures.py` bakes the PBR textures in `tex/`
- `fonts/` Bebas Neue and Inter (OFL, licences included)
- `game.js` the built bundle; rebuild with `sh build.sh` (needs `three` and `esbuild` from npm)
- `legacy/v1.html` the first single-file version
