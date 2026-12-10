// Scena 3D (caricata a parte, così il modulo di gioco è utilizzabile subito).
// Modelli procedurali con texture ricavate dalle foto; in alternativa GLB (config "modelli3d": "glb").
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, LatheGeometry, CircleGeometry, SphereGeometry,
  TorusGeometry, PlaneGeometry, MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight,
  TextureLoader, LoadingManager, CanvasTexture, SRGBColorSpace, MirroredRepeatWrapping, ClampToEdgeWrapping,
  Box3, Vector3
} from 'three';
import pubblico from '../config/pubblico.json';

const BASE = import.meta.env.BASE_URL;
const TIMEOUT_CARICAMENTO_MS = 10000;
export const SALAME_LUNGHEZZA = 3.0;
export const FORMAGGIO_RAGGIO = 1.0;
export const FORMAGGIO_ALTEZZA = 0.66;

function modoModelli() {
  const m = /[?&]3d=(procedurale|glb)/.exec(location.search);
  return m ? m[1] : pubblico.modelli3d;
}

/* ---------- modelli procedurali ---------- */

function creaSalame(tex) {
  const L = SALAME_LUNGHEZZA, R = 0.42, P = 3, N = 48;
  // La texture copre il corpo (3,5%–96,5% della lunghezza); alle estremità i pixel di bordo si "tirano"
  // verso il nodo, come le pieghe del budello.
  const T0 = 0.035, T1 = 0.965;
  const legature = [0.165, 0.346, 0.544, 0.733, 0.923].map((v) => T0 + v * (T1 - T0));
  const ts = [], punti = [];
  for (let j = 0; j <= N; j++) {
    const t = 0.5 - 0.5 * Math.cos(Math.PI * j / N); // più punti alle estremità
    let r = R * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), P)), 1 / P);
    legature.forEach((l) => { r *= 1 - 0.05 * Math.exp(-Math.pow((t - l) / 0.012, 2)); });
    ts.push(t);
    punti.push(new Vector2(Math.max(r, 0.02), (t - 0.5) * L));
  }
  const SEG = 40;
  const geo = new LatheGeometry(punti, SEG);
  const uv = geo.attributes.uv;
  for (let i = 0; i <= SEG; i++) {
    for (let j = 0; j <= N; j++) uv.setY(i * (N + 1) + j, (ts[j] - T0) / (T1 - T0));
  }
  tex.wrapS = MirroredRepeatWrapping; // la foto mostra mezzo giro: specchiata copre il retro
  tex.wrapT = ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  const corpo = new Mesh(geo, new MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }));
  corpo.rotation.z = -Math.PI / 2; // sdraiato lungo X

  const spago = new MeshStandardMaterial({ color: 0xc9a66b, roughness: 1 });
  const g = new Group();
  g.add(corpo);
  [-1, 1].forEach((lato) => {
    const nodo = new Mesh(new SphereGeometry(0.075, 12, 10), spago);
    nodo.position.x = lato * (L / 2 + 0.03);
    nodo.scale.set(1.3, 1, 1);
    g.add(nodo);
  });
  const cappio = new Mesh(new TorusGeometry(0.13, 0.016, 6, 20), spago);
  cappio.position.set(-L / 2 - 0.2, -0.05, 0);
  g.add(cappio);
  return g;
}

