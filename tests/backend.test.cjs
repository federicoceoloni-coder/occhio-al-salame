/** Test delle API: esegue il vero backend/Codice.js con servizi Apps Script finti. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { creaAmbiente } = require('../tools/mock-gas.cjs');

const PIN = '123456';
const dev = (n) => 'device-' + String(n).padStart(12, '0');
const invia = (a, n, nome, cm, kg) => a.post({ action: 'invia', deviceId: dev(n), nome, cm, kg });
const admin = (a, action, extra = {}) => a.post({ action, pin: PIN, ...extra });
const pubblica = (a, cm, kg) => {
  const m = admin(a, 'admin_misure', { cm, kg });
  return m.ok ? admin(a, 'admin_pubblica') : m;
};

test('flusso completo: invio → chiusura → rivelazione → risultato', () => {
  const a = creaAmbiente({ pin: PIN });
  let s = a.get({ action: 'stato' });
  assert.deepEqual(s, { ok: true, fase: 'aperto', versione: 1, epoca: 1, conteggio: 0 });

  assert.equal(invia(a, 1, 'Anna', '180', '12,0').ok, true);
  assert.equal(invia(a, 2, 'Bruno', '187', '12.4').ok, true);
  assert.equal(admin(a, 'admin_elenco').podio, undefined, 'senza misure niente classifica');
  assert.equal(invia(a, 3, 'Carla', '250', '12,5').ok, true);
  assert.equal(a.get({ action: 'stato' }).conteggio, 3);

  assert.equal(admin(a, 'admin_chiudi').stato.fase, 'chiuso');
  assert.equal(invia(a, 4, 'Dario', '100', '10').errore, 'chiuso');

  assert.equal(pubblica(a, '187', '12,4').ok, true);
  s = a.get({ action: 'stato', deviceId: dev(1) });
  assert.equal(s.fase, 'rivelato');
  assert.deepEqual(s.reale, { cm: 187, kg: 12.4 });
  assert.deepEqual(s.podio.salame.map((p) => p.nome), ['Bruno', 'Anna', 'Carla']);
  assert.deepEqual(s.podio.formaggio.map((p) => p.nome), ['Bruno', 'Carla', 'Anna']);
  assert.equal(s.classifica.length, 3);
  assert.equal(s.personale.nome, 'Anna');
  assert.deepEqual([s.personale.posCm, s.personale.posKg], [2, 3]);
  // la regia vede podi e classifica solo dopo la rivelazione
  const regia = admin(a, 'admin_elenco');
  assert.deepEqual(regia.podio.formaggio.map((p) => p.nome), ['Bruno', 'Carla', 'Anna']);
  assert.equal(regia.classifica.length, 3);
  assert.equal(a.get({ action: 'stato', deviceId: dev(99) }).personale, null);

  // risposta corta per chi ha già i risultati
  const corto = a.get({ action: 'stato', deviceId: dev(1), v: String(s.versione) });
  assert.equal(corto.invariato, true);
  assert.equal(corto.classifica, undefined);
});

test('prima della rivelazione nessuna stima altrui né misura esce dal server', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Segretissimo', '333', '44,4');
  admin(a, 'admin_chiudi');
  for (const r of [a.get({ action: 'stato' }), a.get({ action: 'stato', deviceId: dev(2) }),
    a.get({ action: 'admin_elenco', pin: PIN }), a.post({ action: 'admin_elenco', pin: 'sbagliato' }),
    invia(a, 2, 'Altro', '100', '10')]) {
    const t = JSON.stringify(r);
    assert.ok(!t.includes('Segretissimo') && !t.includes('333') && !t.includes('44.4'), t);
  }
});

test('un solo voto per device; nome duplicato rifiutato', () => {
  const a = creaAmbiente({ pin: PIN });
  const primo = invia(a, 1, 'Mario', '180', '12');
  const bis = invia(a, 1, 'Mario Bis', '999', '99');
  assert.equal(bis.giaRegistrata, true);
  assert.deepEqual(bis.stima, primo.stima);
  assert.equal(invia(a, 2, 'MARIO', '150', '10').errore, 'nome_duplicato');
  assert.equal(invia(a, 2, 'Mario R.', '150', '10').ok, true);
  assert.equal(a.get({ action: 'stato' }).conteggio, 2);
});

test('validazione lato server', () => {
  const a = creaAmbiente({ pin: PIN });
  assert.equal(invia(a, 1, 'A', '180', '12').errore, 'nome');
  assert.equal(invia(a, 1, 'Anna', 'lungo', '12').errore, 'cm');
  assert.equal(invia(a, 1, 'Anna', '180', '0').errore, 'kg');
  assert.equal(a.post({ action: 'invia', deviceId: 'x', nome: 'Anna', cm: 1, kg: 1 }).errore, 'device');
  assert.equal(a.post('non json').errore, 'richiesta');
  assert.equal(a.post('x'.repeat(3000)).errore, 'richiesta');
  assert.equal(a.post({ action: 'boh' }).errore, 'azione_sconosciuta');
  assert.equal(a.get({ action: 'admin_elenco', pin: PIN }).errore, 'azione_sconosciuta', 'admin solo via POST');
  assert.equal(a.get({ action: 'stato' }).conteggio, 0);
});

test('PIN: errato, blocco dopo 5 errori, azioni negate', () => {
  const a = creaAmbiente({ pin: PIN });
  for (let i = 0; i < 4; i++) assert.equal(a.post({ action: 'admin_elenco', pin: 'no' }).errore, 'pin_errato');
  assert.equal(a.post({ action: 'admin_elenco', pin: 'no' }).errore, 'pin_bloccato');
  assert.equal(admin(a, 'admin_elenco').errore, 'pin_bloccato', 'bloccato anche col PIN giusto');
  a.cache.delete('pin_blocco'); // simula i 5 minuti trascorsi
  assert.equal(admin(a, 'admin_elenco').ok, true);
  assert.equal(a.post({ action: 'admin_reset' }).errore, 'pin_errato');
});

test('elimina: sparisce dal conteggio, il device viene avvisato e può rigiocare', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Anna', '180', '12');
  invia(a, 2, 'Burlone', '999', '199');
  const elenco = admin(a, 'admin_elenco');
  assert.equal(elenco.stime.length, 2);
  assert.ok(!JSON.stringify(elenco).includes('device-'), 'i deviceId non escono');
  const id = elenco.stime.find((s) => s.nome === 'Burlone').id;
  assert.equal(admin(a, 'admin_elimina', { id }).stato.conteggio, 1);
  assert.equal(a.get({ action: 'stato', deviceId: dev(2) }).eliminata, true);
  assert.equal(a.get({ action: 'stato', deviceId: dev(1) }).eliminata, undefined);
  assert.equal(invia(a, 2, 'Burlone', '170', '11').ok, true);
  assert.equal(a.get({ action: 'stato', deviceId: dev(2) }).eliminata, undefined);
  pubblica(a, 187, 12.4);
  assert.equal(a.get({ action: 'stato' }).classifica.length, 2);
  assert.equal(admin(a, 'admin_elimina', { id }).errore, 'fase');
});

test('annulla pubblicazione: torna a chiuso e le misure spariscono dai telefoni', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Anna', '180', '12');
  pubblica(a, '817', '12,4');
  const v = a.get({ action: 'stato' }).versione;
  assert.equal(admin(a, 'admin_annulla_rivelazione').stato.fase, 'chiuso');
  const s = a.get({ action: 'stato', deviceId: dev(1) });
  assert.equal(s.fase, 'chiuso');
  assert.ok(s.versione > v);
  assert.ok(!JSON.stringify(s).includes('817'));
  pubblica(a, '187', '12,4');
  assert.equal(a.get({ action: 'stato' }).reale.cm, 187);
});

test('riapri e transizioni non valide', () => {
  const a = creaAmbiente({ pin: PIN });
  assert.equal(admin(a, 'admin_riapri').errore, 'fase');
  admin(a, 'admin_chiudi');
  assert.equal(admin(a, 'admin_chiudi').errore, 'fase');
  assert.equal(admin(a, 'admin_riapri').stato.fase, 'aperto');
  assert.equal(invia(a, 1, 'Anna', '180', '12').ok, true);
  assert.equal(admin(a, 'admin_annulla_rivelazione').errore, 'fase');
  assert.equal(pubblica(a, 'x', '1').errore, 'cm');
});

test('reset: richiede conferma, cancella tutto, nuova epoca', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Anna', '180', '12');
  pubblica(a, 187, 12.4);
  assert.equal(admin(a, 'admin_reset').errore, 'conferma');
  assert.equal(admin(a, 'admin_reset', { conferma: 'RESET' }).ok, true);
  const s = a.get({ action: 'stato', deviceId: dev(1) });
  assert.deepEqual([s.fase, s.conteggio, s.epoca], ['aperto', 0, 2]);
  assert.equal(admin(a, 'admin_elenco').stime.length, 0);
  assert.equal(a.fogli.get('Risultati')._righe().length, 0);
  assert.equal(invia(a, 1, 'Anna', '181', '12').ok, true, 'lo stesso device può rigiocare');
});

test('cache scaduta: stato, indice e risultati si rigenerano', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Anna', '180', '12');
  a.svuotaCache();
  assert.equal(a.get({ action: 'stato' }).conteggio, 1);
  a.svuotaCache();
  assert.equal(invia(a, 1, 'Anna', '111', '11').giaRegistrata, true);
  assert.equal(invia(a, 2, 'anna', '150', '10').errore, 'nome_duplicato');
  pubblica(a, 187, 12.4);
  a.svuotaCache();
  const s = a.get({ action: 'stato', deviceId: dev(1) });
  assert.equal(s.fase, 'rivelato');
  assert.equal(s.personale.nome, 'Anna');
});

test('dimensioni: 300 stime stanno nei limiti di cache (100 KB) e properties (9 KB)', () => {
  const a = creaAmbiente({ pin: PIN });
  for (let i = 0; i < 300; i++) {
    assert.equal(invia(a, i, 'Partecipante Lungo Nome ' + i, String(100 + i), String(5 + i / 10)).ok, true);
  }
  pubblica(a, 187, 12.4);
  for (const [k, e] of a.cache) assert.ok(e.v.length < 95000, k + ' = ' + e.v.length);
  assert.ok(a.props.get('STATO').length < 1000);
  assert.equal(a.get({ action: 'stato' }).classifica.length, 300);
  a.fogli.get('Risultati')._righe().forEach((r) => assert.ok(r[0].length <= 50000));
});

test('doppione dello stesso dispositivo (gara tra due invii): vale la prima riga', () => {
  const a = creaAmbiente({ pin: PIN });
  invia(a, 1, 'Anna', '180', '12');
  // simulo la gara: una seconda riga dello stesso device finisce nel foglio senza passare dai controlli
  a.fogli.get('Stime').appendRow(['sdoppia', dev(1), 'Anna Bis', 'annabis', 999, 199, Date.now(), '']);
  invia(a, 2, 'Bruno', '150', '10');
  const elenco = admin(a, 'admin_elenco');
  assert.equal(elenco.stato.conteggio, 2);
  assert.equal(elenco.stime.find((s) => s.id === 'sdoppia').doppia, true);
  assert.equal(a.get({ action: 'stato' }).conteggio, 2);
  pubblica(a, 187, 12.4);
  const s = a.get({ action: 'stato', deviceId: dev(1) });
  assert.equal(s.classifica.length, 2);
  assert.equal(s.personale.nome, 'Anna');
});

test('conteggio: segue invii, eliminazioni e reset anche a cache svuotata', () => {
  const a = creaAmbiente({ pin: PIN });
  for (let i = 0; i < 5; i++) invia(a, i, 'Persona ' + i, '150', '10');
  assert.equal(a.get({ action: 'stato' }).conteggio, 5);
  const id = admin(a, 'admin_elenco').stime[0].id;
  admin(a, 'admin_elimina', { id });
  assert.equal(a.get({ action: 'stato' }).conteggio, 4);
  invia(a, 9, 'Nuovo', '150', '10');
  assert.equal(a.get({ action: 'stato' }).conteggio, 5);
  a.svuotaCache();
  assert.equal(a.get({ action: 'stato' }).conteggio, 5, 'a cache vuota il conteggio si ricava dal foglio');
  invia(a, 10, 'Altro', '150', '10');
  assert.equal(a.get({ action: 'stato' }).conteggio, 6, 'al primo invio l\'indice si ricostruisce dal foglio');
  admin(a, 'admin_reset', { conferma: 'RESET' });
  assert.equal(a.get({ action: 'stato' }).conteggio, 0);
});

test('misure a inizio serata: classifica in tempo reale solo per la regia, niente trapela ai telefoni', () => {
  const a = creaAmbiente({ pin: PIN });
  assert.deepEqual(admin(a, 'admin_misure', { cm: '333,3', kg: '44,4' }).stato.reale, { cm: 333.3, kg: 44.4 });
  invia(a, 1, 'Anna', '300', '40');
  let regia = admin(a, 'admin_elenco');
  assert.deepEqual(regia.podio.salame.map((p) => p.nome), ['Anna']);
  assert.equal(regia.stato.pubblicato, false);
  invia(a, 2, 'Bruno', '333', '10');
  regia = admin(a, 'admin_elenco');
  assert.deepEqual(regia.podio.salame.map((p) => p.nome), ['Bruno', 'Anna'], 'la classifica segue le nuove stime');
  assert.deepEqual(regia.podio.formaggio.map((p) => p.nome), ['Anna', 'Bruno']);

  // i telefoni non vedono né misure né classifiche, in nessuna risposta, con o senza cache
  const pubbliche = () => [a.get({ action: 'stato' }), a.get({ action: 'stato', deviceId: dev(1) }),
    invia(a, 1, 'Anna', '300', '40'), invia(a, 3, 'Carla', '200', '20'), a.post({ action: 'admin_elenco', pin: 'no' })];
  for (const r of [...pubbliche(), ...(a.svuotaCache(), pubbliche())]) {
    const t = JSON.stringify(r);
    assert.ok(!t.includes('333') && !t.includes('44.4') && !t.includes('podio') && !t.includes('Bruno'), t);
  }
  assert.ok(![...a.cache.values()].some((e) => e.v.includes('333.3')), 'le misure non stanno in cache');

  // correzione delle misure prima di pubblicare, poi un solo comando pubblica
  admin(a, 'admin_misure', { cm: '301', kg: '40' });
  assert.equal(admin(a, 'admin_pubblica').ok, true);
  const s = a.get({ action: 'stato', deviceId: dev(2) });
  assert.deepEqual(s.reale, { cm: 301, kg: 40 });
  assert.deepEqual(s.podio.salame.map((p) => p.nome), ['Anna', 'Bruno', 'Carla']);
  assert.equal(admin(a, 'admin_misure', { cm: '100', kg: '10' }).errore, 'fase');

  // annulla: i telefoni tornano in attesa, le misure restano alla regia; il reset le cancella
  admin(a, 'admin_annulla_rivelazione');
  assert.ok(!JSON.stringify(a.get({ action: 'stato', deviceId: dev(2) })).includes('301'));
  assert.deepEqual(admin(a, 'admin_elenco').stato.reale, { cm: 301, kg: 40 });
  admin(a, 'admin_reset', { conferma: 'RESET' });
  assert.equal(admin(a, 'admin_elenco').stato.reale, null);
});
