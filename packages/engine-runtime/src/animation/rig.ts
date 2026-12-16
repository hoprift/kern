// Rig compatibility and the IK foundation.

export interface RigRequirement {
  id: string;
  version: number;
  bones: string[];
}

export interface RigCheck {
  ok: boolean;
  missing: string[];
  /** Bones in the model that the requirement does not use. */
  extra: string[];
  /** Model declares a different rig id/version (if it declares one). */
  mismatch: string | null;
}

/** Compares required bones with the model's bones (names as the loader reports them). */
export function checkRig(req: RigRequirement, bones: string[], declared?: { rig?: string; rigVersion?: number }): RigCheck {
  const have = new Set(bones);
  const need = new Set(req.bones);
  const missing = req.bones.filter((b) => !have.has(b));
  const extra = bones.filter((b) => !need.has(b));
  let mismatch: string | null = null;
  if (declared?.rig && (declared.rig !== req.id || declared.rigVersion !== req.version)) {
    mismatch = `${declared.rig}@${declared.rigVersion} != ${req.id}@${req.version}`;
  }
  return { ok: missing.length === 0 && !mismatch, missing, extra, mismatch };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));
const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 0];
};

export interface TwoBoneResult {
  /** New joint positions (root unchanged). */
  mid: V3;
  end: V3;
  /** False if the target was out of reach (end stops on the line to it). */
  reached: boolean;
}

/**
 * Analytic two-bone IK (leg/arm): root stays, mid bends towards `pole`,
 * end reaches `target` if possible. Lengths from the bone lengths `a`
 * (root→mid) and `b` (mid→end).
 */
export function solveTwoBone(root: V3, a: number, b: number, target: V3, pole: V3): TwoBoneResult {
  const toT = sub(target, root);
  const dRaw = len(toT);
  const d = Math.min(Math.max(dRaw, Math.abs(a - b) + 1e-6), a + b - 1e-6);
  const dir = dRaw > 1e-9 ? mul(toT, 1 / dRaw) : ([0, -1, 0] as V3);
  // Angle at the root from the law of cosines.
  const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  // Bend direction: pole projected onto the plane normal to dir.
  const p = sub(pole, root);
  let bend = norm(sub(p, mul(dir, dot(p, dir))));
  if (len(bend) < 0.5) bend = norm(Math.abs(dir[1]) < 0.9 ? [dir[2], 0, -dir[0]] : [1, 0, 0]);
  const mid = add(root, add(mul(dir, a * cosA), mul(bend, a * sinA)));
  const end = add(root, mul(dir, d));
  return { mid, end, reached: Math.abs(dRaw - d) < 1e-4 };
}
