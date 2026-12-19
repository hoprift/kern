import type {GameDefinition} from './game-definition.ts'

export const examples:Record<string,GameDefinition>={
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
