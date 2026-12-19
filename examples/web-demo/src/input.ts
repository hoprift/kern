import { ACTION_HANDBRAKE } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { controls, type Settings } from '../../../packages/engine-runtime/src/controls.ts';

export interface InputSample {
  x: number;
  y: number;
  actions: number;
  inventory?: number;
  keys?: ReturnType<typeof controls>['keys'];
}

export class PlayerInput {
  private pressed = new Set<string>();
  private settings: Settings;
  private active = true;
  connected = false;
  constructor(canvas: HTMLCanvasElement, cfg: Settings) {
    this.settings = cfg;
    window.addEventListener('keydown', (e) => {
      if (
        !this.active ||
        isTyping(e) ||
        e.altKey ||
        e.metaKey ||
        (e.ctrlKey && !e.code.startsWith('Control') && !this.pressed.has('ControlLeft') && !this.pressed.has('ControlRight'))
      )
        return;
      if (
        /^Digit[1-6]$/.test(e.code) || Object.values(cfg.keys).includes(e.code) ||
        ['ShiftRight', 'ControlLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(e.code)
      ) {
        this.pressed.add(e.code);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.pressed.delete(e.code));
    canvas.addEventListener('pointerdown', (e) => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      const key = 'Mouse' + e.button;
      if (this.active && Object.values(cfg.keys).includes(key)) this.pressed.add(key);
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (Object.values(cfg.keys).includes('Mouse2')) e.preventDefault();
    });
    window.addEventListener('pointerup', (e) => this.pressed.delete('Mouse' + e.button));
    window.addEventListener('pointercancel', () => this.pressed.clear());
    window.addEventListener('blur', () => this.pressed.clear());
  }

  enable(active: boolean) {
    this.active = active;
    this.pressed.clear();
  }
  sample() {
    let pad: Gamepad | undefined;
    try {
      if (this.active && document.hasFocus())
        pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? undefined;
    } catch {
      /* Gamepad API may be disabled in embedded pages. */
    }
    this.connected = !!pad;
    const s = controls(this.pressed, this.settings, pad);
    let inventory=0
    for(let i=1;i<=6;i++)if(this.pressed.has('Digit'+i))inventory|=1<<(i-1)
    return { ...s, inventory, actions: s.keys.space ? ACTION_HANDBRAKE : 0 };
  }
}
export function isTyping(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || t.matches?.('input,select,textarea,dialog *'));
}
