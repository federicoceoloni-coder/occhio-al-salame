export const FRASI_ATTESA = [
  'Il salame si sta mettendo in posa…',
  'Il formaggio trattiene il fiato sulla bilancia…',
  'La giuria sta affilando il coltello…',
  'Qualcuno ha chiesto se si può assaggiare per stimare meglio. No.',
  'Il metro a nastro si sta scaldando a bordo campo…',
  'Il salame giura di essere cresciuto dall\'ultima volta.',
  'Il formaggio dice che è tutta massa muscolare.',
  'Stiamo contando le fette. Una alla volta.',
  'Vietato corrompere la giuria con il panettone.',
  'La bilancia ha chiesto un aumento.'
];

/** Titolo scherzoso in base alle due posizioni, alla somma dei due errori % e al segno degli scarti. */
export function titoloScherzoso(p, reale) {
  if (!p) return '';
  const punti = p.errCm + p.errKg;
  const dCm = p.cm - reale.cm;
  const dKg = p.kg - reale.kg;
  if (p.posCm === 1 && p.posKg === 1) return 'Sua Maestà del Tagliere';
  if (p.posCm === 1) return 'Re del Salame';
  if (p.posKg === 1) return 'Sovrano della Forma';
  if (punti < 3) return 'Occhio da salumiere';
  if (p.errKg < 1.5) return 'Bilancia umana';
  if (p.errCm < 1.5) return 'Metro a nastro vivente';
  if (punti < 8) return 'Norcino onorario';
  if (punti < 15) return 'Apprendista casaro';
  if (dCm > 0 && dKg > 0 && punti >= 40) return 'Ottimista cronico';
  if (dCm < 0 && dKg < 0 && punti >= 40) return 'Hai stimato un cotechino';
  if (dCm > 0 && dKg < 0 && punti >= 25) return 'Salame da record, formaggino da merenda';
  if (dCm < 0 && dKg > 0 && punti >= 25) return 'Salamino e forma da caseificio';
  if (punti < 25) return 'Buona forchetta, occhio così così';
  if (punti < 40) return 'Stimatore a sentimento';
  if (punti < 80) return 'Hai tirato a indovinare, vero?';
  return 'Aveva fame, non ha guardato';
}

/** Scarto assoluto leggibile: "7 cm", "140 g", "1,2 kg", "esatto". */
export function scarto(tipo, x, reale) {
  const ass = Math.abs(tipo === 'cm' ? x.cm - reale.cm : x.kg - reale.kg);
  if (ass < 1e-9) return 'esatto!';
  if (tipo === 'cm') return num(ass, Number.isInteger(Math.round(ass * 10) / 10) ? 0 : 1) + ' cm';
  return ass < 1 ? Math.round(ass * 1000) + ' g' : num(ass, 2).replace(/,?0+$/, '') + ' kg';
}

export function num(x, decimali) {
  if (x == null || isNaN(x)) return '–';
  const d = decimali == null ? (Number.isInteger(x) ? 0 : 1) : decimali;
  return x.toFixed(d).replace('.', ',');
}

export const cm = (x) => num(x, Number.isInteger(x) ? 0 : 1) + ' cm';
export function kg(x) {
  const s = x.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',') + ' kg';
}

/** "Eri ottimista di 23 cm", "Ci sei andato vicinissimo: 140 g!" */
export function fraseScarto(tipo, stima, reale) {
  const d = stima - reale;
  const ass = Math.abs(d);
  const perc = ass / reale * 100;
  const quanto = tipo === 'cm'
    ? num(ass, ass < 10 && !Number.isInteger(ass) ? 1 : 0) + ' cm'
    : (ass < 1 ? Math.round(ass * 1000) + ' g' : num(ass, 1) + ' kg');
  if (ass === 0) return 'Centro perfetto. Sospetto.';
  if (perc < 2) return 'Ci sei andato vicinissimo: ' + quanto + '!';
  if (d > 0) return (perc > 40 ? 'Eri molto ottimista: ' : 'Eri ottimista di ') + quanto + (perc > 40 ? ' in più' : '');
  return (perc > 40 ? 'Eri molto prudente: ' : 'Ti sei tenuto basso di ') + quanto + (perc > 40 ? ' in meno' : '');
}
