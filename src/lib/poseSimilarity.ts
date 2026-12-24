import { NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface PoseMatchResult {
  overallPct: number; // 0..100
  armsPct: number; // 0..100
  legsPct: number; // 0..100
  torsoPct: number; // 0..100
  symmetryPct: number; // 0..100
  trackedJoints: number;
}

interface LimbSpec {
  a: number;
  b: number;
  group: 'arm' | 'leg' | 'torso';
  weight: number;
}

const LIMB_SPECS: LimbSpec[] = [
  // Upper arms & forearms (most important for mobile selfie framing)
  { a: 11, b: 13, group: 'arm', weight: 1.5 },
  { a: 13, b: 15, group: 'arm', weight: 1.6 },
  { a: 12, b: 14, group: 'arm', weight: 1.5 },
  { a: 14, b: 16, group: 'arm', weight: 1.6 },
  // Thighs & shins
  { a: 23, b: 25, group: 'leg', weight: 0.9 },
  { a: 25, b: 27, group: 'leg', weight: 0.9 },
  { a: 24, b: 26, group: 'leg', weight: 0.9 },
  { a: 26, b: 28, group: 'leg', weight: 0.9 },
  // Torso lean / shoulder line
  { a: 11, b: 12, group: 'torso', weight: 1.1 },
  { a: 23, b: 24, group: 'torso', weight: 0.7 },
];

// When comparing against a mirrored reference video (like standing facing a mirror/screen),
// swap left/right landmark indices and flip x coordinates.
const MIRROR_SWAP: Record<number, number> = {
  11: 12,
  12: 11,
  13: 14,
  14: 13,
  15: 16,
  16: 15,
  23: 24,
  24: 23,
  25: 26,
  26: 25,
  27: 28,
  28: 27,
};

function getPoint(lm: NormalizedLandmark[], idx: number, mirror: boolean): NormalizedLandmark | null {
  const mappedIdx = mirror ? (MIRROR_SWAP[idx] ?? idx) : idx;
  const pt = lm[mappedIdx];
  if (!pt || (pt.visibility ?? 1) < 0.3) return null;
  return mirror ? { ...pt, x: 1 - pt.x } : pt;
}

function vectorSimilarity(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number | null {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = dx - cx;
  const wy = dy - cy;
  const len1 = Math.hypot(vx, vy);
  const len2 = Math.hypot(wx, wy);
  if (len1 < 0.02 || len2 < 0.02) return null;
  const cos = (vx * wx + vy * wy) / (len1 * len2);
  // Map cosine [-1, 1] -> [0, 1] gently favoring directional alignment
  const clamped = Math.max(-1, Math.min(1, cos));
  return Math.pow((clamped + 1) / 2, 1.35);
}

/**
 * Compares two MediaPipe skeletons in a scale- and translation-invariant way
 * using normalized limb orientation vectors (cosine similarity).
 */
export interface PoseCompareOptions {
  upperBodyOnly?: boolean;
}

export function comparePoseLandmarks(
  refLm: NormalizedLandmark[],
  userLm: NormalizedLandmark[],
  mirrorUser = true,
  options?: PoseCompareOptions
): PoseMatchResult {
  const upperOnly = Boolean(options?.upperBodyOnly);
  let weightedSum = 0;
  let totalWeight = 0;

  let armSum = 0;
  let armW = 0;
  let legSum = 0;
  let legW = 0;
  let torsoSum = 0;
  let torsoW = 0;
  let trackedJoints = 0;

  let leftArmScore = -1;
  let rightArmScore = -1;

  for (const spec of LIMB_SPECS) {
    if (upperOnly && spec.group === 'leg') continue;
    const rA = getPoint(refLm, spec.a, false);
    const rB = getPoint(refLm, spec.b, false);
    const uA = getPoint(userLm, spec.a, mirrorUser);
    const uB = getPoint(userLm, spec.b, mirrorUser);

    if (!rA || !rB || !uA || !uB) continue;

    const sim = vectorSimilarity(rA.x, rA.y, rB.x, rB.y, uA.x, uA.y, uB.x, uB.y);
    if (sim === null) continue;

    const effectiveWeight = upperOnly && spec.group === 'arm' ? spec.weight * 1.25 : spec.weight;
    trackedJoints++;
    weightedSum += sim * effectiveWeight;
    totalWeight += effectiveWeight;

    if (spec.group === 'arm') {
      armSum += sim * spec.weight;
      armW += spec.weight;
      if (spec.a === 13 || spec.a === 11) {
        leftArmScore = leftArmScore < 0 ? sim : (leftArmScore + sim) / 2;
      } else {
        rightArmScore = rightArmScore < 0 ? sim : (rightArmScore + sim) / 2;
      }
    } else if (spec.group === 'leg') {
      legSum += sim * spec.weight;
      legW += spec.weight;
    } else {
      torsoSum += sim * spec.weight;
      torsoW += spec.weight;
    }
  }

  // Also compare overall vertical torso tilt (midHip -> midShoulder)
  const rLS = getPoint(refLm, 11, false);
  const rRS = getPoint(refLm, 12, false);
  const rLH = getPoint(refLm, 23, false);
  const rRH = getPoint(refLm, 24, false);
  const uLS = getPoint(userLm, 11, mirrorUser);
  const uRS = getPoint(userLm, 12, mirrorUser);
  const uLH = getPoint(userLm, 23, mirrorUser);
  const uRH = getPoint(userLm, 24, mirrorUser);
  if (rLS && rRS && rLH && rRH && uLS && uRS && uLH && uRH) {
    const tiltSim = vectorSimilarity(
      (rLH.x + rRH.x) / 2,
      (rLH.y + rRH.y) / 2,
      (rLS.x + rRS.x) / 2,
      (rLS.y + rRS.y) / 2,
      (uLH.x + uRH.x) / 2,
      (uLH.y + uRH.y) / 2,
      (uLS.x + uRS.x) / 2,
      (uLS.y + uRS.y) / 2
    );
    if (tiltSim !== null) {
      torsoSum += tiltSim * 1.4;
      torsoW += 1.4;
      weightedSum += tiltSim * 1.4;
      totalWeight += 1.4;
    }
  }

  const toPct = (sum: number, w: number) => (w > 0 ? Math.round(Math.max(0, Math.min(100, (sum / w) * 100))) : 0);

  const overallPct = toPct(weightedSum, totalWeight);
  const armsPct = toPct(armSum, armW);
  const legsPct = legW > 0 ? toPct(legSum, legW) : armsPct;
  const torsoPct = torsoW > 0 ? toPct(torsoSum, torsoW) : armsPct;

  let symmetryPct = armsPct;
  if (leftArmScore >= 0 && rightArmScore >= 0) {
    symmetryPct = Math.round(Math.max(0, Math.min(100, (1 - Math.abs(leftArmScore - rightArmScore)) * 100)));
  }

  return {
    overallPct,
    armsPct,
    legsPct,
    torsoPct,
    symmetryPct,
    trackedJoints,
  };
}

/**
 * Generates an accurate target MediaPipe-compatible landmark skeleton from our
 * shared dance pose keyframes so we can compute arm/leg/torso similarity scores
 * during YouTube + AI mode too!
 */
export function syntheticPoseToLandmarks(pose: {
  head: [number, number];
  lShoulder: [number, number];
  rShoulder: [number, number];
  lElbow: [number, number];
  rElbow: [number, number];
  lHand: [number, number];
  rHand: [number, number];
  lHip: [number, number];
  rHip: [number, number];
  lKnee: [number, number];
  rKnee: [number, number];
  lFoot: [number, number];
  rFoot: [number, number];
}): NormalizedLandmark[] {
  const arr: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0,
  }));
  const set = (idx: number, [x, y]: [number, number]) => {
    arr[idx] = { x, y, z: 0, visibility: 1 };
  };
  set(0, pose.head);
  set(11, pose.lShoulder);
  set(12, pose.rShoulder);
  set(13, pose.lElbow);
  set(14, pose.rElbow);
  set(15, pose.lHand);
  set(16, pose.rHand);
  set(23, pose.lHip);
  set(24, pose.rHip);
  set(25, pose.lKnee);
  set(26, pose.rKnee);
  set(27, pose.lFoot);
  set(28, pose.rFoot);
  return arr;
}
