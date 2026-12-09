/**
 * Logica pura (nessuna dipendenza da Apps Script): validazione e punteggio.
 * Lo stesso file viene caricato dai test Node (vedi tests/).
 */

var LIMITI = { nomeMin: 2, nomeMax: 30, cmMin: 10, cmMax: 1000, kgMin: 0.5, kgMax: 200 };

/** Accetta numeri o stringhe con virgola/punto decimale. Restituisce NaN se non valido. */
function parseNumero(v) {
  if (typeof v === 'number') return isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  var s = v.replace(/\s+/g, '').replace(/(cm|kg)$/i, '');
  if (!/^\d{1,5}([.,]\d{1,6})?$/.test(s)) return NaN;
  return parseFloat(s.replace(',', '.'));
}

function arrotonda(x, decimali) {
  var f = Math.pow(10, decimali);
  return Math.round((x + Number.EPSILON) * f) / f;
}

/** Tiene solo lettere, cifre, spazio, punto, apostrofo e trattino. Deve iniziare con lettera o cifra. */
function pulisciNome(v) {
  if (typeof v !== 'string') return '';
  var s = v.normalize('NFC')
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\p{N} .'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

function normalizzaNome(nome) {
  var base = String(nome).toLowerCase();
  var n = base.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  return n || base.replace(/\s+/g, '');
}

function deviceIdValido(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(id);
}

/** Valida una stima. Restituisce {ok:true, valori} oppure {ok:false, errore, messaggio}. */
function validaStima(d) {
  d = d || {};
  var nome = pulisciNome(d.nome);
  if (nome.length < LIMITI.nomeMin || nome.length > LIMITI.nomeMax) {
    return { ok: false, errore: 'nome', messaggio: 'Scrivi un nome tra 2 e 30 caratteri.' };
  }
  var cm = parseNumero(d.cm);
  if (isNaN(cm) || cm < LIMITI.cmMin || cm > LIMITI.cmMax) {
    return { ok: false, errore: 'cm', messaggio: 'La lunghezza deve essere tra 10 e 1000 cm.' };
  }
  var kg = parseNumero(d.kg);
  if (isNaN(kg) || kg < LIMITI.kgMin || kg > LIMITI.kgMax) {
    return { ok: false, errore: 'kg', messaggio: 'Il peso deve essere tra 0,5 e 200 kg.' };
  }
  return {
    ok: true,
    valori: { nome: nome, nomeNormalizzato: normalizzaNome(nome), cm: arrotonda(cm, 1), kg: arrotonda(kg, 3) }
  };
}

/** Valida le misure reali inserite dall'admin. */
function validaMisureReali(d) {
  d = d || {};
  var cm = parseNumero(d.cm);
  var kg = parseNumero(d.kg);
  if (isNaN(cm) || cm < LIMITI.cmMin || cm > LIMITI.cmMax) {
    return { ok: false, errore: 'cm', messaggio: 'Lunghezza reale non valida (10–1000 cm).' };
  }
  if (isNaN(kg) || kg < LIMITI.kgMin || kg > LIMITI.kgMax) {
    return { ok: false, errore: 'kg', messaggio: 'Peso reale non valido (0,5–200 kg).' };
  }
  return { ok: true, valori: { cm: arrotonda(cm, 1), kg: arrotonda(kg, 3) } };
}

function statistiche_(valori, nBins) {
  if (!valori.length) return { min: null, max: null, media: null, mediana: null, bins: [] };
  var v = valori.slice().sort(function (a, b) { return a - b; });
  var min = v[0], max = v[v.length - 1];
  var somma = 0;
  for (var i = 0; i < v.length; i++) somma += v[i];
  var m = Math.floor(v.length / 2);
  var mediana = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  var bins = [];
  var passo = (max - min) / nBins;
  if (passo === 0) {
    bins.push({ da: min, a: max, n: v.length });
  } else {
    for (var b = 0; b < nBins; b++) {
      bins.push({ da: arrotonda(min + b * passo, 3), a: arrotonda(min + (b + 1) * passo, 3), n: 0 });
    }
    for (var j = 0; j < v.length; j++) {
      var k = Math.min(nBins - 1, Math.floor((v[j] - min) / passo));
      bins[k].n++;
    }
  }
  return { min: min, max: max, media: arrotonda(somma / v.length, 3), mediana: arrotonda(mediana, 3), bins: bins };
}

/**
 * Calcola le DUE classifiche: una per il salame (cm) e una per il formaggio (kg).
 * stime: [{id, deviceId, nome, cm, kg, timestamp}] — timestamp numerico (ms).
 * In ciascuna vince chi ha lo scarto assoluto più piccolo; a parità chi ha inviato prima.
 * Restituisce { pubblici: {...}, dev: {deviceId: posizione nel salame} }.
 * pubblici.classifica è ordinata per il salame; ogni voce ha posCm e posKg.
 */
function calcolaRisultati(stime, realeCm, realeKg) {
  if (!(realeCm > 0) || !(realeKg > 0)) throw new Error('Misure reali non valide');
  var righe = stime.map(function (s, i) {
    return {
      ordine: i, deviceId: s.deviceId, nome: s.nome, cm: s.cm, kg: s.kg, timestamp: Number(s.timestamp) || 0,
      // arrotondo a 6 decimali per non far decidere una parità al rumore dei float
      dCm: Math.round(Math.abs(s.cm - realeCm) * 1e6) / 1e6,
      dKg: Math.round(Math.abs(s.kg - realeKg) * 1e6) / 1e6
    };
  });
  function ordina(chiave) {
    return righe.slice().sort(function (a, b) {
      return (a[chiave] - b[chiave]) || (a.timestamp - b.timestamp) || (a.ordine - b.ordine);
    });
  }
  var perKg = ordina('dKg');
  perKg.forEach(function (r, i) { r.posKg = i + 1; });
  var perCm = ordina('dCm');
  perCm.forEach(function (r, i) { r.posCm = i + 1; });
  function voce(r) {
    return {
      nome: r.nome, cm: r.cm, kg: r.kg, posCm: r.posCm, posKg: r.posKg,
      errCm: arrotonda(r.dCm / realeCm * 100, 2), errKg: arrotonda(r.dKg / realeKg * 100, 2)
    };
  }
  var dev = {};
  perCm.forEach(function (r) { dev[r.deviceId] = r.posCm; });
  return {
    pubblici: {
      reale: { cm: realeCm, kg: realeKg },
      totale: righe.length,
      podio: { salame: perCm.slice(0, 3).map(voce), formaggio: perKg.slice(0, 3).map(voce) },
      classifica: perCm.map(voce),
      distribuzione: {
        cm: statistiche_(stime.map(function (s) { return s.cm; }), 10),
        kg: statistiche_(stime.map(function (s) { return s.kg; }), 10)
      }
    },
    dev: dev
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    LIMITI: LIMITI, parseNumero: parseNumero, arrotonda: arrotonda, pulisciNome: pulisciNome,
    normalizzaNome: normalizzaNome, deviceIdValido: deviceIdValido, validaStima: validaStima,
    validaMisureReali: validaMisureReali, calcolaRisultati: calcolaRisultati
  };
}
