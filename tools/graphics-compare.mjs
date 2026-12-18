// Bundle the local benchmark screenshots into one offline comparison.
import {readFileSync,writeFileSync} from 'node:fs'
const dir=new URL('../.engine/',import.meta.url)
const gpu=process.argv.includes('--gpu')
const shots={}
for(const game of ['racing','shooter']){
    shots[game]={}
    for(const level of (gpu?['low','medium','high','ultra']:['before','low','medium','high','ultra'])){
        if(gpu)shots[game]['pre'+level]='data:image/png;base64,'+readFileSync(new URL('pre'+game+'-'+level+'.png',dir)).toString('base64')
        const png=readFileSync(new URL((gpu?'post':'')+game+'-'+level+'.png',dir))
        shots[game][level]='data:image/png;base64,'+png.toString('base64')
    }
}
writeFileSync(new URL(gpu?'gpu-vergleich.html':'grafikvergleich.html',dir),`<!doctype html>
<html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kern · Grafikvergleich</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;max-width:1000px;padding:24px 20px;background:#0a121b;color:#eff8ff;font:16px/1.5 system-ui}
header,nav,footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
h1{font-size:clamp(22px,4vw,36px);letter-spacing:-.04em;margin:8px 0 16px}
small{font-weight:700;color:#64e3c9;letter-spacing:.14em}
select{font:inherit;background:#182839;color:inherit;padding:8px 12px;border:1px solid #37526a;border-radius:8px}
figure{position:relative;margin:18px 0 8px;aspect-ratio:8/5;overflow:hidden;border-radius:10px;--x:50%}
img{position:absolute;width:100%;height:100%;object-fit:contain}
#old{clip-path:inset(0 calc(100% - var(--x)) 0 0)}
figure:after{content:"";position:absolute;left:var(--x);height:100%;width:2px;background:white;box-shadow:0 0 6px #000}
input{width:100%;accent-color:#64e3c9;cursor:ew-resize}p{color:#abc0d4;font-size:14px}
</style>
<header><small>KERN &nbsp; / &nbsp; PHASE ${gpu?64:63}</small><span>960 × 600</span></header>
<h1>Grafik im direkten Vergleich</h1>
<nav><select aria-label="Spiel" id="game"><option value="racing">Racing · Glacier Pass</option><option value="shooter">Shooter · Cala Sol</option></select>
<select id="level" aria-label="Grafikprofil"><option>Low</option><option>Medium</option><option selected>High</option><option>Ultra</option></select></nav>
<figure><img id="current" alt="Gewähltes Profil"><img id="old" alt="Vor Phase ${gpu?64:63}"></figure>
<input type="range" min="0" max="100" value="50" aria-label="Anteil des alten Bildes" id="slider">
<footer><b>Vorher</b><b id="label"></b></footer>
<p>Verschiebe den Regler zum Vergleich. Einzelne Animationen und die Rennzeit unterscheiden sich zwischen den Aufnahmen. Edge mit ${gpu?'GPU-Messung':'Software-Rendering'}, Racing mit adaptiver Auflösung.</p>
<script>
const shots=${JSON.stringify(shots)}
const el=id=>document.getElementById(id)
function change(){
 const set=shots[el('game').value],level=el('level').value
 el('current').src=set[level.toLowerCase()]
 el('old').src=set.before||set['pre'+level.toLowerCase()]
 el('label').textContent=level
}
el('slider').oninput=e=>document.querySelector('figure').style.setProperty('--x',e.target.value+'%')
el('game').onchange=el('level').onchange=change
change()
</script></html>`)
