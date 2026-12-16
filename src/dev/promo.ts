// Dev-only page that lays out the itch.io page graphics (cover, banner, feature cards) with the game's own
// fonts, tiles and art. Screenshot it headlessly: /src/dev/promo.html?a=cover|banner|cards1|cards2|bg
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-800.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import { spriteMarkup, tileBackSVG, tileFaceSVG } from '../render/tileArt';
import { applyTheme, PRESETS } from '../ui/theme';

const a = new URLSearchParams(location.search).get('a') ?? 'cover';
const tea = PRESETS[0].theme;
applyTheme(tea);
document.body.insertAdjacentHTML('afterbegin', spriteMarkup(tea.pattern));
const tile = (k: number, w = 44) => `<span class="t" style="width:${w}px;height:${w * 1.375}px">${k < 0 ? tileBackSVG() : tileFaceSVG(k)}</span>`;
const av = (n: string, s = 64) => `<span class="av" style="width:${s}px;height:${s}px;background-image:url(/art/av_${n}.webp)"></span>`;

const css = `
:root { --ink:#2b2433; --paper:#fbf5e9; --gold:#d6a72e; --accent:#e0703a; --jade:#2f6b5a; }
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; }
body { font-family: Nunito, sans-serif; -webkit-font-smoothing: antialiased; }
.t { display: inline-block; position: relative; flex: none; filter: drop-shadow(0 3px 3px rgba(0,0,0,.25)); }
.t svg { width: 100%; height: 100%; display: block; overflow: visible; }
.av { display: inline-block; border-radius: 50%; background: #f3e8d4 center/cover; box-shadow: 0 0 0 3px #fff8ea, 0 6px 14px rgba(0,0,0,.3); flex: none; }
.logo { display: flex; align-items: baseline; gap: .14em; color: #fff8ea; font: 800 1em/0.95 Fraunces, serif; letter-spacing: -.01em;
  text-shadow: 0 .05em 0 rgba(90,40,20,.6), 0 .12em .35em rgba(0,0,0,.5); }
.logo i { font: italic 600 .7em/1 Fraunces, serif; color: var(--gold); }
.art { position: absolute; inset: 0; background: url(/art/title.webp) no-repeat; }
.shade { position: absolute; inset: 0; }
.sub { color: #fff1d8; font: 800 1em/1.25 Nunito, sans-serif; text-shadow: 0 2px 8px rgba(0,0,0,.7); letter-spacing: .02em; }
.pill { display: inline-flex; align-items: center; gap: 8px; background: var(--accent); color: #fff; border-radius: 99px; font: 800 18px/1 Nunito; padding: 12px 22px; box-shadow: inset 0 -4px 0 #c25a28, 0 8px 20px rgba(0,0,0,.35); }

/* feature cards */
.cards { width: 960px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; padding: 12px; }
.card { border-radius: 26px; overflow: hidden; background: var(--paper); box-shadow: 0 10px 24px rgba(60,35,20,.22), inset 0 0 0 2px #e4d5bb, inset 0 -5px 0 #e4d5bb; display: flex; flex-direction: column; }
.card .pic { height: 170px; margin: 12px 12px 0; border-radius: 18px; display: flex; align-items: center; justify-content: center; gap: 4px; position: relative;
  background: radial-gradient(ellipse at 50% 40%, #3f8a74, #2f6b5a 60%, #234f43 130%); box-shadow: inset 0 0 0 3px rgba(0,0,0,.08); }
.card .tx { padding: 18px 22px 24px; }
.card h3 { margin: 0 0 8px; font: 800 23px/1.12 Fraunces, serif; color: var(--ink); }
.card p { margin: 0; font: 700 16.5px/1.4 Nunito; color: #6b5f6e; }
.glow { box-shadow: 0 0 0 3px #ffd75e, 0 0 18px 4px rgba(255,215,94,.7); border-radius: 6px; }
.bubble { position: absolute; background: #fff8ea; color: var(--jade); font: 800 15px/1 Fraunces; padding: 8px 14px; border-radius: 99px; box-shadow: 0 6px 14px rgba(0,0,0,.3); }
.sw { width: 30px; height: 30px; border-radius: 50%; box-shadow: 0 0 0 3px #fff8ea, 0 4px 8px rgba(0,0,0,.3); flex: none; }
`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
const app = document.getElementById('app')!;

function card(pic: string, title: string, text: string, picStyle = '') {
  return `<div class="card"><div class="pic" style="${picStyle}">${pic}</div><div class="tx"><h3>${title}</h3><p>${text}</p></div></div>`;
}

