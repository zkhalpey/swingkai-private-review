import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const rx = s => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

test('review exposes a complete golfer journey', () => {
  for (const marker of [
    'id="greeting"', 'Start today’s session', 'Your lesson plan', 'Kinetic Swing System',
    'Base, Control, Sequence, Transfer', 'Guided practice', 'Mark rep complete', 'Session complete',
    'What did you notice?', 'Save and view progress', 'Your progress', 'Reflection log', 'Coach feedback',
  ]) assert.match(html, rx(marker));
});

test('all nine Kinetic Swing System modules and four stages are present', () => {
  for (const m of ['Build the base', 'Find position of strength', 'Own the ground', 'Blend the hips from the feet',
    'Keep the transition organised', 'Sequence, then speed', 'Deliver through impact', 'Turn coaching into practice',
    'Build continual improvement']) assert.match(html, rx(m));
  for (const s of ["id:'base'", "id:'control'", "id:'sequence'", "id:'transfer'"]) assert.match(html, rx(s));
  for (const mode of ['Demonstration', 'Animation', 'Reaction', 'Reflection']) assert.match(html, rx(mode));
  assert.match(html, /Press down\. The ground pushes up\./);
  assert.match(html, /Personalised base platform/);
  assert.match(html, /Club-position baseline/);
});

test('coach stays in control: coach view, assignment and progression ledger', () => {
  for (const marker of ['data-role="coach"', 'data-role="golfer"', 'data-action="assign"', 'data-action="advance"',
    'Progression ledger', 'No automated promotion', 'Advancing is your call']) assert.match(html, rx(marker));
  assert.doesNotMatch(html, /Coach hypothesis for Tim to confirm tomorrow/);
});

test('review restores clip-derived visuals and an evidence layer', () => {
  for (const marker of ['data-visual="ground-interaction"', 'data-visual="base-platform"', 'data-visual="club-position"',
    'data-visual="kinematic-sequence"', 'Original SwingKai motion study', 'Science behind the cue',
    'PMID 41653371', 'PMID 35736831', 'PMID 38419912', 'PMID 30698499', 'PMID 22900407', 'PMID 37952707',
    'Supported principle', 'Coach hypothesis']) assert.match(html, rx(marker));
});

test('public review contains no private Tim media and no remote assets', () => {
  assert.doesNotMatch(html, /<video\b/i);
  assert.doesNotMatch(html, /source-intake|20260613_|20260808_|20210427_|20260801_|20260728_/i);
  const remote = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('https://pubmed.ncbi.nlm.nih.gov/'));
  assert.deepEqual(remote, []);
});

test('review keeps the five-tab product navigation contract', () => {
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  const tabs = [...nav.matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(tabs, ['home', 'practice', 'science', 'progress', 'coach']);
});

test('state machine hooks exist and the build claims no measurement it cannot make', () => {
  for (const hook of ['data-action="start-plan"', 'data-action="begin-reps"', 'data-action="complete-rep"', 'data-action="save-session"']) assert.match(html, rx(hook));
  assert.match(html, /No force score from phone video/);
  assert.match(html, /localStorage/);
  assert.doesNotMatch(html, /AI swing score|validated technique score|handicap improvement guaranteed|efficiency %/i);
});

test('mobile preview is installable as a standalone PWA', async () => {
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="\.\/icons\/apple-touch-icon\.png">/);
  assert.match(html, /navigator\.serviceWorker\.register\('\.\/sw\.js'\)/);
  const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'SwingKai');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192', '512x512']);
  const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /manifest\.webmanifest/);
  assert.match(sw, /swingkai-product-preview-v8/);
  assert.doesNotMatch(sw, /source-intake|api\//i);
});

test('Tim review comments of 21 Oct are implemented', () => {
  // 1. Ground reaction force, side profile, heel centre and balls of the feet, centre of mass
  for (const marker of ['<h3>Ground reaction force</h3>', 'Heel center', 'Balls of feet', 'Center of mass', 'the app shows no force numbers'])
    assert.match(html, rx(marker));
  // 2. Club positions exactly as Tim gave them
  for (const marker of ['Putter and wedges at center, grip end pointing at your belly button', '9 iron through 3 wood, ball on the ground, 2 inches forward of center',
    'Driver at the instep of the target foot', 'Putt-chip at the instep of the trail foot', 'true loft of the club at impact']) assert.match(html, rx(marker));
  const cx = pos => +html.match(new RegExp(`data-pos="${pos}" cx="(\\d+)"`))[1];
  assert.ok(cx('putt-chip') < cx('wedge') && cx('wedge') < cx('iron-wood') && cx('iron-wood') < cx('driver'));
  // 3. The club curve peaks on the impact line, in both places it is drawn
  const impacts = [...html.matchAll(/<line class="impact" x1="(\d+)"/g)].map(m => +m[1]);
  const clubs = [...html.matchAll(/class="curve club" data-peak-x="(\d+)" d="M[\d ]+C[\d ]+ (\d+) (\d+) C/g)];
  assert.equal(impacts.length, 2); assert.equal(clubs.length, 2);
  for (const [i, c] of clubs.entries()) { assert.equal(+c[1], impacts[i]); assert.equal(+c[2], impacts[i]); }
  const peak = cls => +html.match(new RegExp(`class="curve ${cls}"[^>]* d="M[\\d ]+C[\\d ]+ (\\d+) \\d+ C`))[1];
  assert.ok(peak('hips') < peak('torso') && peak('torso') < peak('arms') && peak('arms') < 230);
});

test('levels, coach personalisation, lesson cards and tempo anchor exist and stay inside the evidence boundary', () => {
  for (const marker of ["id:'beginner'", "id:'intermediate'", "id:'scratch'", "id:'tour'", 'id="assignLevel"',
    'data-action="save-module"', 'data-action="restore-module"', 'data-action="toggle-module"', 'data-action="add-module"',
    'data-action="share-plan"', 'data-action="load-plan"', 'data-action="share-reflections"', 'data-action="load-reflections"',
    'data-action="play-tempo"', 'It does not measure your swing', 'it is not a signature', 'No single tempo is right for every golfer',
    'href="./privacy.html"']) assert.match(html, rx(marker));
  assert.doesNotMatch(html, /tamper-proof|encrypted card|ideal tempo|correct tempo/i);
});

test('v8: heart rate, ROK naming, QR cards and store pages stay honest', async () => {
  for (const marker of ['data-action="connect-hr"', "services:['heart_rate']", 'ROK Band and ROK Ring: planned for cardiovascular monitoring during practice. Not connected in this build.',
    'SwingKai is not a medical device and does not detect heart conditions', 'data-action="scan-plan"', 'data-action="scan-reflections"', 'src="./qr.js"',
    'href="./terms.html"', 'href="./support.html"', '.map(({hr,...rest})=>rest)']) assert.match(html, rx(marker));
  assert.doesNotMatch(html, /ROK Band connected|ROK Ring connected|detects? (arrhythmia|atrial|AFib)|diagnos|ECG|blood pressure|heart health score|safe heart rate/i);
  for (const f of ['privacy.html', 'terms.html', 'support.html', 'qr.js']) assert.ok((await readFile(new URL('../' + f, import.meta.url), 'utf8')).length > 500);
});
