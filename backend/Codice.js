/**
 * Indovina il salame & il formaggio — backend Apps Script (solo API JSON).
 * Letture: GET ?action=stato. Scritture: POST text/plain con corpo JSON.
 * Il PIN admin sta nella Script Property ADMIN_PIN (mai nel codice).
 */

var FOGLIO_STIME = 'Stime';
var FOGLIO_RIS = 'Risultati';
var INTESTAZIONI = ['id', 'deviceId', 'nome', 'nomeNormalizzato', 'cm', 'kg', 'timestamp', 'eliminata'];
var TTL = 21600; // 6 ore, il massimo della cache
var K_STATO = 'stato', K_RIS = 'ris', K_DEV = 'dev', K_IDX = 'idx';
var PIN_MAX_ERRORI = 5, PIN_BLOCCO_SEC = 300;

/* ---------- ingresso ---------- */

function doGet(e) {
  return rispondi_(function () {
    var p = (e && e.parameter) || {};
    if (p.action === 'stato') return azioneStato_(p.deviceId, p.v);
    return errore_('azione_sconosciuta', 'Azione non valida.');
  });
}

function doPost(e) {
  return rispondi_(function () {
    var testo = e && e.postData && e.postData.contents;
    if (!testo || testo.length > 2000) return errore_('richiesta', 'Richiesta non valida.');
    var d;
    try { d = JSON.parse(testo); } catch (x) { return errore_('richiesta', 'Richiesta non valida.'); }
    if (!d || typeof d !== 'object') return errore_('richiesta', 'Richiesta non valida.');
    var azione = String(d.action || '');
    if (azione === 'invia') return azioneInvia_(d);
    if (azione === 'stato') return azioneStato_(d.deviceId, d.v);
    if (azione.indexOf('admin_') === 0) return azioneAdmin_(azione, d);
    return errore_('azione_sconosciuta', 'Azione non valida.');
  });
}

function rispondi_(fn) {
  var out;
  try {
    out = fn();
  } catch (err) {
    console.error(err && err.stack ? err.stack : String(err));
    out = errore_('interno', 'Errore del server, riprova.');
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function errore_(codice, messaggio) {
  return { ok: false, errore: codice, messaggio: messaggio };
}

/* ---------- stato ---------- */

function statoIniziale_() {
  return { fase: 'aperto', versione: 1, epoca: 1, conteggio: 0 };
}

function leggiStato_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get(K_STATO);
  if (c) return JSON.parse(c);
  return ricaricaStato_();
}

function ricaricaStato_() {
  var p = PropertiesService.getScriptProperties().getProperty('STATO');
  var st = p ? JSON.parse(p) : statoIniziale_();
  CacheService.getScriptCache().put(K_STATO, JSON.stringify(st), TTL);
  return st;
}

/** Da chiamare solo con il lock acquisito. */
function scriviStato_(st) {
  var s = JSON.stringify(st);
  PropertiesService.getScriptProperties().setProperty('STATO', s);
  CacheService.getScriptCache().put(K_STATO, s, TTL);
}

/** Polling: nel caso normale fa una sola lettura di cache e non tocca il Foglio. */
function azioneStato_(deviceId, v) {
  var dev = deviceIdValido(deviceId) ? deviceId : null;
  var cache = CacheService.getScriptCache();
  var chiavi = [K_STATO, K_RIS, K_DEV];
  if (dev) chiavi.push('del_' + dev);
  var c = cache.getAll(chiavi);
  var st = c[K_STATO] ? JSON.parse(c[K_STATO]) : ricaricaStato_();
  var out = { ok: true, fase: st.fase, versione: st.versione, epoca: st.epoca, conteggio: st.conteggio };
  if (dev && c['del_' + dev] === String(st.epoca)) out.eliminata = true;
  if (st.fase !== 'rivelato') return out;

  out.rivelatoAt = st.rivelatoAt;
  // Il client che ha già i risultati di questa versione riceve una risposta corta.
  if (v !== undefined && v !== null && String(v) === String(st.versione)) {
    out.invariato = true;
    return out;
  }
  var pub, mappa;
  if (c[K_RIS] && c[K_DEV]) {
    pub = JSON.parse(c[K_RIS]);
    mappa = JSON.parse(c[K_DEV]);
  } else {
    var r = leggiRisultatiDaFoglio_();
    if (!r) return errore_('risultati', 'Risultati non disponibili, riprova.');
    mettiRisultatiInCache_(r);
    pub = r.pubblici;
    mappa = r.dev;
  }
  out.reale = pub.reale;
  out.totale = pub.totale;
  out.podio = pub.podio;
  out.classifica = pub.classifica;
  out.distribuzione = pub.distribuzione;
  out.personale = (dev && mappa[dev]) ? pub.classifica[mappa[dev] - 1] : null;
  return out;
}

/* ---------- foglio ---------- */

function foglio_(nome) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(nome) || ss.insertSheet(nome);
}

