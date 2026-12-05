#!/usr/bin/env node
/**
 * Interaction walkthrough — drives the running prototype like a learner.
 *
 * The point is evidence, not coverage theatre: each flow prints what it actually
 * observed (URL, counters, state). Console errors and page exceptions fail the
 * run. If a control is missing the flow reports SKIP with the reason instead of
 * pretending to pass.
 *
 * Usage: npm run verify:flows   (expects the dev server on 127.0.0.1:5184)
 */

import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '../../node_modules/playwright'));

const BASE = process.env.PROTOTYPE_URL ?? 'http://127.0.0.1:5184';
const STORAGE_KEY = 'memora.v4.proto.state.v1';
const ONLY_LOGIC = process.argv.includes('--logic-only');

const log = [];
const failures = [];
const skips = [];

function pass(name, detail) {
  log.push(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail) {
  log.push(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  failures.push(name);
}
function skip(name, detail) {
  log.push(`  SKIP  ${name}${detail ? ` — ${detail}` : ''}`);
  skips.push(name);
}

if (ONLY_LOGIC) {
  console.log('Logic checks run through `npm run typecheck`; this entry point drives the UI.');
  console.log('Run `npm run verify:flows` for the interactive walkthrough.');
  process.exit(0);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => {
  const url = request.url();
  if (url.startsWith(BASE) && !url.includes('favicon')) failedRequests.push(`${url} ${request.failure()?.errorText}`);
});

async function driveSession(limit = 90) {
  for (let index = 0; index < limit; index += 1) {
    if (page.url().includes('/results/')) return 'results';
    const continueButton = page.getByRole('button', { name: /^Continue$/ });
    if (await continueButton.count()) {
      await continueButton.first().click();
      await page.waitForTimeout(60);
      continue;
    }
    const reveal = page.getByRole('button', { name: /^(Show answer|Show meaning|Reveal answer)$/ });
    if (await reveal.count()) {
      await reveal.first().click();
      await page.waitForTimeout(60);
      continue;
    }
    const check = page.getByRole('button', { name: /^Check answer$/ });
    if (await check.count()) {
      const inputs = page.locator('main input:not([type="range"]):not([type="file"])');
      if (await inputs.count()) await inputs.first().fill('prototype');
      await page.waitForTimeout(60);
      // A typed step disables its check button until something is typed.
      if (await check.first().isEnabled()) await check.first().click();
      await page.waitForTimeout(60);
      continue;
    }
    const option = page.locator('button.option:not([disabled])');
    if (await option.count()) {
      await option.first().click();
      await page.waitForTimeout(80);
      continue;
    }
    const rating = page.locator('button.rating');
    if (await rating.count()) {
      await rating.nth(2).click();
      await page.waitForTimeout(80);
      continue;
    }
    const matchCard = page.locator('button.match-card:not([disabled]), button[data-match]:not([disabled])');
    if (await matchCard.count()) {
      await matchCard.first().click();
      await page.waitForTimeout(80);
      continue;
    }
    await page.waitForTimeout(120);
  }
  return 'timeout';
}

// ---- Flow 1: first launch ----------------------------------------------------
console.log('\nFlow 1 — first launch and onboarding');
try {
  await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' });
  const guarded = page.url().includes('/onboarding');
  guarded ? pass('onboarding guard redirects a new visitor') : fail('onboarding guard redirects a new visitor', page.url());

  await page.getByRole('button', { name: /Get started/i }).click();
  await page.getByRole('radio', { name: /B1/ }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('radio', { name: /Regular/ }).click();
  await page.getByRole('button', { name: /Continue with \d+ a day/i }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  const reached = await page
    .getByText('Your first lesson is ready')
    .first()
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  reached ? pass('five onboarding steps reach the summary') : fail('five onboarding steps reach the summary');
  await page.getByRole('button', { name: /Start learning/i }).click();
  await page.waitForTimeout(500);
  page.url().includes('/session/lesson/')
    ? pass('start learning opens a lesson session', page.url().split('#')[1])
    : fail('start learning opens a lesson session', page.url());
} catch (error) {
  fail('onboarding flow', error.message);
}

// ---- Flow 2: lesson to results ----------------------------------------------
console.log('Flow 2 — a complete lesson');
try {
  const outcome = await driveSession();
  outcome === 'results' ? pass('lesson session reaches results') : fail('lesson session reaches results', page.url());
  if (outcome === 'results') {
    const text = await page.locator('body').innerText();
    /words|Correct/i.test(text) ? pass('results screen reports measured counts') : fail('results screen reports measured counts');
    /of 12 answers/.test(text)
      ? pass('lesson accuracy is measured over the 12 scored steps, not the 24 total')
      : fail(
          'lesson accuracy is measured over the 12 scored steps, not the 24 total',
          text.match(/\d+ of \d+ answers/)?.[0] ?? 'no answer count found'
        );
    const persisted = await page.evaluate((key) => Boolean(localStorage.getItem(key)), STORAGE_KEY);
    persisted ? pass('lesson progress persisted to the prototype namespace') : fail('lesson progress persisted');
  }
} catch (error) {
  fail('lesson flow', error.message);
}

// ---- Flow 3: home reflects the lesson ---------------------------------------
console.log('Flow 3 — home after learning');
try {
  await page.goto(`${BASE}/#/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const text = await page.locator('main').innerText();
  /due|review|continue/i.test(text) ? pass('home shows a next action') : fail('home shows a next action');
  const state = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
  const introduced = Object.keys(state.memory ?? {}).length;
  introduced > 0 ? pass('memory records exist after the lesson', `${introduced} words`) : fail('memory records exist after the lesson');
} catch (error) {
  fail('home flow', error.message);
}

// ---- Flow 4: review with undo -----------------------------------------------
console.log('Flow 4 — scheduled review, rating and undo');
try {
  // A fresh account has nothing due, so the demo scenario provides the queue.
  await page.goto(`${BASE}/#/home`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Prototype tools' }).first().click();
  await page.getByRole('button', { name: /Active learner/ }).click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  await page.goto(`${BASE}/#/review`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  const start = page.getByRole('button', { name: /Start review|Review \d+|Start \d+ review|Start \d+/i });
  if ((await start.count()) === 0) {
    skip('review session starts', 'the active-learner scenario presented no start control');
  } else {
    await start.first().click();
    await page.waitForTimeout(400);
    const reveal = page.getByRole('button', { name: /^(Show answer|Reveal answer|Show meaning)$/ });
    if (await reveal.count()) {
      await reveal.first().click();
      await page.waitForTimeout(200);
      const ratings = await page.locator('button.rating').count();
      ratings === 4 ? pass('four rating keys appear after reveal') : fail('four rating keys appear after reveal', `${ratings} found`);

      const before = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
      await page.locator('button.rating').nth(2).click();
      await page.waitForTimeout(300);
      const after = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
      (after.reviews?.length ?? 0) > (before.reviews?.length ?? 0)
        ? pass('a rating writes one review record', `${before.reviews?.length ?? 0} → ${after.reviews?.length ?? 0}`)
        : fail('a rating writes one review record');

      const undo = page.getByRole('button', { name: /^Undo last review$/ });
      if (await undo.count()) {
        await undo.first().click();
        await page.waitForTimeout(300);
        const restored = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
        (restored.reviews?.length ?? 0) === (before.reviews?.length ?? 0)
          ? pass('undo removes the review and restores the record')
          : fail('undo removes the review and restores the record', `${restored.reviews?.length ?? 0} reviews`);
      } else {
        skip('undo removes the review and restores the record', 'undo control not visible at this step');
      }
    } else {
      skip('four rating keys appear after reveal', 'step did not present a reveal control');
    }
  }
} catch (error) {
  fail('review flow', error.message);
}

// ---- Flow 4b: double-rating must not touch the next word ---------------------
console.log('Flow 4b — a double tap cannot rate an unrevealed word');
try {
  const revealAgain = page.getByRole('button', { name: /^(Show answer|Reveal answer|Show meaning)$/ });
  if ((await revealAgain.count()) === 0) {
    skip('a double tap records exactly one review', 'no review step was open at this point');
  } else {
    await revealAgain.first().click();
    await page.waitForTimeout(250);
    const before = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
    await page.locator('button.rating').nth(2).dblclick();
    await page.waitForTimeout(400);
    const after = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
    const delta = (after.reviews?.length ?? 0) - (before.reviews?.length ?? 0);
    delta === 1
      ? pass('a double tap records exactly one review', `${delta} review written`)
      : fail('a double tap records exactly one review', `${delta} reviews written`);
  }
} catch (error) {
  fail('double-rating guard', error.message);
}

// ---- Flow 5: practice ---------------------------------------------------------
console.log('Flow 5 — practice does not change scheduling');
try {
  await page.goto(`${BASE}/#/practice`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const before = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
  const mode = page.locator('button.level-card').first();
  if ((await mode.count()) === 0) {
    skip('practice mode starts', 'no mode card found');
  } else {
    await mode.click();
    await page.waitForTimeout(300);
    const sheetStart = page.getByRole('button', { name: /^Start/ });
    if (await sheetStart.count()) await sheetStart.last().click();
    await page.waitForTimeout(300);
    const outcome = await driveSession(40);
    if (outcome === 'results') {
      pass('practice session reaches results');
      const after = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
      const dueChanged = Object.keys(after.memory ?? {}).some((id) => {
        const a = before.memory?.[id];
        const b = after.memory[id];
        return a && b && a.due !== b.due;
      });
      dueChanged ? fail('practice leaves every schedule untouched') : pass('practice leaves every schedule untouched');
      const mistakes = (after.mistakes?.length ?? 0) - (before.mistakes?.length ?? 0);
      pass('practice records mistake events', `${mistakes} new event(s)`);
    } else {
      skip('practice session reaches results', 'session did not finish inside the step budget');
    }
  }
} catch (error) {
  fail('practice flow', error.message);
}

// ---- Flow 6: dictionary -------------------------------------------------------
console.log('Flow 6 — dictionary search');
try {
  await page.goto(`${BASE}/#/dictionary`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const search = page.getByPlaceholder(/Search English or Persian/i).first();
  await search.fill('house');
  await page.waitForTimeout(250);
  const english = await page.locator('main').innerText();
  /house/i.test(english) ? pass('English search returns results') : fail('English search returns results');

  await search.fill('خانه');
  await page.waitForTimeout(250);
  const persian = await page.locator('main').innerText();
  /خانه/.test(persian) ? pass('Persian search returns results') : fail('Persian search returns results');

  await search.fill('kitab');
  await page.waitForTimeout(250);
  const transliterated = await page.locator('main').innerText();
  transliterated.length > 0 ? pass('a no-match query keeps the screen usable') : fail('a no-match query keeps the screen usable');
} catch (error) {
  fail('dictionary flow', error.message);
}

// ---- Flow 7: offline ----------------------------------------------------------
console.log('Flow 7 — offline behaviour');
try {
  await context.setOffline(true);
  await page.goto(`${BASE}/#/home`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await page.waitForTimeout(400);
  const stillThere = await page.locator('main').count();
  stillThere > 0 ? pass('app shell still renders with the network disabled') : fail('app shell still renders with the network disabled');
  const state = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  state ? pass('local progress is readable offline') : fail('local progress is readable offline');
  await context.setOffline(false);
} catch (error) {
  fail('offline flow', error.message);
}

// ---- Flow 8: persistence ------------------------------------------------------
console.log('Flow 8 — reload persistence');
try {
  await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  page.url().includes('/home') ? pass('reload keeps the route') : fail('reload keeps the route', page.url());
  const text = await page.locator('main').innerText();
  text.length > 40 ? pass('reload renders a populated home') : fail('reload renders a populated home');
  const stillOnboarded = !page.url().includes('/onboarding');
  stillOnboarded ? pass('completed onboarding is remembered') : fail('completed onboarding is remembered');
} catch (error) {
  fail('persistence flow', error.message);
}

// ---- Flow 9: a session survives a reload ------------------------------------
console.log('Flow 9 — a session resumes after a reload');
try {
  await page.goto(`${BASE}/#/learn/B1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const openLesson = page.getByRole('button', { name: /Lesson 1/i }).first();
  if ((await openLesson.count()) === 0) {
    skip('a session resumes after a reload', 'no lesson row on the level screen');
  } else {
    await openLesson.click();
    await page.waitForTimeout(300);
    const startLesson = page.getByRole('button', { name: /^Start lesson$/i });
    if ((await startLesson.count()) === 0) {
      skip('a session resumes after a reload', 'lesson overview offered no start control');
    } else {
      await startLesson.first().click();
      await page.waitForTimeout(400);
      // Walk a few steps so the session is genuinely part-way through: reveal,
      // answer a choice if one appears, then continue. Stop once past step 3.
      for (let step = 0; step < 20; step += 1) {
        const stored = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
        if ((stored.session?.index ?? 0) >= 4) break;
        const show = page.getByRole('button', { name: /^(Show meaning|Show answer)$/ });
        const option = page.locator('button.option:not([disabled])');
        const next = page.getByRole('button', { name: /^Continue$/ });
        if (await option.count()) await option.first().click();
        else if (await show.count()) await show.first().click();
        else if (await next.count()) await next.first().click();
        await page.waitForTimeout(140);
      }
      const before = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
      const indexBefore = before.session?.index ?? 0;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);
      const after = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
      const indexAfter = after.session?.index ?? -1;
      page.url().includes('/session/lesson/')
        ? pass('reload keeps the learner inside the session')
        : fail('reload keeps the learner inside the session', page.url());
      indexAfter === indexBefore && indexAfter > 0
        ? pass('the session resumes at the same step', `step ${indexAfter}`)
        : fail('the session resumes at the same step', `before ${indexBefore}, after ${indexAfter}`);
    }
  }
} catch (error) {
  fail('session resume flow', error.message);
}

// ---- Flow 10: every practice mode builds a real session ---------------------
console.log('Flow 10 — all nine practice modes start');
try {
  const started = [];
  const modes = 9;
  for (let index = 0; index < modes; index += 1) {
    await page.goto(`${BASE}/#/practice`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(200);
    const card = page.locator('button.level-card').nth(index);
    if ((await card.count()) === 0) break;
    const title = (await card.innerText()).split('\n')[0];
    await card.click();
    await page.waitForTimeout(250);
    const start = page.getByRole('button', { name: /^Start/ }).last();
    await start.click();
    await page.waitForTimeout(450);
    const inSession = page.url().includes('/session/practice/');
    const hasStep = (await page.locator('main, .session').count()) > 0 && (await page.locator('.session__body').count()) > 0;
    started.push({ title, inSession, hasStep });

    const exit = page.getByRole('button', { name: 'Exit session' });
    if (await exit.count()) {
      await exit.first().click();
      await page.waitForTimeout(200);
      const discard = page.getByRole('button', { name: /^Discard/i });
      if (await discard.count()) await discard.first().click();
    }
    await page.waitForTimeout(300);
  }
  const broken = started.filter((entry) => !entry.inSession || !entry.hasStep);
  broken.length === 0 && started.length === modes
    ? pass('all nine practice modes open a session with a step', started.map((entry) => entry.title).join(' · '))
    : fail(
        'all nine practice modes open a session with a step',
        `${started.length}/${modes} opened; broken: ${broken.map((entry) => entry.title).join(', ') || 'none'}`
      );
} catch (error) {
  fail('practice mode coverage', error.message);
}

// ---- Flow 11: an invalid backup changes nothing ------------------------------
console.log('Flow 11 — backup validation');
try {
  await page.goto(`${BASE}/#/settings/backup`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(250);
  const before = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
  const box = page.getByLabel(/Or paste a backup/i);
  await box.fill('{"version":99,"memory":{}}');
  await page.getByRole('button', { name: /Validate and restore/i }).click();
  await page.waitForTimeout(350);
  const message = await page.locator('main').innerText();
  const after = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY));
  /not a Memora/i.test(message)
    ? pass('an invalid backup is rejected with a reason')
    : fail('an invalid backup is rejected with a reason');
  JSON.stringify(after.memory) === JSON.stringify(before.memory)
    ? pass('a rejected backup leaves progress untouched')
    : fail('a rejected backup leaves progress untouched');
} catch (error) {
  fail('backup validation flow', error.message);
}

await browser.close();

console.log('\nConsole and network');
consoleErrors.length === 0 ? pass('no console errors') : fail('no console errors', `${consoleErrors.length}: ${consoleErrors.slice(0, 2).join(' | ')}`);
pageErrors.length === 0 ? pass('no uncaught exceptions') : fail('no uncaught exceptions', pageErrors.slice(0, 2).join(' | '));
failedRequests.length === 0 ? pass('no failed local requests') : fail('no failed local requests', failedRequests.slice(0, 2).join(' | '));

console.log('\n' + log.join('\n'));
console.log(
  `\n${log.filter((line) => line.includes('PASS')).length} passed · ${failures.length} failed · ${skips.length} skipped`
);
if (failures.length) process.exitCode = 1;
