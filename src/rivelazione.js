// Animazione di rivelazione (circa 45 secondi, 39 per chi non ha giocato).
// Una sola linea del tempo: aggiorna(t) calcola tutto a partire dal tempo trascorso, così "Salta" e la pulizia
// sono banali. Testi, contatori, metro, bilancia, righelli, podi e coriandoli sono HTML/SVG e funzionano sempre;
// il "palco" (salame e formaggio) è 3D se c'è la scena WebGL, altrimenti sono le foto animate (piano B 2D).
import { cm, kg, num, fraseScarto } from './testi.js';
import { avviaRivelazioneBreve } from './rivelazione-breve.js';

const SVG = 'http://www.w3.org/2000/svg';
const lim = (x, a, b) => Math.max(a, Math.min(b, x));
const prog = (t, da, a) => lim((t - da) / (a - da), 0, 1);
const frena = (p) => 1 - Math.pow(1 - p, 3); // sale veloce, rallenta e si ferma

function el(tag, classe, testo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (testo != null) e.textContent = testo;
  return e;
}

/* ---------- palco 3D ---------- */

function palco3d(s) {
  s.autoRotazione = false;
  s.suFotogramma = () => {}; // tolgo alla scena la posa "vetrina": gli oggetti li muovo io
  s.gira.rotation.set(0, 0, 0);
  s.ombra.visible = false;
  return {
    imposta(p) {
      const sal = s.salame, form = s.formaggio;
      if (!sal || !form) return;
      s.luci.emisfero.intensity = 1.5 * p.luce;
      s.luci.sole.intensity = 2.4 * p.luce;
      sal.visible = p.modo !== 'formaggio';
      form.visible = p.modo !== 'salame';
      if (p.modo === 'salame') {
        s.gira.rotation.y = 0;
        sal.scale.setScalar(1.2);
        sal.position.set(0, 0.1 + p.salto * 0.5, 0);
        sal.rotation.set(p.tempo * 0.5, p.giro, 0);
      } else if (p.modo === 'formaggio') {
        s.gira.rotation.y = 0;
        const q = p.schiaccia;
        form.scale.set(1.15 * (1 + 0.16 * q), 1.15 * (1 - 0.28 * q), 1.15 * (1 + 0.16 * q));
        form.position.set(0, -0.3 - 0.1 * q + p.caduta * 3.4, 0);
        form.rotation.set(0, p.tempo * 0.35, 0);
      } else {
        const f = p.festa;
        s.gira.rotation.y = p.tempo * 0.5;
        sal.scale.setScalar(1);
        form.scale.setScalar(1);
        form.rotation.set(0, 0, 0);
        form.position.set(0, -0.55 + f * Math.abs(Math.sin(p.tempo * 6)) * 0.16, 0);
        sal.position.set(0, 0.72 + f * Math.abs(Math.sin(p.tempo * 6 + 1)) * 0.26, 0);
        sal.rotation.set(0, -s.gira.rotation.y * 1.6, 0.12 + f * Math.sin(p.tempo * 9) * 0.22);
      }
    },
    fine() { s.ripristina(); }
  };
}

/* ---------- palco 2D (foto) ---------- */

function palco2d(contenitore) {
  const sal = contenitore.querySelector('.foto-salame');
  const form = contenitore.querySelector('.foto-formaggio');
  contenitore.classList.add('riv-2d');
  return {
    imposta(p) {
      if (!sal || !form) return;
      sal.style.opacity = p.modo === 'formaggio' ? 0 : p.luce;
      form.style.opacity = p.modo === 'salame' ? 0 : p.luce;
      if (p.modo === 'salame') {
        sal.style.top = '48%';
        sal.style.transform = 'translate(-50%,-50%) translateY(' + (-p.salto * 40) + 'px) rotate(' + (p.giro * 180 / Math.PI) + 'deg) scale(1.08)';
      } else if (p.modo === 'formaggio') {
        form.style.top = '60%';
        form.style.transform = 'translate(-50%,-50%) translateY(' + (-p.caduta * 300) + 'px) scale(' + (1.25 * (1 + 0.1 * p.schiaccia)) + ',' + (1.25 * (1 - 0.18 * p.schiaccia)) + ')';
      } else {
        const f = p.festa;
        sal.style.top = '30%';
        form.style.top = '70%';
        sal.style.transform = 'translate(-50%,-50%) translateY(' + (-f * Math.abs(Math.sin(p.tempo * 6 + 1)) * 16) + 'px) rotate(' + (f * Math.sin(p.tempo * 9) * 9) + 'deg) scale(.82)';
        form.style.transform = 'translate(-50%,-50%) translateY(' + (-f * Math.abs(Math.sin(p.tempo * 6)) * 10) + 'px) scale(.85)';
      }
    },
    fine() {
      contenitore.classList.remove('riv-2d');
      [sal, form].forEach((i) => { if (i) i.removeAttribute('style'); });
    }
  };
}

