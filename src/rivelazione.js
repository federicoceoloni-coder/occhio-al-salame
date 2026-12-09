// Rivelazione — versione 2D essenziale (fase 1). È anche la base del piano B quando il 3D non parte.
// Interfaccia: avviaRivelazione(contenitore, risultati, stima, onFine) → { ferma() }
import { cm, kg, fraseScarto } from './testi.js';

export function avviaRivelazione(contenitore, r, stima, onFine) {
  const ridotta = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const passo = ridotta ? 1200 : 2600;
  const p = r.personale;
  const schede = [
    ['Signore e signori…', '…il momento che tutti aspettavate.'],
    ['Il salame misura', cm(r.reale.cm)],
    ['Il formaggio pesa', kg(r.reale.kg)]
  ];
  if (p) {
    schede.push(['Le tue stime', fraseScarto('cm', p.cm, r.reale.cm) + ' · ' + fraseScarto('kg', p.kg, r.reale.kg)]);
  }
  [['salame', 'del salame'], ['formaggio', 'del formaggio']].forEach(([chiave, di]) => {
    const podio = r.podio[chiave];
    if (podio[2]) schede.push(['Terzo posto ' + di, podio[2].nome]);
    if (podio[1]) schede.push(['Secondo posto ' + di, podio[1].nome]);
    if (podio[0]) schede.push(['Vince la gara ' + di + '…', podio[0].nome + ' 🏆']);
  });

  let i = 0;
  let timer = null;
  let fermata = false;

  function avanti() {
    if (fermata) return;
    if (i >= schede.length) { fermata = true; contenitore.textContent = ''; onFine(); return; }
    contenitore.textContent = '';
    const scheda = document.createElement('div');
    scheda.className = 'scheda-rivelazione';
    const a = document.createElement('p'); a.className = 'riga-a'; a.textContent = schede[i][0];
    const b = document.createElement('p'); b.className = 'riga-b'; b.textContent = schede[i][1];
    scheda.append(a, b);
    contenitore.appendChild(scheda);
    if (navigator.vibrate && i > 0) { try { navigator.vibrate(60); } catch (e) { /* niente */ } }
    i++;
    timer = setTimeout(avanti, passo);
  }
  avanti();

  return {
    ferma() { fermata = true; clearTimeout(timer); contenitore.textContent = ''; }
  };
}