if (a === 'cover') {
  // 630x500 (shot at 2x)
  app.innerHTML = `<div style="position:relative;width:630px;height:500px;overflow:hidden;border-radius:0">
    <div class="art" style="background-size:auto 500px;background-position:-268px 0"></div>
    <div class="shade" style="background:linear-gradient(180deg,rgba(25,14,10,.72) 0%,rgba(25,14,10,.25) 36%,rgba(0,0,0,0) 55%)"></div>
    <div style="position:absolute;left:0;right:0;top:26px;display:flex;flex-direction:column;align-items:center">
      <div class="logo" style="font-size:74px">Tea <i>&amp;</i> Tiles</div>
      <div class="sub" style="font-size:19px;margin-top:8px">A cozy four-player mahjong</div>
    </div></div>`;
} else if (a === 'banner') {
  // 960x300 page banner. itch shows it at 960px and phones crop it to the LEFT ~370px, so the title lives in that safe zone.
  app.innerHTML = `<div style="position:relative;width:960px;height:300px;overflow:hidden">
    <div class="art" style="background-size:1000px auto;background-position:-40px -160px"></div>
    <div class="shade" style="background:linear-gradient(90deg,rgba(25,14,10,.82) 0%,rgba(25,14,10,.6) 30%,rgba(25,14,10,.15) 48%,rgba(0,0,0,0) 60%)"></div>
    <div id="safe" style="position:absolute;left:28px;width:330px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center">
      <div class="logo" style="font-size:66px">Tea <i>&amp;</i> Tiles</div>
      <div class="sub" style="font-size:18px;margin-top:10px">A cozy four-player mahjong.<br>Pour a cup, deal the tiles.</div>
    </div></div>`;
} else if (a === 'cards1') {
  app.innerHTML = `<div class="cards">
    ${card(`${tile(31, 38)}${tile(31, 38)}${tile(31, 38)}<span style="width:10px"></span>${tile(27, 38)}${tile(27, 38)}${tile(27, 38)}`,
      'Real Hong Kong rules', 'Chow, pung and kong. Seven Pairs and Thirteen Orphans. Every fan explained after each hand.')}
    ${card(`${tile(12, 48)}${tile(13, 48)}<span class="t glow" style="width:48px;height:66px">${tileFaceSVG(14)}</span>${tile(14, 48)}<span class="bubble" style="top:14px;right:14px">Ready!</span>`,
      'Learn as you play', 'A gentle tutorial, a tile guide, hints, claim highlights and a win helper that shows your waits.')}
    ${card(`${av('ollie', 74)}${av('suzu', 74)}${av('pon', 74)}`,
      'Three cozy rivals', 'Ollie the otter, Suzu the sparrow and Pon the tanuki. Easy, Normal or Hard.', 'gap:14px')}
  </div>`;
} else if (a === 'cards2') {
  const sw = ['#2f6b5a', '#26365e', '#a35d67', '#22252c', '#d6a72e'].map((c) => `<span class="sw" style="background:${c}"></span>`).join('');
  app.innerHTML = `<div class="cards">
    ${card(`<div style="display:flex;flex-direction:column;align-items:center;gap:14px"><div style="display:flex;gap:4px">${tile(-1, 40)}${tile(-1, 40)}${tile(33, 40)}${tile(32, 40)}</div><div style="display:flex;gap:10px">${sw}</div></div>`,
      'Make the table yours', 'Pick the felt, the scene, the tile face, the back and its pattern. Win to unlock more themes.')}
    ${card(`${tile(0, 46)}${tile(9, 46)}${tile(18, 46)}<span class="bubble" style="top:14px;left:14px">Daily Tea</span>`,
      'A new goal every day', 'The Daily Tea challenge, 16 awards to collect and stats that grow with every hand.')}
    ${card(`<div style="display:flex;align-items:center;gap:16px"><div style="width:62px;height:116px;border-radius:12px;background:#1c1a22;box-shadow:0 0 0 4px #fff8ea;display:grid;place-items:center">${tile(29, 34)}</div><div style="width:136px;height:76px;border-radius:12px;background:#1c1a22;box-shadow:0 0 0 4px #fff8ea;display:grid;place-items:center">${tile(29, 34)}</div></div>`,
      'Play anywhere', 'Desktop or phone, portrait or landscape. In English or Bahasa Indonesia.')}
  </div>`;
} else if (a === 'embed') {
  // 960x540 art behind itch's Run game button: the teahouse table from above with a hand laid out (no logo: the banner carries it)
  const row = (ks: number[], w: number) => `<div style="display:flex;gap:3px">${ks.map((k) => tile(k, w)).join('')}</div>`;
  app.innerHTML = `<div style="position:relative;width:960px;height:540px;overflow:hidden">
    <div style="position:absolute;inset:0;background:url(/art/scene_teahouse.webp) center 46%/cover"></div>
    <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-4deg);display:flex;flex-direction:column;align-items:center;gap:16px">
      ${row([27, 27, 27, 9, 10, 11], 40)}
      ${row([31, 31, -1, -1, 22, 22], 40)}
    </div>
    <div class="shade" style="background:radial-gradient(ellipse at 50% 50%,rgba(20,12,8,.35) 0%,rgba(20,12,8,.1) 40%,rgba(0,0,0,0) 65%,rgba(20,12,8,.35) 100%)"></div>
    </div>`;
} else if (a === 'howto') {
  const bar = `<div style="display:flex;align-items:center;gap:8px;background:#fbf5e9;border-radius:16px;padding:8px;box-shadow:0 8px 18px rgba(0,0,0,.3)">${tile(12, 32)}<span class="btnp" style="background:var(--jade)">Pung</span><span class="btnp" style="background:#efe4d0;color:#6b5f6e">Pass</span></div>`;
  app.innerHTML = `<style>.btnp{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:12px;color:#fff;font:800 16px/1 Fraunces;box-shadow:inset 0 -3px 0 rgba(0,0,0,.2)}</style><div class="cards">
    ${card(`${tile(3, 40)}${tile(14, 40)}<span class="glow" style="display:inline-block;line-height:0;transform:translateY(-16px)">${tile(30, 40)}</span>${tile(20, 40)}${tile(21, 40)}`,
      'Tap to discard', 'Tap or click a tile to throw it. Want to be sure? Turn on "tap twice" in Settings.')}
    ${card(bar, 'Claim with a button', 'Chow, Pung, Kong and Mahjong pop up only when you can take the tile.')}
    ${card(`<div style="display:flex;align-items:center;gap:8px;background:rgba(20,30,26,.7);border-radius:99px;padding:8px 14px;color:#a8f0c4;font:800 15px/1 Nunito">Ready! Waiting for: ${tile(13, 26)}${tile(16, 26)}</div>`,
      'Hints when you want them', 'Hint suggests a discard. Win helper shows how close you are and what you need.')}
  </div>`;
} else if (a === 'rules') {
  const chip = (t: string, on = false) => `<span style="padding:9px 14px;border-radius:99px;font:800 15px/1 Nunito;${on ? 'background:#fbf5e9;color:var(--jade)' : 'background:rgba(255,255,255,.14);color:#e9f3ee'}">${t}</span>`;
  app.innerHTML = `<div class="cards">
    ${card(`${tile(27, 40)}${tile(28, 40)}${tile(29, 40)}${tile(30, 40)}`,
      'Hong Kong style', 'Four players, 136 tiles, flowers optional. Chow only from the player on your left.')}
    ${card(`${tile(0, 30)}${tile(8, 30)}${tile(9, 30)}${tile(17, 30)}${tile(18, 30)}${tile(26, 30)}${tile(31, 30)}`,
      'Many ways to win', 'Four sets and a pair, Seven Pairs or Thirteen Orphans. Every fan is shown after the hand.')}
    ${card(`<div style="display:flex;flex-direction:column;align-items:center;gap:10px"><div style="display:flex;gap:6px">${chip('Easy')}${chip('Normal', true)}${chip('Hard')}</div><div style="display:flex;gap:6px">${chip('East round', true)}${chip('Min fan 1')}</div></div>`,
      'Your table rules', 'East round or East + South, AI on Easy, Normal or Hard, and a minimum fan of 0, 1 or 3.')}
  </div>`;
} else if (a === 'bg') {
  // 1920x1080 page background: the teahouse scene, softened and darkened so text panels sit on top
  app.innerHTML = `<div style="position:relative;width:1920px;height:1080px;overflow:hidden;background:#2a1d17">
    <div style="position:absolute;inset:-40px;background:url(/art/scene_teahouse.webp) center/cover;filter:blur(6px) saturate(.9) brightness(.55)"></div>
    <div class="shade" style="background:radial-gradient(ellipse at 50% 30%,rgba(0,0,0,0) 30%,rgba(28,18,13,.75) 100%)"></div>
    <div class="shade" style="background:linear-gradient(180deg,rgba(42,29,23,0) 45%,#2a1d17 100%)"></div></div>`;
}
