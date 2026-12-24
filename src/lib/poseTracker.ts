import { FilesetResolver, PoseLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { MoveId } from '../types/game';

export const SKELETON_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

const KEY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const MEDIAPIPE_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

async function initLandmarkerWithBase(wasmBase: string): Promise<PoseLandmarker> {
  const wasmFileset = await FilesetResolver.forVisionTasks(wasmBase);
  try {
    return await PoseLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath: MEDIAPIPE_MODEL_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
  } catch {
    return await PoseLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath: MEDIAPIPE_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
  }
}

export async function createPoseLandmarker(): Promise<PoseLandmarker> {
  const isStaticHost =
    typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

  if (isStaticHost) {
    return initLandmarkerWithBase(MEDIAPIPE_WASM_CDN);
  }

  try {
    return await initLandmarkerWithBase('/mediapipe-wasm');
  } catch {
    return initLandmarkerWithBase(MEDIAPIPE_WASM_CDN);
  }
}

export interface HandTrailPoint {
  x: number;
  y: number;
  alpha: number;
}

export function drawKinectSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  accentColor: string,
  leftTrail: HandTrailPoint[],
  rightTrail: HandTrailPoint[],
  mirrored = true
): void {
  const toX = (x: number) => (mirrored ? (1 - x) * width : x * width);
  const toY = (y: number) => y * height;

  const drawTrail = (trail: HandTrailPoint[]) => {
    if (trail.length < 2) return;
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      ctx.beginPath();
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = Math.max(0, curr.alpha * 0.65);
      ctx.lineWidth = Math.max(2, (i / trail.length) * 8);
      ctx.lineCap = 'round';
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  drawTrail(leftTrail);
  drawTrail(rightTrail);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3.8;

  for (const [startIdx, endIdx] of SKELETON_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < 0.3 || (b.visibility ?? 1) < 0.3) continue;
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.y));
    ctx.lineTo(toX(b.x), toY(b.y));
    ctx.stroke();
  }

  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.85;
  for (const [startIdx, endIdx] of SKELETON_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < 0.3 || (b.visibility ?? 1) < 0.3) continue;
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.y));
    ctx.lineTo(toX(b.x), toY(b.y));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const nose = landmarks[0];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  if (nose && leftShoulder && rightShoulder && (nose.visibility ?? 1) > 0.35) {
    const shoulderDist = Math.hypot(
      toX(leftShoulder.x) - toX(rightShoulder.x),
      toY(leftShoulder.y) - toY(rightShoulder.y)
    );
    const radius = Math.max(12, Math.min(36, shoulderDist * 0.32));
    ctx.beginPath();
    ctx.arc(toX(nose.x), toY(nose.y), radius, 0, Math.PI * 2);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  for (const idx of KEY_JOINTS) {
    if (idx === 0) continue;
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.32) continue;
    const isHand = idx === 15 || idx === 16;
    ctx.beginPath();
    ctx.arc(toX(lm.x), toY(lm.y), isHand ? 6 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isHand ? '#FFFFFF' : accentColor;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isHand ? accentColor : '#FFFFFF';
    ctx.stroke();
  }

  ctx.restore();
}

export type FramingStatus = 'missing' | 'too_close' | 'move_center' | 'perfect';

export function getFramingStatus(
  landmarks: NormalizedLandmark[] | null,
  upperBodyOnly = false
): FramingStatus {
  if (!landmarks) return 'missing';
  const nose = landmarks[0];
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  if (!ls || !rs) return 'missing';
  const shouldersOk = (ls.visibility ?? 1) > 0.4 && (rs.visibility ?? 1) > 0.4;
  if (!shouldersOk) return 'missing';
  const shoulderW = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const centerX = (ls.x + rs.x) / 2;
  if (upperBodyOnly) {
    if (shoulderW > 0.72) return 'too_close';
    if (centerX < 0.18 || centerX > 0.82) return 'move_center';
    return 'perfect';
  }
  if (shoulderW > 0.48 || (nose && nose.y < 0.06)) return 'too_close';
  if (centerX < 0.24 || centerX > 0.76) return 'move_center';
  const hipsOk = Boolean(lh && rh && (lh.visibility ?? 1) > 0.28 && (rh.visibility ?? 1) > 0.28);
  return hipsOk || (ls.y > 0.14 && ls.y < 0.74) ? 'perfect' : 'too_close';
}

