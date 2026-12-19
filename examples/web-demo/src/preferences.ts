import {
  actions,
  rebind,
  settings,
  type Action,
  type Mix,
  type Weather,
} from '../../../packages/engine-runtime/src/controls.ts';
import { SpatialAudio } from '../../../packages/engine-runtime/src/spatial-audio.ts';
import type { Atmosphere } from './ambience.ts';
import { byId, button, checkbox, el, row, section, selectInput, slider } from './ui.ts';
import type { PlayerInput } from './input.ts';
import type { Viewport } from '@kern/renderer-three';
import { isGraphicsLevel } from '../../../packages/engine-runtime/src/graphics.ts';

const storageKey = 'kern.playground.v1';
export function readSettings() {
  try {
    return settings(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
  } catch {
    return settings();
  }
}

const labels: Record<Action, string> = {
  forward: 'Vorwärts',
  back: 'Zurück',
  left: 'Links',
  right: 'Rechts',
  primary: 'Springen / Handbremse',
  run: 'Rennen',
  crouch: 'Ducken',
  use: 'Interagieren',
  attack: 'Angreifen',
  roll:'Ausweichrolle',swap:'Waffe wechseln',reload:'Nachladen',heal:'Heilen',boost:'Verstärkung',
};
function keyName(key: string) {
  return key
    .replace('Key', '')
    .replace('Digit', '')
    .replace('Space', 'Leertaste')
    .replace('ShiftLeft', 'Umschalt')
    .replace('Mouse1', 'Maus Mitte')
    .replace('Mouse2', 'Maus rechts');
}

export function preferences(
  view: Viewport,
  env: Atmosphere,
  input: PlayerInput,
  playing: () => boolean,
  play: (v: boolean) => void,
) {
  const cfg = env.cfg;
  const dialog = el('dialog', { className: 'preferences' });
  dialog.setAttribute('aria-labelledby', 'preferences-title');
  document.body.append(dialog);
  const note = el('div', { className: 'muted' });
  const audioState = el('span');
  let resume = false;
  const refresh = () => {
    view.setQuality(cfg.quality, cfg.shadows, cfg.bloom);
    view.sensitivity = cfg.sensitivity;
    view.rig.vehicleIntensity = cfg.chaseIntensity;
    view.invertY = cfg.invertY;
    env.sound?.configure(cfg);
    document.body.classList.toggle('no-hud', !cfg.hud);
    document.body.classList.toggle('no-stats', !cfg.stats);
    const k = cfg.keys;
    document.querySelector('.help')!.textContent =
      [k.forward, k.left, k.back, k.right].map(keyName).join(' ') +
      ' · ' +
      keyName(k.primary) +
      ' Aktion · ' +
      keyName(k.use) +
      ' Interagieren · P Pause · V Kamera · Esc Menü';
  };
  const save = () => {
    refresh();
    try {
      localStorage.setItem(storageKey, JSON.stringify(cfg));
      note.textContent = 'Auf diesem Gerät gespeichert';
    } catch {
      note.textContent = 'Speicherung gesperrt · Änderungen gelten für diese Sitzung';
    }
  };
  async function audio(on: boolean) {
    env.sound?.dispose();
    env.sound = undefined;
    audioState.textContent = 'aus';
    if (on) {
      let player: SpatialAudio | undefined;
      try {
        player = env.sound = new SpatialAudio();
        player.update(
          view.camera.position,
          view.camera.getWorldDirection(view.camera.position.clone()),
          view.camera.position,
          0,
          false,
        );
        player.configure(cfg);
        await player.resume();
        if (player === env.sound) audioState.textContent = 'aktiv';
      } catch {
        player?.dispose();
        if (env.sound === player) {
          env.sound = undefined;
          audioState.textContent = 'nicht verfügbar';
        }
      }
    }
  }
  function draw() {
    const keys = section('Tasten & Maus');
    for (const action of actions) {
      const bind = button(keyName(cfg.keys[action]), () => {
        bind.textContent = 'Taste drücken …';
        const stop = new AbortController();
        const finish = (code: string) => {
          stop.abort();
          if (code !== 'Escape' && rebind(cfg.keys, action, code)) save();
          else note.textContent = code === 'Escape' ? 'Abgebrochen' : 'Reserviert oder nicht unterstützt';
          draw();
        };
        const opts = { capture: true, signal: stop.signal };
        window.addEventListener(
          'keydown',
          (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            finish(e.code);
          },
          opts,
        );
        dialog.addEventListener(
          'pointerdown',
          (e) => {
            if (e.button !== 0) {
              e.preventDefault();
              finish('Mouse' + e.button);
            } else {
              stop.abort();
              bind.textContent = keyName(cfg.keys[action]);
            }
          },
          opts,
        );
        dialog.addEventListener('close', () => stop.abort(), { once: true, signal: stop.signal });
      });
      keys.append(row(labels[action], bind));
    }
    keys.append(
      el('p', {
        className: 'muted',
        textContent:
          'Buchstaben, Ziffern, Leertaste, Umschalt, mittlere oder rechte Maustaste. Doppelte Belegungen tauschen Plätze. P, N, R und V sind reserviert.',
      }),
    );
    const mix = section(
      'Ton',
      row(
        '3D-Ton',
        checkbox(!!env.sound, (on) => void audio(on)),
      ),
      row('Status', audioState),
      row(
        'Lautstärke',
        slider(cfg.volume, 0, 1, 0.05, (n) => {
          cfg.volume = n;
          save();
        }),
      ),
      row(
        'Motor',
        slider(cfg.motorVolume, 0, 1, 0.05, n => {
          cfg.motorVolume = n;
          save();
        }),
      ),
      row(
        'Reifen und Fahrwerk',
        slider(cfg.roadVolume, 0, 1, 0.05, n => {
          cfg.roadVolume = n;
          save();
        }),
      ),
      row(
        'Klangprofil',
        selectInput(
          [
            ['natural', 'Natürlich'],
            ['quiet', 'Leise'],
            ['focus', 'Fokus'],
          ],
          cfg.mix,
          (n) => {
            cfg.mix = n as Mix;
            save();
          },
        ),
      ),
      button('Testklang', () => {
        if (env.sound) env.sound.play('door', view.camera.position);
        else audioState.textContent = 'Erst 3D-Ton aktivieren';
      }),
    );
    const world = section(
      'Umgebung',
      row(
        'Wetter',
        selectInput(
          [
            ['clear', 'Klar'],
            ['rain', 'Regen'],
            ['mist', 'Nebel'],
          ],
          cfg.weather,
          (v) => {
            cfg.weather = v as Weather;
            save();
          },
        ),
      ),
      row(
        'Uhrzeit',
        slider(cfg.daylight, 0, 24, 0.5, (n) => {
          cfg.daylight = n;
          save();
        }),
      ),
      row(
        'Partikel',
        checkbox(cfg.particles, (v) => {
          cfg.particles = v;
          save();
        }),
      ),
    );
    world.append(row('Reifenspuren', checkbox(cfg.tracks, on => { cfg.tracks = on; save(); })));
    const quality = selectInput([['low','Niedrig'],['medium','Mittel'],['high','Hoch'],['ultra','Ultra']], cfg.quality, level => {
      if (isGraphicsLevel(level)) {
        cfg.quality = level;
        save();
      }
    });
    quality.id = 'graphics-quality';
    const shadows = checkbox(cfg.shadows, on => { cfg.shadows = on; save(); });
    const bloom = checkbox(cfg.bloom, on => { cfg.bloom = on; save(); });
    shadows.id = 'graphics-shadows';
    bloom.id = 'graphics-bloom';
    const reflections = checkbox(cfg.reflections, on => { cfg.reflections = on; save(); });
    reflections.id = 'graphics-reflections';
    const syncEffects = () => {
      shadows.disabled = !view.profile.shadow;
      reflections.disabled = !view.profile.reflection;
      bloom.disabled = !view.profile.bloom || !view.supportsBloom;
    };
    quality.addEventListener('change', syncEffects);
    syncEffects();
    const display = section(
      'Anzeige',
      row('Grafikprofil', quality),
      row('Schatten ab Mittel', shadows),
      row('Umgebungsreflexionen ab Mittel', reflections),
      row(view.supportsBloom ? 'Bloom ab Hoch' : 'Bloom nicht verfügbar', bloom),
      row(
        'Spielanzeigen',
        checkbox(cfg.hud, (v) => {
          cfg.hud = v;
          save();
        }),
      ),
      row(
        'Leistungsdaten',
        checkbox(cfg.stats, (v) => {
          cfg.stats = v;
          save();
        }),
      ),
      row(
        'LOD-Distanz (m)',
        slider(cfg.lod, 10, 400, 5, (n) => {
          cfg.lod = n;
          save();
        }),
      ),
      row(
        'Frustum Culling',
        checkbox(cfg.cull, (v) => {
          cfg.cull = v;
          save();
        }),
      ),
      el('p', {
        className: 'muted',
        textContent: 'Das Profil steuert Auflösung, Schatten und die LOD-Distanz im Stresstest. Forma verwaltet die Geländedetails selbst.',
      }),
    );
    const control = section(
      'Kamera & Controller',
      row('Verfolger-Effekte (%)', slider(Math.round(cfg.chaseIntensity*100), 0, 100, 5, n => {
        cfg.chaseIntensity = n/100;
        save();
      }), 'Tempo, Kurvenblick, Drift und Federung. Bei 0 bleiben diese Effekte aus.'),
      row(
        'Empfindlichkeit',
        slider(cfg.sensitivity, 0.2, 3, 0.1, (n) => {
          cfg.sensitivity = n;
          save();
        }),
      ),
      row(
        'Y umkehren',
        checkbox(cfg.invertY, (v) => {
          cfg.invertY = v;
          save();
        }),
      ),
      row(
        'Totzone',
        slider(cfg.deadzone, 0, 0.5, 0.01, (n) => {
          cfg.deadzone = n;
          save();
        }),
      ),
      el('p', {
        className: 'muted',
        textContent: 'Sticks bewegen und umsehen · RT/LT Gas und Bremse · A Aktion · X Interaktion · LB Rennen · B Ducken',
      }),
    );
    dialog.replaceChildren(
      el(
        'header',
        {},
        el('h2', { id: 'preferences-title', textContent: 'Einstellungen' }),
        button('Schließen', () => dialog.close()),
      ),
      el('div', { className: 'prefs-grid' }, el('div', {}, keys, control), el('div', {}, world, mix, display)),
      el(
        'footer',
        {},
        note,
        button('Standardwerte', () => {
          Object.assign(cfg, settings());
          void audio(false);
          save();
          draw();
        }),
      ),
    );
  }
  dialog.addEventListener('contextmenu', (e) => e.preventDefault());
  dialog.addEventListener('close', () => {
    input.enable(true);
    play(resume);
  });
  function open() {
    resume = playing();
    play(false);
    input.enable(false);
    note.textContent = 'Ton wird pro Sitzung aktiviert';
    audioState.textContent = env.sound ? 'aktiv' : 'aus';
    draw();
    dialog.showModal();
  }
  byId('preferences').addEventListener('click', open);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !document.querySelector('dialog[open]') && !e.repeat) {
      e.preventDefault();
      open();
    }
  });
  refresh();
}
