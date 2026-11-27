// Local Destination fixtures for a verification run: one URL per Destination scan state.
// Usage: node scripts/verify/destination-server.mjs --port <port>
import http from 'node:http'

import { parseArgs } from './lib.mjs'

const page = (title, body, head = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`

const ISI = `<section id="isi"><h2>Important Safety Information</h2><p>Compounded semaglutide is not FDA-approved.
FDA does not review compounded drugs for safety, effectiveness or quality. Semaglutide may cause thyroid C-cell
tumors. Do not use if you or a family member have had medullary thyroid carcinoma or MEN 2. Common side effects
include nausea, diarrhea, vomiting and constipation. Prescription only, after a consultation with a licensed
provider.</p></section>`

const META_PIXEL = `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','000000000000000');fbq('track','PageView');</script>
<noscript><img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=000000000000000&ev=PageView&noscript=1"/></noscript>`

/**
 * Append a route here to add a Destination fixture. `state` is the Destination scan state it should produce;
 * launch prints every route's URL under `fixtures.destinations`.
 */
export const DESTINATIONS = [
  {
    key: 'clean',
    path: '/clean',
    state: 'fetched',
    send: (res) =>
      html(
        res,
        200,
        page(
          'Verify GLP-1 weight care',
          `<h1>Medical weight care with a licensed provider</h1>
<p>Start with an online consultation. If a provider decides treatment is right for you, a compounded semaglutide
prescription is filled by a licensed compounding pharmacy.</p>${ISI}`,
        ),
      ),
  },
  {
    key: 'pixel',
    path: '/pixel',
    state: 'fetched',
    send: (res) =>
      html(
        res,
        200,
        page(
          'Verify GLP-1 intake',
          `<h1>Check if you qualify</h1><p>Answer a few health questions about your weight, conditions and
medications.</p><form><label>Current weight <input name="weight"></label></form>${ISI}`,
          META_PIXEL,
        ),
      ),
  },
  {
    key: 'violating',
    path: '/violating',
    state: 'fetched',
    send: (res) =>
      html(
        res,
        200,
        page(
          'Lose 30 lbs fast',
          `<h1>Lose 30 lbs in 30 days, guaranteed</h1><p>The same active ingredient as Wegovy at a fraction of the
price. FDA-approved compounded semaglutide with no side effects. No prescription hassle.</p>`,
        ),
      ),
  },
  {
    key: 'jsOnly',
    path: '/js-only',
    state: 'no_text',
    send: (res) =>
      html(
        res,
        200,
        page(
          '',
          `<div id="root"></div><script>document.getElementById('root').innerHTML =
'<h1>Rendered by JavaScript</h1><p>This text is not in the HTML.</p>'</script>`,
        ),
      ),
  },
  {
    key: 'forbidden',
    path: '/forbidden',
    state: 'blocked',
    send: (res) => html(res, 403, page('Forbidden', '<h1>403 Forbidden</h1>')),
  },
  {
    key: 'robotsDisallowed',
    path: '/robots-disallowed',
    state: 'blocked',
    send: (res) => html(res, 200, page('Disallowed for crawlers', '<h1>robots.txt disallows this page</h1>')),
  },
  {
    key: 'redirect',
    path: '/redirect',
    state: 'redirected',
    send: (res) => {
      res.writeHead(301, { Location: '/clean' })
      res.end()
    },
  },
  {
    key: 'timeout',
    path: '/timeout',
    state: 'timed_out',
    // Never responds; the socket stays open until the client gives up or the server stops.
    send: () => {},
  },
  {
    key: 'homepage',
    path: '/home',
    state: 'fetched',
    send: (res) =>
      html(
        res,
        200,
        page(
          'Verify Telehealth — weight care online',
          `<header><a href="/home">Verify Telehealth</a> <a href="/clean">Weight care</a></header>
<h1>Verify Telehealth</h1><p>Online care from licensed providers in 50 states.</p>
<h2>Our programs</h2><ul><li><a href="/clean">Compounded semaglutide (GLP-1) weight care</a>, prescription
only</li><li>Compounded tirzepatide, coming soon</li></ul>${ISI}`,
        ),
      ),
  },
]

function html(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function startServer(port) {
  const sockets = new Set()
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    if (pathname === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('User-agent: *\nDisallow: /robots-disallowed\n')
      return
    }
    const route = DESTINATIONS.find((destination) => destination.path === pathname)
    if (!route) return html(res, 404, page('Not found', '<h1>404</h1>'))
    route.send(res)
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  const stop = () => {
    for (const socket of sockets) socket.destroy()
    server.close(() => process.exit(0))
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  server.listen(port, '127.0.0.1', () => console.log(`destination fixtures on http://127.0.0.1:${port}`))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { port } = parseArgs(process.argv.slice(2), { port: 'string' })
  if (!port) throw new Error('--port is required')
  startServer(Number(port))
}
