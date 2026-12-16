/** Tiny DOM helpers for the dev UI (no framework on purpose). */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } & object = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing in index.html`);
  return node as T;
}

/** Labeled row: `label | control`. */
export function row(label: string, control: HTMLElement, hint?: string): HTMLElement {
  const r = el('label', { className: 'row', title: hint ?? '' }, el('span', {}, label), control);
  return r;
}

export function section(title: string, ...children: HTMLElement[]): HTMLElement {
  return el('section', { className: 'section' }, el('h2', {}, title), ...children);
}

export function selectInput(options: [value: string, label: string][], value: string, onChange: (v: string) => void): HTMLSelectElement {
  const s = el('select');
  for (const [v, l] of options) s.append(el('option', { value: v, textContent: l }));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

export function numberInput(value: number, onChange: (v: number) => void, opts: { min?: number; max?: number; step?: number } = {}): HTMLInputElement {
  const i = el('input', { type: 'number', value: String(value) });
  if (opts.min !== undefined) i.min = String(opts.min);
  if (opts.max !== undefined) i.max = String(opts.max);
  i.step = String(opts.step ?? 1);
  i.addEventListener('change', () => {
    const v = Number(i.value);
    if (Number.isFinite(v)) onChange(v);
  });
  return i;
}

/** Slider with live numeric readout. */
export function slider(value: number, min: number, max: number, step: number, onInput: (v: number) => void): HTMLElement {
  const out = el('output', { textContent: fmt(value) });
  const s = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  s.addEventListener('input', () => {
    const v = Number(s.value);
    out.textContent = fmt(v);
    onInput(v);
  });
  return el('div', { className: 'slider' }, s, out);
}

export function checkbox(checked: boolean, onChange: (v: boolean) => void): HTMLInputElement {
  const c = el('input', { type: 'checkbox', checked });
  c.addEventListener('change', () => onChange(c.checked));
  return c;
}

export function button(label: string, onClick: () => void, title = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: label, title });
  b.addEventListener('click', () => {
    onClick();
    b.blur(); // keep keyboard shortcuts working
  });
  return b;
}

export function fmt(v: number, digits = 2): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(digits);
}
