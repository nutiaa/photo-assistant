const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

const routes = {
  '/assets/fonts/cormorant-garamond-italic.ttf': ['assets/fonts/cormorant-garamond-italic.ttf', 'font/ttf'],
  '/assets/fonts/cormorant-garamond.ttf': ['assets/fonts/cormorant-garamond.ttf', 'font/ttf'],
  '/assets/fonts/golos-text.ttf': ['assets/fonts/golos-text.ttf', 'font/ttf'],
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/assets/flowers.jpg': ['assets/flowers.jpg', 'image/jpeg'],
  '/assets/portrait.jpg': ['assets/portrait.jpg', 'image/jpeg'],
  '/assets/forest.jpg': ['assets/forest.jpg', 'image/jpeg'],
  '/vendor/bootstrap.min.css': ['vendor/bootstrap.min.css', 'text/css; charset=utf-8'],
};

http.createServer(async (request, response) => {
  const route = routes[request.url];
  if (!Array.isArray(route)) {
    response.writeHead(404).end();
    return;
  }
  const [file, type] = route;
  try {
    const body = await readFile(join(__dirname, file));
    response.writeHead(200, { 'Content-Type': type }).end(body);
  } catch {
    response.writeHead(500).end('Unable to load project files');
  }
}).listen(3000, '127.0.0.1', () => console.log('http://127.0.0.1:3000'));
