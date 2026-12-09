/** Server HTTP locale che espone il backend finto: node tools/mock-server.cjs [porta] */
const http = require('http');
const { creaAmbiente } = require('./mock-gas.cjs');

const porta = Number(process.argv[2] || process.env.PORT || 8787);
const amb = creaAmbiente({ pin: process.env.ADMIN_PIN || '123456' });

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const invia = (o) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(o));
  };
  if (req.method === 'GET') return invia(amb.get(Object.fromEntries(url.searchParams)));
  if (req.method === 'POST') {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => invia(amb.post(corpo)));
    return;
  }
  res.writeHead(405); res.end();
}).listen(porta, () => console.log('Backend finto su http://localhost:' + porta + '/exec'));
