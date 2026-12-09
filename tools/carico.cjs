/**
 * Prova di carico contro il backend vero.
 * Simula N telefoni che fanno polling, INVII stime concentrate in 30 s e la lettura dei risultati alla rivelazione.
 * La rivelazione la fa l'admin dal pannello mentre lo script gira (lo script non conosce il PIN).
 *
 * Uso: node tools/carico.cjs [--client 225] [--invii 100] [--durata 300] [--min 6] [--max 8] [--inviiDa 60]
 * Dietro un proxy: NODE_USE_ENV_PROXY=1 node tools/carico.cjs ...
 * ATTENZIONE: scrive stime finte ("Carico N"). Alla fine fare Reset dal pannello admin.
 */
const pubblico = require('../config/pubblico.json');

const arg = (nome, def) => {
  const i = process.argv.indexOf('--' + nome);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const N = arg('client', 225), INVII = arg('invii', 100), DURATA = arg('durata', 300) * 1000;
const MIN = arg('min', 6) * 1000, MAX = arg('max', 8) * 1000, INVII_DA = arg('inviiDa', 60) * 1000;
const API = process.env.API_URL || pubblico.apiUrl;
const SESSIONE = Date.now().toString(36);

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const inizio = Date.now();
const campioni = []; // {t, tipo, ms, ok, errore, bytes}
let inVolo = 0, maxInVolo = 0;
let primaRivelazione = 0;
const ritardiRivelazione = [];

async function chiama(tipo, url, opzioni) {
  const t0 = Date.now();
  inVolo++; maxInVolo = Math.max(maxInVolo, inVolo);
  const c = { t: t0 - inizio, tipo, ok: false };
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(40000), ...opzioni });
    const testo = await r.text();
    c.bytes = testo.length;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j;
    try { j = JSON.parse(testo); } catch (e) { throw new Error('non JSON: ' + testo.slice(0, 60).replace(/\s+/g, ' ')); }
    if (!j.ok) throw new Error('app: ' + j.errore);
    c.ok = true;
    return j;
  } catch (e) {
    c.errore = String(e.message || e).slice(0, 80);
    return null;
  } finally {
    inVolo--;
    c.ms = Date.now() - t0;
    campioni.push(c);
  }
}

async function client(i) {
  const dev = ('carico-' + SESSIONE + '-' + String(i).padStart(4, '0')).padEnd(24, 'x');
  let versioneNota = null, errori = 0, inviato = i >= INVII;
  await pausa(Math.random() * MAX); // i telefoni non partono tutti insieme
  while (Date.now() - inizio < DURATA) {
    // invio: i primi INVII client giocano in una finestra di 30 s
    if (!inviato && Date.now() - inizio >= INVII_DA + (i / INVII) * 30000) {
      inviato = true;
      for (let tentativo = 0; tentativo < 4; tentativo++) {
        if (tentativo) await pausa(1200 * tentativo + Math.random() * 800);
        const corpo = { action: 'invia', deviceId: dev, nome: 'Carico ' + SESSIONE + ' ' + i,
          cm: String(100 + (i * 7) % 150) + ',5', kg: String(5 + (i * 3) % 20) + ',25' };
        const r = await chiama(tentativo ? 'invia (riprova)' : 'invia', API,
          { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
        if (r) break;
      }
    }
    const url = API + '?action=stato&deviceId=' + dev + (versioneNota != null ? '&v=' + versioneNota : '');
    const s = await chiama(versioneNota != null ? 'stato (dopo risultati)' : 'stato', url, { method: 'GET' });
    if (!s) errori++; else {
      errori = 0;
      if (s.fase === 'rivelato' && s.classifica) {
        if (!primaRivelazione) primaRivelazione = Date.now();
        ritardiRivelazione.push(Date.now() - primaRivelazione);
        campioni[campioni.length - 1].tipo = 'stato (con risultati)';
        versioneNota = s.versione;
      } else if (s.fase !== 'rivelato') versioneNota = null;
    }
    let attesa = MIN + Math.random() * (MAX - MIN);
    if (versioneNota != null) attesa = 30000 * (0.8 + Math.random() * 0.4);
    if (errori) attesa = Math.min(60000, attesa * Math.pow(2, errori));
    await pausa(attesa);
  }
}

function percentile(v, p) {
  if (!v.length) return 0;
  const o = v.slice().sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor(o.length * p))];
}