/** Legge tutte le righe di Stime come oggetti (riga = numero di riga nel foglio). */
function leggiRighe_() {
  var valori = foglio_(FOGLIO_STIME).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < valori.length; i++) {
    var r = valori[i];
    if (!r[0]) continue;
    out.push({
      riga: i + 1, id: String(r[0]), deviceId: String(r[1]), nome: String(r[2]),
      nomeNormalizzato: String(r[3]), cm: Number(r[4]), kg: Number(r[5]),
      timestamp: Number(r[6]), eliminata: !!r[7]
    });
  }
  return out;
}

function stimeValide_() {
  return leggiRighe_().filter(function (r) { return !r.eliminata; });
}

/** Indice in cache: per device la stima registrata, per nome normalizzato il device. */
function costruisciIndice_(stime) {
  var idx = { d: {}, n: {} };
  stime.forEach(function (s) {
    idx.d[s.deviceId] = { id: s.id, nome: s.nome, cm: s.cm, kg: s.kg };
    idx.n[s.nomeNormalizzato] = 1;
  });
  return idx;
}

function leggiIndice_() {
  var c = CacheService.getScriptCache().get(K_IDX);
  if (c) return JSON.parse(c);
  return costruisciIndice_(stimeValide_());
}

function salvaIndice_(idx) {
  CacheService.getScriptCache().put(K_IDX, JSON.stringify(idx), TTL);
}

/** Riallinea indice e conteggio al contenuto reale del foglio. Solo con il lock. */
function riallinea_(st) {
  var stime = stimeValide_();
  salvaIndice_(costruisciIndice_(stime));
  st.conteggio = stime.length;
  return stime;
}

/* ---------- risultati ---------- */

function mettiRisultatiInCache_(r) {
  var m = {};
  m[K_RIS] = JSON.stringify(r.pubblici);
  m[K_DEV] = JSON.stringify(r.dev);
  CacheService.getScriptCache().putAll(m, TTL);
}

function salvaRisultati_(r) {
  var sh = foglio_(FOGLIO_RIS);
  sh.clearContents();
  var s = JSON.stringify(r);
  var righe = [];
  // Una cella contiene al massimo 50.000 caratteri. Il prefisso # evita che Sheets interpreti il testo.
  for (var i = 0; i < s.length; i += 40000) righe.push(['#' + s.substr(i, 40000)]);
  sh.getRange(1, 1, righe.length, 1).setValues(righe);
  mettiRisultatiInCache_(r);
}

function leggiRisultatiDaFoglio_() {
  var valori = foglio_(FOGLIO_RIS).getDataRange().getValues();
  var s = '';
  for (var i = 0; i < valori.length; i++) {
    var cella = String(valori[i][0] || '');
    if (cella.charAt(0) === '#') s += cella.substr(1);
  }
  if (!s) return null;
  return JSON.parse(s);
}

function cancellaRisultati_() {
  foglio_(FOGLIO_RIS).clearContents();
  CacheService.getScriptCache().removeAll([K_RIS, K_DEV]);
}

/* ---------- invio stima ---------- */

