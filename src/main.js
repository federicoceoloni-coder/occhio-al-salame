import { API_URL, TITOLO, SOTTOTITOLO, EVENTO, POLL_MIN_MS, POLL_MAX_MS, POLL_RIVELATO_MS, POLL_ERRORE_MAX_MS } from './config.js';
import { leggiStato, scrivi } from './api.js';
import { leggi, salva, rimuovi, deviceId } from './storage.js';
import { FRASI_ATTESA, titoloScherzoso, fraseScarto, cm, kg, num } from './testi.js';
import { avviaRivelazione } from './rivelazione.js';
import { avviaScena2d, webglDisponibile } from './scena2d.js';
import pubblico from '../config/pubblico.json';

const $ = (id) => document.getElementById(id);
const DEV = deviceId();

let stato = null;                    // ultima risposta del server
let stima = leggi('stima');          // {id, nome, cm, kg}
let risultati = leggi('risultati');  // {versione, reale, podio, classifica, totale, personale}
let schermata = null;
let rivelazioneInCorso = null;

$('titolo').textContent = TITOLO;
$('sottotitolo').textContent = SOTTOTITOLO;
$('evento').textContent = EVENTO;
document.title = TITOLO;

/* ---------- scena 3D con piano B 2D ---------- */

let scena = null;        // { tipo: '3d' | '2d', ... }
let scenaRichiesta = false;

function passaAl2d() {
  if (scena && scena.tipo === '3d') scena.distruggi();
  scena = avviaScena2d($('scena'));
}

function preparaScena() {
  if (scenaRichiesta) return;
  scenaRichiesta = true;
  if (pubblico.modelli3d === '2d' || !webglDisponibile()) return passaAl2d();
  import('./scena3d.js')
    .then((m) => m.avviaScena3d($('scena'), { suTroppoLento: passaAl2d }))
    .then((s) => { scena = s; })
    .catch((e) => { console.warn("3D non disponibile:", e && e.message); passaAl2d(); });
}

/* ---------- schermate ---------- */

function mostra(nome) {
  if (schermata === nome) return;
  schermata = nome;
  ['caricamento', 'inserimento', 'attesa', 'chiuso', 'rivelazione', 'risultato'].forEach((s) => {
    $('s-' + s).hidden = s !== nome;
  });
  document.body.dataset.schermata = nome;
  if (nome === 'inserimento' || nome === 'attesa' || nome === 'chiuso') preparaScena();
  if (scena && scena.aggiornaCiclo) scena.aggiornaCiclo();
  window.scrollTo(0, 0);
}

function avviso(testo) {
  $('avviso').textContent = testo || '';
  $('avviso').hidden = !testo;
}

function contatore(n) {
  return n === 1 ? '1 stima ricevuta' : n + ' stime ricevute';
}

function aggiorna() {
  if (!stato) return mostra('caricamento');
  if (stato.fase === 'rivelato' && risultati) {
    if (leggi('vista') === risultati.versione) {
      if (!rivelazioneInCorso) { disegnaRisultato(); mostra('risultato'); }
    } else if (!rivelazioneInCorso) {
      lanciaRivelazione();
    }
    return;
  }
  fermaRivelazione();
  if (stima) {
    $('a-nome').textContent = stima.nome;
    $('a-cm').textContent = cm(stima.cm);
    $('a-kg').textContent = kg(stima.kg);
    $('a-contatore').textContent = contatore(stato.conteggio);
    $('a-fase').textContent = stato.fase === 'chiuso'
      ? 'Giocate chiuse: tra poco la rivelazione!'
      : 'Le giocate sono ancora aperte.';
    return mostra('attesa');
  }
  if (stato.fase === 'aperto') return mostra('inserimento');
  $('c-contatore').textContent = contatore(stato.conteggio);
  mostra('chiuso');
}

/* ---------- rivelazione e risultato ---------- */

function lanciaRivelazione() {
  const r = risultati;
  mostra('rivelazione');
  $('btn-salta').hidden = true;
  const fine = () => {
    if (!rivelazioneInCorso) return;
    rivelazioneInCorso = null;
    salva('vista', r.versione);
    aggiorna();
  };
  rivelazioneInCorso = avviaRivelazione($('rivelazione'), r, stima, fine);
  const timerSalta = setTimeout(() => { $('btn-salta').hidden = false; }, 5000);
  rivelazioneInCorso.timerSalta = timerSalta;
  $('btn-salta').onclick = () => { fermaRivelazione(); salva('vista', r.versione); aggiorna(); };
}

function fermaRivelazione() {
  if (!rivelazioneInCorso) return;
  clearTimeout(rivelazioneInCorso.timerSalta);
  rivelazioneInCorso.ferma();
  rivelazioneInCorso = null;
}

