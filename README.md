# Tea & Tiles

A **cozy four-player Hong Kong mahjong** for the browser, phone and desktop. Sit down with Ollie the otter, Suzu the sparrow and Pon the tanuki in a lantern-lit teahouse, chow, pung and kong your way to a winning hand, and see every fan explained.

![Tea & Tiles: the teahouse table with Suzu, Momo, Ollie and Pon](docs/banner.jpg)

**[Play Tea & Tiles on itch.io](https://gianneangely.itch.io/tea-and-tiles)**: free, right in your browser, on desktop or phone. Android, Windows and macOS apps are on the same page.

<p align="center">
  <img src="docs/gameplay.gif" alt="Drawing from the wall, discarding, then claiming a chow and a pung" width="720">
</p>

## How a round goes

New to mahjong? It plays a bit like rummy with tiles. You hold 13 tiles and try to be the first to finish a hand of 14: **four sets and one pair**.

1. **Draw.** On your turn, take the glowing tile from the wall.
2. **Discard.** Throw one tile you don't need, so you are back to 13.
3. **Claim.** When someone else discards a tile you can use, buttons pop up. Take it, or pass.
4. **Win.** Complete the hand with your own draw or with someone's discard, and the table shows what it was worth.

The sets you are collecting:

- **Chow:** three in a row of one suit. You can only claim one from the player on your left.
- **Pung:** three of a kind, claimed from anyone.
- **Kong:** four of a kind. It counts as one set and gives you an extra tile.

Two special hands skip the four sets: **Seven Pairs** and **Thirteen Orphans**. If the wall runs out first, nobody wins the hand.

![A green dragon is discarded and the Pung and Pass buttons appear](docs/claim.jpg)

## Two ways to sit at the table

**Seat view** puts you on your own cushion with your friends around the table. **Top view** looks down on the whole layout. One button switches between them; on Auto, wide screens start in Seat view and tall screens in Top view.

| Seat view | Top view |
| --- | --- |
| ![Seat view with Pon, Suzu and Ollie around the table](docs/seat-view.jpg) | ![Top view of the same table](docs/top-view.jpg) |

The table works like a real automatic one: between hands the hub lifts, the tiles slide in, and four fresh walls rise out of the felt. On the first hand, the dice in the centre dome pick the dealer.

## Every win explained

![The win breakdown: self-drawn, concealed hand and all chows make 3 fan](docs/win.jpg)

Hands are scored in **fan**. After each win you see the winning tiles, every fan they earned and who pays what.

| Fan | Patterns |
| --- | --- |
| 1 | Self-drawn, concealed hand, all chows, each dragon pung, seat wind, round wind, last tile, win on a kong tile, robbing a kong |
| 3 | All pungs, half flush, little three dragons (on top of its two dragon pungs) |
| 4 | Seven pairs |
| 7 | Full flush |
| 8 | Big three dragons |
| 10 | All honors, little four winds |
| 13 (limit) | Big four winds, four concealed pungs, thirteen orphans, heavenly hand |

With flower tiles on, each of your own flowers is worth 1 fan, and so is having no flowers at all. A self-draw is paid by all three opponents; on a discard, the discarder alone pays double.

## Learn as you play

| Tutorial | Tile guide |
| --- | --- |
| <img src="docs/tutorial.jpg" alt="Momo the bunny explains the goal" width="400"> | <img src="docs/tile-guide.jpg" alt="All 34 tiles and the 8 optional flowers, with names" width="400"> |

- **How to play:** a five-page tutorial with Momo the bunny, a guide to every tile and the full fan table
- **Tile labels:** small names under your tiles, so you don't need to read the characters
- **Hint:** suggests a good discard
- **Win helper:** shows how far you are from ready, then which tiles you are waiting for and how many are left
- **Claim highlights:** a discard you can take glows on the table

## Make the table yours

![The customizer: felt, tile face, tile back, table design, back pattern and scene](docs/customizer.jpg)

Pick the felt, tile face and tile back from swatches or with a free colour picker, then choose a table design, a back pattern and a scene. Or start from one of **eight presets**: three are open from the start and five unlock with awards.

![The eight presets: Teahouse, Moon Garden, Bamboo Morning, Sakura Terrace, Midnight Ink, Persimmon, Lagoon and Plum Wine](docs/presets.webp)

## Play with friends

![A room with its five-letter code and three open seats](docs/friends.jpg)

- **Rooms by code:** create a room and share the five-character code or the link. No accounts needed
- **Two to four people:** empty seats get bots, and a bot takes over if someone leaves
- **Voice chat:** optional, off until you tap the mic
- **Browser and apps together:** everyone can join the same room

Rooms connect players directly (WebRTC), so a VPN or a strict network can block them.

## On your phone

![Tea & Tiles on a phone, portrait and landscape](docs/phone.webp)

The layout follows the screen, portrait or landscape. Phones start with Light graphics; you can switch to Rich in Settings.

## More to play

<img src="docs/awards.jpg" alt="Stats and the 16 awards" width="340" align="right">

- **Three AI levels:** Easy, Normal and Hard. Hard also defends and goes for flushes
- **Your table rules:** East round or East + South, flower tiles on or off, minimum fan of 0, 1 or 3
- **Daily Tea:** one new goal a day, up to four hands to reach it, and a streak to keep
- **16 awards** and stats that grow with every hand
- **Continue later:** a solo game is saved after every hand
- **Music and sound:** four tracks that crossfade between screens, with separate volumes
- **English and Bahasa Indonesia**

<br clear="right">

## Controls

Everything works with a mouse or a finger.

| To do this | Do that |
| --- | --- |
| Draw | Tap the glowing wall tile, or pull it toward you |
| Discard | Tap a tile to lift it, then tap it again, press **Discard** or flick it up |
| Arrange your hand | Drag tiles left or right, or press **Sort** |
| Claim | Use the buttons, or tap the glowing discard |
| Switch view | The view button, top right |
| Pause | The menu button, top left (or Back on Android) |
| Full screen | The corner button, top right (F11 also works in the desktop apps) |

You get 20 seconds for a turn and 10 for a claim, then the game plays that move for you. Pausing a solo game stops the clock. **Tap once to discard**, **Auto draw** and **Auto sort** are in Settings.

## Download

All builds are free on the [itch.io page](https://gianneangely.itch.io/tea-and-tiles). Solo play works offline.

| Platform | Get it | First start |
| --- | --- | --- |
| Browser | Play on the itch.io page | Nothing to install |
| Android 8 or newer | APK | Open it and allow installs from this source when Android asks |
| Windows (64-bit) | ZIP | Unzip and run `TeaAndTiles.exe`. If SmartScreen appears, click **More info**, then **Run anyway** |
| macOS (Apple Silicon and Intel) | ZIP | Unzip and open the app. If macOS cannot verify it, go to System Settings, Privacy & Security, and click **Open Anyway** |
| iPhone and iPad | Safari link on the itch.io page | Tap Share, then **Add to Home Screen** |

The Windows and macOS apps are not signed with a paid certificate, which is why the first start shows a warning.

## Run locally

```bash
git clone https://github.com/GianneAngely/tea-and-tiles.git
cd tea-and-tiles
npm install
npm run dev
```

`npm run build` type-checks the code and makes the HTML5 build for itch.io in `dist/`.

Handy URL parameters for testing:

- `?screen=game`: straight to a table (also `daily`, `custom`, `howto`, `stats`, `settings`, `result`)
- `?auto=1`: the AI plays your seat
- `?theme=sakura`: try any preset, locked ones too
- `?view=seat` or `?view=top`, `?speed=fast`, `?lang=id`

### Build the apps

| Platform | Command | Output |
| --- | --- | --- |
| Android | `npm run app:android` (Capacitor, JDK 21, Android SDK 37) | `android/app/build/outputs/apk/release/` |
| macOS | `npm run app:mac` (Electron) | `release/desktop/TeaAndTiles-mac-universal.zip` |
| Windows | `npm run app:win` (Electron, also builds on a Mac) | `release/desktop/TeaAndTiles-win-x64.zip` |

The Android release is signed with a local keystore that is never committed. Without it, Gradle builds an unsigned APK.

## Tests

`npm test` runs 34 rules tests with Vitest: winning hands, distance to ready, fan scoring and payments, claim priority, drawing, dice, and whole games played by the AI at each level.

The scripts in `tools/` check the real game in headless, muted Chrome. Most of them take the address of a running build:

```bash
npm run build
npx vite preview --port 4173
node tools/panels.mjs http://localhost:4173 /tmp/panels   # in a second terminal
```

- **panels.mjs:** every panel at phone sizes, in both languages
- **seatshots.mjs:** Seat view at many screen sizes, with overlap checks
- **flashcheck.mjs, dragtest.mjs, wallfloat.mjs, castocclusion.mjs:** flicker, tile dragging, floating wall tiles and friends drawn over the table
- **online.mjs:** a room with several browsers, voice and a player leaving

## Project structure

- **src/engine/:** the rules, fan scoring, AI and turn loop, with no drawing code
- **src/ui/:** the 3D table, themes, sound, saves and text in both languages
- **src/render/:** tile faces drawn in SVG, and the felt and wood textures
- **src/net/:** online rooms, voice, and what each seat is allowed to see
- **src/main.ts:** menus, panels and the game flow
- **src/dev/:** pages for making the itch.io graphics and checking the tile set
- **public/:** web-sized art, audio, icons and the offline service worker
- **android/, desktop/, app/:** the Android project, the Electron shell and the app icons
- **art/, itch/:** source art and the itch.io page graphics
- **tests/, tools/:** rules tests, and headless checks and recorders
- **docs/:** the images in this README

## Credits

- Design and development: **Gianne Angely**
- Illustrations: made for this game with Google Flow, an AI image tool. AI tools also helped write the code
- Tiles, 3D table and props: drawn and modelled in code
- Sound effects: Kenney (CC0). Music: kistol, mintodog, omfgdude with a loop edit by qubodup, and tozan (all CC0, via OpenGameArt.org)
- Fonts: Noto Serif TC, Fraunces and Nunito (SIL Open Font License)

The full list is in [CREDITS.md](CREDITS.md).

## Built with

TypeScript · Vite · Vitest · three.js · PeerJS · Capacitor · Electron