function azioneInvia_(d) {
  if (!deviceIdValido(d.deviceId)) return errore_('device', 'Ricarica la pagina e riprova.');
  var st = leggiStato_();
  if (st.fase !== 'aperto') return errore_('chiuso', 'Le giocate sono chiuse.');
  var v = validaStima(d);
  if (!v.ok) return v;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return errore_('occupato', 'Tanta gente sta giocando: riprova tra un attimo.');
  try {
    st = leggiStato_();
    if (st.fase !== 'aperto') return errore_('chiuso', 'Le giocate sono chiuse.');
    var idx = leggiIndice_();
    if (idx.d[d.deviceId]) {
      return { ok: true, giaRegistrata: true, stima: idx.d[d.deviceId], epoca: st.epoca };
    }
    if (idx.n[v.valori.nomeNormalizzato]) {
      return errore_('nome_duplicato',
        'C\'è già qualcuno con questo nome: aggiungi l\'iniziale del cognome (es. "' + v.valori.nome + ' R.").');
    }
    var stima = { id: 's' + Utilities.getUuid().replace(/-/g, '').substr(0, 10), nome: v.valori.nome, cm: v.valori.cm, kg: v.valori.kg };
    try {
      foglio_(FOGLIO_STIME).appendRow([stima.id, d.deviceId, stima.nome, v.valori.nomeNormalizzato,
        stima.cm, stima.kg, Date.now(), '']);
      idx.d[d.deviceId] = stima;
      idx.n[v.valori.nomeNormalizzato] = 1;
      salvaIndice_(idx);
      st.conteggio = Object.keys(idx.d).length;
      scriviStato_(st);
      CacheService.getScriptCache().remove('del_' + d.deviceId);
    } catch (err) {
      // Se qualcosa va storto a metà, butto l'indice: verrà ricostruito dal foglio.
      CacheService.getScriptCache().remove(K_IDX);
      throw err;
    }
    return { ok: true, stima: stima, epoca: st.epoca };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- admin ---------- */

function verificaPin_(pin) {
  var cache = CacheService.getScriptCache();
  if (cache.get('pin_blocco')) {
    return errore_('pin_bloccato', 'Troppi tentativi: PIN bloccato per 5 minuti.');
  }
  var vero = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!vero) return errore_('pin_non_impostato', 'ADMIN_PIN non è impostato nelle proprietà dello script.');
  if (typeof pin === 'string' && pin.length === vero.length && pin === vero) {
    cache.remove('pin_err');
    return { ok: true };
  }
  var n = Number(cache.get('pin_err') || 0) + 1;
  if (n >= PIN_MAX_ERRORI) {
    cache.put('pin_blocco', '1', PIN_BLOCCO_SEC);
    cache.remove('pin_err');
    return errore_('pin_bloccato', 'Troppi tentativi: PIN bloccato per 5 minuti.');
  }
  cache.put('pin_err', String(n), 900);
  return errore_('pin_errato', 'PIN errato.');
}

function azioneAdmin_(azione, d) {
  var p = verificaPin_(d.pin);
  if (!p.ok) return p;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return errore_('occupato', 'Server occupato, riprova.');
  try {
    var st = ricaricaStato_();
    switch (azione) {
      case 'admin_elenco': return adminElenco_(st);
      case 'admin_elimina': return adminElimina_(st, d);
      case 'admin_chiudi': return adminFase_(st, 'aperto', 'chiuso');
      case 'admin_riapri': return adminFase_(st, 'chiuso', 'aperto');
      case 'admin_rivela': return adminRivela_(st, d);
      case 'admin_annulla_rivelazione': return adminAnnulla_(st);
      case 'admin_reset': return adminReset_(st, d);
    }
    return errore_('azione_sconosciuta', 'Azione non valida.');
  } finally {
    lock.releaseLock();
  }
}

function statoAdmin_(st) {
  return { fase: st.fase, versione: st.versione, conteggio: st.conteggio,
    reale: st.fase === 'rivelato' ? { cm: st.realeCm, kg: st.realeKg } : null };
}

function adminElenco_(st) {
  var stime = leggiRighe_().map(function (r) {
    return { id: r.id, nome: r.nome, cm: r.cm, kg: r.kg, timestamp: r.timestamp, eliminata: r.eliminata };
  });
  var out = { ok: true, stato: statoAdmin_(st), stime: stime };
  if (st.fase === 'rivelato') {
    // Dopo la rivelazione la regia vede podi e classifiche, per annunciarli.
    var r = leggiRisultatiDaFoglio_();
    if (r) { out.podio = r.pubblici.podio; out.classifica = r.pubblici.classifica; }
  }
  return out;
}

function adminFase_(st, da, a) {
  if (st.fase !== da) return errore_('fase', 'Operazione non possibile: la fase attuale è "' + st.fase + '".');
  st.fase = a;
  st.versione++;
  scriviStato_(st);
  return { ok: true, stato: statoAdmin_(st) };
}

function adminElimina_(st, d) {
  if (st.fase === 'rivelato') return errore_('fase', 'Annulla prima la rivelazione, poi elimina la stima.');
  var righe = leggiRighe_();
  var r = null;
  for (var i = 0; i < righe.length; i++) if (righe[i].id === String(d.id)) r = righe[i];
  if (!r) return errore_('non_trovata', 'Stima non trovata.');
  if (!r.eliminata) {
    foglio_(FOGLIO_STIME).getRange(r.riga, 8).setValue(1);
    CacheService.getScriptCache().put('del_' + r.deviceId, String(st.epoca), TTL);
  }
  riallinea_(st);
  scriviStato_(st);
  return { ok: true, stato: statoAdmin_(st) };
}

function adminRivela_(st, d) {
  if (st.fase === 'rivelato') return errore_('fase', 'I risultati sono già stati rivelati.');
  var m = validaMisureReali(d);
  if (!m.ok) return m;
  var stime = riallinea_(st);
  if (d.conferma !== true) {
    // Primo passaggio: solo riepilogo, non cambia nulla.
    return { ok: true, riepilogo: m.valori, stime: stime.length };
  }
  var r = calcolaRisultati(stime, m.valori.cm, m.valori.kg);
  salvaRisultati_(r);
  st.fase = 'rivelato';
  st.versione++;
  st.realeCm = m.valori.cm;
  st.realeKg = m.valori.kg;
  st.rivelatoAt = Date.now();
  scriviStato_(st);
  return { ok: true, stato: statoAdmin_(st), podio: r.pubblici.podio };
}

function adminAnnulla_(st) {
  if (st.fase !== 'rivelato') return errore_('fase', 'Non c\'è nessuna rivelazione da annullare.');
  st.fase = 'chiuso';
  st.versione++;
  delete st.realeCm;
  delete st.realeKg;
  delete st.rivelatoAt;
  scriviStato_(st);
  cancellaRisultati_();
  return { ok: true, stato: statoAdmin_(st) };
}

function adminReset_(st, d) {
  if (d.conferma !== 'RESET') return errore_('conferma', 'Conferma mancante.');
  var sh = foglio_(FOGLIO_STIME);
  sh.clearContents();
  sh.appendRow(INTESTAZIONI);
  cancellaRisultati_();
  CacheService.getScriptCache().remove(K_IDX);
  var nuovo = statoIniziale_();
  nuovo.versione = st.versione + 1;
  nuovo.epoca = st.epoca + 1;
  scriviStato_(nuovo);
  return { ok: true, stato: statoAdmin_(nuovo) };
}

/* ---------- installazione ---------- */

/** Da eseguire una volta dall'editor: concede i permessi e prepara i fogli. */
function setup() {
  var stime = foglio_(FOGLIO_STIME);
  if (stime.getLastRow() === 0) stime.appendRow(INTESTAZIONI);
  // Colonne di testo come "testo normale": un nome come "1E5" non deve diventare un numero.
  stime.getRange(1, 1, stime.getMaxRows(), 4).setNumberFormat('@');
  stime.setFrozenRows(1);
  var ris = foglio_(FOGLIO_RIS);
  ris.getRange(1, 1, ris.getMaxRows(), 1).setNumberFormat('@');
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (!props.getProperty('STATO')) scriviStato_(statoIniziale_());
    var st = ricaricaStato_();
    riallinea_(st);
    scriviStato_(st);
  } finally {
    lock.releaseLock();
  }
  console.log('Setup completato. ADMIN_PIN ' + (props.getProperty('ADMIN_PIN') ? 'impostato.' : 'NON impostato: aggiungilo nelle proprietà dello script.'));
}
