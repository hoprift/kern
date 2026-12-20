const fs=require('fs'),{Resvg}=require('@resvg/resvg-js'),F=require('./webfonts.json')
const out='output/design/Hoprift-Fullpage/',temp='tmp/hoprift-render/',art='C:/Users/Marius/.codex/generated_images/01a28133-6a46-7fe2-b9eb-c9a21c79e80e/'
fs.mkdirSync(out,{recursive:true}); let s='',id=0,used=new Set()
const W='#ffffff',B='#101022',V='#A696FF',G='#B1B1C6',L='#d6ff41',A='#72fadd'
const sources={car:art+'exec-c5f4bec3-4cc2-4370-aeaa-6e2af319fad4.png',rip:art+'exec-541df625-4b6c-4f96-acf7-7c9de8da737c.png',grid:art+'exec-c664479c-1593-47d3-809a-0fffcfcd1243.png',hyper:'../racing/public/apex-rush-hyper.jpg',apex:'../racing/public/apex-rush-leipzig.jpg',og:'../shooter/public/og-riptide.jpg',snow:'../shooter/public/frostwerk.jpg',mom:'../shooter/public/momiji.jpg',solar:'../shooter/public/live/16-Solar.jpg'}
function rect(x,y,w,h,r,c,b='none',sw=1,o=1){s+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" stroke="'+b+'" stroke-width="'+sw+'" opacity="'+o+'"/>'}
function path(d,c,b='none',w=1){s+='<path d="'+d+'" stroke-linecap="round" stroke-linejoin="round" stroke="'+b+'" stroke-width="'+w+'" fill="'+c+'"/>'}
function circ(x,y,r,c,b='none',w=1){s+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" stroke="'+b+'" stroke-width="'+w+'"/>'}
function group(t,fn){s+='<g transform="'+t+'">';fn();s+='</g>'}
function text(x,y,a,z=18,c=W,f=2,ls=0,align=0,sx=1){let u=F[f],k=z/u.em,off=0,p='';for(let l of a){let g=u[l];if(!g){console.log('missing',l);continue}if(g[0])p+='<path transform="translate('+off+' 0)" d="'+g[0]+'"/>';off+=g[1]+ls/k}let len=(off*k-ls)*sx;s+='<g fill="'+c+'" transform="translate('+(x-align*len)+' '+y+') scale('+k*sx+' '+(-k)+')">'+p+'</g>';return len}
function logo(x,y,w,dark=true,icon=false){let a=fs.readFileSync('output/design/Hoprift-Lila/Hoprift-'+(icon?'Icon':dark?'Dark':'Logo')+'.svg','utf8');group('translate('+x+' '+y+') scale('+w/(icon?100:400)+')',()=>s+=a.slice(a.indexOf('>')+1,-6))}
function clip(x,y,w,h,r,fn){let n='c'+id++;s+='<clipPath id="'+n+'">';rect(x,y,w,h,r,W);s+='</clipPath><g clip-path="url(#'+n+')">';fn();s+='</g>'}
function img(n,x,y,w,h,r=0,fx=.5,fy=.5){let q=typeof n==='number',a=q?'grid':n;used.add(a);let ratio=q?1.5:a==='car'?2.5:a==='rip'?1:1.9;let iw=Math.max(w,h*ratio)*1.01,ih=iw/ratio;clip(x,y,w,h,r,()=>s+='<use xlink:href="#'+a+'" transform="translate('+(x+(w-iw)*fx-(q?n%2*iw:0))+' '+(y+(h-ih)*fy-(q?Math.floor(n/2)*ih:0))+') scale('+(iw*(q?2:1))+' '+(ih*(q?2:1))+')"/>')}
function grad(x,y,w,h,col,op,vertical=true,r=0){let a='grad'+id++;s+='<linearGradient id="'+a+'" x2="'+(vertical?0:1)+'" y2="'+(vertical?1:0)+'">'+op.map((v,i)=>'<stop offset="'+i/(op.length-1)+'" stop-color="'+col+'" stop-opacity="'+v+'"/>').join('')+'</linearGradient>';rect(x,y,w,h,r,'url(#'+a+')')}
const glyphs={play:'M6 3L21 12L6 21Z',arrow:'M3 12H21M13 4L21 12L13 20',up:'M5 19L19 5M6 5H19V18',right:'M9 5L16 12L9 19',left:'M15 5L8 12L15 19',plus:'M4 12H20M12 4V20',search:'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',heart:'M12 21L3 12C-3 4 7 0 12 6C17 0 27 4 21 12Z',star:'M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1Z',user:'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7M4 21V19Q4 14 12 14T20 19V21',grid:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',target:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 0V6M12 18V24M0 12H6M18 12H24',game:'M8 5H16Q20 5 21 10L23 18Q22 22 17 17H7Q2 22 1 18L3 10Q4 5 8 5M6 11H10M8 9V13M15 12H15.2M18 10H18.2',mute:'M3 9H7L13 4V20L7 15H3ZM17 9L23 15M17 15L23 9',flag:'M4 22V3Q9 0 13 3T21 3V14Q17 17 13 14T4 14',back:'M21 12H3M11 4L3 12L11 20'}
function ico(n,x,y,z,c){group('translate('+(x-z/2)+' '+(y-z/2)+') scale('+z/24+')',()=>path(glyphs[n],['play','star'].includes(n)?c:'none',c,2))}
function btn(x,y,w,h,label,fg,bg,n='',r=12,sz=17,b='none'){rect(x,y,w,h,r,bg,b);let len=text(x+w/2+(n?14:0),y+h/2+sz*.34,label,sz,fg,2,-.25,.5);if(n)ico(n,x+w/2-len/2-11,y+h/2,sz+1,fg)}
function circleBtn(x,y,n,bg,fg,z=44,b='none'){circ(x,y,z/2,bg,b);ico(n,x,y,z*.45,fg)}
function save(n,h){let defs=[...used].map(a=>'<image id="'+a+'" width="1" height="1" preserveAspectRatio="none" xlink:href="data:image/'+(sources[a].endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync(sources[a]).toString('base64')+'"/>').join('');let xml='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="'+h+'"><defs>'+defs+'</defs>'+s+'</svg>';for(let width of [600,1800])fs.writeFileSync((width===600?temp:out)+n+'.png',new Resvg(xml,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:width}}).render().asPng());s='';used.clear()}
function foot(y,d=true){let fg=d?G:'#535064';rect(68,y,1304,1,0,fg,'none',1,.26);logo(68,y+31,158,d);text(264,y+57,'© Hoprift',15,fg);text(1372,y+57,'Discord          Hilfe          Datenschutz          Impressum',16,fg,1,0,1)}

{
const bg='#0b0a15'
rect(0,0,1440,3072,0,bg)
logo(62,18,202)
text(336,51,'Entdecken',17,W);rect(337,76,82,3,1,V)
text(471,51,'Meine Spiele',17,G,1);text(623,51,'Studio',17,G,1);ico('star',692,45,15,V)
rect(921,20,257,48,24,'#1b1929');ico('search',948,44,19,G);text(973,50,'Spiele suchen',16,G,0);rect(1136,31,26,26,6,'#302d40');text(1145,50,'/',16,G,4)
btn(1202,20,170,48,'Anmelden',W,'#242136','user',24,16,'#3b374d')
img('car',0,85,1440,610)
grad(0,85,1440,612,bg,[.1,0,0,.03,.35,1])
grad(0,85,750,610,bg,[.75,.45,0],false)
rect(77,190,27,3,1,V);text(116,197,'SPIEL IM FOKUS',15,V,2,2)
text(68,310,'APEX',134,W,6,-5);text(68,406,'RUSH',134,'#ff4383',6,-5)
text(78,458,'18 Strecken. Bis zu sechs Fahrer.',22,W,2,-.5)
text(78,490,'Tritt gegen die KI oder deine Freunde an.',19,'#dedcec',0)
btn(78,528,219,62,'Jetzt spielen',B,V,'play',16,20)
circleBtn(344,559,'heart','#292438',W,60,'#51475f')
text(78,654,'01',16,W,4);rect(114,647,149,3,1,'#454052');rect(114,647,74,3,1,V);text(280,654,'02',16,G,4)
circleBtn(1250,635,'left','#222134',W,48,'#464056');circleBtn(1312,635,'right','#222134',W,48,'#464056')
text(68,754,'Direkt einsteigen',39,W,3,-1.7)

text(1369,750,'Kostenlos im Browser',17,G,1,0,1)
;[0,'rip'].forEach((a,i)=>{
let x=68+i*665
img(a,x,792,639,334,22,.5,.18);grad(x,792,639,334,B,[0,0,.03,.77],true,22)
circleBtn(x+585,845,'heart',B,W,46)
text(x+25,1092,i?'RIPTIDE':'APEX RUSH',60,W,6,-2)
text(x,1174,i?'Arena-Shooter':'Arcade-Rennen',23,W,2,-.6)
text(x,1209,i?'1–2 Spieler   ·   Maus und Tastatur':'1–6 Spieler   ·   Tastatur',17,G,1)
btn(x+469,1153,170,57,'Spielen',B,V,'play',15,18)
})
rect(68,1286,1304,1,0,'#2c293d')
group('rotate(-6 271 1546)',()=>{rect(84,1394,338,303,21,'#211d34','#453b65');img(2,94,1404,318,283,15,.35)})
group('rotate(7 506 1548)',()=>{rect(345,1413,324,290,21,'#211d34','#453b65');img(1,355,1423,304,270,15,.4)})
circ(365,1558,49,bg,V,3);text(365,1573,'VS',42,W,6,-1,.5)
text(757,1416,'MIT FREUNDEN SPIELEN',15,V,2,2)
text(754,1487,'Wer gewinnt die',52,W,3,-2.4);text(754,1542,'nächste Runde?',52,W,3,-2.4)
text(757,1596,'Starte ein Spiel und erstelle dort eine private Partie.',20,G,0)
text(757,1629,'Teile den Link mit deinen Freunden und legt los.',20,G,0)
btn(756,1673,224,57,'Spiel auswählen',W,'#242136','game',15,18,'#49435e')
group('translate(0 708)',()=>{
rect(68,1132,1304,348,28,'#24203d')
clip(68,1132,1304,348,28,()=>{img(3,799,1132,573,348);grad(798,1132,240,348,'#24203d',[1,.4,0],false)})
ico('star',124,1191,22,V);text(148,1197,'HOPRIFT STUDIO',15,V,2,1.8)
text(112,1266,'Dein Spiel beginnt mit einer Idee.',41,W,3,-1.8)
text(113,1311,'Beschreibe deine Welt und teste sie direkt im Browser.',20,'#dbd6ef',0)
rect(113,1354,648,76,18,'#100e20','#5a507f')
text(138,1400,'Eine Rallye durch ein Bergdorf bei Sonnenuntergang',18,'#eceafa',1,-.35)
rect(696,1366,52,52,14,V);ico('arrow',722,1392,25,B)
})
text(68,2326,'Häufige Fragen',41,W,3,-1.7)
text(69,2373,'Noch etwas unklar?',20,G,1)
text(69,2414,'Zum Hilfebereich',18,V,2);ico('up',235,2407,18,V)
;['Wo wähle ich Karte und Spielmodus?','Brauche ich zum Spielen ein Konto?','Wie lade ich Freunde ein?','Was kann ich im Studio erstellen?','Kann ich mein eigenes Spiel teilen?'].forEach((q,i)=>{
let y=2280+i*85+(i?66:0);rect(537,y,835,1,0,'#38334a')
text(539,y+51,q,21,W,2,-.5)
if(!i){rect(1336,y+42,19,2,1,V);text(539,y+92,'Starte Apex Rush oder Riptide. Im Spiel wählst du dann die Strecke',19,G,0);text(539,y+120,'oder Karte, den Modus und die Regeln.',19,G,0)}
else ico('plus',1346,y+44,22,V)
})
rect(536,2771,836,1,0,'#38334a')
rect(0,2854,1440,218,0,'#141221')
logo(68,2902,202)
text(69,3000,'© Hoprift',16,G,1)
;[['Spielen','Apex Rush','Riptide'],['Erstellen','Studio','Meine Projekte'],['Community','Discord','Hilfe'],['Rechtliches','Impressum','Datenschutz']].forEach((a,i)=>a.forEach((v,j)=>text(522+i*222,2929+j*41,v,j?16:18,j?G:W,j?1:2)))
save('01-Night-Drive',3072)

}
{
const bg='#101114',panel='#1c1e22',dim='#a5a7ae',line='#34363a'
rect(0,0,1440,2128,0,bg);rect(0,0,238,2128,0,'#16171a');rect(238,0,1,2128,0,line)
logo(24,22,187)
text(26,132,'MENÜ',13,dim,4,2)
;[['grid','Entdecken'],['heart','Favoriten'],['user','Freunde'],['star','Studio']].forEach(([n,t],i)=>{let y=179+i*58;if(!i)rect(16,y-24,205,49,10,'#302b42');ico(n,44,y,21,i?G:V);text(71,y+6,t,17,i?'#d5d4dc':V,2,-.25)})
rect(24,401,189,1,0,line);text(26,450,'SPIELE',13,dim,4,2)
;['rip','car'].forEach((a,i)=>{img(a,25,478+67*i,45,45,10,i?.87:.5);text(85,507+67*i,i?'Apex Rush':'Riptide',17,i?G:W);if(!i)rect(0,479,4,44,2,L)})
rect(25,650,187,1,0,line);ico('plus',44,695,22,dim);text(70,701,'Spiel erstellen',17,dim)
rect(279,24,393,47,10,panel);ico('search',303,48,20,dim);text(325,54,'Spiele suchen',16,dim,0);rect(629,35,27,25,5,'#2c2e33');text(638,53,'/',15,dim,4)
ico('heart',1078,48,21,W);text(1103,54,'Favoriten',16,W)
btn(1225,24,171,47,'Anmelden',B,V,'user',9,16)
let x=280
clip(x,98,1116,518,19,()=>{
rect(x,98,1116,518,0,'#102529')
img('rip',603,98,795,518,0,.5,.13)
grad(602,98,520,518,'#102529',[1,.83,.31,0,0],false)
grad(x,98,1116,518,'#091114',[0,0,0,.07,.7])
})
rect(319,144,106,28,5,L);text(372,164,'IM FOKUS',14,B,4,1,.5);text(445,164,'ARENA-SHOOTER',15,W,4,1.9)
text(309,313,'RIPTIDE',147,W,6,-6,0,.93)
text(320,372,'Jeder Treffer zählt.',28,W,2,-1)
text(320,408,'Von der sonnigen Küste bis ins ewige Eis.',18,'#d7e3e1',1,-.2)
btn(320,454,247,62,'Riptide spielen',B,L,'play',10,21)
rect(583,454,62,62,10,'#253637','#566465');ico('heart',614,485,24,W)
for(let j=0;j<2;j++){rect(320+123*j,569,114,4,2,j?'#565e60':L)}
text(320,558,'RIPTIDE',13,W,4,1);text(444,558,'APEX RUSH',13,dim,4,1)
circleBtn(1282,563,'left','#11151e',W,46);circleBtn(1340,563,'right','#11151e',W,46)

text(280,699,'Alle Spiele',36,W,2,-1.2)
text(1395,695,'2 Spiele',17,dim,1,0,1)
;[0,1].forEach((a,i)=>{
let X=280+i*569
rect(X,740,547,469,18,panel)
img(a,X,740,547,271,17,.5,.5)
circleBtn(X+500,785,'heart',bg,W,46)
text(X+24,1061,i?'Riptide':'Apex Rush',30,W,2,-.8)
text(X+25,1098,i?'Arena-Shooter   ·   1–2 Spieler':'Arcade-Rennen   ·   1–6 Spieler',17,G,1)
btn(X+24,1127,499,57,'Jetzt spielen',B,i?L:V,'play',10,19)
})
text(x,1316,'Impressionen',33,W,2,-1.3)
text(1394,1312,'Bildergalerie',16,dim,1,0,1)
;['apex','snow','hyper','mom'].forEach((a,i)=>{
let X=x+282*i;img(a,X,1354,270,152,12)
text(X,1543,i%2?'Riptide':'Apex Rush',18,W,2,-.3)

})
rect(280,1662,1116,282,19,'#222035')
clip(280,1662,1116,282,19,()=>{img(3,950,1662,446,282);grad(949,1662,170,282,'#222035',[1,.3,0],false)})
ico('star',332,1719,22,V);text(356,1725,'HOPRIFT STUDIO',15,V,2,1.8)
text(319,1788,'Bau dein eigenes Spiel.',38,W,3,-1.3)
text(320,1829,'Starte mit einer Idee und teile das Ergebnis mit Freunden.',18,G,1,-.2)
btn(320,1860,196,51,'Studio öffnen',B,V,'up',10,17)
rect(x,2020,1116,1,0,line);text(x,2079,'© Hoprift',16,dim);text(1396,2079,'Hilfe         Discord         Datenschutz         Impressum',16,dim,1,0,1)
save('02-Lobby',2128)
}