function cella(testo, classe) {
  const td = document.createElement('td');
  td.textContent = testo;
  if (classe) td.className = classe;
  return td;
}

let risultatoDisegnato = null;
function disegnaRisultato() {
  const r = risultati;
  if (risultatoDisegnato === r.versione) return;
  risultatoDisegnato = r.versione;
  $('r-cm').textContent = cm(r.reale.cm);
  $('r-kg').textContent = kg(r.reale.kg);

  const p = r.personale;
  $('r-personale').hidden = !p;
  if (p) {
    $('r-pos').textContent = p.pos + 'º';
    $('r-su').textContent = ' su ' + r.totale;
    $('r-titolo').textContent = '«' + titoloScherzoso(p, r.reale) + '»';
    $('r-scarto-cm').textContent = 'Salame: hai detto ' + cm(p.cm) + '. ' + fraseScarto('cm', p.cm, r.reale.cm);
    $('r-scarto-kg').textContent = 'Formaggio: hai detto ' + kg(p.kg) + '. ' + fraseScarto('kg', p.kg, r.reale.kg);
  }

  const podio = $('r-podio');
  podio.textContent = '';
  const medaglie = ['🥇', '🥈', '🥉'];
  r.podio.forEach((x, i) => {
    const li = document.createElement('li');
    li.className = 'gradino g' + (i + 1);
    const m = document.createElement('span'); m.className = 'medaglia'; m.textContent = medaglie[i];
    const n = document.createElement('span'); n.className = 'nome'; n.textContent = x.nome;
    const d = document.createElement('span'); d.className = 'dettaglio';
    d.textContent = cm(x.cm) + ' · ' + kg(x.kg);
    li.append(m, n, d);
    podio.appendChild(li);
  });
  if (!r.podio.length) {
    const li = document.createElement('li');
    li.textContent = 'Nessuna stima in gara.';
    podio.appendChild(li);
  }

  const corpo = $('r-classifica');
  corpo.textContent = '';
  const frammento = document.createDocumentFragment();
  r.classifica.forEach((x) => {
    const tr = document.createElement('tr');
    if (p && x.pos === p.pos) { tr.className = 'io'; tr.id = 'riga-io'; }
    tr.append(cella(String(x.pos)), cella(x.nome, 'nome'), cella(cm(x.cm)), cella(kg(x.kg)), cella(num(x.punti, 1) + '%'));
    frammento.appendChild(tr);
  });
  corpo.appendChild(frammento);
}

$('btn-rivedi').addEventListener('click', () => {
  rimuovi('vista');
  aggiorna();
});

/* ---------- risposta del server ---------- */

function applica(s) {
  const epocaNota = leggi('epoca');
  if (epocaNota != null && epocaNota !== s.epoca) {
    // L'admin ha fatto un reset: si riparte da zero.
    stima = null; risultati = null;
    rimuovi('stima'); rimuovi('risultati'); rimuovi('vista');
  }
  salva('epoca', s.epoca);
  if (s.eliminata && stima) {
    stima = null;
    rimuovi('stima');
    avviso('La tua stima è stata rimossa dagli organizzatori. Puoi inviarne una nuova.');
  }
  if (s.fase === 'rivelato') {
    if (!s.invariato && s.classifica) {
      risultati = { versione: s.versione, reale: s.reale, podio: s.podio, classifica: s.classifica,
        totale: s.totale, personale: s.personale };
      salva('risultati', risultati);
    }
  } else if (risultati) {
    risultati = null;
    rimuovi('risultati');
  }
  stato = s;
  aggiorna();
}

/* ---------- polling ---------- */

let timer = null;
let inVolo = false;
let erroriDiFila = 0;
let ultimaChiamata = 0;

function prossimoIntervallo() {
  let base = POLL_MIN_MS + Math.random() * (POLL_MAX_MS - POLL_MIN_MS);
  if (stato && stato.fase === 'rivelato' && risultati) base = POLL_RIVELATO_MS * (0.8 + Math.random() * 0.4);
  if (erroriDiFila > 0) base = Math.min(POLL_ERRORE_MAX_MS, base * Math.pow(2, erroriDiFila));
  return base;
}

function pianifica() {
  clearTimeout(timer);
  if (document.hidden) return; // pagina nascosta: nessun polling
  timer = setTimeout(interroga, prossimoIntervallo());
}

