const fs=require('fs'),{Resvg}=require('@resvg/resvg-js'),F=require('./webfonts.json')
const out='output/design/Hoprift-Web/',temp='tmp/hoprift-render/',art='C:/Users/Marius/.codex/generated_images/01a28133-6a46-7fe2-b9eb-c9a21c79e80e/'
let s='',id=0,used=new Set()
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
function save(n,h){let defs=[...used].map(a=>'<image id="'+a+'" width="1" height="1" preserveAspectRatio="none" xlink:href="data:image/'+(sources[a].endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync(sources[a]).toString('base64')+'"/>').join('');let xml='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="'+h+'"><defs>'+defs+'</defs>'+s+'</svg>';for(let width of [720,1800])fs.writeFileSync((width===720?temp:out)+n+'.png',new Resvg(xml,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:width}}).render().asPng());s='';used.clear()}
function foot(y,d=true){let fg=d?G:'#535064';rect(68,y,1304,1,0,fg,'none',1,.26);logo(68,y+31,158,d);text(264,y+57,'© Hoprift',15,fg);text(1372,y+57,'Discord          Hilfe          Datenschutz          Impressum',16,fg,1,0,1)}

{
const bg='#0b0a15'
rect(0,0,1440,1680,0,bg)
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
text(1370,750,'Alle Modi ansehen',17,V,2,0,1);ico('arrow',1389,745,17,V)
;[0,1,'rip',2].forEach((a,i)=>{
let x=68+i*331
img(a,x,792,311,202,18,.5,.21);grad(x,792,311,202,B,[.05,0,.35],true,18)
btn(x+14,806,[73,83,98,83][i],30,['Solo','1 vs. 1','Training','1 vs. 1'][i],W,'#121125','',9,14)
circleBtn(x+274,957,'play',W,B,44)
text(x,1031,['Küstenrennen','Momiji','Cala Sol','Frostwerk'][i],23,W,2,-.6)
text(x,1061,['Apex Rush   ·   Zeitfahren','Riptide   ·   Duell','Riptide   ·   Schießstand','Riptide   ·   Duell'][i],17,G,1)
})
rect(68,1132,1304,348,28,'#24203d')
clip(68,1132,1304,348,28,()=>{img(3,799,1132,573,348);grad(798,1132,240,348,'#24203d',[1,.4,0],false)})
ico('star',124,1191,22,V);text(148,1197,'HOPRIFT STUDIO',15,V,2,1.8)
text(112,1266,'Dein Spiel beginnt mit einer Idee.',41,W,3,-1.8)
text(113,1311,'Beschreibe deine Welt und teste sie direkt im Browser.',20,'#dbd6ef',0)
rect(113,1354,648,76,18,'#100e20','#5a507f')
text(138,1400,'Eine Rallye durch ein Bergdorf bei Sonnenuntergang',18,'#eceafa',1,-.35)
rect(696,1366,52,52,14,V);ico('arrow',722,1392,25,B)
foot(1554);save('01-Night-Drive',1654)

}
{
const paper='#faf8f2',ink='#17151e',vio='#7752ee',rose='#ff825f',yl='#fbe365'
rect(0,0,1440,1840,0,paper)
logo(62,23,222,false)
btn(502,30,128,45,'Spielen',ink,'#e6dfff','game',23)
text(667,59,'Studio',18,ink);text(770,59,'Community',18,ink)
text(1054,59,'Anmelden',17,ink)
btn(1178,25,196,54,'Konto erstellen',W,ink,'',27)
rect(68,102,1304,1,0,'#d7d1ca')
function burst(x,y,r,c,n){let d='';for(let j=0;j<n*2;j++){let a=j*Math.PI/n,t=r*(j%2?.78:1);d+=(j?'L':'M')+(x+Math.cos(a)*t)+' '+(y+Math.sin(a)*t)}path(d+'Z',c)}
burst(193,227,49,V,11);circ(183,218,3,ink);circ(201,214,3,ink);path('M180 233Q198 250 213 225','none',ink,4)
path('M1212 225Q1275 157 1278 209Q1277 238 1251 220Q1236 194 1298 209L1340 236M1335 208L1342 238L1311 242','none',rose,7)
text(720,231,'WAS SPIELST DU HEUTE?',86,ink,7,-3.1,.5)
text(720,286,'Kostenlos im Browser. Allein oder mit Freunden.',23,'#53505e',1,-.4,.5)
;['rip',0].forEach((a,i)=>{
let x=i?739:68
rect(x+5,349,632,543,32,ink)
clip(x,342,632,543,32,()=>{
img(a,x,342,632,543,0,.49,i?.5:.2);grad(x,342,632,543,'#0c0b1c',[0,0,0,.4,.94])
})
rect(x,342,632,543,32,'none',ink,3)
btn(x+26,369,i?189:171,39,i?'1–6 SPIELER':'1–2 SPIELER',ink,paper,'user',20,15,ink)
circleBtn(x+572,393,'heart',paper,ink,47,ink)
text(x+28,770,i?'APEX RUSH':'RIPTIDE',81,W,6,-3)
text(x+33,816,i?'Arcade-Rennen auf 18 Strecken':'Training und schnelle Duelle',20,W,2,-.4)
circleBtn(x+552,795,'play',i?yl:'#bfaaff',ink,89,ink)
})
group('rotate(-10 721 605)',()=>{burst(721,605,69,ink,15);burst(721,605,64,yl,15);text(721,617,'VS',39,ink,6,-1,.5)})
group('rotate(-2 720 991)',()=>{rect(-35,963,1510,67,0,ink)
for(let i=0;i<5;i++){ico('star',18+i*329,996,31,i%2?rose:V);text(53+i*329,1007,['BEREIT?','1 GEGEN 1','BAU DEIN SPIEL','VOLLGAS','BEREIT?'][i],31,paper,6,.6)}})
text(68,1152,'SUCH DIR EINE WELT AUS',51,ink,7,-1.7)
circleBtn(1280,1134,'left',paper,ink,50,ink);circleBtn(1345,1134,'right',ink,W,50)
;['mom','hyper','snow'].forEach((a,i)=>{let x=68+i*442;img(a,x,1190,420,229,19);rect(x,1190,420,229,19,'none',ink,2);text(x,1460,['Momiji','Sonnenuntergang','Frostwerk'][i],26,ink,3,-.9);ico('up',x+397,1451,23,ink);text(x,1491,['Riptide   /   Duell','Apex Rush   /   Rennen','Riptide   /   Duell'][i],17,'#625f69',1)})
rect(68,1552,1304,151,27,'#c7b9ff',ink,2);ico('star',140,1626,55,ink);ico('star',172,1600,20,ink)
text(213,1621,'Du hast eine eigene Spielidee?',34,ink,3,-1.3);text(214,1657,'Beschreibe sie im Studio und probiere die erste Version direkt aus.',19,ink,1,-.25)
btn(1087,1595,247,63,'Studio öffnen',W,ink,'up',33,20)
foot(1752,false);save('02-Arcade',1840)

}
{
const bg='#101114',panel='#1c1e22',dim='#a5a7ae',line='#34363a'
rect(0,0,1440,1610,0,bg);rect(0,0,238,1610,0,'#16171a');rect(238,0,1,1610,0,line)
logo(24,22,187)
text(26,132,'MENÜ',13,dim,4,2)
;[['grid','Entdecken'],['heart','Favoriten'],['user','Freunde'],['star','Studio']].forEach(([n,t],i)=>{let y=179+i*58;if(!i)rect(16,y-24,205,49,10,'#302b42');ico(n,44,y,21,i?G:V);text(71,y+6,t,17,i?'#d5d4dc':V,2,-.25)})
rect(24,401,189,1,0,line);text(26,450,'SPIELE',13,dim,4,2)
;['rip','car'].forEach((a,i)=>{img(a,25,478+67*i,45,45,10,i?.87:.5);text(85,507+67*i,i?'Apex Rush':'Riptide',17,i?G:W);if(!i)rect(0,479,4,44,2,L)})
rect(25,650,187,1,0,line);ico('plus',44,695,22,dim);text(70,701,'Spiel erstellen',17,dim)
rect(279,24,393,47,10,panel);ico('search',303,48,20,dim);text(325,54,'Spiele und Karten suchen',16,dim,0);rect(629,35,27,25,5,'#2c2e33');text(638,53,'/',15,dim,4)
ico('game',1038,48,22,W);text(1063,54,'Code eingeben',16,W)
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
text(320,372,'Du gegen einen Freund.',28,W,2,-1)
text(320,408,'Wer zuerst drei Runden gewinnt, holt das Match.',18,'#d7e3e1',1,-.2)
btn(320,454,247,62,'Duell starten',B,L,'play',10,21)
rect(583,454,62,62,10,'#253637','#566465');ico('heart',614,485,24,W)
for(let j=0;j<2;j++){rect(320+123*j,569,114,4,2,j?'#565e60':L)}
text(320,558,'RIPTIDE',13,W,4,1);text(444,558,'APEX RUSH',13,dim,4,1)
circleBtn(1342,563,'mute','#11151e',W,46)
text(x,687,'Modus wählen',33,W,2,-1.3)
btn(1066,651,81,43,'Alle',B,L,'',9,16);btn(1155,651,119,43,'Duell',W,panel,'target',9,16);btn(1281,651,115,43,'Training',W,panel,'',9,16)
;[1,2,'solar'].forEach((a,i)=>{
let X=x+377*i,Y=722
clip(X,Y,360,219,13,()=>{if(i===2)img(a,X-54,Y-34,468,284);else img(a,X,Y,360,219) });grad(X,Y,360,219,'#0e0e16',[0,0,.25,.93],true,13)
if(!i){rect(X-5,Y-5,370,229,17,'none',L,2.5);circ(X+327,Y+34,16,L);path('M'+(X+320)+' '+(Y+34)+'l5 5 9 -10','none',B,3)}
btn(X+18,Y+18,i===2?78:84,30,i===2?'SOLO':'1 VS. 1',W,bg,'',6,13)
text(X+20,Y+193,['MOMIJI','FROSTWERK','CALA SOL'][i],35,W,6,-.6)
})
rect(x,976,1116,122,15,panel)
;[['KARTE','Momiji'],['ZUM SIEG','3 Runden'],['ZUGANG','Privat']].forEach(([a,b],i)=>{let X=309+i*241;text(X,1019,a,14,dim,4,1.6);text(X,1060,b,22,W,2,-.6);if(i<2)rect(X+207,1005,1,65,0,line);if(i===1)path('M670 1048l6 6 6 -6','none',W,2)})
btn(1075,1006,291,62,'Freund einladen',B,L,'plus',10,20)
text(x,1173,'Lieber ein Rennen?',33,W,2,-1.3)
clip(x,1207,1116,250,16,()=>{img('car',x,1207,1116,250,0,.5,.53);grad(x,1207,670,250,'#100927',[1,.9,.4,0],false)})
text(311,1292,'APEX RUSH',61,W,6,-2);text(315,1332,'18 Strecken   /   1 bis 6 Fahrer',18,W,1)
btn(314,1362,205,55,'Zum Start',B,V,'arrow',10,18)
rect(x,1506,1116,1,0,line);text(x,1559,'© Hoprift',16,dim);text(1396,1559,'Hilfe         Discord         Datenschutz         Impressum',16,dim,1,0,1)
save('03-Lobby',1610)
}
