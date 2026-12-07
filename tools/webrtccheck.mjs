// WebRTC inside the app's WebView (over CDP): real mic via getUserMedia, then two peer connections in the page
// linked by a data channel with the mic track attached. usage: node tools/webrtccheck.mjs <cdpUrl>
import puppeteer from 'puppeteer-core';
const b = await puppeteer.connect({ browserURL: process.argv[2], defaultViewport: null });
const p = (await b.pages())[0];
const r = await p.evaluate(async () => {
  const out = { ua: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] };
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch((e) => e.name);
  out.mic = typeof mic === 'string' ? mic : mic.getAudioTracks()[0]?.readyState;
  const a = new RTCPeerConnection(), c = new RTCPeerConnection();
  a.onicecandidate = (e) => e.candidate && c.addIceCandidate(e.candidate);
  c.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
  let gotTrack = false; c.ontrack = () => { gotTrack = true; };
  if (typeof mic !== 'string') mic.getTracks().forEach((t) => a.addTrack(t, mic));
  const dc = a.createDataChannel('t');
  const msg = new Promise((res) => { c.ondatachannel = (e) => { e.channel.onmessage = (m) => res(m.data); }; });
  await a.setLocalDescription(await a.createOffer()); await c.setRemoteDescription(a.localDescription);
  await c.setLocalDescription(await c.createAnswer()); await a.setRemoteDescription(c.localDescription);
  await new Promise((res) => { dc.onopen = res; setTimeout(res, 10000); });
  dc.send('pung');
  out.data = await Promise.race([msg, new Promise((res) => setTimeout(() => res('timeout'), 5000))]);
  out.ice = a.iceConnectionState; out.remoteAudioTrack = gotTrack;
  if (typeof mic !== 'string') mic.getTracks().forEach((t) => t.stop());
  a.close(); c.close();
  return out;
});
console.log(JSON.stringify(r));
b.disconnect();
