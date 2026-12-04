# Tea & Tiles

A **cozy four-player Hong Kong mahjong** for the browser. Sit down with Ollie the otter, Suzu the sparrow and Pon the tanuki in a lantern-lit teahouse, chow, pung and kong your way to a winning hand, and see every fan explained.

![Tea & Tiles table](screenshot.jpg)

## Run locally

```bash
git clone https://github.com/GianneAngely/tea-and-tiles.git
cd tea-and-tiles
npm install
npm run dev
```

`npm test` runs the rules engine tests. `npm run build` makes the itch.io HTML5 build in `dist/`.

## What's inside

- **Real HK rules:** 136 tiles (flowers optional), chow from the left only, pung, exposed, concealed and added kongs, robbing the kong, Seven Pairs and Thirteen Orphans.
- **Fan scoring:** a full breakdown after every hand, dealer rotation, East round or East plus South.
- **Three AI levels:** Easy, Normal and Hard, built on shanten and tile efficiency, with defence on Hard.
- **Helpers:** a tutorial, tile guide, fan table, hint button, claim highlights and a win helper that shows your waits.
- **Keep playing:** stats, 16 awards, a Daily Tea challenge and unlockable table themes.
- **Customizer:** felt, scene, tile face, tile back and back pattern, with presets and free colour pickers.
- **English and Bahasa Indonesia**, desktop and phone, portrait and landscape.

## Built with

TypeScript · Vite · Vitest. Tiles are drawn in SVG by the game itself; see [CREDITS.md](CREDITS.md) for art, sound and fonts.