/* ---------- audio (spento finché l'utente non lo attiva) ---------- */

function creaAudio() {
  let ctx = null;
  function nota(freq, durata, tipo, volume, freqFine) {
    if (!ctx) return;
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tipo || 'sine';
      o.frequency.setValueAtTime(freq, ctx.currentTime);
      if (freqFine) o.frequency.exponentialRampToValueAtTime(freqFine, ctx.currentTime + durata);
      g.gain.setValueAtTime(volume || 0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durata);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + durata + 0.02);
    } catch (e) { /* l'audio non deve mai rompere l'animazione */ }
  }
  return {
    attivo: () => !!ctx,
    attiva() {
      try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (C && !ctx) ctx = new C();
        if (ctx && ctx.state === 'suspended') ctx.resume();
      } catch (e) { ctx = null; }
      return !!ctx;
    },
    spegni() { try { if (ctx) ctx.close(); } catch (e) { /* niente */ } ctx = null; },
    tic() { nota(880, 0.04, 'square', 0.025); },
    tamburo() { nota(120, 0.09, 'triangle', 0.12, 60); },
    ding() { nota(1320, 0.5, 'sine', 0.1); nota(1980, 0.4, 'sine', 0.05); },
    boing() { nota(140, 0.45, 'sawtooth', 0.09, 520); },
    crac() { nota(900, 0.12, 'square', 0.07, 90); },
    gradino() { nota(523, 0.18, 'triangle', 0.09); },
    fanfara() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => nota(f, 0.28, 'triangle', 0.1), i * 110)); }
  };
}

/* ---------- animazione ---------- */

/**
 * opzioni.scena(): la scena corrente ({tipo:'3d'|'2d'}) o null se non è ancora pronta.
 * opzioni.scenaEl: l'elemento che contiene il palco.
 */
