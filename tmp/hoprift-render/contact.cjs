const fs=require('fs'),{Resvg}=require('@resvg/resvg-js')
let s=''
for(const [i,name] of ['racing/public/apex-rush-hyper','racing/public/apex-rush-leipzig',...['momiji','frostwerk','og-riptide','live/02-avatar','live/124-Inspektion','live/16-Solar'].map(t=>'shooter/public/'+t)].entries())s+='<image x="'+i%2*320+'" y="'+Math.floor(i/2)*164+'" width="318" height="162" href="data:image/jpeg;base64,'+fs.readFileSync('../'+name+'.jpg').toString('base64')+'"/>'
fs.writeFileSync('tmp/hoprift-render/contact.png',new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="656">'+s+'</svg>',{font:{loadSystemFonts:false}}).render().asPng())
