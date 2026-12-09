// localStorage può mancare o lanciare eccezioni (navigazione privata, spazio pieno):
// in quel caso si ripiega sulla memoria, e il gioco funziona finché la pagina resta aperta.
const PREFISSO = 'salame.';
const memoria = {};
let disponibile = false;
try {
  localStorage.setItem(PREFISSO + 't', '1');
  localStorage.removeItem(PREFISSO + 't');
  disponibile = true;
} catch (e) { disponibile = false; }

export function leggi(chiave) {
  try {
    const v = disponibile ? localStorage.getItem(PREFISSO + chiave) : memoria[chiave];
    return v == null ? null : JSON.parse(v);
  } catch (e) { return memoria[chiave] ? JSON.parse(memoria[chiave]) : null; }
}

export function salva(chiave, valore) {
  const s = JSON.stringify(valore);
  memoria[chiave] = s;
  try { if (disponibile) localStorage.setItem(PREFISSO + chiave, s); } catch (e) { /* resta in memoria */ }
}

export function rimuovi(chiave) {
  delete memoria[chiave];
  try { if (disponibile) localStorage.removeItem(PREFISSO + chiave); } catch (e) { /* niente */ }
}

export function deviceId() {
  let id = leggi('deviceId');
  if (typeof id === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(id)) return id;
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const n = 24;
  let bytes = [];
  try {
    bytes = Array.from(crypto.getRandomValues(new Uint8Array(n)));
  } catch (e) {
    for (let i = 0; i < n; i++) bytes.push(Math.floor(Math.random() * 256));
  }
  id = bytes.map((b) => alfabeto[b % alfabeto.length]).join('');
  salva('deviceId', id);
  return id;
}

export const persistente = () => disponibile;
