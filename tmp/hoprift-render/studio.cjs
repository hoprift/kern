const fs=require('fs'),{Resvg}=require('@resvg/resvg-js'),F=require('./webfonts.json')
const out='output/design/Hoprift-Studio/',temp='tmp/hoprift-render/',art='C:/Users/Marius/.codex/generated_images/01a28133-6a46-7fe2-b9eb-c9a21c79e80e/'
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
function img(n,x,y,w,h,r=0,fx=.5,fy=.5){let q=typeof n==='number',a=q?'grid':n;used.add(a);let ratio=q?1.5:a==='car'?2.5:a==='rip'?1:a==='race'?1.778:1.9;let iw=Math.max(w,h*ratio)*1.01,ih=iw/ratio;clip(x,y,w,h,r,()=>s+='<use xlink:href="#'+a+'" transform="translate('+(x+(w-iw)*fx-(q?n%2*iw:0))+' '+(y+(h-ih)*fy-(q?Math.floor(n/2)*ih:0))+') scale('+(iw*(q?2:1))+' '+(ih*(q?2:1))+')"/>')}
function grad(x,y,w,h,col,op,vertical=true,r=0){let a='grad'+id++;s+='<linearGradient id="'+a+'" x2="'+(vertical?0:1)+'" y2="'+(vertical?1:0)+'">'+op.map((v,i)=>'<stop offset="'+i/(op.length-1)+'" stop-color="'+col+'" stop-opacity="'+v+'"/>').join('')+'</linearGradient>';rect(x,y,w,h,r,'url(#'+a+')')}
const glyphs={play:'M6 3L21 12L6 21Z',arrow:'M3 12H21M13 4L21 12L13 20',up:'M5 19L19 5M6 5H19V18',right:'M9 5L16 12L9 19',left:'M15 5L8 12L15 19',plus:'M4 12H20M12 4V20',search:'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',heart:'M12 21L3 12C-3 4 7 0 12 6C17 0 27 4 21 12Z',star:'M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1Z',user:'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7M4 21V19Q4 14 12 14T20 19V21',grid:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',target:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 0V6M12 18V24M0 12H6M18 12H24',game:'M8 5H16Q20 5 21 10L23 18Q22 22 17 17H7Q2 22 1 18L3 10Q4 5 8 5M6 11H10M8 9V13M15 12H15.2M18 10H18.2',mute:'M3 9H7L13 4V20L7 15H3ZM17 9L23 15M17 15L23 9',flag:'M4 22V3Q9 0 13 3T21 3V14Q17 17 13 14T4 14',back:'M21 12H3M11 4L3 12L11 20'}
function ico(n,x,y,z,c){group('translate('+(x-z/2)+' '+(y-z/2)+') scale('+z/24+')',()=>path(glyphs[n],['play','star'].includes(n)?c:'none',c,2))}
function btn(x,y,w,h,label,fg,bg,n='',r=12,sz=17,b='none'){rect(x,y,w,h,r,bg,b);let len=text(x+w/2+(n?14:0),y+h/2+sz*.34,label,sz,fg,2,-.25,.5);if(n)ico(n,x+w/2-len/2-11,y+h/2,sz+1,fg)}
function circleBtn(x,y,n,bg,fg,z=44,b='none'){circ(x,y,z/2,bg,b);ico(n,x,y,z*.45,fg)}
function save(n,h){let defs=[...used].map(a=>'<image id="'+a+'" width="1" height="1" preserveAspectRatio="none" xlink:href="data:image/'+(sources[a].endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync(sources[a]).toString('base64')+'"/>').join('');let xml='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1600" height="'+h+'"><defs>'+defs+'</defs>'+s+'</svg>';for(let width of [1000,2400])fs.writeFileSync((width===1000?temp:out)+n+'.png',new Resvg(xml,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:width}}).render().asPng());s='';used.clear()}
function foot(y,d=true){let fg=d?G:'#535064';rect(68,y,1304,1,0,fg,'none',1,.26);logo(68,y+31,158,d);text(264,y+57,'© Hoprift',15,fg);text(1372,y+57,'Discord          Hilfe          Datenschutz          Impressum',16,fg,1,0,1)}

