/**
 * Test end-to-end con Playwright (emulazione iPhone e Android) contro il backend finto.
 * Uso: node tests/e2e.cjs   (fa da solo build, server finto e anteprima)
 */
const { chromium, devices } = require('playwright');
const { spawn, execSync } = require('child_process');
const assert = require('node:assert/strict');
const path = require('path');

const RADICE = path.join(__dirname, '..');
const API = 'http://localhost:8787/exec';
const SITO = 'http://localhost:4173/';
const PIN = '123456';
const SCATTI = process.env.SCATTI || '';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function aspettaHttp(url) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch (e) { /* non ancora */ }
    await pausa(250);
  }
  throw new Error('non risponde: ' + url);
}
const admin = async (action, extra = {}) => (await fetch(API, {
  method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action, pin: PIN, ...extra })
})).json();

async function nascondi(page, nascosta) {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, nascosta);
}

async function gioca(page, nome, cm, kg) {
  await page.fill('#f-nome', nome);
  await page.fill('#f-cm', cm);
  await page.fill('#f-kg', kg);
  await page.click('#btn-invia');
}
const visibile = (page, sel) => page.waitForSelector(sel, { state: 'visible', timeout: 10000 });

async function flusso(browser, nomeDispositivo) {
  console.log('— ' + nomeDispositivo);
  await admin('admin_reset', { conferma: 'RESET' });
  const ctx = await browser.newContext({ ...devices[nomeDispositivo] });
  const errori = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errori.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });

  // 1. inserimento con validazione
  await page.goto(SITO);
  await visibile(page, '#s-inserimento');
  await page.waitForResponse((r) => r.url().includes('action=stato'));
  await gioca(page, 'Tester', '180', '12,5');
  assert.match(await page.textContent('#errore-modulo'), /nome e cognome/i);
  await gioca(page, 'Tester Uno', 'tanto', '12,5');
  assert.match(await page.textContent('#errore-modulo'), /lunghezza/i);
  await gioca(page, 'Tester Uno', '180', '12,5'); // virgola italiana
  await visibile(page, '#s-attesa');
  assert.equal(await page.textContent('#a-cm'), '180 cm');
  assert.equal(await page.textContent('#a-kg'), '12,5 kg');
  assert.match(await page.textContent('#a-contatore'), /^1 stima ricevuta/);
  if (SCATTI) await page.screenshot({ path: path.join(SCATTI, nomeDispositivo.replace(/\W+/g, '_') + '_attesa.png') });

  // 2. ricarica: ritrova il proprio stato senza rifare nulla
  await page.reload();
  await visibile(page, '#s-attesa');
  assert.equal(await page.textContent('#a-nome'), 'Tester Uno');

  // 3. un secondo telefono: nome duplicato, poi gioca; un terzo arriva a giocate chiuse
  const ctx2 = await browser.newContext({ ...devices[nomeDispositivo] });
  const p2 = await ctx2.newPage();
  await p2.goto(SITO);
  await visibile(p2, '#s-inserimento');
  await gioca(p2, 'tester uno', '187', '12.4');
  await p2.waitForFunction(() => /omonimia/.test(document.getElementById('errore-modulo').textContent));
  await gioca(p2, 'Tester Due', '187', '12.4');
  await visibile(p2, '#s-attesa');

  assert.equal((await admin('admin_chiudi')).ok, true);
  const ctx3 = await browser.newContext({ ...devices[nomeDispositivo] });
  const p3 = await ctx3.newPage();
  await p3.goto(SITO);
  await visibile(p3, '#s-chiuso');

  // 4. pagina nascosta durante la rivelazione: nessun polling; al ritorno l'animazione parte subito
  await nascondi(page, true);
  let chiamate = 0;
  page.on('request', (r) => { if (r.url().includes('action=stato')) chiamate++; });
  assert.equal((await admin('admin_misure', { cm: '187', kg: '12,4' })).ok, true);
  assert.equal((await admin('admin_pubblica')).ok, true);
  await pausa(13000);
  assert.equal(chiamate, 0, 'niente polling a pagina nascosta');
  assert.equal(await page.isVisible('#s-attesa'), true);
  await nascondi(page, false);
  await visibile(page, '#s-rivelazione');
  if (SCATTI) await page.screenshot({ path: path.join(SCATTI, nomeDispositivo.replace(/\W+/g, '_') + '_rivelazione.png') });

  // 5. pulsante Salta dopo 5 secondi → risultato con riga personale evidenziata
  await page.waitForSelector('#btn-salta', { state: 'visible', timeout: 8000 });
  await page.click('#btn-salta');
  await visibile(page, '#s-risultato');
  assert.equal(await page.textContent('#r-cm'), '187 cm');
  assert.equal(await page.textContent('#r-kg'), '12,4 kg');
  assert.equal(await page.textContent('#r-pos-cm'), '2º');
  assert.equal(await page.textContent('#r-pos-kg'), '2º');
  assert.equal(await page.textContent('#r-podio-cm .g1 .nome'), 'Tester Due');
  assert.equal(await page.textContent('#r-podio-kg .g1 .nome'), 'Tester Due');
  assert.equal(await page.textContent('#riga-io .nome'), 'Tester Uno');
  assert.equal(await page.locator('#r-classifica tr').count(), 2);
  await page.click('#tab-kg');
  assert.equal(await page.textContent('#r-classifica tr:first-child td:nth-child(3)'), '12,4 kg');
  assert.equal(await page.textContent('#riga-io td:nth-child(4)'), '100 g');
  if (SCATTI) await page.screenshot({ path: path.join(SCATTI, nomeDispositivo.replace(/\W+/g, '_') + '_risultato.png'), fullPage: true });

  // 6. ricarica dopo aver visto l'animazione: direttamente il risultato
  await page.reload();
  await visibile(page, '#s-risultato');
  // "Rivedi l'animazione"
  await page.click('#btn-rivedi');
  await visibile(page, '#s-rivelazione');

  // 7. gli altri telefoni (visibili) ci arrivano col polling; chi non ha votato vede comunque i risultati
  await visibile(p2, '#s-rivelazione');
  await p3.waitForSelector('#s-risultato', { state: 'visible', timeout: 40000 });
  assert.equal(await p3.isVisible('#r-personale'), false);

  // 8. reset: il telefono torna al modulo
  await admin('admin_reset', { conferma: 'RESET' });
  await p2.reload();
  await visibile(p2, '#s-inserimento');

  assert.deepEqual(errori, [], 'errori in console');
  await ctx.close(); await ctx2.close(); await ctx3.close();
}

