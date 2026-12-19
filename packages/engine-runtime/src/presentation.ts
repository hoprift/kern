import type {Weather} from './controls.ts'

export const looks=['coast','dusk','alpine','storm','sunset','night'] as const
export interface Presentation {
  look:typeof looks[number]
  hour:number
  weather:Weather
  shoulder:boolean
}
export const palettes={
  coast:{sky:0x9fdfff,accent:'#54f2cd',wind:350},
  dusk:{sky:0x939ad0,accent:'#b8b2ff',wind:220},
  alpine:{sky:0xb8dcff,accent:'#74e5ff',wind:510},
  storm:{sky:0x93afc6,accent:'#a6e2ff',wind:650},
  sunset:{sky:0xffbd8a,accent:'#ffc276',wind:310},
  night:{sky:0x6485c6,accent:'#80eaff',wind:180}
} as const

export function presentationFor(idea:string,mode?:string,combat=false):Presentation {
  const t=idea.toLowerCase()
  const stealth=mode==='stealth'
  const rain=/regen|gewitter|rain|storm/.test(t)
  const weather:Weather=rain?'rain':/nebel|mist|fog/.test(t)?'mist':'clear'
  const look=/nacht|night/.test(t)?'night':rain?'storm':/abend|sunset|sonnenuntergang|dämmer/.test(t)?'sunset':
    /morgen|dawn|sunrise/.test(t)?'alpine':/mittag|sonnig|sunny/.test(t)?'coast':stealth?'dusk':
    /schnee|bergpass|frostpine|snow|alpin/.test(t)?'alpine':
    /wüste|wuste|copper bend|desert|oase/.test(t)?'sunset':'coast'
  const hour={night:22,storm:14,sunset:17.1,dusk:6.4,alpine:8.5,coast:13}[look]
  return {look,hour,weather,shoulder:!(/weite kamera|weitwinkel/.test(t))&&(combat||/schulter|shoulder/.test(t))}
}

export function validPresentation(v:unknown):v is Presentation {
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const p=v as Presentation
  return Object.keys(p).every(k=>['look','hour','weather','shoulder'].includes(k))&&looks.includes(p.look)&&
    Number.isFinite(p.hour)&&p.hour>=0&&p.hour<24&&['clear','rain','mist'].includes(p.weather)&&typeof p.shoulder==='boolean'
}
