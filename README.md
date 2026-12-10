# Occhio al Salame! …e al formaggio

Gioco per la cena di Natale: ognuno inquadra il QR, scrive nome, lunghezza del salame (cm) e peso del formaggio (kg). Due classifiche separate, una per gara.

- **Gioco** (QR): https://federicoceoloni-coder.github.io/occhio-al-salame/
- **Regia**: https://federicoceoloni-coder.github.io/occhio-al-salame/admin.html (serve il PIN)
- **QR da stampare**: `stampa/qr-A5.pdf` (foglio A5) e `stampa/qr.png`

Il sito è su GitHub Pages; i dati stanno in un Foglio Google ("Occhio al Salame"), gestiti da uno script Apps Script.

## Resettare dopo le prove

Pannello di regia → **Reset: cancella tutte le stime** → conferma → scrivi `RESET`.
Cancella stime, risultati e misure reali, e riapre le giocate. I telefoni che avevano già giocato tornano da soli al modulo.

## La sera della cena

| Quando | Cosa fare (dal pannello di regia) |
|---|---|
| Prima che arrivi la gente | Apri la regia, entra col PIN. Premi **Reset** (toglie i residui delle prove). Controlla: fase `APERTO`, 0 stime. |
| Subito dopo | Blocco **1 · Misure reali**: inserisci lunghezza e peso veri → **Salva misure** → conferma. Le vede solo la regia. |
| Inizio serata | Esponi i QR, annuncia il gioco. Fai una stima di prova da un telefono non della regia e controlla che compaia nell'elenco; poi eliminala. |
| Durante la cena | Il pannello si aggiorna da solo ogni 10 secondi: contatore, podi provvisori, elenco. Elimina le stime palesemente finte con **elimina**. |
| 5 minuti prima | Annuncia "ultime stime!". Se vuoi fermare gli invii prima di pubblicare, premi **Chiudi giocate** (facoltativo). |
| Il momento | Annuncia: "Riaprite la pagina che avevate lasciato aperta". Premi **Pubblica risultati** → leggi il riepilogo → conferma. I telefoni ricevono i risultati entro pochi secondi (chi ha lo schermo acceso entro circa 12). |
| Subito dopo | In regia i due podi diventano definitivi: annunciali al microfono. |
| Fine serata o sabato | **Reset** (vedi "Cancellare i dati"). |

Chi ha accesso alla regia vede misure reali e classifica: non dovrebbe giocare, o deve farlo prima di inserire le misure. Tieni lo schermo della regia lontano dai tavoli.

## Se qualcosa va storto

| Problema | Rimedio |
|---|---|
| Misure sbagliate, non ancora pubblicate | Blocco 1 → inserisci quelle giuste → **Correggi misure**. |
| Misure sbagliate, già pubblicate | **Annulla pubblicazione** (i telefoni tornano in attesa, entro circa 30 secondi), correggi le misure, **Pubblica risultati** di nuovo. L'animazione riparte su tutti i telefoni. |
| Stima finta o doppia | **elimina** accanto alla stima. Se i risultati sono già pubblicati: prima **Annulla pubblicazione**, poi elimina, poi ripubblica. |
| Qualcuno ha sbagliato a scrivere la sua stima | Elimina la sua stima: il suo telefono torna al modulo e può rigiocare (finché le giocate sono aperte). |
| Giocate chiuse per errore | **Riapri giocate**. |
| "PIN bloccato per 5 minuti" | Qualcuno ha sbagliato il PIN 5 volte. Aspetta 5 minuti senza riprovare. Il blocco vale per tutti: non far girare l'indirizzo della regia. |
| A un collega non parte il 3D | Normale sui telefoni vecchi: vede le foto al posto del 3D, il gioco funziona uguale. |
| "Invio in corso…" resta a lungo | Se tanti inviano nello stesso momento il telefono riprova da solo fino a 6 volte (anche mezzo minuto). Non ricaricare: la stima entra una volta sola comunque. |
| Un collega non vede "la tua posizione" | Ha riaperto il gioco in un browser diverso da quello usato per giocare. Vede comunque podi e classifiche: cerchi il suo nome. |
| Il sito non risponde affatto | Piano B senza telefoni: apri il Foglio Google "Occhio al Salame", scheda `Stime`: ci sono tutte le stime con nome, cm e kg. I vincitori si trovano ordinando per scarto dalla misura reale. |

## Cancellare tutti i dati dopo la cena

1. Pannello di regia → **Reset** (cancella stime, risultati e misure dal Foglio).
2. Per spegnere tutto: su GitHub, Settings del repository → rendilo privato o cancellalo (il sito smette di rispondere); su Google Drive cancella il Foglio "Occhio al Salame" (lo script sparisce con lui).

Finché non fai il Reset, la classifica con i nomi resta leggibile da chiunque abbia l'indirizzo.

## Aggiornare il backend (solo se cambia il codice in `backend/`)

1. Foglio Google → Estensioni → Apps Script.
2. Incolla il contenuto aggiornato di `backend/Codice.js` nel file `Codice` (e `backend/Logica.js` in `Logica`, se è cambiato). Salva.
3. **Esegui il deployment → Gestisci deployment → matita → Versione: Nuova versione → Esegui il deployment.**

Mai "Nuovo deployment": cambierebbe l'indirizzo del backend. L'ID del deployment è in `config/deploy.json`.
Il PIN sta in Impostazioni progetto → Proprietà script → `ADMIN_PIN`.

## Prova su telefoni veri (da fare prima della cena)

Su almeno 5 telefoni (un iPhone vecchio, uno recente, un Android economico, uno recente, uno a scelta), **con la rete mobile, non il Wi-Fi**:

1. Inquadra il QR stampato con la fotocamera: si apre il gioco? In quanti secondi compare il modulo?
2. Salame e formaggio 3D si vedono e girano col dito? (Se compaiono le foto ferme, annota il modello del telefono.)
3. Scrivi una stima con la virgola (es. `12,5`): la tastiera numerica ha la virgola? L'invio riesce?
4. Chiudi il browser, reinquadra il QR: ritrovi "Stima registrata" senza rifare nulla?
5. Blocca il telefono. Dalla regia premi **Pubblica risultati**. Sblocca: partono subito i risultati?
6. Un telefono lasciato acceso sulla pagina: entro quanti secondi partono i risultati da soli?
7. Nei risultati: vedi le tue due posizioni, i due podi, le due classifiche con la tua riga evidenziata?
8. Dalla regia: **Annulla pubblicazione**, poi di nuovo **Pubblica**: l'animazione riparte?
9. Alla fine: **Reset**, e controlla che i telefoni tornino al modulo.

## Per chi mette mano al codice

```bash
npm install
npm test          # test unitari e delle API (backend vero eseguito con servizi Google finti)
npm run e2e       # test end-to-end con Playwright (iPhone e Android emulati)
npm run mock      # backend finto su http://localhost:8787/exec
npm run dev       # sito in locale (VITE_API_URL=http://localhost:8787/exec)
```

- `backend/` codice Apps Script. `src/` sito. `config/pubblico.json` titolo, URL del backend, tipo di modelli (`procedurale`, `glb`, `2d`).
- `tools/carico.cjs` prova di carico sul backend vero (scrive stime finte: poi Reset).
- `tools/scontorna.py`, `tools/texture.py`, `tools/qr.py` rigenerano foto scontornate, texture e QR.
- Ogni push su `main` ripubblica il sito con GitHub Actions.
