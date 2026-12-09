// Tutto ciò che sta qui finisce nel bundle pubblico: NESSUN segreto (PIN, misure, ecc.).
import pubblico from '../config/pubblico.json';

export const API_URL = import.meta.env.VITE_API_URL || pubblico.apiUrl;
export const TITOLO = pubblico.titolo;
export const SOTTOTITOLO = pubblico.sottotitolo;
export const EVENTO = pubblico.evento;

export const POLL_MIN_MS = 9000; // 6–8 s reggeva, ma una prova ha mostrato timeout sporadici: tengo margine
export const POLL_MAX_MS = 12000;
export const POLL_RIVELATO_MS = 30000; // dopo la rivelazione basta controllare ogni tanto (annulli)
export const POLL_ERRORE_MAX_MS = 60000;
export const TIMEOUT_MS = 15000;