export function isBodyFramed(landmarks: NormalizedLandmark[]): boolean {
  return getFramingStatus(landmarks) === 'perfect';
}

export function isPersonVisibleOnCamera(
  landmarks: NormalizedLandmark[] | null,
  upperBodyOnly = false
): boolean {
  if (!landmarks) return false;
  const ls = landmarks[11];
  const rs = landmarks[12];
  if (!ls || !rs) return false;
  const shouldersVisible = (ls.visibility ?? 1) >= 0.45 && (rs.visibility ?? 1) >= 0.45;
  if (!shouldersVisible) return false;
  const shoulderW = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (shoulderW < 0.075) return false;
  if (upperBodyOnly) return true;
  // Require nose OR at least one hip visible so a stray object doesn't trigger scoring
  const nose = landmarks[0];
  const lh = landmarks[23];
  const rh = landmarks[24];
  const noseOk = Boolean(nose && (nose.visibility ?? 1) >= 0.35);
  const hipOk = Boolean((lh && (lh.visibility ?? 1) >= 0.3) || (rh && (rh.visibility ?? 1) >= 0.3));
  return noseOk || hipOk;
}

export function evaluatePoseMove(
  move: MoveId,
  landmarks: NormalizedLandmark[],
  motionEnergy: number
): number {
  if (!isPersonVisibleOnCamera(landmarks, true)) return 0;
  // Strictly gate points on active body movement — frozen statue, idle jitter, or still photo earns 0!
  const moveGate = clamp01((motionEnergy - 0.06) / 0.18);
  if (moveGate <= 0.05) return 0;

  const nose = landmarks[0];
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lw = landmarks[15];
  const rw = landmarks[16];
  const lh = landmarks[23];
  const rh = landmarks[24];
  const lk = landmarks[25];
  const rk = landmarks[26];

  if (!ls || !rs || !lw || !rw) return 0;

  const shoulderY = (ls.y + rs.y) / 2;
  const shoulderW = Math.max(0.08, Math.hypot(ls.x - rs.x, ls.y - rs.y));
  const hipY = lh && rh ? (lh.y + rh.y) / 2 : shoulderY + shoulderW * 1.4;
  const torsoH = Math.max(0.12, hipY - shoulderY);

  const leftArmUp = (shoulderY - lw.y) / torsoH;
  const rightArmUp = (shoulderY - rw.y) / torsoH;
  const wristDist = Math.hypot(lw.x - rw.x, lw.y - rw.y) / shoulderW;
  const leftSpread = Math.abs(lw.x - ls.x) / shoulderW;
  const rightSpread = Math.abs(rw.x - rs.x) / shoulderW;
  const energyBonus = Math.min(0.24, Math.max(0, motionEnergy - 0.06) * 1.4);

  let raw = 0;
  switch (move) {
    case 'nossa_hands':
    case 'ymca_m': {
      const headY = nose?.y ?? shoulderY - torsoH * 0.42;
      const nearHead =
        (1 - Math.min(1, Math.abs(lw.y - headY) / (torsoH * 0.7))) * 0.45 +
        (1 - Math.min(1, Math.abs(rw.y - headY) / (torsoH * 0.7))) * 0.45;
      raw = clamp01(nearHead + energyBonus);
      break;
    }
    case 'hands_up_jump':
    case 'ymca_y':
    case 'clap_high':
    case 'ymca_a':
    case 'heart_bloom':
    case 'victory_v': {
      const bothHigh = Math.min(leftArmUp, rightArmUp);
      raw = clamp01(Math.max(0, bothHigh) * 1.05 + energyBonus);
      break;
    }
    case 'step_touch_clap':
    case 'cross_chest_drop':
    case 'gangnam_ride': {
      const close = Math.max(0, 1 - Math.max(0, wristDist - 0.25) / 1.3);
      raw = clamp01(close * 0.7 + energyBonus);
      break;
    }
    case 'side_step_left':
    case 'ymca_c':
    case 'moonwalk_slide': {
      const reach = Math.max(leftArmUp, rightArmUp);
      raw = clamp01(Math.max(0, leftSpread - 0.15) * 0.42 + Math.max(0, reach) * 0.45 + energyBonus);
      break;
    }
    case 'side_step_right':
    case 'assim_heart': {
      const reach = Math.max(leftArmUp, rightArmUp);
      raw = clamp01(Math.max(0, rightSpread - 0.15) * 0.42 + Math.max(0, reach) * 0.45 + energyBonus);
      break;
    }
    case 'disco_point':
    case 'superman_fly':
    case 'robot_pop': {
      const diff = Math.abs(leftArmUp - rightArmUp);
      raw = clamp01(diff * 0.78 + energyBonus);
      break;
    }
    case 't_open_step':
    case 'samba_spin':
    case 'wave_roll': {
      const spreadScore = Math.min(1, (leftSpread + rightSpread) / 1.8);
      raw = clamp01(spreadScore * 0.75 + energyBonus);
      break;
    }
    case 'crouch_bounce':
    case 'rasputin_kick':
    case 'shuffle_feet': {
      let kneeScore = 0;
      if (lk && rk && lh && rh) {
        const kneeGap = ((lk.y + rk.y) / 2 - hipY) / torsoH;
        kneeScore = kneeGap < 0.72 ? 0.65 : 0.15;
      }
      raw = clamp01(kneeScore + energyBonus);
      break;
    }
    case 'star_jump': {
      const spreadScore = Math.min(1, (leftSpread + rightSpread) / 1.9);
      const upScore = Math.min(1, Math.max(0, (leftArmUp + rightArmUp) / 2));
      raw = clamp01(spreadScore * 0.45 + upScore * 0.45 + energyBonus);
      break;
    }
    case 'delicia_wave':
    case 'hip_sway':
    case 'double_wave':
    case 'lasso_spin':
    case 'shoulder_shimmy':
    case 'macarena_pose':
    default:
      raw = clamp01(Math.min(1, motionEnergy * 5.2));
      break;
  }

  return raw * moveGate;
}

