// Piano B 2D: foto scontornate con animazioni CSS. Usato se WebGL manca, è troppo lento o non carica.
export function avviaScena2d(contenitore) {
  contenitore.textContent = '';
  contenitore.classList.add('scena-2d');
  contenitore.dataset.tipo = '2d';
  const base = import.meta.env.BASE_URL;
  [['salame', 'Il salame'], ['formaggio', 'Il formaggio']].forEach(([nome]) => {
    const img = document.createElement('img');
    img.src = base + 'img/' + nome + '.webp';
    img.alt = '';
    img.className = 'foto-' + nome;
    img.decoding = 'async';
    contenitore.appendChild(img);
  });
  return { tipo: '2d', distruggi() { contenitore.textContent = ''; contenitore.classList.remove('scena-2d'); } };
}

export function webglDisponibile() {
  try {
    if (/[?&]2d=1/.test(location.search)) return false;
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}
