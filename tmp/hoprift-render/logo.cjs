const fs=require('fs'),{Resvg}=require('@resvg/resvg-js'),font=require('./type.json')
const icon=`<g fill="#5135FC"><path d="M351 536H397C426 536 441 523 458 500C585 321 764 193 989 182C1033 180 1042 203 1016 238C902 389 641 429 566 550Q558 566 571 566H646C671 566 686 558 700 541C808 406 943 339 1105 358Q1150 364 1116 401C1030 492 887 486 820 547C933 520 1007 542 1063 675C1100 763 1145 879 1159 944C1191 1092 1021 1204 906 1074L808 951Q780 917 733 917H494Q445 917 407 958L301 1080C193 1202 25 1090 71 928C93 851 147 702 182 637Q236 536 351 536Z"/></g><g fill="#fff"><rect x="245" y="714" width="237" height="82" rx="18"/><rect x="323" y="643" width="81" height="224" rx="18"/><circle cx="813" cy="791" r="54"/><circle cx="922" cy="697" r="54"/></g>`
let x=0,letters=''
for(const a of 'HOPRIFT'){const [d,w]=font[a];letters+='<path transform="translate('+x+' 0)" fill="'+('HOP'.includes(a)?'#13122B':'#5135FC')+'" d="'+d+'"/>';x+=w-(a==='F'?-22:a==='R'?32:45)}
for(const full of [true,false]){
const name='Hoprift-'+(full?'Logo':'Icon'),width=full?Math.ceil(1300+x*.77+240):1280;
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 1280" width="${width}" height="1280" role="img" aria-label="Hoprift"><g transform="translate(27 -15)">${icon}</g>${full?'<g transform="translate(1300 1020) skewX(-12) scale(.77 -.77)">'+letters+'</g>':''}</svg>`
fs.writeFileSync('output/design/'+name+'.svg',svg)
for(const preview of [true,false])fs.writeFileSync((preview?'tmp/hoprift-render/':'output/design/')+name+'.png',new Resvg(svg,{fitTo:{mode:'width',value:preview?(full?940:160):(full?4000:1600)},background:preview?'white':'transparent'}).render().asPng())
}

