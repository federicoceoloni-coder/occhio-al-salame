/**
 * Esegue il VERO codice di backend/ in Node, con servizi Apps Script finti in memoria.
 * Serve per i test e per sviluppare il frontend senza toccare il deployment reale.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function creaFoglio() {
  let righe = [];
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues() {
      const out = [];
      for (let i = 0; i < nr; i++) {
        const riga = righe[r - 1 + i] || [];
        const o = [];
        for (let j = 0; j < nc; j++) o.push(riga[c - 1 + j] === undefined ? '' : riga[c - 1 + j]);
        out.push(o);
      }
      return out;
    },
    setValues(v) {
      v.forEach((riga, i) => {
        righe[r - 1 + i] = righe[r - 1 + i] || [];
        riga.forEach((x, j) => { righe[r - 1 + i][c - 1 + j] = x; });
      });
      return this;
    },
    setValue(x) { return this.setValues([[x]]); },
    setNumberFormat() { return this; }
  });
  return {
    appendRow(r) { righe.push(r.slice()); },
    getLastRow() { return righe.length; },
    getMaxRows() { return 1000; },
    getDataRange() {
      const nc = righe.reduce((m, r) => Math.max(m, r.length), 1);
      return range(1, 1, Math.max(righe.length, 1), nc);
    },
    getRange: range,
    clearContents() { righe = []; },
    setFrozenRows() {},
    _righe: () => righe
  };
}

function creaAmbiente({ pin = '123456' } = {}) {
  const props = new Map([['ADMIN_PIN', pin]]);
  const cache = new Map();
  const fogli = new Map();
  const vivo = (k) => {
    const e = cache.get(k);
    if (!e) return null;
    if (e.scade < Date.now()) { cache.delete(k); return null; }
    return e.v;
  };
  const cacheApi = {
    get: vivo,
    getAll(keys) { const o = {}; keys.forEach((k) => { const v = vivo(k); if (v !== null) o[k] = v; }); return o; },
    put(k, v, ttl = 600) { cache.set(k, { v: String(v), scade: Date.now() + ttl * 1000 }); },
    putAll(m, ttl = 600) { Object.keys(m).forEach((k) => this.put(k, m[k], ttl)); },
    remove(k) { cache.delete(k); },
    removeAll(keys) { keys.forEach((k) => cache.delete(k)); }
  };
  const sandbox = {
    console,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => { props.set(k, String(v)); },
      deleteProperty: (k) => { props.delete(k); }
    }) },
    CacheService: { getScriptCache: () => cacheApi },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({
      getSheetByName: (n) => fogli.get(n) || null,
      insertSheet: (n) => { const f = creaFoglio(); fogli.set(n, f); return f; }
    }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ contenuto: s, setMimeType() { return this; } })
    },
    Utilities: { getUuid: () => crypto.randomUUID() }
  };
  vm.createContext(sandbox);
  for (const f of ['Logica.js', 'Codice.js']) {
    const file = path.join(__dirname, '..', 'backend', f);
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  }
  vm.runInContext('setup()', sandbox);
  return {
    get: (parametri) => JSON.parse(sandbox.doGet({ parameter: parametri }).contenuto),
    post: (corpo) => JSON.parse(sandbox.doPost({
      postData: { contents: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }
    }).contenuto),
    svuotaCache: () => cache.clear(),
    fogli, props, cache
  };
}

module.exports = { creaAmbiente };
