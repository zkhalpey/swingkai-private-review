// v8: QR lesson card decodes to the exact card; camera scan path; Bluetooth heart rate end to end with a simulated standard sensor.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const jsQR = require('jsqr'); const { PNG } = require('pngjs');
const PORT = process.argv[2];
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const URL = `http://127.0.0.1:${PORT}/index.html`; const errs = [], external = [];
  const open = async (device, init) => {
    const ctx = await browser.newContext({ ...devices[device], permissions: ['camera'] }); const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(`${device}: ${e.message}`));
    page.on('request', r => { if (!r.url().startsWith(`http://127.0.0.1:${PORT}/`)) external.push(r.url()); });
    await page.addInitScript(() => { navigator.share = undefined; }); if (init) await page.addInitScript(init);
    await page.goto(URL); await page.evaluate(() => { localStorage.clear(); sessionStorage.setItem('swingkai_preview', '1'); });
    await page.goto(URL); await page.waitForTimeout(300); return page;
  };
  const out = {};
  // coach makes a card with an edit and an added drill; QR must decode to the identical string
  const coach = await open('Galaxy S24');
  await coach.click('[data-role="coach"]');
  await coach.fill('#editCue', 'Heel centre and balls of the feet.'); await coach.click('[data-action="save-module"]');
  await coach.fill('#editTitle', 'Side-hill lie'); await coach.fill('#editCue', 'Match the slope.'); await coach.click('[data-action="add-module"]');
  await coach.click('[data-action="share-plan"]'); await coach.waitForFunction(() => document.getElementById('planOut').value.length > 0 && /ready/.test(document.getElementById('cardCoachNote').textContent));
  const card = await coach.locator('#planOut').inputValue();
  const png = PNG.sync.read(await coach.locator('#planQr canvas').screenshot());
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(decoded, 'QR did not decode'); assert.equal(decoded.data, card);
  out.qr = { cardChars: card.length, decodedMatches: true };

  // golfer: scan path with a detector that reports what the camera "sees"; fake camera stream is real getUserMedia
  const golfer = await open('Galaxy S24', `window.BarcodeDetector = class { constructor(){} async detect(){ return window.__seen ? [{ rawValue: window.__seen }] : []; } };`);
  await golfer.click('[data-tab="coach"]'); await golfer.click('[data-action="scan-plan"]');
  await golfer.waitForSelector('#scanBox:not([hidden])');
  out.cameraLive = await golfer.evaluate(() => { const v = document.getElementById('scanVideo'); return !!v.srcObject && v.srcObject.getVideoTracks()[0].readyState === 'live'; });
  assert.equal(out.cameraLive, true);
  await golfer.evaluate(c => { window.__seen = 'https://example.com/not-a-card'; setTimeout(() => { window.__seen = c; }, 600); }, card);
  await golfer.waitForSelector('#scanBox', { state: 'hidden' });
  out.scanLoaded = await golfer.locator('#cardGolferNote').innerText();
  assert.match(out.scanLoaded, /Loaded Tim’s plan/);
  out.cameraReleased = await golfer.evaluate(() => document.getElementById('scanVideo').srcObject.getTracks().every(t => t.readyState === 'ended'));
  assert.equal(out.cameraReleased, true);

  // heart rate: simulated standard heart-rate sensor (8-bit then 16-bit frames, plus an implausible value)
  await golfer.evaluate(() => {
    const ch = new EventTarget(); ch.startNotifications = async () => ch; window.__ch = ch;
    const dev = new EventTarget(); dev.name = 'Sim HR <b>strap</b>'; dev.gatt = { connect: async () => ({ getPrimaryService: async n => { if (n !== 'heart_rate') throw Error('svc'); return { getCharacteristic: async c => { if (c !== 'heart_rate_measurement') throw Error('chr'); return ch; } }; } }), disconnect() { dev.dispatchEvent(new Event('gattserverdisconnected')); } };
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async o => { window.__filters = o; return dev; } }, configurable: true });
    window.__beat = (bpm, wide) => { const dv = new DataView(new ArrayBuffer(wide ? 3 : 2)); if (wide) { dv.setUint8(0, 1); dv.setUint16(1, bpm, true); } else { dv.setUint8(0, 0); dv.setUint8(1, bpm); } Object.defineProperty(ch, 'value', { value: dv, configurable: true }); const e = new Event('characteristicvaluechanged'); ch.dispatchEvent(e); };
  });
  await golfer.click('[data-tab="home"]'); await golfer.click('[data-action="start-plan"]');
  await golfer.click('[data-action="connect-hr"]');
  out.hrNote = await golfer.locator('#hrNote').innerText();
  assert.match(out.hrNote, /Connected: Sim HR <b>strap<\/b>/); assert.equal(await golfer.locator('#hrNote b').count(), 0);
  assert.deepEqual(await golfer.evaluate(() => window.__filters), { filters: [{ services: ['heart_rate'] }] });
  await golfer.evaluate(() => window.__beat(71)); assert.equal(await golfer.locator('#hrShow').innerText(), '71 bpm');   // before the set: shown, not recorded
  await golfer.click('#beginBtn');
  const n = +(await golfer.locator('#beginBtn').innerText().catch(() => '0')).replace(/\D/g, '') || await golfer.evaluate(() => +document.getElementById('repOf').textContent.replace(/\D/g, ''));
  await golfer.evaluate(() => { [96, 104, 250, 118].forEach(b => window.__beat(b, b > 110)); });
  assert.equal(await golfer.locator('#hrBpm').innerText(), '118 bpm');
  for (let i = 0; i < n; i++) await golfer.click('[data-action="complete-rep"]');
  await golfer.evaluate(() => window.__beat(140));                                                                        // after the set: not recorded
  await golfer.click('[data-action="save-session"]');
  out.savedHr = await golfer.evaluate(() => JSON.parse(localStorage.getItem('swingkai_state_v1')).sessions.at(-1).hr);
  assert.deepEqual(out.savedHr, { avg: 106, peak: 118, n: 3 });
  out.log = (await golfer.locator('#reflectLog').innerText()).replace(/\s*\n\s*/g, ' | ');
  assert.match(out.log, /heart rate avg 106, peak 118/);
  // reflections card never carries heart rate
  await golfer.click('[data-tab="coach"]'); await golfer.click('[data-action="share-reflections"]'); await golfer.waitForFunction(() => document.getElementById('reflOut').value.length > 0);
  const refl = await golfer.locator('#reflOut').inputValue();
  const body = refl.split('.')[1]; const rawb = Buffer.from(body.replace(/^~/, '').replace(/-/g, '+').replace(/_/g, '/'), 'base64'); const payload = JSON.parse((body[0] === '~' ? require('node:zlib').inflateRawSync(rawb) : rawb).toString());
  assert.equal(payload.sessions.length, 1); assert.equal('hr' in payload.sessions[0], false); assert.doesNotMatch(JSON.stringify(payload), /106|118/);
  out.reflectionCardHasHr = false;
  // disconnect
  await golfer.click('[data-tab="practice"]'); await golfer.click('[data-action="connect-hr"]');
  assert.equal(await golfer.locator('#hrShow').innerText(), '–');

  // iPhone web: no Bluetooth, no detector -> plain guidance, no crash
  const iphone = await open('iPhone 14', `delete Navigator.prototype.bluetooth; delete window.BarcodeDetector;`);
  await iphone.click('[data-action="start-plan"]'); await iphone.click('[data-action="connect-hr"]');
  out.iphoneHr = await iphone.locator('#hrNote').innerText(); assert.match(out.iphoneHr, /SwingKai app on iPhone/);
  await iphone.click('[data-tab="coach"]'); await iphone.click('[data-action="scan-plan"]');
  assert.match(await iphone.locator('#cardGolferNote').innerText(), /Paste the card instead/);

  // native shell: gate is skipped and tempo uses the native haptics plugin
  const native = await browser.newContext({ ...devices['iPhone 14'] }); const np = await native.newPage(); np.on('pageerror', e => errs.push('native: ' + e.message));
  await np.addInitScript(() => { window.__hap = []; window.__ble = { calls: [], L: {} };
    const BluetoothLe = { initialize: async o => { window.__ble.calls.push(['initialize', o]); }, requestDevice: async o => { window.__ble.calls.push(['requestDevice', o]); return { deviceId: 'AA:BB', name: 'Native strap' }; },
      addListener: async (k, f) => { window.__ble.L[k] = f; return { remove() { delete window.__ble.L[k]; } }; }, connect: async o => { window.__ble.calls.push(['connect', o]); },
      startNotifications: async o => { window.__ble.calls.push(['startNotifications', o]); }, disconnect: async o => { window.__ble.calls.push(['disconnect', o]); } };
    const CapacitorBarcodeScanner = { scanBarcode: async o => { window.__scanOpts = o; return { ScanResult: window.__scanResult, format: 0 }; } };
    window.Capacitor = { isNativePlatform: () => true, Plugins: { Haptics: { impact: async o => { window.__hap.push(o.style); } }, BluetoothLe, CapacitorBarcodeScanner } }; });
  await np.goto(URL); assert.equal(await np.locator('#gate').isHidden(), true);
  await np.click('[data-action="start-plan"]'); await np.check('#tempoToggle'); await np.click('#beginBtn'); await np.click('[data-action="play-tempo"]'); await np.waitForTimeout(1500);
  out.nativeHaptics = await np.evaluate(() => window.__hap); assert.deepEqual(out.nativeHaptics, ['MEDIUM', 'MEDIUM', 'HEAVY']);
  // native Bluetooth heart rate through the plugin contract (hex-string notifications)
  await np.click('[data-action="reset-session"]', { force: true }).catch(() => {});
  await np.goto(URL); await np.click('[data-action="start-plan"]'); await np.click('[data-action="connect-hr"]'); await np.waitForTimeout(200);
  assert.match(await np.locator('#hrNote').innerText(), /Connected: Native strap/);
  const K = 'notification|AA:BB|0000180d-0000-1000-8000-00805f9b34fb|00002a37-0000-1000-8000-00805f9b34fb';
  await np.click('#beginBtn'); await np.evaluate(k => { ['0058', '0060', '016800'].forEach(v => window.__ble.L[k]({ value: v })); }, K);
  assert.equal(await np.locator('#hrBpm').innerText(), '104 bpm');
  const reps = await np.evaluate(() => +document.getElementById('repOf').textContent.replace(/\D/g, ''));
  for (let i = 0; i < reps; i++) await np.click('[data-action="complete-rep"]');
  await np.click('[data-action="save-session"]');
  out.nativeHr = await np.evaluate(() => JSON.parse(localStorage.getItem('swingkai_state_v1')).sessions.at(-1).hr); assert.deepEqual(out.nativeHr, { avg: 96, peak: 104, n: 3 });
  out.nativeBleCalls = await np.evaluate(() => window.__ble.calls.map(c => c[0])); assert.deepEqual(out.nativeBleCalls, ['initialize', 'requestDevice', 'connect', 'startNotifications']);
  // native QR scan through the scanner plugin
  await np.evaluate(c => { window.__scanResult = c; }, card); await np.click('[data-tab="coach"]'); await np.click('[data-action="scan-plan"]'); await np.waitForTimeout(400);
  assert.match(await np.locator('#cardGolferNote').innerText(), /Loaded Tim’s plan/); assert.equal(await np.evaluate(() => window.__scanOpts.hint), 0);
  for (const f of ['privacy.html', 'terms.html', 'support.html']) assert.equal((await np.goto(`http://127.0.0.1:${PORT}/${f}`)).status(), 200);

  assert.deepEqual(errs, []); assert.deepEqual(external, []);
  console.log(JSON.stringify(out, null, 1)); console.log('E2E_V8_PASS'); await browser.close();
})().catch(e => { console.error('E2E_V8_FAIL', e); process.exit(1); });
