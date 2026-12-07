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

## Apps

The same game ships as apps, built from this repo:

| Platform | Build | Output |
| --- | --- | --- |
| Android | `npm run app:android` (Capacitor 9, JDK 21, Android SDK 37) | `android/app/build/outputs/apk/release/app-release.apk` |
| macOS (Apple Silicon + Intel) | `npm run app:mac` (Electron) | `release/desktop/TeaAndTiles-mac-universal.zip` |
| Windows x64 | `npm run app:win` (cross-built on the Mac, no Wine) | `release/desktop/TeaAndTiles-win-x64.zip` |
| iPhone / iPad | web app: open the game in Safari, Share > Add to Home Screen | works offline after the first visit |

The Android release APK is signed with a local keystore (`android/keystore.properties` + `android/teaandtiles.jks`). Both are gitignored; without them Gradle builds an unsigned release.

Installing the unsigned builds:

- **Android:** open the APK and allow "Install from this source" when Android asks.
- **macOS:** unzip, move Tea & Tiles to Applications, then right-click it and choose **Open** (first time only; it is not notarized). On recent macOS: System Settings > Privacy & Security > **Open Anyway**.
- **Windows:** unzip and run `TeaAndTiles.exe`. If SmartScreen says "Windows protected your PC", click **More info > Run anyway**.

## What's inside

- **Real HK rules:** 136 tiles (flowers optional), chow from the left only, pung, exposed, concealed and added kongs, robbing the kong, Seven Pairs and Thirteen Orphans.
- **Fan scoring:** a full breakdown after every hand, dealer rotation, East round or East plus South.
- **Three AI levels:** Easy, Normal and Hard, built on shanten and tile efficiency, with defence on Hard.
- **Helpers:** a tutorial, tile guide, fan table, hint button, claim highlights and a win helper that shows your waits.
- **Keep playing:** stats, 16 awards, a Daily Tea challenge and unlockable table themes.
- **Customizer:** felt, scene, tile face, tile back and back pattern, with presets and free colour pickers.
- **English and Bahasa Indonesia**, desktop and phone, portrait and landscape.
- **Play with friends:** room codes and voice chat (WebRTC), in the browser and in the apps.
- **Music and sound:** four CC0 tracks that crossfade between screens, tile sounds with varied pitch, separate Music and SFX volume.

## Built with

TypeScript · Vite · Vitest · three.js · PeerJS · Capacitor · Electron. Tiles are drawn in SVG by the game itself; see [CREDITS.md](CREDITS.md) for art, sound and fonts.
