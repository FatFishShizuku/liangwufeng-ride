import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.argv[2];
const shots = path.join(root, 'shots');
mkdirSync(shots, { recursive: true });
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9400 + Math.floor(Math.random() * 300);
const profile = path.join(process.env.TEMP || '.', 'lwf_cdp_' + port);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--mute-audio',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitPort() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) return; } catch (e) {}
    await sleep(250);
  }
  throw new Error('chrome not ready');
}
await waitPort();
const tab = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
const issues = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails; issues.push('EXCEPTION: ' + (d.exception && d.exception.description || d.text));
  } else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
    issues.push('CONSOLE ' + m.params.type + ': ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    issues.push('LOG: ' + m.params.entry.text);
  }
};
function send(method, params = {}) {
  return new Promise(res => { const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) { issues.push('EVAL: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return undefined; }
  return r.result && r.result.result ? r.result.result.value : undefined;
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(shots, name), Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}
const fileUrl = pathToFileURL(path.join(root, 'index.html')).href;
async function open(hash, tag) {
  await send('Page.navigate', { url: fileUrl + '?v=' + tag + hash });
  await sleep(900);
}
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// A 开始页
await open('', 'start');
await sleep(1400);
await shot('a-start.png');
console.log('A start state:', await ev('JSON.stringify({state:__ride.S.state, overlayHidden: document.getElementById("startOverlay").hidden})'));

// B 普通骑行 6 秒
await open('#play', 'run');
await sleep(6000);
console.log('B ride:', await ev('JSON.stringify({state:__ride.S.state, dist:+__ride.S.dist.toFixed(1), speed:+__ride.S.speed.toFixed(1), score:__ride.S.score, coffee:__ride.S.coffee, combo:__ride.S.combo, objs:__ride.S.objs.length, phase:__ride.S.phaseName})'));
await shot('b-play.png');

// C 加速 + 手动放咖啡 / 路锥
await ev('__ride.S.keys.up = true; __ride.S.objs.push({type:"coffee", x:760, y:612-210, ph:1, dead:false}); __ride.S.objs.push({type:"cone", x:900, hit:false}); __ride.S.objs.push({type:"puddle", x:1040, hit:false});');
await sleep(700);
await shot('c-action.png');
console.log('C action:', await ev('JSON.stringify({dist:+__ride.S.dist.toFixed(1), speed:+__ride.S.speed.toFixed(1), score:__ride.S.score, coffee:__ride.S.coffee, combo:__ride.S.combo, objs:__ride.S.objs.length, invuln:+__ride.S.invuln.toFixed(2), bubble:__ride.S.bubble && __ride.S.bubble.text})'));
await sleep(1500);
console.log('C later:', await ev('JSON.stringify({dist:+__ride.S.dist.toFixed(1), speed:+__ride.S.speed.toFixed(1), score:__ride.S.score, coffee:__ride.S.coffee, combo:__ride.S.combo, invuln:+__ride.S.invuln.toFixed(2), bubble:__ride.S.bubble && __ride.S.bubble.text})'));
await shot('c-action2.png');

// D 黄昏（按真实里程会碰到咖啡/障碍，交给自动）
await open('#play&d=560', 'dusk');
await sleep(2600);
console.log('D dusk:', await ev('JSON.stringify({dist:Math.floor(__ride.S.dist), speed:Math.round(__ride.S.speed), phase:__ride.S.phaseName, objs:__ride.S.objs.length})'));
await shot('d-dusk.png');

// E 夜骑
await open('#play&d=900', 'night');
await sleep(2600);
console.log('E night:', await ev('JSON.stringify({dist:Math.floor(__ride.S.dist), speed:Math.round(__ride.S.speed), phase:__ride.S.phaseName, objs:__ride.S.objs.length})'));
await shot('e-night.png');

// F 暂停
await ev('__ride.pause()');
await sleep(500);
await shot('f-pause.png');
console.log('F paused:', await ev('JSON.stringify({state:__ride.S.state, overlay:!document.getElementById("pauseOverlay").hidden})'));
await ev('__ride.resume()');
await sleep(300);
console.log('F resumed:', await ev('JSON.stringify({state:__ride.S.state, overlay:!document.getElementById("pauseOverlay").hidden})'));

// G 手机横屏
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await open('', 'mobile-start');
await sleep(1200);
await shot('g-mobile-start.png');
await open('#play', 'mobile-play');
await sleep(1800);
await shot('g-mobile-play.png');

console.log('ISSUES:', issues.length ? issues.join('\n') : 'none');
ws.close();
proc.kill();
process.exit(0);
