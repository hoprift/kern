/** Device-independent axes and named actions. No browser globals needed. */
export const bindings = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  primary: 'Space',
  use: 'KeyE',
  attack: 'KeyF',
  roll:'KeyQ',swap:'KeyX',reload:'KeyT',heal:'KeyH',boost:'KeyB',
  run: 'ShiftLeft',
  crouch: 'KeyC',
};
export type Action = keyof typeof bindings;
export const actions = Object.keys(bindings) as Action[];
export const weather = ['clear', 'rain', 'mist'] as const;
export type Weather = (typeof weather)[number];
export const mix = ['natural', 'quiet', 'focus'] as const;
export type Mix = (typeof mix)[number];
import { isGraphicsLevel, type GraphicsLevel } from './graphics.ts';
export interface Settings {
  quality: GraphicsLevel;
  bloom: boolean;
  shadows: boolean;
  reflections: boolean;
  version: 1;
  keys: typeof bindings;
  sensitivity: number;
  chaseIntensity: number;
  deadzone: number;
  invertY: boolean;
  volume: number;
  roadVolume: number;
  motorVolume: number;
  mix: Mix;
  weather: Weather;
  daylight: number;
  particles: boolean;
  tracks: boolean;
  lod: number;
  cull: boolean;
  hud: boolean;
  stats: boolean;
}

export function validCode(code: string) {
  return (
    /^(Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ControlRight|Mouse[12])$/.test(code) &&
    !['KeyP', 'KeyN', 'KeyR', 'KeyV'].includes(code)
  );
}
export function rebind(keys: typeof bindings, action: Action, code: string) {
  if (!validCode(code)) return false;
  const previous = actions.find((a) => keys[a] === code);
  if (previous) keys[previous] = keys[action];
  keys[action] = code;
  return true;
}
export function settings(value: unknown = null): Settings {
  const x: Partial<Settings> =
    value && typeof value === 'object' && 'version' in value && value.version === 1 ? (value as Partial<Settings>) : {};
  const num = (v: unknown, base: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : base;
  const keys = { ...bindings };
  // Migrate saved v1 layouts without stealing an existing binding.
  if(x.keys && typeof x.keys==='object'){
    const migrated={...x.keys}
    for(const action of ['attack','roll','swap','reload','heal','boost'] as const){
      if(migrated[action]!==undefined)continue
      const code=[bindings[action],...Array.from('FGHJKTUYILZXBOQM',letter=>'Key'+letter)].find(key=>!Object.values(migrated).includes(key))
      if(code)migrated[action]=code
    }
    if(actions.every(k=>validCode(migrated[k]))&&new Set(actions.map(k=>migrated[k])).size===actions.length)
      for(const k of actions)keys[k]=migrated[k]
  }

  return {
    version: 1,
    quality: isGraphicsLevel(x.quality) ? x.quality : 'high',
    bloom: x.bloom === true,
    shadows: x.shadows !== false,
    reflections: x.reflections !== false,
    keys,
    sensitivity: num(x.sensitivity, 1, 0.2, 3),
    chaseIntensity: num(x.chaseIntensity, .75, 0, 1),
    deadzone: num(x.deadzone, 0.16, 0, 0.5),
    invertY: x.invertY === true,
    volume: num(x.volume, 0.55, 0, 1),
    roadVolume: num(x.roadVolume, .8, 0, 1),
    motorVolume: num(x.motorVolume, .8, 0, 1),
    mix: x.mix && mix.includes(x.mix) ? x.mix : 'natural',
    weather: x.weather && weather.includes(x.weather) ? x.weather : 'clear',
    daylight: num(x.daylight, 14, 0, 24),
    particles: x.particles !== false,
    tracks: x.tracks !== false,
    lod: num(x.lod, 100, 10, 400),
    cull: x.cull !== false,
    hud: x.hud !== false,
    stats: x.stats !== false,
  };
}

export interface Pad {
  axes: readonly number[];
  buttons: readonly { value: number }[];
}
export function axis(value: number, deadzone: number) {
  return Number.isFinite(value)
    ? Math.sign(value) * Math.max(0, Math.min(1, (Math.abs(value) - deadzone) / (1 - deadzone))) || 0
    : 0;
}
export function controls(pressed: ReadonlySet<string>, cfg: Settings, pad?: Pad | null) {
  const down = (key: Action, alt: string) => Number(pressed.has(cfg.keys[key]) || pressed.has(alt));
  const stick = (i: number) => axis(pad?.axes[i] ?? 0, cfg.deadzone);
  const button = (i: number) => axis(pad?.buttons[i]?.value ?? 0, 0.03);
  const clamp = (n: number) => Math.max(-1, Math.min(1, n));
  return {
    x: clamp(down('right', 'ArrowRight') - down('left', 'ArrowLeft') + stick(0)),
    y: clamp(down('forward', 'ArrowUp') - down('back', 'ArrowDown') - stick(1) + button(7) - button(6)),
    lookX: stick(2),
    lookY: -stick(3),
    keys: {
      space: !!(pressed.has(cfg.keys.primary) || button(0) > 0.5),
      shift: !!(down('run', 'ShiftRight') || button(4) > 0.5),
      use: !!(pressed.has(cfg.keys.use) || button(2) > 0.5),
      roll:pressed.has(cfg.keys.roll)||button(5)>.5,
      swap:pressed.has(cfg.keys.swap)||button(12)>.5,
      reload:pressed.has(cfg.keys.reload)||button(13)>.5,
      heal:pressed.has(cfg.keys.heal)||button(14)>.5,
      boost:pressed.has(cfg.keys.boost)||button(15)>.5,
      attack: !!(pressed.has(cfg.keys.attack) || button(3) > 0.5),
      crouch: !!(down('crouch', 'ControlLeft') || button(1) > 0.5),
    },
  };
}
