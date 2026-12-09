// Pannello di regia. Il PIN non è nel codice: lo digita l'admin e lo verifica il server a ogni azione.
import { API_URL } from './config.js';
import { scrivi } from './api.js';
import { cm, kg, scarto } from './testi.js';

const $ = (id) => document.getElementById(id);
let pin = '';
try { pin = sessionStorage.getItem('salame.pin') || ''; } catch (e) { /* niente */ }
let occupato = false;

function esito(testo) { $('esito').textContent = testo || ''; }

async function azione(action, extra) {
  if (occupato) return null;
  occupato = true;
  esito('Attendi…');
  try {
    const r = await scrivi(Object.assign({ action, pin }, extra || {}));
    if (!r.ok) {
      esito('⚠ ' + (r.messaggio || r.errore));
      if (r.errore === 'pin_errato' || r.errore === 'pin_bloccato' || r.errore === 'pin_non_impostato') esci();
      return null;
    }
    esito('');
    return r;
  } catch (e) {
    esito('⚠ Errore di rete, riprova.');
    return null;
  } finally {
    occupato = false;
  }
}

function esci() {
  pin = '';
  try { sessionStorage.removeItem('salame.pin'); } catch (e) { /* niente */ }
  $('pannello').hidden = true;
  $('accesso').hidden = false;
}

function disegnaStato(st) {
  if (!st) return;
  $('fase').textContent = st.fase;
  $('conteggio').textContent = st.conteggio;
  $('conteggio-etichetta').textContent = st.conteggio === 1 ? 'stima valida' : 'stime valide';
  $('reali').textContent = st.reale ? 'Misure rivelate: ' + cm(st.reale.cm) + ' e ' + kg(st.reale.kg) : '';
  $('btn-chiudi').disabled = st.fase !== 'aperto';
  $('btn-riapri').disabled = st.fase !== 'chiuso';
  $('btn-annulla').disabled = st.fase !== 'rivelato';
  $('blocco-rivela').hidden = st.fase === 'rivelato';
}

function disegnaStime(stime) {
  const corpo = $('stime');
  corpo.textContent = '';
  stime.slice().reverse().forEach((s) => {
    const tr = document.createElement('tr');
    if (s.eliminata) tr.className = 'eliminata';
    const ora = new Date(s.timestamp).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    [ora, s.nome, cm(s.cm), kg(s.kg)].forEach((t) => {
      const td = document.createElement('td'); td.textContent = t; tr.appendChild(td);
    });
    const td = document.createElement('td');
    if (!s.eliminata) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mini'; b.textContent = 'elimina';
      b.onclick = async () => {
        if (!confirm('Eliminare la stima di ' + s.nome + ' (' + cm(s.cm) + ', ' + kg(s.kg) + ')?')) return;
        if (await azione('admin_elimina', { id: s.id })) carica();
      };
      td.appendChild(b);
    }
    tr.appendChild(td);
    corpo.appendChild(tr);
  });
}

function disegnaPodi(r) {
  const visibile = !!(r.podio && r.stato.reale);
  $('blocco-podi').hidden = !visibile;
  if (!visibile) return;
  const reale = r.stato.reale;
  $('p-reale-cm').textContent = '(reale: ' + cm(reale.cm) + ')';
  $('p-reale-kg').textContent = '(reale: ' + kg(reale.kg) + ')';
  const medaglie = ['🥇', '🥈', '🥉'];
  [['cm', 'salame', 'posCm'], ['kg', 'formaggio', 'posKg']].forEach(([tipo, chiave, pos]) => {
    const fmt = (x) => (tipo === 'cm' ? cm(x.cm) : kg(x.kg));
    const lista = $('p-podio-' + tipo);
    lista.textContent = '';
    r.podio[chiave].forEach((x, i) => {
      const li = document.createElement('li'); li.className = 'gradino g' + (i + 1);
      const m = document.createElement('span'); m.className = 'medaglia'; m.textContent = medaglie[i];
      const n = document.createElement('span'); n.className = 'nome'; n.textContent = x.nome;
      const d = document.createElement('span'); d.className = 'dettaglio';
      d.textContent = 'ha detto ' + fmt(x) + ' · scarto ' + scarto(tipo, x, reale);
      li.append(m, n, d); lista.appendChild(li);
    });
    const corpo = $('p-class-' + tipo);
    corpo.textContent = '';
    r.classifica.slice().sort((a, b) => a[pos] - b[pos]).forEach((x) => {
      const tr = document.createElement('tr');
      [String(x[pos]), x.nome, fmt(x), scarto(tipo, x, reale)].forEach((t) => {
        const td = document.createElement('td'); td.textContent = t; tr.appendChild(td);
      });
      corpo.appendChild(tr);
    });
  });
}

async function carica() {
  const r = await azione('admin_elenco');
  if (!r) return false;
  $('accesso').hidden = true;
  $('pannello').hidden = false;
  disegnaStato(r.stato);
  disegnaStime(r.stime);
  disegnaPodi(r);
  return true;
}

$('form-pin').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  pin = $('pin').value;
  $('pin').value = '';
  if (await carica()) {
    try { sessionStorage.setItem('salame.pin', pin); } catch (e) { /* niente */ }
  }
});

$('btn-aggiorna').onclick = carica;
$('btn-chiudi').onclick = async () => { if (await azione('admin_chiudi')) carica(); };
$('btn-riapri').onclick = async () => { if (await azione('admin_riapri')) carica(); };

$('form-rivela').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const misure = { cm: $('reale-cm').value.trim(), kg: $('reale-kg').value.trim() };
  const prova = await azione('admin_rivela', misure); // primo passaggio: solo riepilogo dal server
  if (!prova) return;
  const testo = 'Confermi ' + cm(prova.riepilogo.cm) + ' e ' + kg(prova.riepilogo.kg) + '?\n\n' +
    prova.stime + ' stime in gara. Tutti i telefoni vedranno subito i risultati.';
  if (!confirm(testo)) return esito('Rivelazione non confermata.');
  const r = await azione('admin_rivela', Object.assign({ conferma: true }, misure));
  if (r) {
    $('reale-cm').value = ''; $('reale-kg').value = '';
    await carica();
    esito('Rivelato! I podi sono qui sotto.');
  }
});

$('btn-annulla').onclick = async () => {
  if (!confirm('Annullare la rivelazione? I telefoni torneranno in attesa e potrai reinserire le misure.')) return;
  if (await azione('admin_annulla_rivelazione')) carica();
};

$('btn-reset').onclick = async () => {
  if (!confirm('RESET: cancello TUTTE le stime e riapro il gioco. Continuare?')) return;
  const parola = prompt('Seconda conferma: scrivi RESET in maiuscolo.');
  if (parola !== 'RESET') return esito('Reset annullato.');
  if (await azione('admin_reset', { conferma: 'RESET' })) carica();
};

// Aggiornamento automatico dell'elenco mentre il pannello è aperto e visibile.
setInterval(() => { if (pin && !$('pannello').hidden && !document.hidden && !occupato) carica(); }, 15000);

if (!API_URL) esito('Configurazione mancante: apiUrl non impostato.');
else if (pin) carica();