export function avviaRivelazione(contenitore, r, onFine, opzioni) {
  const ridotta = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (ridotta) return avviaRivelazioneBreve(contenitore, r, onFine);

  const p = r.personale;
  const scenaEl = opzioni.scenaEl;
  const audio = creaAudio();

  // ----- struttura -----
  contenitore.textContent = '';
  const radice = el('div', 'riv');
  const rigaA = el('p', 'riv-a');
  const rigaB = el('p', 'riv-b');
  const rigaC = el('p', 'riv-c');
  const strumento = el('div', 'riv-strumento');

  const metro = el('div', 'metro');
  const nastro = el('div', 'metro-nastro');
  metro.append(nastro, el('div', 'metro-cassa'));

  const massimoKg = [2, 5, 10, 20, 30, 50, 100, 200, 300].find((m) => m >= r.reale.kg * 1.3) || 300;
  const bilancia = document.createElementNS(SVG, 'svg');
  bilancia.setAttribute('viewBox', '0 0 200 118');
  bilancia.setAttribute('class', 'bilancia');
  let tacche = '';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (1 - i / 10);
    const r1 = i % 5 === 0 ? 70 : 76;
    tacche += '<line x1="' + (100 + r1 * Math.cos(a)).toFixed(1) + '" y1="' + (104 - r1 * Math.sin(a)).toFixed(1) +
      '" x2="' + (100 + 84 * Math.cos(a)).toFixed(1) + '" y2="' + (104 - 84 * Math.sin(a)).toFixed(1) + '" />';
  }
  bilancia.innerHTML = '<path class="quadrante" d="M10 104 A90 90 0 0 1 190 104 Z" />' +
    '<g class="tacche">' + tacche + '</g>' +
    '<text x="22" y="99" text-anchor="start">0</text><text x="100" y="50" text-anchor="middle">' + num(massimoKg / 2) +
    '</text><text x="178" y="99" text-anchor="end">' + massimoKg + '</text>' +
    '<line class="lancetta" x1="100" y1="104" x2="100" y2="28" /><circle class="perno" cx="100" cy="104" r="7" />';
  const lancetta = bilancia.querySelector('.lancetta');

  const righelli = el('div', 'righelli');
  const righe = [];
  if (p) {
    [['cm', 'Salame', p.cm, r.reale.cm, cm], ['kg', 'Formaggio', p.kg, r.reale.kg, kg]].forEach(([tipo, nome, tu, vero, fmt]) => {
      const margine = Math.max(Math.abs(tu - vero) * 0.35, vero * 0.03);
      const min = Math.min(tu, vero) - margine, max = Math.max(tu, vero) + margine;
      const pos = (x) => lim((x - min) / (max - min) * 100, 6, 94);
      const blocco = el('div', 'righello');
      const pista = el('div', 'righello-pista');
      const segnoVero = el('span', 'segno vero', 'reale ' + fmt(vero));
      const segnoTu = el('span', 'segno tu', 'tu ' + fmt(tu));
      segnoVero.style.left = pos(vero) + '%';
      segnoTu.style.left = pos(tu) + '%';
      pista.append(segnoVero, segnoTu);
      const frase = el('p', 'righello-frase', fraseScarto(tipo, tu, vero));
      blocco.append(el('span', 'etichetta', nome), pista, frase);
      righelli.appendChild(blocco);
      righe.push({ blocco, segnoTu, frase });
    });
  }

  const podio = el('ol', 'riv-podio');
  strumento.append(metro, bilancia, righelli, podio);
  radice.append(rigaA, rigaB, strumento, rigaC);
  contenitore.appendChild(radice);

  const piatto = el('div', 'riv-piatto');
  const crepa = document.createElementNS(SVG, 'svg');
  crepa.setAttribute('viewBox', '0 0 100 30');
  crepa.setAttribute('class', 'riv-crepa');
  crepa.innerHTML = '<polyline points="50,2 44,9 53,13 41,19 52,23 46,29" />';
  piatto.appendChild(crepa);
  scenaEl.appendChild(piatto);
  scenaEl.classList.add('in-rivelazione');

  const tela = el('canvas', 'coriandoli');
  document.body.appendChild(tela);
  const ctx2d = tela.getContext('2d');
  const coriandoli = [];
  function esplodi(n) {
    tela.width = window.innerWidth; tela.height = window.innerHeight;
    const colori = ['#f2c14e', '#c8372d', '#fff3dc', '#6fbf4a', '#ffe29a'];
    for (let i = 0; i < n; i++) {
      coriandoli.push({ x: tela.width * (0.2 + Math.random() * 0.6), y: tela.height * 0.35,
        vx: (Math.random() - 0.5) * 520, vy: -260 - Math.random() * 420, g: 620 + Math.random() * 300,
        l: 5 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - 0.5) * 12,
        c: colori[i % colori.length], vita: 2.6 + Math.random() });
    }
  }

  const btnAudio = el('button', 'riv-audio', '🔇 Attiva audio');
  btnAudio.type = 'button';
  btnAudio.onclick = () => {
    if (audio.attivo()) { audio.spegni(); btnAudio.textContent = '🔇 Attiva audio'; }
    else if (audio.attiva()) { btnAudio.textContent = '🔊 Audio attivo'; audio.ding(); }
  };
  contenitore.appendChild(btnAudio);

  // ----- linea del tempo (secondi) -----
  // I movimenti hanno la loro velocità; dopo ognuno c'è una pausa per leggere con calma.
  const D = { intro: 5.0, salame: 7.8, formaggio: 8.2, tu: p ? 8.0 : 0, podio: 8.0, coda: 1.6 };
  const P = { terzo: 0.6, secondo: 2.0, attesa: 3.4, primo: 5.0 }; // tempi dentro ciascun podio
  const T = {};
  let cursore = 0;
  ['intro', 'salame', 'formaggio', 'tu'].forEach((k) => { T[k] = cursore; cursore += D[k]; });
  T.podioS = cursore; cursore += D.podio;
  T.podioF = cursore; cursore += D.podio;
  T.fine = cursore + D.coda;

  const eventi = []; // suoni, vibrazioni e coriandoli: scattano una volta quando il tempo li supera
  const evento = (t, fn) => eventi.push({ t, fn, fatto: false });
  const vibra = (ms) => {
    try {
      // Senza un tocco dell'utente il browser rifiuta la vibrazione (e lo scrive in console): la salto.
      const attivo = !navigator.userActivation || navigator.userActivation.hasBeenActive;
      if (navigator.vibrate && attivo) navigator.vibrate(ms);
    } catch (e) { /* niente */ }
  };
  for (let i = 0; i < 18; i++) evento(0.3 + i * 0.24, () => audio.tamburo());
  evento(T.salame + 4.0, () => { audio.ding(); vibra(80); });
  evento(T.formaggio + 1.0, () => { audio.boing(); vibra([40, 40, 90]); });
  evento(T.formaggio + 1.25, () => audio.crac());
  evento(T.formaggio + 4.2, () => { audio.ding(); vibra(80); });
  [T.podioS, T.podioF].forEach((t0, i) => {
    const lista = i === 0 ? r.podio.salame : r.podio.formaggio;
    if (lista[2]) evento(t0 + P.terzo, () => audio.gradino());
    if (lista[1]) evento(t0 + P.secondo, () => audio.gradino());
    if (lista[0]) evento(t0 + P.primo, () => { audio.fanfara(); vibra([60, 50, 60, 50, 160]); esplodi(110); });
  });

  // ----- stato del palco -----
  let palcoScena = null, palco = null;
  function palcoCorrente() {
    const s = opzioni.scena();
    if (!s) return null;
    if (s !== palcoScena) {
      palcoScena = s;
      palco = s.tipo === '3d' ? palco3d(s) : palco2d(scenaEl);
    }
    return palco;
  }

  const cache = {};
  function testo(elemento, chiave, valore) {
    if (cache[chiave] !== valore) { cache[chiave] = valore; elemento.textContent = valore; }
  }
  let ultimoTic = '';
  let podioMostrato = '';

  function disegnaPodio(quale, tau) {
    const lista = quale === 'S' ? r.podio.salame : r.podio.formaggio;
    const fmt = (x) => (quale === 'S' ? cm(x.cm) : kg(x.kg));
    const visibili = [tau > P.primo && lista[0], tau > P.secondo && lista[1], tau > P.terzo && lista[2]];
    const firma = quale + visibili.map((v) => (v ? 1 : 0)).join('') + (tau > P.attesa ? 'v' : '');
    if (firma === podioMostrato) return;
    const prima = podioMostrato.charAt(0) === quale ? podioMostrato : '';
    podioMostrato = firma;
    podio.textContent = '';
    ['🥇', '🥈', '🥉'].forEach((medaglia, i) => {
      if (!visibili[i]) return;
      // solo il gradino appena comparso si anima: gli altri restano fermi
      const li = el('li', 'riv-gradino g' + (i + 1) + (prima.charAt(i + 1) === '1' ? ' fermo' : ''));
      li.append(el('span', 'medaglia', medaglia), el('span', 'nome', lista[i].nome), el('span', 'dettaglio', 'ha detto ' + fmt(lista[i])));
      podio.appendChild(li);
    });
    if (!lista.length) podio.appendChild(el('li', 'riv-gradino', 'Nessuna stima in gara.'));
    else if (tau > P.attesa && !visibili[0]) podio.insertBefore(el('li', 'riv-attesa', 'E vince…'), podio.firstChild);
  }

  function aggiorna(t, dt) {
    const stato = { modo: 'entrambi', luce: 1, salto: 0, giro: 0, caduta: 0, schiaccia: 0, festa: 0, tempo: t };
    let fase, a = '', b = '', c = '';

    if (t < T.salame) {
      fase = 'intro';
      stato.modo = 'salame';
      stato.luce = frena(prog(t, 0.8, 2.6)); // il riflettore si accende
      a = 'Signore e signori…';
      if (t > 2.2) b = '…il momento che tutti aspettavate.';
    } else if (t < T.formaggio) {
      fase = 'salame';
      const tau = t - T.salame;
      stato.modo = 'salame';
      const k = frena(prog(tau, 0.5, 4.0));
      nastro.style.width = (k * 100) + '%';
      const valore = r.reale.cm * k;
      a = 'Il salame misura…';
      b = k >= 1 ? cm(r.reale.cm) : Math.floor(valore) + ' cm';
      if (b !== ultimoTic && k < 1) { ultimoTic = b; audio.tic(); }
      if (tau > 4.2) { // gag: giravolta con saltello
        const g = prog(tau, 4.2, 5.4);
        stato.giro = frena(g) * Math.PI * 2;
        stato.salto = Math.sin(g * Math.PI);
        c = 'Si è pure messo in posa.';
      }
    } else if (t < T.tu) {
      fase = 'formaggio';
      const tau = t - T.formaggio;
      stato.modo = 'formaggio';
      a = 'Il formaggio pesa…';
      const urto = 1.0;
      if (tau < urto) {
        const q = prog(tau, 0.25, urto);
        stato.caduta = 1 - q * q; // cade accelerando
        b = '';
      } else {
        const s = tau - urto;
        stato.caduta = Math.abs(Math.sin(s * 9)) * Math.exp(-s * 3.5) * 0.16; // rimbalza
        stato.schiaccia = Math.exp(-s * 5) * Math.cos(s * 14);
        const f = s > 3.2 ? 1 : 1 - Math.exp(-s * 2.2) * Math.cos(s * 8); // la lancetta oscilla e si assesta
        lancetta.setAttribute('transform', 'rotate(' + (-90 + 180 * lim(f * r.reale.kg / massimoKg, 0, 1.05)) + ' 100 104)');
        b = s > 3.2 ? kg(r.reale.kg) : num(Math.max(0, r.reale.kg * f), 1) + ' kg';
        c = s < 2.0 ? 'BOING!' : 'Il piatto ha fatto crac. Paga la ditta.';
        piatto.classList.toggle('crepato', s > 0.25);
        piatto.style.transform = 'translateX(-50%) translateY(' + (stato.schiaccia * 5) + 'px)';
      }
    } else if (t < T.podioS) {
      fase = 'tu';
      const tau = t - T.tu;
      a = 'Le tue stime contro la realtà';
      righe.forEach((riga, i) => {
        const on = tau > 0.4 + i * 2.8;
        riga.blocco.classList.toggle('visibile', on);
        riga.segnoTu.classList.toggle('visibile', tau > 1.1 + i * 2.8);
        riga.frase.classList.toggle('visibile', tau > 1.7 + i * 2.8);
      });
    } else if (t < T.fine) {
      const secondo = t >= T.podioF;
      fase = 'podio';
      const tau = t - (secondo ? T.podioF : T.podioS);
      a = secondo ? 'La gara del formaggio' : 'La gara del salame';
      disegnaPodio(secondo ? 'F' : 'S', tau);
      stato.festa = prog(tau, P.primo, P.primo + 0.3) * (1 - prog(tau, P.primo + 2.2, D.podio) * 0.5);
    }

    if (radice.dataset.fase !== fase) {
      radice.dataset.fase = fase;
      scenaEl.dataset.fase = fase;
    }
    testo(rigaA, 'a', a);
    testo(rigaB, 'b', b);
    testo(rigaC, 'c', c);

    const pc = palcoCorrente();
    if (pc) pc.imposta(stato);
    // Se la scena viene (ri)montata durante l'animazione svuota il contenitore: rimetto il piatto.
    if (!piatto.isConnected) scenaEl.appendChild(piatto);

    eventi.forEach((e) => { if (!e.fatto && t >= e.t) { e.fatto = true; e.fn(); } });

    if (coriandoli.length) {
      ctx2d.clearRect(0, 0, tela.width, tela.height);
      for (let i = coriandoli.length - 1; i >= 0; i--) {
        const k = coriandoli[i];
        k.vy += k.g * dt; k.x += k.vx * dt; k.y += k.vy * dt; k.a += k.va * dt; k.vita -= dt;
        if (k.vita <= 0 || k.y > tela.height + 20) { coriandoli.splice(i, 1); continue; }
        ctx2d.save();
        ctx2d.translate(k.x, k.y); ctx2d.rotate(k.a);
        ctx2d.globalAlpha = Math.min(1, k.vita);
        ctx2d.fillStyle = k.c;
        ctx2d.fillRect(-k.l / 2, -k.l / 4, k.l, k.l / 2);
        ctx2d.restore();
      }
    }
  }

  // ----- ciclo -----
  let raf = 0, finita = false, trascorso = 0, precedente = 0;
  const partenza = /[?&]t=([\d.]+)/.exec(location.search); // solo per i test: ?t=12 parte da 12 secondi
  if (partenza) trascorso = parseFloat(partenza[1]);

  function pulisci() {
    if (finita) return;
    finita = true;
    cancelAnimationFrame(raf);
    audio.spegni();
    if (palco) { try { palco.fine(); } catch (e) { /* niente */ } }
    piatto.remove();
    tela.remove();
    scenaEl.classList.remove('in-rivelazione');
    delete scenaEl.dataset.fase;
    contenitore.textContent = '';
  }

  function ciclo(ora) {
    if (finita) return;
    // Il tempo avanza solo a pagina visibile: chi blocca il telefono a metà riprende da dov'era.
    const dt = precedente ? Math.min(0.1, (ora - precedente) / 1000) : 0;
    precedente = ora;
    trascorso += dt;
    try {
      if (trascorso >= T.fine) { pulisci(); onFine(); return; }
      aggiorna(trascorso, dt);
    } catch (err) {
      // Qualsiasi errore nell'animazione non deve bloccare i risultati.
      console.warn('Rivelazione interrotta:', err && err.message);
      pulisci(); onFine(); return;
    }
    raf = requestAnimationFrame(ciclo);
  }
  raf = requestAnimationFrame(ciclo);

  return { ferma: pulisci };
}