function creaFormaggio(texLato, texSopra) {
  const R = FORMAGGIO_RAGGIO, H = FORMAGGIO_ALTEZZA, B = 0.1, K = 6;
  const punti = [];
  for (let k = 0; k <= K; k++) { // spigolo inferiore arrotondato
    const a = -Math.PI / 2 + (Math.PI / 2) * (k / K);
    punti.push(new Vector2(R - B + B * Math.cos(a), -H / 2 + B + B * Math.sin(a)));
  }
  for (let k = 0; k <= K; k++) { // spigolo superiore
    const a = (Math.PI / 2) * (k / K);
    punti.push(new Vector2(R - B + B * Math.cos(a), H / 2 - B + B * Math.sin(a)));
  }
  texLato.wrapS = MirroredRepeatWrapping;
  texLato.repeat.set(4, 1);
  const SEG = 56;
  const geoLato = new LatheGeometry(punti, SEG);
  // v proporzionale alla lunghezza lungo il profilo (di default è per indice: la parete avrebbe 1/13 della texture)
  const lung = [0];
  for (let j = 1; j < punti.length; j++) lung.push(lung[j - 1] + punti[j].distanceTo(punti[j - 1]));
  const uvL = geoLato.attributes.uv;
  for (let i = 0; i <= SEG; i++) {
    for (let j = 0; j < punti.length; j++) uvL.setY(i * punti.length + j, lung[j] / lung[lung.length - 1]);
  }
  const g = new Group();
  g.add(new Mesh(geoLato, new MeshStandardMaterial({ map: texLato, roughness: 0.85 })));
  const matSopra = new MeshStandardMaterial({ map: texSopra, roughness: 0.9 });
  [1, -1].forEach((lato) => {
    const geo = new CircleGeometry(R - B, 48);
    const uv = geo.attributes.uv; // uso solo il cerchio interno della texture
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 0.88, 0.5 + (uv.getY(i) - 0.5) * 0.88);
    const disco = new Mesh(geo, matSopra);
    disco.rotation.x = -lato * Math.PI / 2;
    disco.position.y = lato * H / 2;
    g.add(disco);
  });
  return g;
}

function creaOmbra(raggio) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const m = new Mesh(new PlaneGeometry(raggio * 2, raggio * 2),
    new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function caricaTexture(manager) {
  const loader = new TextureLoader(manager);
  const t = (nome) => {
    const tex = loader.load(BASE + 'tex/' + nome + '.webp');
    tex.colorSpace = SRGBColorSpace;
    return tex;
  };
  return { salame: t('salame'), lato: t('formaggio_lato'), sopra: t('formaggio_sopra') };
}

/* ---------- modelli GLB (facoltativi) ---------- */

function normalizza(oggetto, dimensioneMassima) {
  const box = new Box3().setFromObject(oggetto);
  const dim = box.getSize(new Vector3());
  const centro = box.getCenter(new Vector3());
  const k = dimensioneMassima / Math.max(dim.x, dim.y, dim.z);
  oggetto.position.sub(centro);
  const g = new Group();
  g.add(oggetto);
  g.scale.setScalar(k);
  return g;
}

async function caricaGlb(manager) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js')
  ]);
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [s, f] = await Promise.all([
    loader.loadAsync(BASE + 'models/salame.glb'),
    loader.loadAsync(BASE + 'models/formaggio.glb')
  ]);
  return { salame: normalizza(s.scene, SALAME_LUNGHEZZA), formaggio: normalizza(f.scene, FORMAGGIO_RAGGIO * 2) };
}

/* ---------- scena ---------- */

/**
 * Avvia la scena nel contenitore. Risolve con { tipo:'3d', ... } quando i modelli sono pronti.
 * Rifiuta se qualcosa non va (WebGL assente, caricamento oltre 10 s, contesto perso): chi chiama passa al 2D.
 * opzioni.suTroppoLento(): chiamata se anche alla risoluzione minima gli FPS restano bassissimi.
 */