export class PixelMotionDetector {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private prevFrame: Uint8ClampedArray | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 48;
    this.canvas.height = 36;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  public sample(video: HTMLVideoElement): { total: number; upper: number; left: number; right: number } {
    if (video.readyState < 2) return { total: 0, upper: 0, left: 0, right: 0 };
    this.ctx.drawImage(video, 0, 0, 48, 36);
    const frame = this.ctx.getImageData(0, 0, 48, 36).data;
    if (!this.prevFrame) {
      this.prevFrame = new Uint8ClampedArray(frame);
      return { total: 0, upper: 0, left: 0, right: 0 };
    }

    let totalDiff = 0;
    let upperDiff = 0;
    let leftDiff = 0;
    let rightDiff = 0;

    for (let y = 0; y < 36; y++) {
      for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4;
        const d =
          Math.abs(frame[i] - this.prevFrame[i]) +
          Math.abs(frame[i + 1] - this.prevFrame[i + 1]) +
          Math.abs(frame[i + 2] - this.prevFrame[i + 2]);
        const normalized = d > 48 ? d / 765 : 0;
        totalDiff += normalized;
        if (y < 18) upperDiff += normalized;
        if (x < 24) rightDiff += normalized;
        else leftDiff += normalized;
      }
    }

    this.prevFrame.set(frame);
    const pixels = 48 * 36;
    return {
      total: clamp01((totalDiff / pixels) * 9),
      upper: clamp01((upperDiff / (pixels / 2)) * 10),
      left: clamp01((leftDiff / (pixels / 2)) * 10),
      right: clamp01((rightDiff / (pixels / 2)) * 10),
    };
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