const bg='#101114',panel='#191a1f',line='#303139',sub='#a5a6b3',tile='#24252d',soft='#ebeaf5',purple='#2e2942',mint='#71edbd'
Object.assign(glyphs,{chat:'M4 3H20Q22 3 22 5V15Q22 17 20 17H10L3 22V5Q3 3 4 3Z',clock:'M3 11A9 9 0 1 1 5 18M3 5V11H9M12 7V13L16 15',folder:'M2 5H9L12 8H22V20H2Z',down:'M6 9L12 15L18 9',send:'M12 21V3M4 11L12 3L20 11',check:'M3 12L9 18L21 5',share:'M4 11V21H20V11M12 15V2M6 8L12 2L18 8',screen:'M2 4H22V17H2ZM12 17V21M7 21H17',phone:'M6 2H18V22H6ZM11 19H13',full:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',tune:'M3 6H8M13 6H21M3 17H12M17 17H21M8 4H13V8H8ZM12 15H17V19H12Z',coin:'M12 2L22 8L12 14L2 8ZM2 12L12 18L22 12M2 16L12 22L22 16',undo:'M20 18Q20 9 11 9H3M9 3L3 9L9 15',copy:'M8 8H21V21H8ZM4 16H2V2H16V4',pause:'M8 5V19M16 5V19',link:'M9 15L15 9M6 13L4 15Q-1 24 9 20L12 17M12 7L15 4Q25 0 20 10L18 12',cube:'M12 2L22 7V17L12 22L2 17V7ZM2 7L12 12L22 7M12 12V22',pic:'M2 3H22V21H2ZM2 17L9 10L14 15L17 12L22 17M16 7H17',key:'M2 5H22V19H2ZM6 9H7M11 9H12M16 9H17M7 15H17'})
function hline(x,y,w){rect(x,y,w,1,0,line)}
function vl(x,y,h){rect(x,y,1,h,0,line)}
function tag(x,y,w,label,color=V,fill=purple){rect(x,y,w,26,6,fill);text(x+w/2,y+18,label,13,color,2,0,.5)}
function dot(x,y){for(let i=-1;i<=1;i++)circ(x+i*7,y,1.8,G)}
function credits(x,start=false){ico('coin',x,40,19,V);text(x+18,46,start?'882 Credits':'840 Credits',16,soft,2)}
function avatar(x,y){circ(x,y,20,V);text(x,y+6,'M',18,B,3,0,.5)}
function frame(start=false){
rect(0,0,1600,1000,0,bg);rect(0,0,1600,80,0,panel);hline(0,79,1600)
logo(24,18,177);vl(217,23,34);text(239,47,'Studio',22,W,2,-.7)
if(!start){ico('right',336,40,18,sub);text(361,47,'Coast Rush',21,W,2,-.5);ico('down',493,41,17,sub);tag(520,27,83,'Entwurf',G,tile)
ico('check',647,41,16,mint);text(663,46,'Gespeichert',15,sub,1)
credits(1008);vl(1139,22,36);btn(1160,19,131,42,'Teilen',W,tile,'link',10,16,line);btn(1305,19,205,42,'Veröffentlichen',B,V,'share',10,16);avatar(1552,40)}
else {credits(1240,true);vl(1360,22,36);ico('game',1395,40,20,G);text(1416,46,'Zur Lobby',16,W);avatar(1552,40)}
}
function ai(y){rect(25,y-16,32,32,10,purple);logo(28,y-13,26,true,true);text(68,y+6,'Hoprift',17,W,2,-.4)}
function yes(x,y,a){circ(x,y,9,'#173932');ico('check',x,y,12,mint);text(x+20,y+6,a,16,soft,1)}
function input(x,y,w,h,large=false){
rect(x,y,w,h,16,'#222229','#635a90',1.5)
if(!large)text(x+19,y+34,'Was möchtest du ändern?',17,sub,0)
ico('plus',x+29,y+h-31,22,soft);vl(x+54,y+h-43,24);ico('star',x+80,y+h-31,16,V);text(x+96,y+h-25,'Auto',16,soft,1);ico('down',x+147,y+h-31,14,sub)
if(!large){rect(x+w-55,y+h-51,40,40,11,V);ico('send',x+w-35,y+h-31,20,B)}
else btn(x+w-193,y+h-60,177,46,'Spiel erstellen',B,V,'star',11,16)
}
sources.race=art+'exec-4632723f-b9b1-4421-8f9c-ee8cd83bf3b5.png'

{
frame(true)
rect(0,80,254,920,0,panel);vl(254,80,920)
btn(20,108,214,51,'Neues Spiel',B,V,'plus',12,17)
;[['grid','Übersicht'],['folder','Meine Projekte'],['game','Vorlagen'],['heart','Favoriten']].forEach(([a,b],i)=>{let y=223+i*56;if(!i)rect(17,y-24,220,48,9,purple);ico(a,44,y,20,i?G:V);text(70,y+6,b,17,i?soft:V,2)})
hline(22,445,207);text(26,486,'ZULETZT GEÖFFNET',13,sub,2,1.3)
;[1,2].forEach((a,i)=>{img(a,25,515+i*62,42,42,9);text(81,542+i*62,i?'Polar Run':'Torii Rush',16,soft)})
ico('tune',40,898,20,G);text(66,904,'Einstellungen',16,G);ico('chat',40,947,19,G);text(66,953,'Hilfe & Feedback',16,G)
s+='<radialGradient id="halo"><stop stop-color="#382759"/><stop offset="1" stop-color="#101114"/></radialGradient>'
rect(259,82,1335,517,0,'url(#halo)')
logo(889,119,76,true,true);ico('star',982,137,19,V);ico('star',870,167,11,V)
text(927,255,'Was möchtest du bauen?',53,W,3,-2.5,.5)
text(927,298,'Beschreibe dein Spiel oder starte mit einer Vorlage.',21,'#c2bfd5',1,-.4,.5)
input(456,339,941,195,true)
text(485,386,'Bau ein Arcade-Rennen an der Küste. Drei Runden, ein lila Sportwagen',21,W,1,-.35)
text(485,420,'und eine Kamera hinter dem Auto.',21,W,1,-.35)
text(1179,508,'Max. 30 Credits',15,sub,1,0,1)
;[['pic','Bild anfügen',595,162],['cube','3D-Spiel',772,137],['screen','Desktop',924,137],['user','Einzelspieler',1076,168]].forEach(([a,b,x,w])=>btn(x,558,w,41,b,soft,panel,a,22,15,line))
text(315,704,'Mit einer Vorlage starten',32,W,2,-1)
text(1508,700,'Alle Vorlagen',17,V,2,0,1);ico('arrow',1530,694,18,V)
;[0,'rip',3,2].forEach((a,i)=>{let x=315+i*313;img(a,x,743,294,166,14,.5,.18);text(x,945,['Arcade-Rennen','Arena-Shooter','Offene Welt','Winterparcours'][i],20,soft,2,-.4);ico('up',x+275,937,18,V)})
save('01-Start',1000)
}
