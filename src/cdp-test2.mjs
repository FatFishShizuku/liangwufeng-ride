import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.argv[2];
const shots = path.join(root, 'shots');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9700 + Math.floor(Math.random() * 200);
const profile = path.join(process.env.TEMP || '.', 'lwf_cdp2_' + port);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--mute-audio',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) break; } catch (e) {} await sleep(250); }
const tab = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map(); const issues = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; issues.push('EXCEPTION: ' + (d.exception && d.exception.description || d.text)); }
  else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) issues.push('CONSOLE: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
};
const send = (method, params = {}) => new Promise(res => { const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) { issues.push('EVAL: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return undefined; }
  return r.result && r.result.result ? r.result.result.value : undefined;
}
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(shots, name), Buffer.from(r.result.data, 'base64')); console.log('shot', name); }
const fileUrl = pathToFileURL(path.join(root, 'index.html')).href;
async function open(hash, tag) { await send('Page.navigate', { url: fileUrl + '?v=' + tag + hash }); await sleep(900); }
async function rect(sel) { return await ev('(function(){var r=document.querySelector(' + JSON.stringify(sel) + ').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height};})()'); }
async function key(type, key, code, vk) { await send('Input.dispatchKeyEvent', { type: type, key: key, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); }
async function clickAt(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ---- 桌面 ----
await open('', 'd-start'); await sleep(900); await shot('h-start.png');
let b = await rect('#startBtn');
await clickAt(b.x, b.y); await sleep(700);
console.log('after click start:', await ev('JSON.stringify({state:__ride.S.state, overlay:!document.getElementById("startOverlay").hidden})'));
await sleep(900);
let s0 = await ev('__ride.S.speed');
await key('keyDown', 'ArrowUp', 'ArrowUp', 38); await sleep(1600);
let s1 = await ev('__ride.S.speed');
await key('keyUp', 'ArrowUp', 'ArrowUp', 38);
console.log('arrowUp speed:', s0.toFixed(1), '->', s1.toFixed(1));
await key('keyDown', ' ', 'Space', 32); await key('keyUp', ' ', 'Space', 32); await sleep(150);
console.log('space bell:', await ev('JSON.stringify({ripples:__ride.S.ripples.length, bubble:__ride.S.bubble && __ride.S.bubble.text})'));
await shot('h-speed.png');
// 三视图卡片
let r = await rect('#refToggle'); await clickAt(r.x, r.y); await sleep(400);
console.log('ref open:', await ev('JSON.stringify({open:document.getElementById("ref").classList.contains("open"), expanded:document.getElementById("refToggle").getAttribute("aria-expanded")})'));
await shot('h-ref.png');
r = await rect('#refToggle'); await clickAt(r.x, r.y); await sleep(300);
// 暂停键
await key('keyDown', 'p', 'KeyP', 80); await key('keyUp', 'p', 'KeyP', 80); await sleep(250);
console.log('P -> ', await ev('__ride.S.state'));
await key('keyDown', 'p', 'KeyP', 80); await key('keyUp', 'p', 'KeyP', 80); await sleep(300);
console.log('P again -> ', await ev('__ride.S.state'));
// 静音按钮
await ev('document.getElementById("muteBtn").click()');
console.log('mute:', await ev('JSON.stringify({muted:__ride.S.muted, label:document.getElementById("muteBtn").textContent})'));

// ---- 手机横屏（触屏） ----
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const realClick = async (sel) => {
  const b = await rect(sel);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await open('', 'm-start'); await sleep(1000); await shot('i-mobile-start.png');
await realClick('#startBtn'); await sleep(900);
console.log('mobile after start:', await ev('JSON.stringify({state:__ride.S.state, touch:getComputedStyle(document.getElementById("touch")).display, touchRect:(function(){var r=document.getElementById("touch").getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}})()})'));
const gb = await rect('#btnGas');
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gb.x, y: gb.y, id: 2 }] });
await sleep(1300);
console.log('gas held:', await ev('JSON.stringify({up:__ride.S.keys.up, speed:Math.round(__ride.S.speed)})'));
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(200);
console.log('gas released:', await ev('JSON.stringify({up:__ride.S.keys.up})'));
const bb = await rect('#btnBell');
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bb.x, y: bb.y, id: 3 }] });
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(200);
console.log('bell touched:', await ev('JSON.stringify({ripples:__ride.S.ripples.length, bubble:__ride.S.bubble && __ride.S.bubble.text})'));
await shot('i-mobile-play.png');

// ---- 手机竖屏（触屏） ----
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
await open('', 'p-start'); await sleep(1000); await shot('j-portrait-start.png');
console.log('portrait:', await ev('JSON.stringify({stage:(function(){var r=document.getElementById("stage").getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)}})(), ctaBottom:Math.round(document.getElementById("startBtn").getBoundingClientRect().bottom), stageBottom:Math.round(document.getElementById("stage").getBoundingClientRect().bottom), rotateHint:getComputedStyle(document.querySelector(".hint-rotate")).display})'));

console.log('ISSUES:', issues.length ? issues.join('\n') : 'none');
ws.close(); proc.kill(); process.exit(0);
