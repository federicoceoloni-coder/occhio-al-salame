import { API_URL, TIMEOUT_MS } from './config.js';

// Apps Script risponde con un redirect verso script.googleusercontent.com: fetch lo segue da solo.
// POST con text/plain = richiesta "semplice", niente preflight CORS.
async function chiama(url, opzioni, timeout) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout || TIMEOUT_MS) : null;
  try {
    const r = await fetch(url, Object.assign({
      redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined
    }, opzioni));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const testo = await r.text();
    return JSON.parse(testo); // se arriva una pagina HTML (errore Google) qui esplode: è voluto
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function leggiStato(deviceId, versioneNota) {
  let url = API_URL + '?action=stato';
  if (deviceId) url += '&deviceId=' + encodeURIComponent(deviceId);
  if (versioneNota != null) url += '&v=' + encodeURIComponent(versioneNota);
  return chiama(url, { method: 'GET' });
}

export function scrivi(corpo, timeout) {
  return chiama(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(corpo)
  }, timeout || 40000);
}
