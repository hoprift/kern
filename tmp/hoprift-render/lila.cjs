const fs=require('fs'),{Resvg}=require('@resvg/resvg-js')
const dir='output/design/Hoprift-Lila/'
fs.mkdirSync(dir,{recursive:true})
const icon=c=>`<path fill="${c}" fill-rule="evenodd" d="M5 10H25Q31 10 36 15L65 40L80 43L97 67L91 79L61 89L25 67L48 52L3 30H22L50 42Z M60 53L81 59L76 67L67 65Z"/>`
const wrap=(w,h,s)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="Hoprift">${s}</svg>`
function save(n,w,h,s,size,preview=false){
const svg=wrap(w,h,s)
if(!preview)fs.writeFileSync(dir+n+'.svg',svg)
fs.writeFileSync(dir+n+'.png',new Resvg(svg,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:size}}).render().asPng())
}
let sheet=''
for(const dark of [false,true]){
const v=dark?'Dark':'Logo',c='#A696FF'
const src=fs.readFileSync('output/design/Hoprift-Varianten/01-Dash-'+v+'.svg','utf8')
const word=src.slice(src.indexOf('<g transform="translate(109 '),-6).replace(/#593bff|#a696ff/gi,c)
if(!word.startsWith('<g'))throw Error()
const s=icon(c)+word
save('Hoprift-'+v,400,100,s,3200)
if(!dark)save('Hoprift-Icon',100,100,icon(c),1200)
sheet+=`<g transform="translate(0 ${dark?140:0})"><rect width="570" height="140" fill="${dark?'#10142a':'white'}"/><g transform="translate(24 20)">${s}</g><g transform="translate(453 28) scale(.84)">${icon(c)}</g></g>`
}
save('Vorschau',570,280,sheet,1140,true)