export function avviaScena3d(contenitore, opzioni) {
  opzioni = opzioni || {};
  return new Promise((risolvi, rifiuta) => {
    let renderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) { return rifiuta(e); }
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = SRGBColorSpace;

    const etichetta = document.createElement('div');
    etichetta.className = 'carica3d';
    etichetta.textContent = 'Caricamento 3D… 0%';
    contenitore.textContent = '';
    contenitore.appendChild(etichetta);

    const scena = new Scene();
    const camera = new PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0.9, 5.7);
    camera.lookAt(0, 0.05, 0);
    const emisfero = new HemisphereLight(0xfff1d6, 0x4a2a1a, 1.5);
    scena.add(emisfero);
    const sole = new DirectionalLight(0xffe6bd, 2.4);
    sole.position.set(-2.5, 4, 3.5);
    scena.add(sole);

    const gira = new Group(); // tutto ciò che ruota col dito
    scena.add(gira);
    const ombra = creaOmbra(1.5);
    ombra.position.y = -0.95;
    scena.add(ombra);

    let distrutta = false, pronta = false, raf = 0;
    let salame = null, formaggio = null;

    function fallisci(err) {
      if (distrutta) return;
      distruggi();
      rifiuta(err);
    }
    const timeout = setTimeout(() => { if (!pronta) fallisci(new Error('timeout caricamento 3D')); }, TIMEOUT_CARICAMENTO_MS);

    const manager = new LoadingManager();
    manager.onProgress = (url, fatti, totale) => {
      etichetta.textContent = 'Caricamento 3D… ' + Math.round(fatti / totale * 100) + '%';
    };
    manager.onError = (url) => {
      if (/\.glb/.test(url)) return; // GLB mancante o rotto: gestito sotto, si ripiega sul procedurale
      fallisci(new Error('caricamento fallito: ' + url));
    };

    let modo = modoModelli();
    function montaProcedurale() {
      modo = 'procedurale';
      const m2 = new LoadingManager();
      m2.onProgress = manager.onProgress;
      m2.onError = (url) => fallisci(new Error('caricamento fallito: ' + url));
      m2.onLoad = () => via();
      const tex = caricaTexture(m2);
      salame = creaSalame(tex.salame);
      formaggio = creaFormaggio(tex.lato, tex.sopra);
    }
    if (modo === 'glb') {
      caricaGlb(manager).then((m) => { salame = m.salame; formaggio = m.formaggio; via(); })
        .catch(() => { if (!distrutta) montaProcedurale(); });
    } else {
      montaProcedurale();
    }

    /* interazione: trascinamento orizzontale = rotazione, con inerzia */
    let trascina = false, ultimoX = 0, velocita = 0, ultimoTocco = 0;
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => { trascina = true; ultimoX = e.clientX; velocita = 0; });
    window.addEventListener('pointermove', (e) => {
      if (!trascina || !api.autoRotazione) return;
      const dx = e.clientX - ultimoX;
      ultimoX = e.clientX;
      gira.rotation.y += dx * 0.012;
      velocita = dx * 0.012;
      ultimoTocco = performance.now();
    });
    const rilascia = () => { trascina = false; ultimoTocco = performance.now(); };
    window.addEventListener('pointerup', rilascia);
    window.addEventListener('pointercancel', rilascia);

    function ridimensiona() {
      const w = contenitore.clientWidth || 320, h = contenitore.clientHeight || 230;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', ridimensiona);

    /* pausa quando la pagina è nascosta o il canvas è fuori schermo */
    let inVista = true;
    const osservatore = 'IntersectionObserver' in window
      ? new IntersectionObserver((v) => { inVista = v[0].isIntersecting; aggiornaCiclo(); })
      : null;
    if (osservatore) osservatore.observe(contenitore);
    const suVisibilita = () => aggiornaCiclo();
    document.addEventListener('visibilitychange', suVisibilita);
    function aggiornaCiclo() {
      const attivo = pronta && !distrutta && !document.hidden && inVista && contenitore.offsetParent !== null;
      if (attivo && !raf) { precedente = 0; finestraInizio = 0; raf = requestAnimationFrame(fotogramma); }
      if (!attivo && raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    /* ciclo di rendering con controllo degli FPS */
    let precedente = 0, finestraInizio = 0, fotogrammi = 0, finestreLente = 0, tempo = 0;
    const ridotta = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function fotogramma(ora) {
      raf = requestAnimationFrame(fotogramma);
      const dt = precedente ? Math.min(0.1, (ora - precedente) / 1000) : 0.016;
      precedente = ora;
      tempo += dt;

      if (!finestraInizio) { finestraInizio = ora; fotogrammi = 0; }
      fotogrammi++;
      if (ora - finestraInizio >= 2000) {
        const fps = fotogrammi * 1000 / (ora - finestraInizio);
        finestraInizio = ora; fotogrammi = 0;
        if (fps < 27 && pixelRatio > 0.75) { // 27 e non 30: il risparmio energetico di iOS blocca a 30 fps
          pixelRatio = pixelRatio > 1 ? Math.max(1, pixelRatio - 0.5) : 0.75;
          renderer.setPixelRatio(pixelRatio);
          ridimensiona();
        } else if (fps < 12) {
          if (++finestreLente >= 2 && opzioni.suTroppoLento) { opzioni.suTroppoLento(); return; }
        } else { finestreLente = 0; }
        contenitore.dataset.fps = String(Math.round(fps));
        contenitore.dataset.pixelRatio = String(pixelRatio);
      }

      if (!trascina && api.autoRotazione) {
        const fermoDa = ora - ultimoTocco;
        velocita *= 0.94;
        const auto = (ridotta ? 0.05 : 0.35) * dt * Math.min(1, fermoDa / 1500);
        gira.rotation.y += velocita + auto;
      }
      if (api.suFotogramma) api.suFotogramma(dt, tempo);
      else if (salame) {
        salame.position.y = 0.72 + (ridotta ? 0 : Math.sin(tempo * 1.3) * 0.05);
        salame.rotation.y = -gira.rotation.y * 1.6; // il salame gira in senso opposto al formaggio
      }
      renderer.render(scena, camera);
    }

    function via() {
      if (distrutta) return;
      clearTimeout(timeout);
      formaggio.position.y = -0.55;
      salame.position.y = 0.72;
      salame.rotation.z = 0.12;
      gira.add(formaggio, salame);
      contenitore.textContent = '';
      contenitore.appendChild(canvas);
      contenitore.dataset.tipo = '3d';
      contenitore.dataset.modelli = modo;
      ridimensiona();
      pronta = true;
      aggiornaCiclo();
      risolvi(api);
    }

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (pronta && opzioni.suTroppoLento) opzioni.suTroppoLento(); else fallisci(new Error('contesto WebGL perso'));
    });

    function distruggi() {
      if (distrutta) return;
      distrutta = true;
      clearTimeout(timeout);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener('resize', ridimensiona);
      window.removeEventListener('pointerup', rilascia);
      window.removeEventListener('pointercancel', rilascia);
      document.removeEventListener('visibilitychange', suVisibilita);
      if (osservatore) osservatore.disconnect();
      scena.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      renderer.dispose();
      contenitore.textContent = '';
      delete contenitore.dataset.tipo;
    }

    // Rimette tutto nella posa "vetrina" (usata dopo la rivelazione, che sposta e nasconde gli oggetti).
    function ripristina() {
      api.suFotogramma = null;
      api.autoRotazione = true;
      emisfero.intensity = 1.5;
      sole.intensity = 2.4;
      ombra.visible = true;
      gira.rotation.set(0, gira.rotation.y, 0);
      [salame, formaggio].forEach((o) => { if (o) { o.visible = true; o.scale.setScalar(1); o.rotation.set(0, 0, 0); o.position.set(0, 0, 0); } });
      if (formaggio) formaggio.position.y = -0.55;
      if (salame) { salame.position.y = 0.72; salame.rotation.z = 0.12; }
    }

    const api = {
      tipo: '3d', scena, camera, renderer, gira, ombra, ripristina,
      luci: { emisfero, sole },
      autoRotazione: true,
      get salame() { return salame; },
      get formaggio() { return formaggio; },
      suFotogramma: null, // la rivelazione (fase 3) prende qui il controllo dell'animazione
      aggiornaCiclo, distruggi
    };
  });
}
