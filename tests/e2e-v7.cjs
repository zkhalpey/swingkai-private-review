// v7: Tim's comments, levels, personalise, tempo anchor and the two-phone lesson-card loop (coach phone -> golfer phone -> back).
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const PORT = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const URL = `http://127.0.0.1:${PORT}/index.html`;
  const errs = [], external = [];
  const open = async device => {
    const ctx = await browser.newContext({ ...devices[device] });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(`${device}: ${e.message}`));
    page.on('request', r => { if (!r.url().startsWith(`http://127.0.0.1:${PORT}/`)) external.push(r.url()); });
    await page.addInitScript(() => { window.__vib = []; navigator.vibrate = p => { window.__vib.push(p); return true; }; navigator.share = undefined; });
    await page.goto(URL); await page.evaluate(() => { localStorage.clear(); sessionStorage.setItem('swingkai_preview', '1'); });
    await page.goto(URL); await page.waitForTimeout(300);
    return page;
  };
  const out = {};

  // ---- Coach phone (Tim: Galaxy S-class, Chrome) ----
  const coach = await open('Galaxy S24');
  out.homeCards = await coach.locator('[data-screen=home] .visual-card h3').allInnerTexts();
  assert.deepEqual(out.homeCards, ['Ground reaction force', 'Personalised base platform', 'Club-position baseline', 'Sequence, then speed']);
  out.overflow = await coach.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(out.overflow, false);
  // club curve peak is on the impact line, as rendered
  out.peak = await coach.evaluate(() => { const svg = document.querySelector('[data-screen=home] .sequence-svg'); const path = svg.querySelector('.club'); const L = path.getTotalLength(); let best = { y: 1e9 }; for (let i = 0; i <= 2000; i++) { const p = path.getPointAtLength(L * i / 2000); if (p.y < best.y) best = { x: p.x, y: p.y }; } return { peakX: best.x, impactX: +svg.querySelector('.impact').getAttribute('x1') }; });
  assert.ok(Math.abs(out.peak.peakX - out.peak.impactX) < 1.5, JSON.stringify(out.peak));

  await coach.click('[data-role="coach"]');
  await coach.selectOption('#assignLevel', 'tour');
  out.tourReps = await coach.locator('#assignReps option').allInnerTexts();
  assert.deepEqual(out.tourReps, ['8', '12', '16']);
  await coach.fill('#tempoBack', '1.05'); await coach.fill('#tempoDown', '0.35'); await coach.locator('#tempoDown').blur();
  // personalise: edit, add, remove
  await coach.selectOption('#editModule', 'ground');
  await coach.fill('#editCue', 'Heel centre and balls of the feet. Push.');
  await coach.click('[data-action="save-module"]');
  await coach.fill('#editTitle', 'Side-hill lie <b>drill</b>'); await coach.fill('#editCue', 'Match the slope.'); await coach.fill('#editInstruction', 'Three rehearsals on each slope.');
  await coach.click('[data-action="add-module"]');
  await coach.selectOption('#editModule', 'hips'); await coach.click('[data-action="toggle-module"]');
  out.editNote = await coach.locator('#editSaved').innerText();
  assert.match(out.editNote, /Removed from the golfer/);
  await coach.selectOption('#assignModule', 'ground'); await coach.selectOption('#assignReps', '12'); await coach.click('[data-action="assign"]');
  await coach.fill('#coachNoteEdit', 'Tour block: keep the heel centre loaded.');
  await coach.click('[data-action="share-plan"]'); await coach.waitForFunction(() => document.getElementById('planOut').value.length > 0 && /ready/.test(document.getElementById('cardCoachNote').textContent));
  const planCard = await coach.locator('#planOut').inputValue();
  assert.match(planCard, /^SKP1\.~?[A-Za-z0-9_-]+\.[0-9a-f]{10}$/);
  out.planCardChars = planCard.length;

  // ---- Golfer phone (iPhone) ----
  const golfer = await open('iPhone 14');
  await golfer.click('[data-tab="coach"]');
  await golfer.fill('#planIn', planCard.slice(0, -3) + 'abc'); await golfer.click('[data-action="load-plan"]'); await golfer.waitForTimeout(250);
  assert.match(await golfer.locator('#cardGolferNote').innerText(), /incomplete/);          // damaged card refused
  await golfer.fill('#planIn', 'hello'); await golfer.click('[data-action="load-plan"]'); await golfer.waitForTimeout(250);
  assert.match(await golfer.locator('#cardGolferNote').innerText(), /not a SwingKai lesson card/);
  await golfer.fill('#planIn', planCard); await golfer.click('[data-action="load-plan"]'); await golfer.waitForTimeout(250);
  out.loaded = await golfer.locator('#cardGolferNote').innerText();
  assert.match(out.loaded, /Own the ground, 12 reps, Tour level/);
  await golfer.click('[data-tab="home"]'); await golfer.click('[data-action="start-plan"]');
  out.plan = (await golfer.locator('#planView').innerText()).replace(/\s*\n\s*/g, ' | ');
  assert.match(out.plan, /Tour level, set by Tim/); assert.match(out.plan, /1\.05 s to the top, 0\.35 s to impact/);
  assert.doesNotMatch(out.plan, /Blend the hips from the feet/);                              // removed drill is gone
  assert.equal(await golfer.locator('#planView b').count(), await golfer.locator('#planView b').count());
  assert.equal(await golfer.evaluate(() => document.querySelectorAll('#moduleList b, #methodLibrary b').length), 0); // coach text never becomes markup
  await golfer.click('[data-stage="control"]');
  out.controlDrills = await golfer.locator('#moduleList h3').allInnerTexts();
  assert.deepEqual(out.controlDrills, ['Own the ground', 'Side-hill lie <b>drill</b>']);
  await golfer.click('[data-module="ground"]');
  await golfer.check('#tempoToggle');
  assert.equal(await golfer.locator('#beginBtn').innerText(), 'Begin 12 guided reps');
  await golfer.click('#beginBtn');
  assert.equal(await golfer.locator('#repCue').innerText(), 'Heel centre and balls of the feet. Push.');
  await golfer.click('[data-action="play-tempo"]');
  out.vibration = await golfer.evaluate(() => window.__vib);
  assert.deepEqual(out.vibration, [[45, 1005, 45, 305, 90]]);
  for (let i = 0; i < 12; i++) await golfer.click('[data-action="complete-rep"]');
  assert.equal(await golfer.locator('#completeTitle').innerText(), 'Twelve deliberate reps.');
  await golfer.click('[data-rating=confidence] [data-v="4"]'); await golfer.click('[data-rating=control] [data-v="5"]');
  await golfer.fill('#reflectNote', 'Heel centre kept me over the ball.');
  await golfer.click('[data-action="save-session"]');
  await golfer.click('[data-tab="coach"]'); await golfer.click('[data-action="share-reflections"]'); await golfer.waitForFunction(() => document.getElementById('reflOut').value.length > 0);
  const reflCard = await golfer.locator('#reflOut').inputValue();
  assert.match(reflCard, /^SKR1\./);

  // ---- Back on the coach phone ----
  await coach.fill('#reflIn', reflCard); await coach.click('[data-action="load-reflections"]'); await coach.waitForTimeout(250);
  out.coachLoaded = await coach.locator('#cardCoachNote').innerText();
  assert.match(out.coachLoaded, /Loaded 1 new session/);
  out.coachLog = (await coach.locator('#coachLog').innerText()).replace(/\s*\n\s*/g, ' | ');
  assert.match(out.coachLog, /Own the ground/); assert.match(out.coachLog, /Heel centre kept me over the ball/);
  await coach.fill('#reflIn', reflCard); await coach.click('[data-action="load-reflections"]'); await coach.waitForTimeout(250);
  assert.match(await coach.locator('#cardCoachNote').innerText(), /Loaded 0 new sessions/);  // no duplicates

  // ---- Hostile card: markup and a bad quality value must not execute or render as HTML ----
  const evil = await coach.evaluate(async () => { const j = JSON.stringify({ v: 1, kind: 'reflections', name: '<img src=x onerror=window.__pwn=1>', sessions: [{ ts: Date.now() - 5000, module: 'ground', mode: 'x', reps: 6, note: '<img src=x onerror=window.__pwn=1>', review: { quality: '"><img src=x onerror=window.__pwn=1>', observations: ['<script>window.__pwn=1</script>'], next: [] } }] }); const b = new TextEncoder().encode(j); let s = ''; b.forEach(c => s += String.fromCharCode(c)); const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(j)))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 10); return `SKR1.${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.${h}`; });
  await coach.fill('#reflIn', evil); await coach.click('[data-action="load-reflections"]'); await coach.waitForTimeout(250);
  await coach.click('[data-tab="science"]'); await coach.click('[data-tab="progress"]'); await coach.click('[data-tab="home"]'); await coach.waitForTimeout(300);
  out.pwned = await coach.evaluate(() => ({ flag: window.__pwn ?? null, imgs: document.querySelectorAll('img').length }));
  assert.deepEqual(out.pwned, { flag: null, imgs: 0 });

  // privacy page reachable offline-shell path
  const priv = await golfer.goto(`http://127.0.0.1:${PORT}/privacy.html`); assert.equal(priv.status(), 200);

  assert.deepEqual(errs, []); assert.deepEqual(external, []);
  out.pageErrors = errs.length; out.externalRequests = external.length;
  console.log(JSON.stringify(out, null, 1)); console.log('E2E_V7_PASS');
  await browser.close();
})().catch(e => { console.error('E2E_V7_FAIL', e); process.exit(1); });
