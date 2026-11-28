import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const publicRoot = new URL('./public/', import.meta.url);
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  woff2: 'font/woff2',
};
const port = Number(process.env.PORT || 4173);

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = pathname === '/' ? 'coach.html' : pathname.slice(1);
  const extension = file.split('.').at(-1);
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (!/^(?:assets\/)?[a-z0-9-]+\.[a-z0-9]+$/.test(file) || !Object.hasOwn(contentTypes, extension)) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL(file, publicRoot));
    response.writeHead(200, { 'Content-Type': contentTypes[extension], 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`DAVID is running at http://127.0.0.1:${port}`);
});
