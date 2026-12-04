// Dev-only page that lays out the itch.io page graphics (cover, banner, feature cards) with the game's own
// fonts, tiles and art. Screenshot it headlessly: /promo.html?a=cover|banner|cards1|cards2|bg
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
  // 960x300 page banner
  app.innerHTML = `<div style="position:relative;width:960px;height:300px;overflow:hidden">
    <div class="art" style="background-size:960px auto;background-position:0 -150px"></div>
    <div class="shade" style="background:linear-gradient(90deg,rgba(25,14,10,.72) 0%,rgba(25,14,10,.38) 38%,rgba(0,0,0,0) 62%)"></div>
    <div style="position:absolute;left:46px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start">
      <div class="logo" style="font-size:86px">Tea <i>&amp;</i> Tiles</div>
      <div class="sub" style="font-size:21px;margin-top:10px">A cozy four-player mahjong. Pour a cup, deal the tiles.</div>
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
  // 960x540 art behind itch's Run game button (no logo: the banner carries it)
  app.innerHTML = `<div style="position:relative;width:960px;height:540px;overflow:hidden">
    <div class="art" style="background-size:cover;background-position:center"></div>
    <div class="shade" style="background:radial-gradient(ellipse at 50% 50%,rgba(20,12,8,.55) 0%,rgba(20,12,8,.2) 45%,rgba(0,0,0,0) 70%)"></div>
    </div>`;
} else if (a === 'bg') {
  // 1920x1080 page background: the teahouse scene, softened and darkened so text panels sit on top
  app.innerHTML = `<div style="position:relative;width:1920px;height:1080px;overflow:hidden;background:#2a1d17">
    <div style="position:absolute;inset:-40px;background:url(/art/scene_teahouse.webp) center/cover;filter:blur(6px) saturate(.9) brightness(.55)"></div>
    <div class="shade" style="background:radial-gradient(ellipse at 50% 30%,rgba(0,0,0,0) 30%,rgba(28,18,13,.75) 100%)"></div>
    <div class="shade" style="background:linear-gradient(180deg,rgba(42,29,23,0) 45%,#2a1d17 100%)"></div></div>`;
}
