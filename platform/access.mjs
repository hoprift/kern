import { readFileSync } from 'node:fs'

const titles = { apex: 'Apex Rush', riptide: 'Riptide', castaway: 'Castaway', toypanic: 'Toy Panic' }
const assets = new Map()
function asset(name, type) {
    const path = '/hoprift/access/' + name
    assets.set(path, { type, data: readFileSync(new URL('./access/' + name, import.meta.url)) })
}
asset('icon.svg', 'image/svg+xml')
asset('archivo.woff2', 'font/woff2')
asset('dm.woff2', 'font/woff2')
for (const game of ['apex', 'riptide', 'castaway']) asset(game + '-panorama.webp', 'image/webp')
asset('toypanic-panorama.png', 'image/png')

export function serveAccessAsset(path, res) {
    const file = assets.get(path)
    if (!file) return false
    res.writeHead(200, {
        'content-type': file.type,
        'cache-control': 'public, max-age=3600',
    }).end(file.data)
    return true
}

export function accessPage(game, origin) {
    const home = new URL(origin).origin
    const title = titles[game]
    return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} spielen · Hoprift</title>
<link rel="icon" href="/hoprift/access/icon.svg">
<style>
@font-face { font-family:Archivo; src:url(/hoprift/access/archivo.woff2); font-weight:900; font-display:swap }
@font-face { font-family:DM; src:url(/hoprift/access/dm.woff2); font-weight:100 1000; font-display:swap }
* { box-sizing:border-box }
body {
  --ink:#161519; --yellow:#ffdc39;
  margin:0; min-height:100vh; min-height:100svh; padding:32px 20px;
  display:grid; place-items:center; color:var(--ink); text-align:center;
  background:radial-gradient(#e9e1d3 1px, transparent 1.3px) center / 20px 20px #fffaf0;
  font:600 16px/1.5 DM, sans-serif;
}
main { width:min(100%, 460px); min-width:0 }
a { color:inherit; text-decoration:none; display:inline-flex; align-items:center; justify-content:center }
a:focus-visible { outline:3px solid #6122cd; outline-offset:6px }
.brand { gap:6px; font:900 32px/1 Archivo, sans-serif; letter-spacing:-.08em; margin-bottom:26px }
article { background:white; border:3px solid; border-radius:28px; overflow:hidden; box-shadow:6px 6px var(--ink) }
.cover { display:block; width:100%; aspect-ratio:2.5; object-fit:cover; border-bottom:3px solid }
section { padding:clamp(22px,6vw,36px) }
h1 { margin:0; font:900 clamp(25px,6vw,34px)/1.1 Archivo, sans-serif; letter-spacing:-.06em }
p { margin:14px auto 24px; color:#514d59; max-width:34ch; text-wrap:balance }
.play {
  display:flex; background:var(--yellow); gap:10px; padding:14px 8px; border:2.5px solid;
  box-shadow:3px 4px var(--ink); border-radius:40px; font-weight:900; font-size:clamp(16px,4vw,18px);
}
.play:hover { background:#ffe76e; transform:translateY(-2px); box-shadow:3px 6px var(--ink) }
.play:active { transform:translate(3px,4px); box-shadow:none }
@media (max-height:540px) { body { padding-block:16px } .cover { height:24vh } .brand { margin-bottom:14px } section { padding:18px } }
</style>
</head>
<body>
<main>
  <a class="brand" href="${home}/"><img src="/hoprift/access/icon.svg" width="40" height="40" alt="">hoprift</a>
  <article>
    <img class="cover" src="/hoprift/access/${game}-panorama.${game === 'toypanic' ? 'png' : 'webp'}" alt="">
    <section>
      <h1>${title} spielen</h1>
      <p>Melde dich mit deinem Hoprift-Konto an. Danach startet das Spiel automatisch.</p>
      <a class="play" href="${home}/?play=${game}">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2 3.5 5.5V12Q4 19 12 22Q20 19 20.5 12V5.5Z"/><path d="m8.5 12 2.5 2.5 5-5"/>
        </svg>
        Mit Hoprift fortfahren
      </a>
    </section>
  </article>
</main>
</body>
</html>`
}
