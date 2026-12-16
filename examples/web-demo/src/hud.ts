/** Common HUD for scene, controller and navigation state. */
export class GameHud {
  private strip: HTMLElement;
  constructor(strip: HTMLElement) {
    this.strip = strip;
  }
  private last = '';
  private due = 0;
  update(now: number, label: string, gamepad: boolean, heading: number | undefined, mode: string) {
    if (now < this.due) return;
    this.due = now + 100;
    const direction =
      heading === undefined
        ? ''
        : ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][(Math.round((heading * 4) / Math.PI) + 8) % 8];
    const value = [label, mode, gamepad ? 'Gamepad' : 'Tastatur', direction].filter(Boolean).join('   ·   ');
    if (value !== this.last) {
      this.strip.textContent = value;
      this.last = value;
    }
  }
}
