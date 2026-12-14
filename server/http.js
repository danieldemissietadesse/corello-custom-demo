import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHandoffService, RequestError } from '../dist/handoff.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.csv': 'text/csv', '.pdf': 'application/pdf', '.txt': 'text/plain', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.zip': 'application/zip',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

function send(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(payload));
}

function queryOptions(params) {
  const options = Object.fromEntries(params);
  if (params.size !== Object.keys(options).length) throw new RequestError('Duplicate parameter.');
  if ('quantity' in options) {
    if (!/^[1-9]\d*$/.test(options.quantity)) throw new RequestError('Invalid quantity.');
    options.quantity = Number(options.quantity);
  }
  return options;
}

async function api(req, res, url, service) {
  const handoff = url.pathname === '/api/v1/jobs/1842/handoff';
  const compare = url.pathname === '/api/v1/jobs/1842/compare';
  if (!handoff && !compare) return send(res, 404, { error: 'Unknown job or operation.' });
  const method = handoff ? 'GET' : 'POST';
  if (req.method !== method) return send(res, 405, { error: 'Unsupported method.' }, { Allow: method });
  if (handoff) return send(res, 200, await service.handoff(queryOptions(url.searchParams)));
  if (url.search) throw new RequestError('Send comparison options in the JSON body.');
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return send(res, 415, { error: 'Use application/json.' });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) return send(res, 413, { error: 'Request exceeds 2 KiB.' });
    chunks.push(chunk);
  }
  let options;
  try { options = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new RequestError('Malformed JSON.'); }
  return send(res, 200, await service.compare(options));
}

export async function createDemoServer() {
  const records = JSON.parse(await readFile(join(root, 'shop-files/records.json'), 'utf8'));
  const service = createHandoffService(records, file => readFile(join(root, 'shop-files', file), 'utf8'));
  const files = new Set((await readdir(root, { recursive: true })).filter(f => Object.hasOwn(types, extname(f))));
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url, service);
      if (!['GET','HEAD'].includes(req.method)) return send(res, 405, { error: 'Read only.' }, { Allow: 'GET, HEAD' });
      const file = url.pathname.slice(1) || 'index.html';
      if (!files.has(file)) return send(res, 404, { error: 'File not found.' });
      let data = await readFile(join(root, file));
      if (file === 'index.html') data = data.toString().replace('<html lang="en">', '<html lang="en" data-local-api>');
      res.writeHead(200, { 'Content-Type': types[extname(file)] });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error instanceof RequestError) return send(res, 400, { error: error.message });
      send(res, 503, { error: 'The job packet is unavailable.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await createDemoServer();
  server.listen(Number(process.env.PORT || 8080), '127.0.0.1', () => {
    console.log('Corello.ai Custom Demo at http://127.0.0.1:' + server.address().port + '/?view=handoff');
  });
}
