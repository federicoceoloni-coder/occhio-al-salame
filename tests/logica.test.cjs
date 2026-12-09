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

test('punteggio: stima esatta = 0 e prima in classifica', () => {
  const r = L.calcolaRisultati([S('a', 150, 10, 1), S('b', 187, 12.4, 2)], 187, 12.4);
  const primo = r.pubblici.classifica[0];
  assert.equal(primo.nome, 'Nb');
  assert.equal(primo.punti, 0);
  assert.equal(primo.errCm, 0);
  assert.equal(primo.errKg, 0);
  assert.equal(r.dev['dev-b'], 1);
  assert.equal(r.dev['dev-a'], 2);
});

test('punteggio: formula errore% salame + errore% formaggio', () => {
  const r = L.calcolaRisultati([S('a', 220, 9, 1)], 200, 10);
  assert.equal(r.pubblici.classifica[0].errCm, 10);
  assert.equal(r.pubblici.classifica[0].errKg, 10);
  assert.equal(r.pubblici.classifica[0].punti, 20);
});

test('punteggio: a parità vince chi ha inviato prima', () => {
  // stesso punteggio (10+0 e 0+10), per eccesso e per difetto
  const r = L.calcolaRisultati([S('tardi', 220, 10, 500), S('presto', 200, 9, 100), S('uguale', 180, 10, 300)], 200, 10);
  assert.deepEqual(r.pubblici.classifica.map((c) => c.nome), ['Npresto', 'Nuguale', 'Ntardi']);
  assert.deepEqual(r.pubblici.classifica.map((c) => c.pos), [1, 2, 3]);
});

test('punteggio: il rumore dei float non decide una parità', () => {
  // 0.1+0.2 contro 0.3: stesso punteggio, decide il timestamp
  const r = L.calcolaRisultati([S('b', 100.3, 100, 2), S('a', 100.1, 100.2, 1)], 100, 100);
  assert.equal(r.pubblici.classifica[0].nome, 'Na');
});

test('punteggio: valori estremi', () => {
  const r = L.calcolaRisultati([S('min', 10, 0.5, 1), S('max', 1000, 200, 2), S('ok', 190, 12, 3)], 187, 12.4);
  assert.deepEqual(r.pubblici.classifica.map((c) => c.nome), ['Nok', 'Nmin', 'Nmax']);
  r.pubblici.classifica.forEach((c) => assert.ok(Number.isFinite(c.punti)));
  assert.throws(() => L.calcolaRisultati([], 0, 10));
  assert.throws(() => L.calcolaRisultati([], 10, NaN));
});

test('punteggio: nessuna stima', () => {
  const r = L.calcolaRisultati([], 187, 12.4);
  assert.equal(r.pubblici.totale, 0);
  assert.deepEqual(r.pubblici.podio, []);
});

test('risultati pubblici: nessun deviceId, distribuzione coerente', () => {
  const stime = [];
  for (let i = 0; i < 50; i++) stime.push(S('x' + i, 100 + i * 3, 5 + i * 0.2, i));
  const r = L.calcolaRisultati(stime, 187, 12.4);
  assert.ok(!JSON.stringify(r.pubblici).includes('dev-'));
  assert.equal(r.pubblici.podio.length, 3);
  assert.equal(r.pubblici.distribuzione.cm.bins.reduce((s, b) => s + b.n, 0), 50);
  assert.equal(r.pubblici.distribuzione.kg.bins.reduce((s, b) => s + b.n, 0), 50);
});
