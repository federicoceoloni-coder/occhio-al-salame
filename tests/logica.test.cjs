const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../backend/Logica.js');

test('parseNumero: virgola e punto', () => {
  assert.equal(L.parseNumero('12,5'), 12.5);
  assert.equal(L.parseNumero('12.5'), 12.5);
  assert.equal(L.parseNumero(' 187 '), 187);
  assert.equal(L.parseNumero('187cm'), 187);
  assert.equal(L.parseNumero('12,4 kg'), 12.4);
  assert.equal(L.parseNumero(42), 42);
});

test('parseNumero: input assurdi', () => {
  for (const v of ['', 'abc', '12,5,3', '1.2.3', '-5', '1e3', '0x10', '12,', ',5', '∞', 'NaN',
    '999999999', null, undefined, {}, [], true, NaN, Infinity]) {
    assert.ok(Number.isNaN(L.parseNumero(v)), 'doveva essere NaN: ' + String(v));
  }
});

test('validaStima: caso valido e arrotondamenti', () => {
  const r = L.validaStima({ nome: '  Mario   Rossi ', cm: '187,26', kg: '12,3456' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.valori, { nome: 'Mario Rossi', nomeNormalizzato: 'mariorossi', cm: 187.3, kg: 12.346 });
});

test('validaStima: limiti', () => {
  const base = { nome: 'Anna', cm: '100', kg: '10' };
  assert.equal(L.validaStima({ ...base, cm: '10' }).ok, true);
  assert.equal(L.validaStima({ ...base, cm: '1000' }).ok, true);
  assert.equal(L.validaStima({ ...base, cm: '9,9' }).errore, 'cm');
  assert.equal(L.validaStima({ ...base, cm: '1000,1' }).errore, 'cm');
  assert.equal(L.validaStima({ ...base, kg: '0,5' }).ok, true);
  assert.equal(L.validaStima({ ...base, kg: '200' }).ok, true);
  assert.equal(L.validaStima({ ...base, kg: '0,49' }).errore, 'kg');
  assert.equal(L.validaStima({ ...base, kg: '200,1' }).errore, 'kg');
  assert.equal(L.validaStima({ ...base, nome: 'A' }).errore, 'nome');
  assert.equal(L.validaStima({ ...base, nome: 'x'.repeat(31) }).errore, 'nome');
  assert.equal(L.validaStima({ ...base, nome: 'x'.repeat(30) }).ok, true);
  assert.equal(L.validaStima(null).ok, false);
  assert.equal(L.validaStima({ nome: 123, cm: {}, kg: [] }).ok, false);
});

test('pulisciNome: niente formule, HTML o caratteri di controllo', () => {
  assert.equal(L.pulisciNome('=IMPORTXML("x")'), 'IMPORTXML x');
  assert.equal(L.pulisciNome('<script>alert(1)</script>'), 'script alert 1 script');
  assert.equal(L.pulisciNome('+39 Luca'), '39 Luca');
  assert.equal(L.pulisciNome("-'D’Angelo\n\t"), "D'Angelo");
  assert.equal(L.pulisciNome('Nicolò 🎄'), 'Nicolò');
  assert.equal(L.pulisciNome('@@@'), '');
});

test('normalizzaNome: maiuscole, accenti e punteggiatura non contano', () => {
  assert.equal(L.normalizzaNome('Nicolò R.'), L.normalizzaNome('NICOLO r'));
  assert.notEqual(L.normalizzaNome('Mario R.'), L.normalizzaNome('Mario B.'));
});

test('deviceIdValido', () => {
  assert.equal(L.deviceIdValido('abcDEF0123456789-_'), true);
  assert.equal(L.deviceIdValido('corto'), false);
  assert.equal(L.deviceIdValido('a'.repeat(65)), false);
  assert.equal(L.deviceIdValido('abc def 0123456789'), false);
  assert.equal(L.deviceIdValido(null), false);
});

const S = (id, cm, kg, timestamp) => ({ id, deviceId: 'dev-' + id, nome: 'N' + id, cm, kg, timestamp });

const nomi = (lista) => lista.map((c) => c.nome);
const perKg = (r) => r.pubblici.classifica.slice().sort((a, b) => a.posKg - b.posKg);

test('due classifiche indipendenti: salame e formaggio', () => {
  // a: perfetto sul salame, pessimo sul formaggio; b: il contrario; c: medio in entrambe
  const r = L.calcolaRisultati([S('a', 187, 30, 1), S('b', 100, 12.4, 2), S('c', 180, 13, 3)], 187, 12.4);
  assert.deepEqual(nomi(r.pubblici.classifica), ['Na', 'Nc', 'Nb']);
  assert.deepEqual(nomi(perKg(r)), ['Nb', 'Nc', 'Na']);
  assert.deepEqual(nomi(r.pubblici.podio.salame), ['Na', 'Nc', 'Nb']);
  assert.deepEqual(nomi(r.pubblici.podio.formaggio), ['Nb', 'Nc', 'Na']);
  const a = r.pubblici.classifica[0];
  assert.deepEqual([a.posCm, a.posKg, a.errCm], [1, 3, 0]);
  assert.equal(r.dev['dev-a'], 1);
  assert.equal(r.dev['dev-b'], 3);
});

test('stima esatta: errore 0 e prima in entrambe', () => {
  const r = L.calcolaRisultati([S('a', 150, 10, 1), S('b', 187, 12.4, 2)], 187, 12.4);
  const b = r.pubblici.classifica[0];
  assert.deepEqual([b.nome, b.posCm, b.posKg, b.errCm, b.errKg], ['Nb', 1, 1, 0, 0]);
});

test('errore percentuale: |stima − reale| / reale × 100', () => {
  const r = L.calcolaRisultati([S('a', 220, 9, 1)], 200, 10);
  assert.equal(r.pubblici.classifica[0].errCm, 10);
  assert.equal(r.pubblici.classifica[0].errKg, 10);
});

test('a parità di scarto vince chi ha inviato prima (in ciascuna classifica)', () => {
  // salame: 190 e 210 sono entrambi a 10 cm da 200; formaggio: 9 e 11 entrambi a 1 kg da 10
  const r = L.calcolaRisultati([S('tardi', 210, 9, 500), S('presto', 190, 11, 100), S('lontano', 100, 50, 1)], 200, 10);
  assert.deepEqual(nomi(r.pubblici.classifica), ['Npresto', 'Ntardi', 'Nlontano']);
  assert.deepEqual(nomi(perKg(r)), ['Npresto', 'Ntardi', 'Nlontano']);
  assert.deepEqual(r.pubblici.classifica.map((c) => c.posCm), [1, 2, 3]);
});

test('il rumore dei float non decide una parità', () => {
  // |100.3−100.2| e |100.1−100.2| differiscono solo per rumore: decide il timestamp
  const r = L.calcolaRisultati([S('b', 100.3, 0.7, 2), S('a', 100.1, 0.5, 1)], 100.2, 0.6);
  assert.equal(r.pubblici.classifica[0].nome, 'Na');
  assert.equal(perKg(r)[0].nome, 'Na');
});

test('valori estremi', () => {
  const r = L.calcolaRisultati([S('min', 10, 0.5, 1), S('max', 1000, 200, 2), S('ok', 190, 12, 3)], 187, 12.4);
  assert.deepEqual(nomi(r.pubblici.classifica), ['Nok', 'Nmin', 'Nmax']);
  assert.deepEqual(nomi(perKg(r)), ['Nok', 'Nmin', 'Nmax']);
  r.pubblici.classifica.forEach((c) => assert.ok(Number.isFinite(c.errCm) && Number.isFinite(c.errKg)));
  assert.throws(() => L.calcolaRisultati([], 0, 10));
  assert.throws(() => L.calcolaRisultati([], 10, NaN));
});

test('nessuna stima', () => {
  const r = L.calcolaRisultati([], 187, 12.4);
  assert.equal(r.pubblici.totale, 0);
  assert.deepEqual(r.pubblici.podio, { salame: [], formaggio: [] });
});

test('risultati pubblici: nessun deviceId, posizioni complete, distribuzione coerente', () => {
  const stime = [];
  for (let i = 0; i < 50; i++) stime.push(S('x' + i, 100 + i * 3, 15 - i * 0.2, i));
  const r = L.calcolaRisultati(stime, 187, 12.4);
  assert.ok(!JSON.stringify(r.pubblici).includes('dev-'));
  assert.equal(r.pubblici.podio.salame.length, 3);
  assert.equal(r.pubblici.podio.formaggio.length, 3);
  const seq = Array.from({ length: 50 }, (_, i) => i + 1);
  assert.deepEqual(r.pubblici.classifica.map((c) => c.posCm), seq);
  assert.deepEqual(perKg(r).map((c) => c.posKg), seq);
  assert.equal(r.pubblici.distribuzione.cm.bins.reduce((s, b) => s + b.n, 0), 50);
  assert.equal(r.pubblici.distribuzione.kg.bins.reduce((s, b) => s + b.n, 0), 50);
});
