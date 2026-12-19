import type { Mix, Weather } from './controls.ts';

export const SOUNDS = {
  shot:{hz:280,decay:.15,gain:.14},
  strike:{hz:114,decay:.18,gain:.15},
  reload:{hz:720,decay:.07,gain:.07},
  alarm:{hz:840,decay:.35,gain:.1},
  roll:{hz:160,decay:.23,gain:.08},
  countdown: { hz: 620, decay: 0.12, gain: 0.12 },
  start: { hz: 980, decay: 0.28, gain: 0.16 },
  gate: { hz: 1250, decay: 0.2, gain: 0.13 },
  victory: { hz: 1700, decay: 0.52, gain: 0.17 },
  step: { hz: 145, decay: 0.09, gain: 0.09 },
  door: { hz: 85, decay: 0.18, gain: 0.15 },
  impact: { hz: 52, decay: 0.24, gain: 0.18 },
  land: { hz: 102, decay: 0.14, gain: 0.12 },
  splash: { hz: 360, decay: 0.11, gain: 0.06 },
  skid: { hz: 480, decay: 0.19, gain: 0.04 },
};
export type Sound = keyof typeof SOUNDS;
export const MIXES = {
  natural: { motor: 1, events: 1 },
  quiet: { motor: 0.35, events: 0.5 },
  focus: { motor: 0.22, events: 1.15 },
} satisfies Record<Mix, { motor: number; events: number }>;

export const EFFECTS = {
  dust: { color: 0xe9c999, size: 0.19, life: 0.65, rise: 0.9 },
  smoke: { color: 0xbac0c9, size: 0.32, life: 1.1, rise: 1.4 },
  sparks: { color: 0xffae38, size: 0.075, life: 0.32, rise: 3 },
  rain: { color: 0xb5dcff, size: 0.048, life: 1.1, rise: -12 },
  splash: { color: 0x9acdff, size: 0.075, life: 0.25, rise: 1.1 },
};
export const WEATHER = {
  clear: { sky: 0xbde2f7, distance: 200, sun: 1, rain: 0 },
  rain: { sky: 0x8194ad, distance: 105, sun: 0.45, rain: 440 },
  mist: { sky: 0xc2cbd1, distance: 52, sun: 0.36, rain: 0 },
} satisfies Record<Weather, { sky: number; distance: number; sun: number; rain: number }>;

export function lighting(hour: number, weather: Weather) {
  const phase = ((hour - 6) * Math.PI) / 12;
  const day = Math.max(0, Math.sin(phase));
  const preset = WEATHER[weather];
  const cloud = 1 - preset.sun;
  const night = day < .01;
  return {
    ...preset,
    sunColor: weather !== 'clear' ? 0xe2edff : 0xfff0d9,
    ambient: night ? 0x8198ca : preset.sky,
    ground: night ? 0x242439 : weather === 'clear' ? 0x79614b : 0x565c69,
    exposure: 1 + .18 * (1 - day) + .09 * cloud,
    fogStart: weather === 'mist' ? .06 : weather === 'rain' ? .14 : .27,
    day,
    elevation: 0.25 + day,
    east: Math.cos(phase),
    intensity: 0.16 + day * 2.35 * preset.sun,
    fill: 0.35 + (.65 + cloud * .34) * day,
  };
}