async function scena(browser) {
  console.log('— scena 3D e piani B');
  await admin('admin_reset', { conferma: 'RESET' });
  const apri = async (opzioni, url) => {
    const ctx = await browser.newContext({ ...devices['Pixel 5'] });
    if (opzioni.senzaWebgl) {
      // WebGL disattivato: getContext non restituisce mai un contesto webgl
      await ctx.addInitScript(() => {
        const originale = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (tipo, ...a) {
          return /webgl/.test(tipo) ? null : originale.call(this, tipo, ...a);
        };
      });
    }
    if (opzioni.senzaTexture) await ctx.route('**/tex/*', (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(SITO + (url || ''));
    await page.waitForSelector('#scena[data-tipo]', { timeout: 15000 });
    const tipo = await page.getAttribute('#scena', 'data-tipo');
    // in ogni caso il gioco resta giocabile
    await gioca(page, 'Scena ' + Math.random().toString(36).slice(2, 7).replace(/[0-9]/g, 'x'), '150', '10');
    await visibile(page, '#s-attesa');
    assert.equal(await page.getAttribute('#scena', 'data-tipo'), tipo);
    if (SCATTI && opzioni.scatto) await page.screenshot({ path: path.join(SCATTI, opzioni.scatto) });
    await ctx.close();
    return tipo;
  };
  assert.equal(await apri({ scatto: 'attesa_3d.png' }), '3d');
  assert.equal(await apri({ senzaWebgl: true, scatto: 'attesa_2d.png' }), '2d', 'WebGL disattivato → piano B 2D');
  assert.equal(await apri({ senzaTexture: true }), '2d', 'texture non caricate → piano B 2D');
  assert.equal(await apri({}, '?3d=glb'), '3d', 'GLB mancanti → modelli procedurali');
}

async function rivelazione(browser) {
  console.log('— animazione di rivelazione');
  await admin('admin_reset', { conferma: 'RESET' });
  const nomi = ['Anna', 'Bruno', 'Carla', 'Dario'];
  for (let i = 0; i < nomi.length; i++) {
    await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'invia', deviceId: 'riv-device-000000000' + i, nome: nomi[i], cm: 150 + i * 14, kg: 9 + i * 1.3 }) });
  }
  await admin('admin_misure', { cm: '187', kg: '12,4' });
  await admin('admin_pubblica');
  const apri = async (opzioni, url) => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: opzioni.ridotta ? 'reduce' : 'no-preference' });
    await ctx.addInitScript(() => { try { localStorage.setItem('salame.deviceId', JSON.stringify('riv-device-0000000002')); } catch (e) { /* niente */ } });
    if (opzioni.senzaWebgl) {
      await ctx.addInitScript(() => {
        const originale = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (tipo, ...a) {
          return /webgl/.test(tipo) ? null : originale.call(this, tipo, ...a);
        };
      });
    }
    const page = await ctx.newPage();
    const errori = [];
    page.on('pageerror', (e) => errori.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' || /interrotta/.test(m.text())) errori.push(m.text()); });
    await page.goto(SITO + (url || ''));
    await visibile(page, '#s-rivelazione');
    return { ctx, page, errori };
  };

  // 3D: dagli ultimi secondi fino alla fine naturale → risultato, senza toccare nulla
  let t = await apri({}, '?t=38');
  await t.page.waitForSelector('.riv[data-fase="podio"]');
  await t.page.waitForSelector('.riv-gradino.g1', { timeout: 15000 });
  assert.equal(await t.page.locator('.coriandoli').count(), 1);
  await t.page.waitForSelector('#s-risultato', { state: 'visible', timeout: 20000 });
  assert.equal(await t.page.locator('.coriandoli, .riv-piatto').count(), 0, 'pulizia a fine animazione');
  assert.equal(await t.page.textContent('#r-pos-cm'), '2º');
  assert.deepEqual(t.errori, []);
  await t.ctx.close();

  // 3D: metro e contatore sul salame, poi bilancia; il pulsante audio non rompe nulla
  t = await apri({}, '?t=6');
  await t.page.waitForSelector('.riv[data-fase="salame"] .metro', { state: 'visible' });
  await t.page.click('.riv-audio');
  await t.page.waitForFunction(() => /^187 cm$/.test(document.querySelector('.riv-b').textContent), null, { timeout: 10000 });
  await t.page.waitForFunction(() => /^12,4 kg$/.test(document.querySelector('.riv-b').textContent), null, { timeout: 25000 });
  assert.equal(await t.page.isVisible('.riv-piatto.crepato'), true);
  assert.deepEqual(t.errori, []);
  await t.ctx.close();

  // WebGL disattivato: stessa animazione con le foto, poi righelli personali e Salta
  t = await apri({ senzaWebgl: true }, '?t=13');
  await t.page.waitForSelector('#scena.riv-2d');
  await t.page.waitForSelector('.riv[data-fase="formaggio"] .bilancia', { state: 'visible' });
  await t.page.waitForSelector('.riv[data-fase="tu"] .righello.visibile', { timeout: 25000 });
  assert.match(await t.page.textContent('.righello-frase'), /9 cm/);
  await t.page.click('#btn-salta');
  await visibile(t.page, '#s-risultato');
  assert.deepEqual(t.errori, []);
  await t.ctx.close();

  // "Riduci animazioni": versione breve a schede, arriva da sola al risultato
  t = await apri({ ridotta: true });
  await t.page.waitForSelector('.scheda-rivelazione');
  assert.equal(await t.page.locator('.riv').count(), 0);
  await t.page.waitForSelector('#s-risultato', { state: 'visible', timeout: 40000 });
  assert.deepEqual(t.errori, []);
  await t.ctx.close();
}