async function interroga() {
  if (inVolo) return;
  inVolo = true;
  ultimaChiamata = Date.now();
  try {
    const v = risultati ? risultati.versione : null;
    const s = await leggiStato(DEV, v);
    if (!s || !s.ok) throw new Error((s && s.errore) || 'risposta');
    erroriDiFila = 0;
    if ($('avviso').dataset.rete) { delete $('avviso').dataset.rete; avviso(''); }
    applica(s);
  } catch (e) {
    erroriDiFila++;
    if (erroriDiFila >= 2 && $('avviso').hidden) {
      $('avviso').dataset.rete = '1';
      avviso('Connessione debole… continuo a riprovare.');
    }
  } finally {
    inVolo = false;
    pianifica();
  }
}

// Il caso reale: il collega sblocca il telefono e deve vedere subito lo stato aggiornato.
function risveglio() {
  if (document.hidden) { clearTimeout(timer); return; }
  if (Date.now() - ultimaChiamata < 1500) return pianifica();
  erroriDiFila = 0;
  clearTimeout(timer);
  interroga();
}
document.addEventListener('visibilitychange', risveglio);
window.addEventListener('pageshow', risveglio);
window.addEventListener('focus', risveglio);
window.addEventListener('online', risveglio);

/* ---------- invio ---------- */

function numeroValido(testo, min, max) {
  const s = String(testo).replace(/\s+/g, '').replace(/(cm|kg)$/i, '');
  if (!/^\d{1,5}([.,]\d{1,6})?$/.test(s)) return false;
  const n = parseFloat(s.replace(',', '.'));
  return n >= min && n <= max;
}

function erroreModulo(testo, campo) {
  $('errore-modulo').textContent = testo || '';
  $('errore-modulo').hidden = !testo;
  ['f-nome', 'f-cm', 'f-kg'].forEach((id) => $(id).classList.toggle('sbagliato', id === campo));
  if (campo) $(campo).focus();
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

$('modulo').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nome = $('f-nome').value.trim();
  const vCm = $('f-cm').value.trim();
  const vKg = $('f-kg').value.trim();
  if (nome.length < 2) return erroreModulo('Scrivi il tuo nome (almeno 2 caratteri).', 'f-nome');
  if (!numeroValido(vCm, 10, 1000)) return erroreModulo('La lunghezza deve essere un numero tra 10 e 1000 cm.', 'f-cm');
  if (!numeroValido(vKg, 0.5, 200)) return erroreModulo('Il peso deve essere un numero tra 0,5 e 200 kg (es. 12,5).', 'f-kg');
  erroreModulo('');

  const btn = $('btn-invia');
  btn.disabled = true;
  btn.textContent = 'Invio in corso…';
  let risposta = null;
  // L'invio è idempotente (un voto per dispositivo), quindi riprovare è sicuro.
  for (let tentativo = 0; tentativo < 4 && !risposta; tentativo++) {
    if (tentativo) await pausa(1200 * tentativo + Math.random() * 800);
    try {
      const r = await scrivi({ action: 'invia', deviceId: DEV, nome, cm: vCm, kg: vKg });
      if (r && r.errore !== 'occupato' && r.errore !== 'interno') risposta = r;
    } catch (e) { /* rete: riprovo */ }
  }
  btn.disabled = false;
  btn.textContent = 'Gioca la mia stima';

  if (!risposta) return erroreModulo('Non riesco a contattare il server. Controlla la connessione e riprova.');
  if (!risposta.ok) {
    const campi = { nome: 'f-nome', nome_duplicato: 'f-nome', cm: 'f-cm', kg: 'f-kg' };
    erroreModulo(risposta.messaggio || 'Qualcosa è andato storto, riprova.', campi[risposta.errore]);
    if (risposta.errore === 'chiuso') interroga();
    return;
  }
  stima = risposta.stima;
  salva('stima', stima);
  salva('epoca', risposta.epoca);
  avviso(risposta.giaRegistrata ? 'Avevi già giocato da questo telefono: vale la prima stima.' : '');
  if (stato) { stato.conteggio = Math.max(stato.conteggio + (risposta.giaRegistrata ? 0 : 1), 1); }
  aggiorna();
  interroga();
});

/* ---------- frasi in attesa ---------- */

let iFrase = Math.floor(Math.random() * FRASI_ATTESA.length);
function ruotaFrase() {
  $('a-frase').textContent = FRASI_ATTESA[iFrase % FRASI_ATTESA.length];
  iFrase++;
}
ruotaFrase();
setInterval(() => { if (!document.hidden && schermata === 'attesa') ruotaFrase(); }, 5000);

/* ---------- avvio ---------- */

if (!API_URL) {
  avviso('Configurazione mancante: apiUrl non impostato in config/pubblico.json.');
} else {
  if (risultati) { stato = { fase: 'rivelato', versione: risultati.versione, epoca: leggi('epoca'), conteggio: risultati.totale }; aggiorna(); }
  interroga();
}
