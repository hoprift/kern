import type {GameDefinition} from './game-definition.ts'

export const examples:Record<string,GameDefinition>={
  sentinels:{
    version:1,title:'Wächterhalle',objective:'Besiege drei Wächter und erreiche das grüne Tor.',world:'arena',seconds:90,resource:'Zellen',
    player:{controller:'character',camera:'third-person',health:100},
    combat:{clear:true,weapon:{range:7,damage:20,cooldownMs:360},enemies:[
      {id:'scout',spawn:[-2,-6],patrol:[2,-6],speed:2.4,sight:10,health:60,range:2,damage:15,windupMs:650,cooldownMs:900,reward:50},
      {id:'hunter',spawn:[3,-12],patrol:[-3,-12],speed:2,sight:9,health:80,range:4,damage:20,windupMs:850,cooldownMs:1200,reward:75},
      {id:'warden',spawn:[0,-19],speed:1.6,sight:9,health:120,range:5,damage:30,windupMs:1000,cooldownMs:1400,reward:125},
    ]},
    objects:[
      {id:'west',kind:'wall',center:[-6,1,-11],half:[.3,1,16]},
      {id:'east',kind:'wall',center:[6,1,-11],half:[.3,1,16]},
      {id:'cover-a',kind:'wall',center:[-3,1,-9],half:[1.8,1,.65]},
      {id:'cover-b',kind:'wall',center:[3,1,-15],half:[1.8,1,.65]},
      {id:'med',kind:'pickup',center:[-2,1,-14],half:[1,1.5,1],trigger:{on:'enter',health:30}},
      {id:'exit',kind:'finish',center:[0,1,-24],half:[3,2,1],trigger:{on:'enter',end:'win',points:100}},
    ],
  },
  sprint:{
    version:1,title:'Neon-Sprint',objective:'Durchfahre die drei Tore der Reihe nach.',world:'arena',seconds:20,resource:'Marken',
    player:{controller:'vehicle',camera:'vehicle.chase',health:100},
    objects:[
      {id:'start',kind:'gate',center:[0,1,10],half:[4,2,.8],trigger:{on:'enter',points:100}},
      {id:'bruecke',kind:'gate',center:[0,1,28],half:[3,2,.8],trigger:{on:'enter',requires:['start'],points:100}},
      {id:'ziel',kind:'finish',center:[0,1,52],half:[3,2,1],trigger:{on:'enter',requires:['bruecke'],points:100,end:'win'}},
      {id:'links',kind:'wall',center:[-6,.5,26],half:[.25,.5,32]},
      {id:'rechts',kind:'wall',center:[6,.5,26],half:[.25,.5,32]},
    ],
  },
  vault:{
    version:1,title:'Kristallkammer',objective:'Sammle drei Kristalle. Öffne am Schalter mit E die Tür und erreiche das Ziel.',world:'arena',seconds:60,resource:'Kristalle',
    player:{controller:'character',camera:'third-person',health:100},
    objects:[
      {id:'rot',kind:'pickup',center:[0,.8,-3],half:[1,1,1],trigger:{on:'enter',grant:1,points:10}},
      {id:'blau',kind:'pickup',center:[0,.8,-7],half:[1,1,1],trigger:{on:'enter',grant:1,points:10}},
      {id:'gold',kind:'pickup',center:[0,.8,-11],half:[1,1,1],trigger:{on:'enter',grant:1,points:10}},
      {id:'konsole',kind:'switch',center:[0,1,-14],half:[2,2,1.8],trigger:{on:'use',cost:3,open:'tuer',points:50}},
      {id:'tuer',kind:'door',center:[0,1.6,-16],half:[2,1.6,.25]},
      {id:'west',kind:'wall',center:[-5,1.6,-16],half:[3,1.6,.25]},
      {id:'ost',kind:'wall',center:[5,1.6,-16],half:[3,1.6,.25]},
      {id:'ziel',kind:'finish',center:[0,1,-20],half:[2,2,1],trigger:{on:'enter',requires:['konsole'],minScore:80,end:'win'}},
    ],
  },
  parkour:{
    version:1,title:'Glutpfad',objective:'Überspringe die Glut oder weiche seitlich aus. Drei Treffer beenden den Lauf.',world:'arena',seconds:35,resource:'Sterne',
    player:{controller:'character',camera:'third-person',health:3},
    objects:[
      {id:'glut',kind:'hazard',center:[0,.05,-6],half:[1.6,.15,.45],trigger:{on:'enter',health:-1,once:false,respawn:true}},
      {id:'stern',kind:'pickup',center:[0,1,-10],half:[1,2,1],trigger:{on:'enter',grant:1,points:25}},
      {id:'lava',kind:'hazard',center:[0,.05,-14],half:[1.6,.15,.55],trigger:{on:'enter',health:-1,once:false,respawn:true}},
      {id:'ziel',kind:'finish',center:[0,1,-20],half:[4,2,1],trigger:{on:'enter',points:100,end:'win'}},
    ],
  },
}