async function pannelloAdmin(browser) {
  console.log('— pannello admin (iPhone)');
  await admin('admin_reset', { conferma: 'RESET' });
  await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'invia', deviceId: 'e2e-device-000000001', nome: 'Anna', cm: 180, kg: 12 }) });
  await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'invia', deviceId: 'e2e-device-000000002', nome: 'Burlone', cm: 999, kg: 199 }) });
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const dialoghi = [];
  page.on('dialog', async (d) => {
    dialoghi.push(d.message());
    if (d.type() === 'prompt') await d.accept('RESET'); else await d.accept();
  });
  await page.goto(SITO + 'admin.html');
  await page.fill('#pin', 'sbagliato');
  await page.click('#form-pin button');
  await page.waitForFunction(() => /PIN errato/.test(document.getElementById('esito').textContent));
  assert.equal(await page.isVisible('#pannello'), false);
  await page.fill('#pin', PIN);
  await page.click('#form-pin button');
  await visibile(page, '#pannello');
  assert.equal(await page.textContent('#conteggio'), '2');
  if (SCATTI) await page.screenshot({ path: path.join(SCATTI, 'admin.png'), fullPage: true });

  // misure a inizio serata → podi in tempo reale per la regia, prima di pubblicare
  assert.equal(await page.isVisible('#blocco-podi'), false);
  assert.equal(await page.isDisabled('#btn-pubblica'), true);
  await page.fill('#reale-cm', '187');
  await page.fill('#reale-kg', '12,4');
  await page.click('#btn-misure');
  await visibile(page, '#blocco-podi');
  assert.equal(await page.textContent('#misure-attuali'), '187 cm · 12,4 kg');
  assert.equal(await page.textContent('#p-podio-cm .g1 .nome'), 'Anna');
  assert.equal(await page.textContent('#p-podio-cm .g2 .nome'), 'Burlone');
  assert.match(await page.textContent('#podi-stato'), /provvisoria/);
  // arriva una stima migliore: il podio si aggiorna da solo
  await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'invia', deviceId: 'e2e-device-000000003', nome: 'Carla', cm: 187, kg: 12.4 }) });
  await page.waitForFunction(() => { const n = document.querySelector('#p-podio-cm .g1 .nome'); return n && n.textContent === 'Carla'; }, null, { timeout: 20000 });
  // i telefoni intanto non sanno nulla
  assert.ok(!JSON.stringify(await (await fetch(API + '?action=stato')).json()).includes('187'));

  await page.click('#stime tr:has-text("Burlone") button');
  await page.waitForFunction(() => document.getElementById('conteggio').textContent === '2');
  await page.click('#btn-pubblica');
  await page.waitForFunction(() => document.getElementById('fase').textContent === 'rivelato');
  assert.ok(dialoghi.some((d) => d.startsWith('Confermi 187 cm e 12,4 kg?')), dialoghi.join(' | '));
  assert.match(await page.textContent('#podi-stato'), /definitiva/);
  assert.equal(await page.isVisible('#blocco-pubblica'), false);
  assert.equal((await (await fetch(API + '?action=stato')).json()).reale.cm, 187);
  if (SCATTI) await page.screenshot({ path: path.join(SCATTI, 'admin_podi.png'), fullPage: true });
  await page.click('#btn-annulla');
  await page.waitForFunction(() => document.getElementById('fase').textContent === 'chiuso');
  await page.click('#btn-reset');
  await page.waitForFunction(() => document.getElementById('fase').textContent === 'aperto' &&
    document.getElementById('conteggio').textContent === '0');
  await ctx.close();
}

(async () => {
  execSync('npx vite build', { cwd: RADICE, env: { ...process.env, VITE_API_URL: API }, stdio: 'inherit' });
  const figli = [
    spawn('node', ['tools/mock-server.cjs', '8787'], { cwd: RADICE, env: { ...process.env, ADMIN_PIN: PIN }, stdio: 'ignore' }),
    spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { cwd: RADICE, stdio: 'ignore' })
  ];
  let codice = 0;
  let browser;
  try {
    await aspettaHttp(API + '?action=stato');
    await aspettaHttp(SITO);
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    await flusso(browser, 'iPhone 13');
    await flusso(browser, 'Pixel 5');
    await scena(browser);
    await rivelazione(browser);
    await pannelloAdmin(browser);
    console.log('E2E OK');
  } catch (e) {
    console.error('E2E FALLITO:', e);
    codice = 1;
  } finally {
    if (browser) await browser.close();
    figli.forEach((f) => f.kill());
  }
  process.exit(codice);
})();