function riga(etichetta, lista) {
  const ms = lista.filter((c) => c.ok).map((c) => c.ms);
  const ko = lista.filter((c) => !c.ok);
  return etichetta.padEnd(26) + String(lista.length).padStart(6) + String(ko.length).padStart(7) +
    (lista.length ? (ko.length / lista.length * 100).toFixed(1) + '%' : '-').padStart(7) +
    String(percentile(ms, 0.5)).padStart(7) + String(percentile(ms, 0.95)).padStart(7) +
    String(percentile(ms, 0.99)).padStart(7) + String(ms.length ? Math.max(...ms) : 0).padStart(7);
}

(async () => {
  console.log(`Carico: ${N} client, polling ${MIN / 1000}-${MAX / 1000}s, ${INVII} invii dal secondo ${INVII_DA / 1000}, durata ${DURATA / 1000}s`);
  const avanzamento = setInterval(() => {
    const ultimi = campioni.filter((c) => c.t > Date.now() - inizio - 30000);
    console.log(`[${String(Math.round((Date.now() - inizio) / 1000)).padStart(3)}s] richieste ultimi 30s: ${ultimi.length}, errori: ${ultimi.filter((c) => !c.ok).length}, in volo: ${inVolo}` +
      (primaRivelazione ? `, client con risultati: ${ritardiRivelazione.length}` : ''));
  }, 30000);
  await Promise.all(Array.from({ length: N }, (_, i) => client(i)));
  clearInterval(avanzamento);

  console.log('\n' + 'tipo'.padEnd(26) + 'totale'.padStart(6) + 'errori'.padStart(7) + '%'.padStart(7) + 'p50'.padStart(7) + 'p95'.padStart(7) + 'p99'.padStart(7) + 'max'.padStart(7) + '  (ms)');
  const tipi = [...new Set(campioni.map((c) => c.tipo))].sort();
  tipi.forEach((t) => console.log(riga(t, campioni.filter((c) => c.tipo === t))));
  console.log(riga('TUTTE', campioni));
  console.log('\nMassimo richieste contemporanee in volo:', maxInVolo);
  const perErrore = {};
  campioni.filter((c) => !c.ok).forEach((c) => { perErrore[c.tipo + ' → ' + c.errore] = (perErrore[c.tipo + ' → ' + c.errore] || 0) + 1; });
  Object.entries(perErrore).sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log('  ' + v + '× ' + k));
  const inviiOk = campioni.filter((c) => c.tipo.startsWith('invia') && c.ok).length;
  console.log('\nInvii confermati dal server:', inviiOk, '— controlla che il conteggio delle stime sia cresciuto di altrettanto.');
  if (primaRivelazione) {
    console.log(`\nRivelazione: ${ritardiRivelazione.length}/${N} client hanno ricevuto i risultati; ` +
      `ritardo dal primo: p50 ${percentile(ritardiRivelazione, 0.5)} ms, p95 ${percentile(ritardiRivelazione, 0.95)} ms, max ${Math.max(...ritardiRivelazione)} ms`);
    const conRis = campioni.filter((c) => c.tipo === 'stato (con risultati)' && c.ok);
    if (conRis.length) console.log('Dimensione risposta con risultati:', Math.round(conRis[0].bytes / 1024) + ' KB');
  } else {
    console.log('\nRivelazione non avvenuta durante la prova.');
  }
})();
