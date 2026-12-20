const fs=require('fs'),{Resvg}=require('@resvg/resvg-js'),fonts=require('./fonts.json')
const dir='output/design/Hoprift-Varianten/'
fs.mkdirSync(dir,{recursive:true})
const group=(tr,s)=>`<g transform="${tr}">${s}</g>`
const path=(d,c)=>`<path fill="${c}" fill-rule="evenodd" d="${d}"/>`
const svg=(w,h,s)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`
function save(name,w,h,s,size){const xml=svg(w,h,s);fs.writeFileSync(dir+name+'.svg',xml);fs.writeFileSync(dir+name+'.png',new Resvg(xml,{font:{loadSystemFonts:false},fitTo:{mode:'width',value:size}}).render().asPng())}
const white='#ffffff',ink='#10142a'
let sheet=''
const options=[
['01-Dash','#593BFF',0,'HOPRIFT',5,0,45,74],
['02-Portal','#ff532d',2,'HOPRIFT',14,16,39,70],
['03-Pixel','#0A8875',1,'Hoprift',9,16,49,65],
['04-Turbo','#2359ff',1,'HOPRIFT',15,18,46,73]]
for(const [i,[name,accent,f,str,angle,track,height,y]] of options.entries()){
function symbol(c,base){
return [
path('M28 34L43 12Q46 8 51 8H64L46 34H53L65 18Q68 14 73 14H85L71 34Q82 35 85 48L95 79C98 91 86 98 77 89L63 75H37L23 89C14 98 2 91 5 79L15 48Q18 34 31 34Z',c)+path('M28 44H36V51H43V59H36V66H28V59H21V51H28Z',white)+'<circle cx="64" cy="60" r="5" fill="white"/><circle cx="75" cy="50" r="5" fill="white"/>',
path('M19 48L28 17Q31 5 43 11L92 41Q101 47 93 55L73 68L76 54L82 49L40 25L34 44Z',c)+path('M16 53L54 33L68 42L29 62L26 74L67 53L63 74L21 94Q6 100 9 83Z',base),
path('M10 40H26V25H34V9H50V25H42V40H51V32H59V17H75V33H67V40H83V48H91V64H98V90H80V82H72V74H28V82H20V90H2V64H10Z',c)+path('M23 47H31V55H39V63H31V71H23V63H15V55H23ZM61 60H70V69H61ZM73 48H82V57H73Z',white),
path('M5 10H24Q30 10 36 15L65 40L80 43L97 67L91 79L62 89L38 78L52 76L36 66L19 67L36 55L18 51L50 49Z M60 53L80 59L76 66L67 65Z',c)+path('M3 27H19L40 44H27ZM34 85L48 89L24 94Z',base)
][i]}
function logo(dark){
const b=dark?white:ink,c=dark?['#a696ff','#ff744e','#4de3ba','#709bff'][i]:accent
let x=0,s=''
for(const [j,l] of [...str].entries()){
const [d,w]=fonts[f][l]; s+=group('translate('+x+' 0)',path(d,(i===0&&j>=3||i===2&&j<3)?c:b))
x+=w-track+(l==='F'?(f===2?52:32):0)+(j===2?24:0)
}
const word=group('translate(109 '+y+') skewX(-'+angle+') scale('+(270/x)+' -'+height/(f===2?720:700)+')',s)
return symbol(c,b)+word
}
save(name+'-Icon',100,100,symbol(accent,ink),1200)
save(name+'-Icon-Dark',100,100,symbol(['#a696ff','#ff744e','#4de3ba','#709bff'][i],white),1200)
save(name+'-Logo',400,100,logo(false),3200)
save(name+'-Dark',400,100,logo(true),3200)
const x=28+(i%2)*610,top=26+Math.floor(i/2)*342
sheet+=group('translate('+x+' '+top+')',`<rect width="588" height="320" rx="18" fill="white"/><text x="24" y="33" font-family="Segoe UI" font-weight="700" font-size="16" fill="#546078">${name.replace('-','   /   ').toUpperCase()}</text>`+group('translate(37 55) scale(1.31)',logo(false))+'<rect x="14" y="202" width="560" height="104" rx="12" fill="#10142a"/>'+group('translate(32 211) scale(.86)',logo(true))+group('translate(466 219) scale(.70)',symbol(['#a696ff','#ff744e','#4de3ba','#709bff'][i],white)))
}
fs.writeFileSync(dir+'Vergleich.png',new Resvg(svg(1254,714,'<rect width="1254" height="714" fill="#e9edf4"/>'+sheet)).render().asPng())
