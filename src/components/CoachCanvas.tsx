import { useEffect, useRef } from 'react';
import {
  enforceHumanProportions,
  getMovePose,
  HUMAN_RIG,
  interpolateCustomPose,
  MOVE_DEFINITIONS,
  POSE_KEYS,
  PoseCoords,
} from '../data/moves';
import { CustomStepPose, MoveDefinition, MoveId, Song } from '../types/game';

interface CoachCanvasProps {
  move: MoveId;
  bpm: number;
  accentColor: string;
  secondaryColor?: string;
  theme?: Song['svgTheme'];
  musicStyle?: Song['musicStyle'];
  customPose?: CustomStepPose;
  livePose?: PoseCoords | null;
  coachMode?: 'solo' | 'duo';
  activeDancer?: 'p1' | 'p2';
  isGold?: boolean;
  isPlaying?: boolean;
  isChorus?: boolean;
  playbackRate?: number;
  beatEnergy?: number;
  fullStage?: boolean;
  burstKey?: number;
  burstColor?: string;
}

function mirrorPoseCoords(p: PoseCoords): PoseCoords {
  const flip = ([x, y]: [number, number]): [number, number] => [1 - x, y];
  return {
    torsoLean: -p.torsoLean,
    hipShift: -p.hipShift,
    head: flip(p.head),
    lShoulder: flip(p.rShoulder),
    rShoulder: flip(p.lShoulder),
    lElbow: flip(p.rElbow),
    rElbow: flip(p.lElbow),
    lHand: flip(p.rHand),
    rHand: flip(p.lHand),
    lHip: flip(p.rHip),
    rHip: flip(p.lHip),
    lKnee: flip(p.rKnee),
    rKnee: flip(p.lKnee),
    lFoot: flip(p.rFoot),
    rFoot: flip(p.lFoot),
  };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: 'circle' | 'star' | 'confetti';
  rot: number;
  vrot: number;
}

interface BokehOrb {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  alpha: number;
  huePick: number;
}

const GLOVE_COLOR = '#FF2E88';
const GOLD_GLOVE = '#FDE047';

interface StagePalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  floorTop: string;
  floorBot: string;
  rayA: string;
  rayB: string;
  accentAlt: string;
  kind: 'sunset' | 'disco' | 'urban' | 'arena';
}

function getStagePalette(
  theme: Song['svgTheme'] | undefined,
  style: Song['musicStyle'] | undefined,
  accent: string
): StagePalette {
  if (theme === 'samba' || theme === 'latin' || style === 'tropical' || style === 'samba') {
    return {
      skyTop: '#240B36',
      skyMid: '#C31432',
      skyBot: '#FF8C42',
      floorTop: '#310E36',
      floorBot: '#120519',
      rayA: '#FDE047',
      rayB: '#FF4D5A',
      accentAlt: '#00E5FF',
      kind: 'sunset',
    };
  }
  if (theme === 'disco' || theme === 'retro' || style === 'disco') {
    return {
      skyTop: '#0B1033',
      skyMid: '#4C1D95',
      skyBot: '#EC4899',
      floorTop: '#1E1B4B',
      floorBot: '#06071A',
      rayA: '#FDE047',
      rayB: '#38BDF8',
      accentAlt: '#F472B6',
      kind: 'disco',
    };
  }
  if (theme === 'street' || style === 'funk' || style === 'hiphop') {
    return {
      skyTop: '#0E1019',
      skyMid: '#1E293B',
      skyBot: '#B91C1C',
      floorTop: '#171C28',
      floorBot: '#07090D',
      rayA: '#FACC15',
      rayB: '#FB7185',
      accentAlt: '#22D3EE',
      kind: 'urban',
    };
  }
  return {
    skyTop: '#0F0835',
    skyMid: '#2E1065',
    skyBot: accent || '#3B82F6',
    floorTop: '#170E3A',
    floorBot: '#070514',
    rayA: '#38BDF8',
    rayB: '#FF2E88',
    accentAlt: '#FDE047',
    kind: 'arena',
  };
}

interface SpringLag {
  prevX: number;
  prevY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function createSpringLag(): SpringLag {
  return { prevX: 0.5, prevY: 0.18, x: 0, y: 0, vx: 0, vy: 0 };
}

function stepSpringLag(s: SpringLag, headX: number, headY: number, dtScale: number) {
  const dx = headX - s.prevX;
  const dy = headY - s.prevY;
  s.prevX = headX;
  s.prevY = headY;
  // Ignore teleport spikes (song switch / sudden camera re-acquire) so hair never glitches
  if (Math.hypot(dx, dy) < 0.08) {
    s.vx -= dx * 12;
    s.vy -= dy * 10;
  }
  const k = 0.2 * dtScale;
  const damp = Math.pow(0.74, dtScale);
  s.vx = (s.vx - s.x * k) * damp;
  s.vy = (s.vy - s.y * k) * damp;
  // Tight silky clamp (max ~10-12px whip so ponytail never detaches or flies off-head!)
  s.x = Math.max(-0.036, Math.min(0.036, s.x + s.vx * dtScale));
  s.y = Math.max(-0.028, Math.min(0.034, s.y + s.vy * dtScale));
}

const JOINT_FOLLOW_THROUGH: Record<keyof Omit<PoseCoords, 'torsoLean' | 'hipShift'>, number> = {
  lHip: 1.12,
  rHip: 1.12,
  lShoulder: 1.04,
  rShoulder: 1.04,
  head: 0.92,
  lKnee: 1.0,
  rKnee: 1.0,
  lElbow: 0.88,
  rElbow: 0.88,
  lFoot: 1.06,
  rFoot: 1.06,
  lHand: 0.96,
  rHand: 0.96,
};

function lerpPose(current: PoseCoords, target: PoseCoords, baseAlpha: number, dtScale: number): PoseCoords {
  // Framerate-independent exponential smoothing (identical feel on 60Hz, 90Hz & 120Hz!)
  const expAlpha = (a: number) => 1 - Math.pow(1 - Math.min(0.88, a), dtScale);
  const coreA = expAlpha(baseAlpha * 1.12);
  const out = {
    torsoLean: current.torsoLean + (target.torsoLean - current.torsoLean) * expAlpha(baseAlpha),
    hipShift: current.hipShift + (target.hipShift - current.hipShift) * coreA,
  } as PoseCoords;

  for (const k of POSE_KEYS) {
    const a = expAlpha(baseAlpha * JOINT_FOLLOW_THROUGH[k]);
    out[k] = [
      current[k][0] + (target[k][0] - current[k][0]) * a,
      current[k][1] + (target[k][1] - current[k][1]) * a,
    ];
  }
  // Enforce exact real human bone lengths on EVERY frame so limbs never stretch or shrink!
  return enforceHumanProportions(out, false);
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  rot: number
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rot + (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

function drawChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  lineWidth: number,
  stroke: string,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-size * 0.65, size * 0.45);
  ctx.lineTo(0, -size * 0.45);
  ctx.lineTo(size * 0.65, size * 0.45);
  ctx.stroke();
  ctx.restore();
}

function drawDirectionalArrows(
  ctx: CanvasRenderingContext2D,
  arrowType: MoveDefinition['arrowType'],
  cx: number,
  cy: number,
  figW: number,
  figH: number,
  phase: number,
  beatPulse: number,
  accentColor: string,
  isGold: boolean
) {
  const primary = isGold ? '#FDE047' : accentColor;
  const secondary = '#FFFFFF';
  const pulse = Math.sin(phase * Math.PI * 4) * 0.5 + 0.5;
  const drift = (pulse - 0.5) * figW * 0.045;
  const sz = Math.max(12, figW * 0.056);
  const lw = Math.max(3.2, figW * 0.013);
  const baseAlpha = 0.65 + beatPulse * 0.35;

  ctx.save();
  ctx.shadowColor = primary;
  ctx.shadowBlur = 16;

  switch (arrowType) {
    case 'up':
      [-1, 1].forEach((side) => {
        const ax = cx + side * figW * 0.38;
        const ay = cy - figH * 0.16 - drift;
        drawChevron(ctx, ax, ay, 0, sz, lw, primary, baseAlpha);
        drawChevron(ctx, ax, ay + sz * 0.9, 0, sz * 0.85, lw * 0.85, secondary, baseAlpha * 0.7);
      });
      break;
    case 'down':
      [-1, 1].forEach((side) => {
        const ax = cx + side * figW * 0.36;
        const ay = cy + figH * 0.08 + drift;
        drawChevron(ctx, ax, ay, Math.PI, sz, lw, primary, baseAlpha);
        drawChevron(ctx, ax, ay - sz * 0.9, Math.PI, sz * 0.85, lw * 0.85, secondary, baseAlpha * 0.7);
      });
      break;
    case 'left': {
      const ax = cx - figW * 0.42 - drift;
      const ay = cy - figH * 0.04;
      drawChevron(ctx, ax, ay, -Math.PI / 2, sz * 1.15, lw, GLOVE_COLOR, baseAlpha);
      drawChevron(ctx, ax + sz * 0.95, ay, -Math.PI / 2, sz * 0.88, lw * 0.85, secondary, baseAlpha * 0.65);
      break;
    }
    case 'right': {
      const ax = cx + figW * 0.42 + drift;
      const ay = cy - figH * 0.04;
      drawChevron(ctx, ax, ay, Math.PI / 2, sz * 1.15, lw, primary, baseAlpha);
      drawChevron(ctx, ax - sz * 0.95, ay, Math.PI / 2, sz * 0.88, lw * 0.85, secondary, baseAlpha * 0.65);
      break;
    }
    case 'sides': {
      const lx = cx - figW * 0.4 - drift * 0.8;
      const rx = cx + figW * 0.4 + drift * 0.8;
      const ay = cy - figH * 0.08;
      drawChevron(ctx, lx, ay, -Math.PI / 2, sz * 1.05, lw, GLOVE_COLOR, baseAlpha);
      drawChevron(ctx, rx, ay, Math.PI / 2, sz * 1.05, lw, primary, baseAlpha);
      break;
    }
    case 'clap': {
      const offset = figW * (0.31 - pulse * 0.06);
      const ay = cy - figH * 0.12;
      drawChevron(ctx, cx - offset, ay, Math.PI / 2, sz, lw, GLOVE_COLOR, baseAlpha);
      drawChevron(ctx, cx + offset, ay, -Math.PI / 2, sz, lw, primary, baseAlpha);
      if (pulse > 0.68) {
        ctx.beginPath();
        ctx.arc(cx, ay, figW * (0.045 + (pulse - 0.68) * 0.2), 0, Math.PI * 2);
        ctx.strokeStyle = secondary;
        ctx.globalAlpha = (1 - pulse) * 2.4;
        ctx.lineWidth = Math.max(2.5, lw * 0.75);
        ctx.stroke();
      }
      break;
    }
    case 'circle': {
      const ox = cx + figW * 0.32;
      const oy = cy - figH * 0.24;
      const r = figW * 0.11;
      const spin = phase * Math.PI * 4;
      ctx.beginPath();
      ctx.arc(ox, oy, r, spin, spin + Math.PI * 1.45);
      ctx.strokeStyle = primary;
      ctx.globalAlpha = baseAlpha;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
      const headAngle = spin + Math.PI * 1.45;
      drawChevron(
        ctx,
        ox + Math.cos(headAngle) * r,
        oy + Math.sin(headAngle) * r,
        headAngle + Math.PI / 2,
        sz * 0.75,
        lw,
        secondary,
        baseAlpha
      );
      break;
    }
    case 'hip': {
      const hy = cy + figH * 0.08;
      const span = figW * 0.24;
      const swayX = Math.sin(phase * Math.PI * 2) * figW * 0.038;
      ctx.beginPath();
      ctx.moveTo(cx - span + swayX, hy);
      ctx.quadraticCurveTo(cx + swayX, hy + figH * 0.07, cx + span + swayX, hy);
      ctx.strokeStyle = primary;
      ctx.globalAlpha = baseAlpha * 0.92;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
      drawChevron(ctx, cx - span + swayX, hy - 2, -Math.PI * 0.68, sz * 0.82, lw, GLOVE_COLOR, baseAlpha);
      drawChevron(ctx, cx + span + swayX, hy - 2, Math.PI * 0.68, sz * 0.82, lw, primary, baseAlpha);
      break;
    }
    case 'diagonal': {
      const upRight = Math.sin(phase * Math.PI * 2) >= 0;
      const topX = cx + (upRight ? 1 : -1) * figW * 0.37;
      const topY = cy - figH * 0.25 - drift * 0.7;
      const botX = cx + (upRight ? -1 : 1) * figW * 0.35;
      const botY = cy + figH * 0.09 + drift * 0.7;
      drawChevron(ctx, topX, topY, upRight ? Math.PI * 0.25 : -Math.PI * 0.25, sz * 1.12, lw, primary, baseAlpha);
      drawChevron(ctx, botX, botY, upRight ? -Math.PI * 0.75 : Math.PI * 0.75, sz * 0.95, lw, GLOVE_COLOR, baseAlpha * 0.88);
      break;
    }
  }

  ctx.restore();
}

/**
 * Exact tangent-aligned tapered capsule between two unequal circles (rA -> rB).
 * Eliminates joint kinks, pinching, or weird corners at elbows and knees.
 */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rA: number,
  rB: number,
  fill: string | CanvasGradient
) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < Math.abs(rA - rB) + 0.5) {
    ctx.beginPath();
    if (rA >= rB) ctx.arc(ax, ay, rA, 0, Math.PI * 2);
    else ctx.arc(bx, by, rB, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    return;
  }
  const baseAngle = Math.atan2(dy, dx);
  const spread = Math.acos(Math.max(-1, Math.min(1, (rA - rB) / dist)));
  ctx.beginPath();
  ctx.arc(ax, ay, rA, baseAngle + spread, baseAngle + Math.PI * 2 - spread, false);
  ctx.arc(bx, by, rB, baseAngle - spread, baseAngle + spread, false);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawStyledGlove(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  gx: number,
  gy: number,
  gr: number,
  fill: string,
  cuffColor: string,
  glow: string,
  isLeft: boolean,
  figW: number,
  isReflection: boolean
) {
  const angle = Math.atan2(gy - ey, gx - ex);
  // Natural thumb points slightly inward when arms are down/up
  const thumbDir = isLeft ? 1 : -1;

  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(angle);

  if (!isReflection) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
  }

  // Sleek contoured palm + finger silhouette (not a round boxing ball!)
  ctx.beginPath();
  ctx.moveTo(-gr * 0.58, -gr * 0.52);
  ctx.quadraticCurveTo(gr * 0.15, -gr * 0.72, gr * 0.88, -gr * 0.44);
  ctx.quadraticCurveTo(gr * 1.24, 0, gr * 0.88, gr * 0.44);
  ctx.quadraticCurveTo(gr * 0.15, gr * 0.72, -gr * 0.58, gr * 0.52);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  // Natural angled thumb
  ctx.beginPath();
  ctx.ellipse(gr * 0.08, thumbDir * gr * 0.64, gr * 0.46, gr * 0.24, thumbDir * 0.58, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, figW * 0.0075);
  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(-gr * 0.58, -gr * 0.52);
  ctx.quadraticCurveTo(gr * 0.15, -gr * 0.72, gr * 0.88, -gr * 0.44);
  ctx.quadraticCurveTo(gr * 1.24, 0, gr * 0.88, gr * 0.44);
  ctx.quadraticCurveTo(gr * 0.15, gr * 0.72, -gr * 0.58, gr * 0.52);
  ctx.closePath();
  ctx.stroke();

  // Crisp wristband cuff ring
  ctx.beginPath();
  ctx.roundRect(-gr * 0.86, -gr * 0.56, gr * 0.36, gr * 1.12, gr * 0.16);
  ctx.fillStyle = cuffColor;
  ctx.fill();
  ctx.lineWidth = Math.max(1.3, figW * 0.0038);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Subtle pop gloss highlight
  if (!isReflection) {
    ctx.beginPath();
    ctx.ellipse(gr * 0.26, -gr * 0.22, gr * 0.42, gr * 0.16, -0.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fill();
  }

  ctx.restore();
}

function drawHairCluster(
  ctx: CanvasRenderingContext2D,
  headR: number,
  lagPxX: number,
  lagPxY: number,
  swayWave: number,
  extraPad: number,
  colors: [string, string, string]
) {
  const drawStrand = (offsetY: number, lenMul: number, wMul: number, col: string) => {
    const sx = headR * 0.56;
    const sy = -headR * 0.22 + offsetY;
    const midX = sx + headR * (0.48 * lenMul) + lagPxX * 0.55 + swayWave * headR * 0.09;
    const midY = sy + headR * (0.38 * lenMul) + lagPxY * 0.5;
    const endX = sx + headR * (0.68 * lenMul) + lagPxX * 1.0 + swayWave * headR * 0.16;
    const endY = sy + headR * (1.02 * lenMul) + lagPxY * 0.85;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(midX, midY, endX, endY);
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, headR * 0.46 * wMul + extraPad * 1.9);
    ctx.stroke();
  };
  drawStrand(headR * 0.06, 1.05, 1.12, colors[0]);
  drawStrand(0, 0.92, 0.88, colors[1]);
  drawStrand(-headR * 0.08, 0.74, 0.5, colors[2]);
}

function drawDancerBody(
  ctx: CanvasRenderingContext2D,
  p: PoseCoords,
  ox: number,
  oy: number,
  figW: number,
  figH: number,
  color: string,
  accentAlt: string,
  gold: boolean,
  beatPulse: number,
  isReflection: boolean,
  stageKind: StagePalette['kind'],
  floorY: number,
  activeBeat: number,
  hairLagX = 0,
  hairLagY = 0
) {
  const pt = ([x, y]: [number, number]): [number, number] => [ox + x * figW, oy + y * figH];

  const [hdx, hdy] = pt(p.head);
  const [lsx, lsy] = pt(p.lShoulder);
  const [rsx, rsy] = pt(p.rShoulder);
  const [lex, ley] = pt(p.lElbow);
  const [rex, rey] = pt(p.rElbow);
  const [lwx, lwy] = pt(p.lHand);
  const [rwx, rwy] = pt(p.rHand);
  const [lhx, lhy] = pt(p.lHip);
  const [rhx, rhy] = pt(p.rHip);
  const [lkx, lky] = pt(p.lKnee);
  const [rkx, rky] = pt(p.rKnee);
  const [lfx, lfy] = pt(p.lFoot);
  const [rfx, rfy] = pt(p.rFoot);

  const shMidX = (lsx + rsx) * 0.5;
  const shMidY = (lsy + rsy) * 0.5;
  const hipMidX = (lhx + rhx) * 0.5;
  const hipMidY = (lhy + rhy) * 0.5;

  // Orthonormal torso basis (prevents jacket/torso twisting spikes on any angle!)
  const spX = hipMidX - shMidX;
  const spY = hipMidY - shMidY;
  const torsoH = Math.max(24, Math.hypot(spX, spY));
  const downX = spX / torsoH;
  const downY = spY / torsoH;
  const rightX = -downY;
  const rightY = downX;

  const shHalf = Math.max(14, Math.hypot(rsx - lsx, rsy - lsy) * 0.52);
  const waistHalf = shHalf * 0.72;
  const hipHalf = Math.max(12, Math.hypot(rhx - lhx, rhy - lhy) * 0.54);
  const torsoPt = (u: number, v: number): [number, number] => [
    shMidX + rightX * u + downX * (v * torsoH),
    shMidY + rightY * u + downY * (v * torsoH),
  ];

  const rUnit = Math.max(5.5, figW * 0.0235);
  const headR = Math.max(16, figW * 0.068);
  const auraColor = gold ? '#FDE047' : accentAlt;
  const gloveFill = gold ? GOLD_GLOVE : GLOVE_COLOR;
  const outCol = gold ? '#FEF08A' : '#FFFFFF';
  const lagPxX = hairLagX * figW;
  const lagPxY = hairLagY * figH;
  const swayWave = Math.sin(activeBeat * 0.0055);
  const headTilt = Math.max(-0.22, Math.min(0.22, p.torsoLean * 0.85 + ((hdx - shMidX) / figW) * 0.9));

  // Anatomically balanced tapered joint radii
  const rThigh = rUnit * 1.44;
  const rKnee = rUnit * 1.02;
  const rAnkle = rUnit * 0.7;
  const rUpperArm = rUnit * 1.02;
  const rElbow = rUnit * 0.8;
  const rWrist = rUnit * 0.6;

  // Build reusable torso contour path (mathematically spike-free!)
  const traceTorsoPath = (expand = 0) => {
    const [tlx, tly] = torsoPt(-(shHalf + expand), -0.04);
    const [tcx, tcy] = torsoPt(0, -0.08 - expand / torsoH);
    const [trx, try_] = torsoPt(shHalf + expand, -0.04);
    const [wrx, wry] = torsoPt(waistHalf + expand * 0.9, 0.64);
    const [hrx, hry] = torsoPt(hipHalf + expand * 0.95, 1.02);
    const [hcx, hcy] = torsoPt(0, 1.06 + expand / torsoH);
    const [hlx, hly] = torsoPt(-(hipHalf + expand * 0.95), 1.02);
    const [wlx, wly] = torsoPt(-(waistHalf + expand * 0.9), 0.64);
    ctx.beginPath();
    ctx.moveTo(tlx, tly);
    ctx.quadraticCurveTo(tcx, tcy, trx, try_);
    ctx.quadraticCurveTo(wrx, wry, hrx, hry);
    ctx.quadraticCurveTo(hcx, hcy, hlx, hly);
    ctx.quadraticCurveTo(wlx, wly, tlx, tly);
    ctx.closePath();
  };

  // Individual soft ground contact shadows directly under each foot
  if (!isReflection) {
    [
      { fx: lfx, fy: lfy },
      { fx: rfx, fy: rfy },
    ].forEach(({ fx, fy }) => {
      const lift = Math.max(0, (floorY - fy) / figH);
      const scale = Math.max(0.32, 1 - lift * 2.1);
      const alpha = Math.max(0.08, 0.44 - lift * 1.25);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#05070E';
      ctx.beginPath();
      ctx.ellipse(fx, Math.max(floorY - figH * 0.004, fy + figH * 0.012), figW * 0.068 * scale, figH * 0.015 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1) Cohesive White/Gold Just Dance Sticker Cut-out Outline (locked identically to head + hair!)
  if (!isReflection) {
    const pad = Math.max(5.2, figW * 0.0135);
    ctx.save();
    ctx.shadowColor = auraColor;
    ctx.shadowBlur = Math.max(20, figW * (0.062 + beatPulse * 0.022));

    // Legs & arms
    drawTaperedLimb(ctx, lhx, lhy, lkx, lky, rThigh + pad, rKnee + pad, outCol);
    drawTaperedLimb(ctx, lkx, lky, lfx, lfy, rKnee + pad, rAnkle + pad, outCol);
    drawTaperedLimb(ctx, rhx, rhy, rkx, rky, rThigh + pad, rKnee + pad, outCol);
    drawTaperedLimb(ctx, rkx, rky, rfx, rfy, rKnee + pad, rAnkle + pad, outCol);
    drawTaperedLimb(ctx, lsx, lsy, lex, ley, rUpperArm + pad, rElbow + pad, outCol);
    drawTaperedLimb(ctx, lex, ley, lwx, lwy, rElbow + pad, rWrist + pad, outCol);
    drawTaperedLimb(ctx, rsx, rsy, rex, rey, rUpperArm + pad, rElbow + pad, outCol);
    drawTaperedLimb(ctx, rex, rey, rwx, rwy, rElbow + pad, rWrist + pad, outCol);

    // Unified torso + pelvis bridge
    traceTorsoPath(pad * 0.92);
    ctx.fillStyle = outCol;
    ctx.fill();

    // Head + EXACT same hair strand path (zero detached outline blob!)
    ctx.save();
    ctx.translate(hdx, hdy);
    ctx.rotate(headTilt);
    drawHairCluster(ctx, headR, lagPxX, lagPxY, swayWave, pad * 0.72, [outCol, outCol, outCol]);
    ctx.beginPath();
    ctx.ellipse(0, 0, headR * 0.92 + pad, headR * 1.04 + pad, 0, 0, Math.PI * 2);
    ctx.fillStyle = outCol;
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // 2) Sculpted Legs + Contoured Pelvis Bridge (eliminates hollow crotch gap!)
  const pantDark = gold ? '#B45309' : '#CBD5E1';
  const pantMain = gold ? '#FDE047' : '#F8FAFC';
  const pantBright = gold ? '#FEF08A' : '#FFFFFF';

  const pantGradL = ctx.createLinearGradient(lhx, lhy, lkx, lky);
  pantGradL.addColorStop(0, pantMain);
  pantGradL.addColorStop(1, pantDark);
  const pantGradR = ctx.createLinearGradient(rhx, rhy, rkx, rky);
  pantGradR.addColorStop(0, pantBright);
  pantGradR.addColorStop(1, pantDark);

  // Legs
  drawTaperedLimb(ctx, lhx, lhy, lkx, lky, rThigh, rKnee, pantGradL);
  drawTaperedLimb(ctx, lkx, lky, lfx, lfy, rKnee * 0.98, rAnkle, pantMain);
  drawTaperedLimb(ctx, rhx, rhy, rkx, rky, rThigh, rKnee, pantGradR);
  drawTaperedLimb(ctx, rkx, rky, rfx, rfy, rKnee * 0.98, rAnkle, pantBright);

  // Contoured pelvis/shorts bridging the hips seamlessly
  ctx.save();
  const [pLx, pLy] = torsoPt(-(hipHalf + rUnit * 0.35), 0.9);
  const [pRx, pRy] = torsoPt(hipHalf + rUnit * 0.35, 0.9);
  const [pRBx, pRBy] = torsoPt(hipHalf + rUnit * 0.52, 1.24);
  const [pCx, pCy] = torsoPt(0, 1.18);
  const [pLBx, pLBy] = torsoPt(-(hipHalf + rUnit * 0.52), 1.24);
  ctx.beginPath();
  ctx.moveTo(pLx, pLy);
  ctx.lineTo(pRx, pRy);
  ctx.lineTo(pRBx, pRBy);
  ctx.quadraticCurveTo(pCx, pCy, pLBx, pLBy);
  ctx.closePath();
  ctx.fillStyle = gold ? '#D97706' : '#0F172A';
  ctx.fill();
  ctx.restore();

  // Crisp outer neon stripes & inner-leg separation shadow
  if (!isReflection) {
    const drawLegDetail = (hx: number, hy: number, kx: number, ky: number, fx: number, fy: number, side: number) => {
      const off = rUnit * 0.56 * side;
      ctx.beginPath();
      ctx.moveTo(hx + off, hy);
      ctx.lineTo(kx + off * 0.72, ky);
      ctx.lineTo(fx + off * 0.44, fy);
      ctx.strokeStyle = gold ? '#FFFFFF' : color;
      ctx.lineWidth = Math.max(2.4, rUnit * 0.28);
      ctx.stroke();

      // Subtle knee crease line for readable bending
      ctx.beginPath();
      ctx.moveTo(kx - rKnee * 0.4, ky);
      ctx.lineTo(kx + rKnee * 0.4, ky + rUnit * 0.06);
      ctx.strokeStyle = 'rgba(15,23,42,0.2)';
      ctx.lineWidth = Math.max(1.4, rUnit * 0.14);
      ctx.stroke();
    };
    drawLegDetail(lhx, lhy, lkx, lky, lfx, lfy, -1);
    drawLegDetail(rhx, rhy, rkx, rky, rfx, rfy, 1);
  }

  // Grounded Chunky High-Top Sneakers (flat when standing, gentle toe tilt when airborne!)
  [
    { fx: lfx, fy: lfy, side: -1, rim: gloveFill },
    { fx: rfx, fy: rfy, side: 1, rim: gold ? '#FFFBEB' : accentAlt },
  ].forEach(({ fx, fy, side, rim }) => {
    const lift = Math.max(0, (floorY - fy) / figH);
    const tilt = lift > 0.025 ? side * Math.min(0.26, lift * 2.2) : side * 0.05;
    const shoeW = figW * 0.072;
    const shoeH = figH * 0.032;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(tilt);

    // Ankle cuff
    ctx.fillStyle = gold ? '#B45309' : '#1E293B';
    ctx.beginPath();
    ctx.roundRect(-shoeW * 0.34, -shoeH * 0.72, shoeW * 0.68, shoeH * 0.64, shoeH * 0.22);
    ctx.fill();

    // Sneaker upper
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.ellipse(side * shoeW * 0.22, -shoeH * 0.08, shoeW * 0.72, shoeH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clean toe highlight
    if (!isReflection) {
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.ellipse(side * shoeW * 0.54, -shoeH * 0.22, shoeW * 0.2, shoeH * 0.14, side * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Thick glowing neon outsole resting cleanly on floorY
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.roundRect(side > 0 ? -shoeW * 0.44 : -shoeW * 0.92, shoeH * 0.14, shoeW * 1.36, shoeH * 0.34, shoeH * 0.17);
    ctx.fill();
    ctx.restore();
  });

  // 3) Neck + Subtle Chin Drop Shadow
  drawTaperedLimb(ctx, shMidX, shMidY, hdx, hdy + headR * 0.6, rUnit * 0.76, rUnit * 0.6, gold ? '#FEF08A' : '#E2E8F0');
  if (!isReflection) {
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.ellipse(shMidX, shMidY - rUnit * 0.4, rUnit * 0.72, rUnit * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#05070E';
    ctx.fill();
    ctx.restore();
  }

  // 4) Sculpted Layered Just Dance Jacket (computed strictly in orthonormal torso basis!)
  ctx.save();
  traceTorsoPath(0);
  const innerGrad = ctx.createLinearGradient(shMidX, shMidY, hipMidX, hipMidY);
  if (gold) {
    innerGrad.addColorStop(0, '#FFFFFF');
    innerGrad.addColorStop(0.5, '#FDE047');
    innerGrad.addColorStop(1, '#F59E0B');
  } else {
    innerGrad.addColorStop(0, '#FFFFFF');
    innerGrad.addColorStop(0.55, '#E0F2FE');
    innerGrad.addColorStop(1, '#94A3B8');
  }
  ctx.fillStyle = innerGrad;
  ctx.fill();
  ctx.clip();

  // Open flaring left & right jacket panels (mathematically impossible to invert or spike!)
  [-1, 1].forEach((side) => {
    const [jTopOutX, jTopOutY] = torsoPt(side * (shHalf * 1.12), -0.06);
    const [jTopInX, jTopInY] = torsoPt(side * (shHalf * 0.34), -0.04);
    const [jMidInX, jMidInY] = torsoPt(side * (waistHalf * 0.36), 0.6);
    const [jBotInX, jBotInY] = torsoPt(side * (hipHalf * 0.56), 1.06);
    const [jBotOutX, jBotOutY] = torsoPt(side * (hipHalf * 1.18), 1.06);
    const pGrad = ctx.createLinearGradient(jTopOutX, jTopOutY, jBotOutX, jBotOutY);
    if (gold) {
      pGrad.addColorStop(0, '#FEF08A');
      pGrad.addColorStop(1, '#D97706');
    } else {
      pGrad.addColorStop(0, color);
      pGrad.addColorStop(0.7, '#312E81');
      pGrad.addColorStop(1, '#0F172A');
    }
    ctx.beginPath();
    ctx.moveTo(jTopOutX, jTopOutY);
    ctx.lineTo(jTopInX, jTopInY);
    ctx.lineTo(jMidInX, jMidInY);
    ctx.lineTo(jBotInX, jBotInY);
    ctx.lineTo(jBotOutX, jBotOutY);
    ctx.closePath();
    ctx.fillStyle = pGrad;
    ctx.fill();

    if (!isReflection) {
      ctx.beginPath();
      ctx.moveTo(jTopInX, jTopInY);
      ctx.lineTo(jMidInX, jMidInY);
      ctx.lineTo(jBotInX, jBotInY);
      ctx.strokeStyle = gold ? '#FFFFFF' : side === -1 ? gloveFill : accentAlt;
      ctx.lineWidth = Math.max(2.4, rUnit * 0.28);
      ctx.stroke();
    }
  });

  // Hip belt & center buckle cleanly integrated inside torso base
  const [bLx, bLy] = torsoPt(-hipHalf * 1.18, 0.94);
  const [bRx, bRy] = torsoPt(hipHalf * 1.18, 0.94);
  drawTaperedLimb(ctx, bLx, bLy, bRx, bRy, rUnit * 0.72, rUnit * 0.72, gold ? '#FEF08A' : '#0F172A');
  if (!isReflection) {
    drawTaperedLimb(ctx, bLx, bLy, bRx, bRy, rUnit * 0.22, rUnit * 0.22, gold ? '#B45309' : accentAlt);
    const [bkX, bkY] = torsoPt(0, 0.94);
    ctx.save();
    ctx.translate(bkX, bkY);
    ctx.rotate(Math.atan2(rightY, rightX));
    ctx.fillStyle = gold ? '#FFFFFF' : '#FDE047';
    ctx.beginPath();
    ctx.roundRect(-rUnit * 0.62, -rUnit * 0.4, rUnit * 1.24, rUnit * 0.8, rUnit * 0.16);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-rUnit * 0.32, -rUnit * 0.2, rUnit * 0.64, rUnit * 0.4, rUnit * 0.08);
    ctx.fill();
    ctx.restore();

    // Genre details cleanly inside torso clip
    if (stageKind === 'disco') {
      [-1, 1].forEach((side) => {
        const [aX, aY] = torsoPt(0, 0.26);
        const [bX, bY] = torsoPt(side * shHalf * 0.68, -0.02);
        const [cX, cY] = torsoPt(side * shHalf * 0.3, 0.08);
        ctx.beginPath();
        ctx.moveTo(aX, aY);
        ctx.lineTo(bX, bY);
        ctx.lineTo(cX, cY);
        ctx.closePath();
        ctx.fillStyle = '#FDE047';
        ctx.fill();
      });
    } else if (stageKind === 'urban') {
      const [chX, chY] = torsoPt(0, 0.06);
      ctx.beginPath();
      ctx.arc(chX, chY, shHalf * 0.42, 0.2, Math.PI - 0.2);
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = Math.max(2.6, rUnit * 0.3);
      ctx.stroke();

      const [stAX, stAY] = torsoPt(-shHalf * 0.62, -0.02);
      const [stBX, stBY] = torsoPt(hipHalf * 0.72, 0.92);
      ctx.beginPath();
      ctx.moveTo(stAX, stAY);
      ctx.lineTo(stBX, stBY);
      ctx.strokeStyle = gloveFill;
      ctx.lineWidth = Math.max(2.4, rUnit * 0.28);
      ctx.stroke();
    } else {
      const [vLX, vLY] = torsoPt(-waistHalf * 0.42, 0.24);
      const [vCX, vCY] = torsoPt(0, 0.42);
      const [vRX, vRY] = torsoPt(waistHalf * 0.42, 0.24);
      ctx.beginPath();
      ctx.moveTo(vLX, vLY);
      ctx.lineTo(vCX, vCY);
      ctx.lineTo(vRX, vRY);
      ctx.strokeStyle = gold ? '#FFFFFF' : '#FDE047';
      ctx.lineWidth = Math.max(2.2, rUnit * 0.25);
      ctx.stroke();
    }

    // Crisp arm-crossing depth shadow CLIPPED ONLY inside torso (zero floating shoulder halo!)
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawTaperedLimb(ctx, lsx, lsy, lex, ley, rUpperArm + rUnit * 0.35, rElbow + rUnit * 0.35, '#05070E');
    drawTaperedLimb(ctx, lex, ley, lwx, lwy, rElbow + rUnit * 0.35, rWrist + rUnit * 0.35, '#05070E');
    drawTaperedLimb(ctx, rsx, rsy, rex, rey, rUpperArm + rUnit * 0.35, rElbow + rUnit * 0.35, '#05070E');
    drawTaperedLimb(ctx, rex, rey, rwx, rwy, rElbow + rUnit * 0.35, rWrist + rUnit * 0.35, '#05070E');
    ctx.restore();
  }
  ctx.restore();

  // Flowing sunset waist sash ribbon (tight silky spring whip)
  if (!isReflection && stageKind === 'sunset') {
    const [sx0, sy0] = torsoPt(-hipHalf * 0.96, 0.94);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.quadraticCurveTo(
      sx0 - figW * 0.042 + lagPxX * 0.8 + swayWave * rUnit * 0.4,
      sy0 + figH * 0.062 + lagPxY * 0.5,
      sx0 - figW * 0.028 + lagPxX * 1.15 - swayWave * rUnit * 0.38,
      sy0 + figH * 0.125 + lagPxY * 0.65
    );
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = Math.max(4, figW * 0.017);
    ctx.stroke();
    ctx.restore();
  }

  // 5) Sculpted Tapered Arms + Deltoid Shoulder Caps
  const sleeveColor = gold ? '#FDE047' : color;
  const forearmColor = gold ? '#FEF9C3' : '#FFFFFF';
  // Left arm
  ctx.beginPath();
  ctx.arc(lsx, lsy, rUpperArm * 1.08, 0, Math.PI * 2);
  ctx.fillStyle = sleeveColor;
  ctx.fill();
  drawTaperedLimb(ctx, lsx, lsy, lex, ley, rUpperArm, rElbow, sleeveColor);
  drawTaperedLimb(ctx, lex, ley, lwx, lwy, rElbow * 0.94, rWrist, forearmColor);
  // Right arm
  ctx.beginPath();
  ctx.arc(rsx, rsy, rUpperArm * 1.08, 0, Math.PI * 2);
  ctx.fillStyle = sleeveColor;
  ctx.fill();
  drawTaperedLimb(ctx, rsx, rsy, rex, rey, rUpperArm, rElbow, sleeveColor);
  drawTaperedLimb(ctx, rex, rey, rwx, rwy, rElbow * 0.94, rWrist, forearmColor);

  // Subtle elbow cuff accent band separating sleeve and forearm
  if (!isReflection) {
    ctx.beginPath();
    ctx.arc(lex, ley, rElbow * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = sleeveColor;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rex, rey, rElbow * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = sleeveColor;
    ctx.fill();
  }

  // 6) Signature Oriented Just Dance Gloves (lead hand electric pink/gold!)
  const gloveR = Math.max(9.5, figW * 0.04);
  drawStyledGlove(ctx, lex, ley, lwx, lwy, gloveR, gloveFill, gold ? '#FFFFFF' : '#0F172A', gloveFill, true, figW, isReflection);
  drawStyledGlove(ctx, rex, rey, rwx, rwy, gloveR * 0.96, gold ? '#FEF08A' : '#FFFFFF', gold ? '#B45309' : color, color, false, figW, isReflection);

  // 7) Sculpted Oval Head, Silky Spring-Physics Hair & Glossy Visor
  ctx.save();
  ctx.translate(hdx, hdy);
  ctx.rotate(headTilt);

  // Rooted silky multi-strand ponytail behind skull
  drawHairCluster(
    ctx,
    headR,
    lagPxX,
    lagPxY,
    swayWave,
    0,
    [gold ? '#B45309' : '#0F172A', gold ? '#FDE047' : color, gold ? '#FFFFFF' : gloveFill]
  );

  // Glowing hair-tie scrunchie right at ponytail root
  ctx.beginPath();
  ctx.arc(headR * 0.62, -headR * 0.24, headR * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = gold ? '#FFFFFF' : gloveFill;
  ctx.fill();

  // Refined head oval with soft 3D rim shading
  const headGrad = ctx.createRadialGradient(-headR * 0.24, -headR * 0.28, headR * 0.14, 0, 0, headR * 1.1);
  headGrad.addColorStop(0, '#FFFFFF');
  headGrad.addColorStop(0.72, '#F1F5F9');
  headGrad.addColorStop(1, '#CBD5E1');
  ctx.beginPath();
  ctx.ellipse(0, 0, headR * 0.9, headR * 1.04, 0, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Layered crown hair cap
  ctx.beginPath();
  ctx.ellipse(0, -headR * 0.16, headR * 0.94, headR * 0.9, 0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.closePath();
  ctx.fillStyle = gold ? '#92400E' : '#0F172A';
  ctx.fill();

  // Stylish angled pop fringe sweep
  ctx.beginPath();
  ctx.moveTo(-headR * 0.86, -headR * 0.2);
  ctx.quadraticCurveTo(-headR * 0.1, -headR * 0.6, headR * 0.56, -headR * 0.16);
  ctx.quadraticCurveTo(0, -headR * 0.34, -headR * 0.86, -headR * 0.2);
  ctx.fillStyle = gold ? '#F59E0B' : color;
  ctx.fill();

  if (stageKind === 'urban') {
    ctx.beginPath();
    ctx.ellipse(headR * 0.26, -headR * 0.44, headR * 0.86, headR * 0.2, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = gold ? '#FDE047' : gloveFill;
    ctx.fill();
  } else if (stageKind === 'sunset') {
    ctx.beginPath();
    ctx.moveTo(-headR * 0.86, -headR * 0.38);
    ctx.quadraticCurveTo(0, -headR * 0.56, headR * 0.86, -headR * 0.38);
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = Math.max(2.8, headR * 0.2);
    ctx.stroke();
  }

  // Sleek curved reflective visor with animated diagonal sheen sweep
  const visorW = headR * 1.44;
  const visorH = headR * 0.38;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-visorW * 0.5, -headR * 0.08, visorW, visorH, visorH * 0.5);
  ctx.fillStyle = gold ? '#FDE047' : gloveFill;
  ctx.fill();
  ctx.clip();
  if (!isReflection) {
    const sheenPos = ((activeBeat * 0.00072) % 1.9) - 0.95;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.moveTo(visorW * sheenPos - visorW * 0.14, -headR * 0.2);
    ctx.lineTo(visorW * sheenPos + visorW * 0.05, -headR * 0.2);
    ctx.lineTo(visorW * sheenPos - visorW * 0.06, headR * 0.45);
    ctx.lineTo(visorW * sheenPos - visorW * 0.25, headR * 0.45);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(-visorW * 0.5, -headR * 0.08, visorW, visorH, visorH * 0.5);
  ctx.lineWidth = Math.max(1.8, figW * 0.005);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

export function CoachCanvas({
  move,
  bpm,
  accentColor,
  theme,
  musicStyle,
  customPose,
  livePose,
  coachMode = 'solo',
  activeDancer = 'p1',
  isGold = false,
  isPlaying = true,
  isChorus = false,
  playbackRate = 1,
  beatEnergy = 0,
  fullStage = true,
  burstKey = 0,
  burstColor = '#F5B700',
}: CoachCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const moveRef = useRef(move);
  const colorRef = useRef(accentColor);
  const themeRef = useRef(theme);
  const styleRef = useRef(musicStyle);
  const customPoseRef = useRef(customPose);
  const livePoseRef = useRef(livePose);
  const coachModeRef = useRef(coachMode);
  const activeDancerRef = useRef(activeDancer);
  const goldRef = useRef(isGold);
  const playingRef = useRef(isPlaying);
  const chorusRef = useRef(isChorus);
  const rateRef = useRef(playbackRate);
  const energyRef = useRef(beatEnergy);
  const zoomSmoothRef = useRef(1);
  const poseRef = useRef<PoseCoords>(getMovePose(move, 0));
  const partnerPoseRef = useRef<PoseCoords>(mirrorPoseCoords(getMovePose(move, 0)));
  const hairLagP1Ref = useRef<SpringLag>(createSpringLag());
  const hairLagP2Ref = useRef<SpringLag>(createSpringLag());
  const trailsRef = useRef<{ left: Array<[number, number]>; right: Array<[number, number]> }>({
    left: [],
    right: [],
  });
  const particlesRef = useRef<Particle[]>([]);
  const orbsRef = useRef<BokehOrb[]>([]);

  moveRef.current = move;
  colorRef.current = accentColor;
  themeRef.current = theme;
  styleRef.current = musicStyle;
  customPoseRef.current = customPose;
  livePoseRef.current = livePose;
  coachModeRef.current = coachMode;
  activeDancerRef.current = activeDancer;
  goldRef.current = isGold;
  playingRef.current = isPlaying;
  chorusRef.current = isChorus;
  rateRef.current = playbackRate;
  energyRef.current = beatEnergy;

  // Seed floating depth bokeh orbs once
  if (orbsRef.current.length === 0) {
    for (let i = 0; i < 22; i++) {
      orbsRef.current.push({
        x: Math.random(),
        y: Math.random() * 0.78,
        r: 0.01 + Math.random() * 0.026,
        speed: 0.004 + Math.random() * 0.012,
        drift: Math.random() * Math.PI * 2,
        alpha: 0.12 + Math.random() * 0.28,
        huePick: i % 3,
      });
    }
  }

  // Celebratory star & confetti burst on judgments
  useEffect(() => {
    if (!burstKey || !fullStage) return;
    const canvas = canvasRef.current;
    const w = canvas?.width ?? 960;
    const h = canvas?.height ?? 540;
    const cx = w * 0.5;
    const cy = h * 0.4;
    for (let i = 0; i < 32; i++) {
      const angle = (Math.PI * 2 * i) / 32 + (Math.random() - 0.5) * 0.3;
      const speed = 2.4 + Math.random() * 6.2;
      const kind: Particle['kind'] = i % 4 === 0 ? 'star' : i % 2 === 0 ? 'confetti' : 'circle';
      particlesRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.8,
        life: 0,
        maxLife: 42 + Math.random() * 24,
        color: i % 4 === 0 ? '#FFFFFF' : i % 3 === 0 ? '#FDE047' : burstColor,
        size: 3.5 + Math.random() * 5.5,
        kind,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
      });
    }
  }, [burstKey, burstColor, fullStage]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let accumTime = 0;
    let lastNow = performance.now();
    const beatMs = (60 / Math.max(60, bpm)) * 1000;

    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(200, Math.round(rect.width * dpr));
      const targetH = Math.max(200, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const w = canvas.width;
      const h = canvas.height;
      const dt = Math.min(64, Math.max(0, now - lastNow));
      lastNow = now;
      accumTime += dt * (playingRef.current ? rateRef.current : 0.45);
      const activeBeat = accumTime;
      const beatFrac = (activeBeat % beatMs) / beatMs;
      const rawPulse = Math.pow(Math.max(0, 1 - beatFrac * 1.45), 2);
      const beatPulse = Math.min(1, rawPulse + energyRef.current * 0.45);
      const cycleBeats = moveRef.current === 'macarena_pose' || moveRef.current === 'robot_pop' ? 4 : 2;
      const phase = (activeBeat % (beatMs * cycleBeats)) / (beatMs * cycleBeats);
      const gold = goldRef.current;
      const color = gold ? '#F5B700' : colorRef.current;
      const pal = getStagePalette(themeRef.current, styleRef.current, colorRef.current);
      const moveDef = MOVE_DEFINITIONS[moveRef.current];

      ctx.clearRect(0, 0, w, h);

      // Smooth dynamic camera cuts (wide on verse, gentle close-up on chorus/gold) + real bass pulse
      const targetZoom =
        fullStage && playingRef.current
          ? (gold ? 1.11 : chorusRef.current ? 1.07 : 1) + beatPulse * 0.032
          : 1;
      zoomSmoothRef.current += (targetZoom - zoomSmoothRef.current) * 0.08;
      const camZoom = zoomSmoothRef.current;
      const camSwayX = fullStage && playingRef.current ? Math.sin(activeBeat * 0.00085) * w * 0.015 : 0;

      ctx.save();
      ctx.translate(w * 0.5 + camSwayX, h * (chorusRef.current ? 0.44 : 0.5));
      ctx.scale(camZoom, camZoom);
      ctx.translate(-w * 0.5, -h * (chorusRef.current ? 0.44 : 0.5));

      const horizonY = h * 0.72;

      if (fullStage) {
        // === 1. Vibrant Music-Video Sky Backdrop ===
        const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
        if (gold) {
          skyGrad.addColorStop(0, '#451A03');
          skyGrad.addColorStop(0.5, '#B45309');
          skyGrad.addColorStop(1, '#FDE047');
        } else {
          skyGrad.addColorStop(0, pal.skyTop);
          skyGrad.addColorStop(0.58, pal.skyMid);
          skyGrad.addColorStop(1, pal.skyBot);
        }
        ctx.fillStyle = skyGrad;
        ctx.fillRect(-w * 0.08, -h * 0.08, w * 1.16, horizonY + h * 0.12);

        // === 2. Rotating Just Dance Sunburst / Prism Rays ===
        const rayCount = gold ? 18 : 14;
        const spin = activeBeat * (gold ? 0.00055 : 0.00022);
        const cx = w * 0.5;
        const cy = horizonY * 0.78;
        const rayLen = Math.max(w, h) * 1.1;
        ctx.save();
        for (let i = 0; i < rayCount; i++) {
          const a0 = spin + (i * Math.PI * 2) / rayCount;
          const a1 = a0 + (Math.PI / rayCount) * (gold ? 0.85 : 0.58);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a0) * rayLen, cy + Math.sin(a0) * rayLen);
          ctx.lineTo(cx + Math.cos(a1) * rayLen, cy + Math.sin(a1) * rayLen);
          ctx.closePath();
          ctx.fillStyle = gold
            ? i % 2 === 0
              ? 'rgba(255,255,255,0.22)'
              : 'rgba(253,224,71,0.16)'
            : i % 2 === 0
            ? `${pal.rayA}22`
            : `${pal.rayB}1C`;
          ctx.fill();
        }
        ctx.restore();

        // === 3. Genre-Specific Stage Architecture ===
        if (pal.kind === 'arena' || pal.kind === 'disco') {
          // Concentric LED Concert Arches framing the dancer!
          for (let i = 0; i < 4; i++) {
            const archR = Math.min(w, h) * (0.28 + i * 0.115 + beatPulse * 0.015);
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, horizonY, archR, Math.PI, 0, false);
            ctx.strokeStyle = gold ? '#FEF08A' : i % 2 === 0 ? pal.rayA : pal.rayB;
            ctx.globalAlpha = 0.24 + (i === 0 ? beatPulse * 0.45 : beatPulse * 0.18);
            ctx.lineWidth = Math.max(3, w * (0.008 - i * 0.001));
            ctx.stroke();
            ctx.restore();
          }
        }

        if (pal.kind === 'disco') {
          // Hanging disco ball sparkle sphere at top center
          const ballY = h * 0.11;
          const ballR = Math.min(w, h) * 0.055;
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, ballY - ballR);
          ctx.stroke();

          const bGrad = ctx.createRadialGradient(cx - ballR * 0.3, ballY - ballR * 0.3, ballR * 0.1, cx, ballY, ballR);
          bGrad.addColorStop(0, '#FFFFFF');
          bGrad.addColorStop(0.65, '#CBD5E1');
          bGrad.addColorStop(1, '#334155');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(cx, ballY, ballR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (pal.kind === 'sunset') {
          // Stylized retro-pop glowing horizon sun behind the coach
          const sunR = Math.min(w, h) * (0.24 + beatPulse * 0.025);
          const sunGrad = ctx.createLinearGradient(cx, horizonY - sunR, cx, horizonY);
          sunGrad.addColorStop(0, '#FEF08A');
          sunGrad.addColorStop(0.55, '#FF8C42');
          sunGrad.addColorStop(1, '#FF2E88');
          ctx.save();
          ctx.globalAlpha = 0.72;
          ctx.fillStyle = sunGrad;
          ctx.beginPath();
          ctx.arc(cx, horizonY - sunR * 0.25, sunR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (pal.kind === 'urban') {
          // Bold diagonal graphic street panels flanking the stage
          ctx.save();
          ctx.globalAlpha = 0.22 + beatPulse * 0.14;
          ctx.fillStyle = pal.rayA;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(w * 0.22, 0);
          ctx.lineTo(w * 0.09, horizonY);
          ctx.lineTo(0, horizonY);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = pal.rayB;
          ctx.beginPath();
          ctx.moveTo(w, 0);
          ctx.lineTo(w * 0.78, 0);
          ctx.lineTo(w * 0.91, horizonY);
          ctx.lineTo(w, horizonY);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // === 4. Live BPM Equalizer Bars along the Horizon ===
        const eqCount = 28;
        const eqW = w / eqCount;
        ctx.save();
        for (let i = 0; i < eqCount; i++) {
          const distFromCenter = Math.abs(i - (eqCount - 1) * 0.5) / (eqCount * 0.5);
          const wave = Math.abs(Math.sin(activeBeat * 0.0045 + i * 0.58));
          const barH = (0.04 + wave * 0.12 + beatPulse * 0.07) * (0.45 + distFromCenter * 0.9) * h;
          ctx.fillStyle = gold
            ? 'rgba(254,240,138,0.55)'
            : i % 2 === 0
            ? `${pal.rayA}66`
            : `${pal.rayB}5C`;
          ctx.fillRect(i * eqW + eqW * 0.15, horizonY - barH, eqW * 0.7, barH);
        }
        ctx.restore();

        // === 5. Glossy Perspective Mirror Dancefloor ===
        const floorGrad = ctx.createLinearGradient(0, horizonY, 0, h);
        floorGrad.addColorStop(0, gold ? '#78350F' : pal.floorTop);
        floorGrad.addColorStop(1, gold ? '#1C0A00' : pal.floorBot);
        ctx.fillStyle = floorGrad;
        ctx.fillRect(-w * 0.08, horizonY, w * 1.16, h - horizonY + h * 0.12);

        // Glowing horizon line
        ctx.save();
        ctx.strokeStyle = gold ? '#FDE047' : '#FFFFFF';
        ctx.shadowColor = gold ? '#FDE047' : pal.rayA;
        ctx.shadowBlur = 18;
        ctx.lineWidth = Math.max(2, h * 0.005);
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(w, horizonY);
        ctx.stroke();
        ctx.restore();

        // Rushing perspective floor tiles synced to BPM
        const scroll = (activeBeat / beatMs) % 1;
        ctx.save();
        for (let i = 0; i <= 5; i++) {
          const t = (i + scroll) / 6;
          const y = horizonY + t * t * (h - horizonY);
          ctx.strokeStyle = gold ? 'rgba(253,224,71,0.55)' : `${pal.rayA}66`;
          ctx.globalAlpha = 0.16 + t * 0.55;
          ctx.lineWidth = Math.max(1.5, w * 0.002);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
        for (let i = -6; i <= 6; i++) {
          ctx.strokeStyle = gold ? 'rgba(253,224,71,0.35)' : 'rgba(255,255,255,0.22)';
          ctx.globalAlpha = 0.25;
          ctx.beginPath();
          ctx.moveTo(cx + i * w * 0.055, horizonY);
          ctx.lineTo(cx + i * w * 0.24, h * 1.05);
          ctx.stroke();
        }
        ctx.restore();

        // === 6. Floating Atmospheric Bokeh Orbs ===
        ctx.save();
        for (const orb of orbsRef.current) {
          orb.y -= orb.speed * 0.015;
          if (orb.y < -0.05) {
            orb.y = 0.78;
            orb.x = Math.random();
          }
          const oxPos = (orb.x + Math.sin(activeBeat * 0.001 + orb.drift) * 0.025) * w;
          const oyPos = orb.y * h;
          const rad = orb.r * Math.min(w, h) * (1 + beatPulse * 0.22);
          ctx.beginPath();
          ctx.arc(oxPos, oyPos, rad, 0, Math.PI * 2);
          ctx.fillStyle = gold
            ? '#FEF08A'
            : orb.huePick === 0
            ? '#FFFFFF'
            : orb.huePick === 1
            ? pal.rayA
            : pal.rayB;
          ctx.globalAlpha = orb.alpha * (gold ? 1.2 : 0.85);
          ctx.fill();
        }
        ctx.restore();

        // === 7. Sweeping Concert Spotlights ===
        const sway = Math.sin(activeBeat * 0.0013) * 0.16;
        [0.2 + sway, 0.8 - sway].forEach((sx, idx) => {
          ctx.save();
          const sGrad = ctx.createLinearGradient(w * sx, 0, cx, h * 0.82);
          sGrad.addColorStop(
            0,
            gold
              ? 'rgba(254,240,138,0.34)'
              : idx === 0
              ? 'rgba(255,255,255,0.24)'
              : `${pal.rayA}2E`
          );
          sGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(w * sx - w * 0.025, 0);
          ctx.lineTo(w * sx + w * 0.025, 0);
          ctx.lineTo(cx + (idx === 0 ? -0.14 : 0.14) * w, h * 0.84);
          ctx.lineTo(cx + (idx === 0 ? -0.44 : 0.44) * w, h * 0.84);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        });

        // Expanding Beat Shockwave Halo behind Coach
        const ringR = Math.min(w, h) * (0.21 + (1 - beatPulse) * 0.22);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, h * 0.44, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = gold ? '#FDE047' : '#FFFFFF';
        ctx.globalAlpha = beatPulse * (gold ? 0.8 : 0.42);
        ctx.lineWidth = Math.max(3, w * (gold ? 0.007 : 0.004));
        ctx.stroke();
        ctx.restore();
      }

      // === Update Articulated Coach Pose (Live Video Skeleton -> Video-Extracted Custom Pose -> Built-in Move) ===
      const dtScale = Math.max(0.5, Math.min(2.2, dt / 16.67));
      const target = livePoseRef.current
        ? enforceHumanProportions(livePoseRef.current, true)
        : customPoseRef.current
        ? interpolateCustomPose(customPoseRef.current, phase)
        : getMovePose(moveRef.current, phase);
      poseRef.current = lerpPose(poseRef.current, target, livePoseRef.current ? 0.46 : 0.28, dtScale);
      const p = poseRef.current;

      const isDuo = coachModeRef.current === 'duo';
      const partnerPhase = (phase + 0.14) % 1;
      const partnerTarget = mirrorPoseCoords(
        livePoseRef.current
          ? enforceHumanProportions(livePoseRef.current, true)
          : customPoseRef.current
          ? interpolateCustomPose(customPoseRef.current, partnerPhase)
          : getMovePose(moveRef.current, partnerPhase)
      );
      partnerPoseRef.current = lerpPose(partnerPoseRef.current, partnerTarget, livePoseRef.current ? 0.4 : 0.24, dtScale);
      const p2 = partnerPoseRef.current;

      stepSpringLag(hairLagP1Ref.current, p.head[0], p.head[1], dtScale);
      stepSpringLag(hairLagP2Ref.current, p2.head[0], p2.head[1], dtScale);
      const hLag1 = hairLagP1Ref.current;
      const hLag2 = hairLagP2Ref.current;

      // Perfectly scaled centered coach (or side-by-side duo!)
      const figH = fullStage ? Math.min(h * (isDuo ? 0.72 : 0.78), w * (isDuo ? 0.56 : 0.86)) : h;
      const figW = figH * 0.94;
      const ox = (w - figW) * 0.5;
      const oy = fullStage ? h * (isDuo ? 0.13 : 0.08) : 0;
      const floorY = oy + figH * HUMAN_RIG.floorY;
      const duoSpread = isDuo ? Math.min(w * 0.2, figW * 0.36) : 0;
      const p1IsFront = activeDancerRef.current === 'p1';
      const oxP1 = isDuo ? ox - duoSpread : ox;
      const oxP2 = ox + duoSpread;

      // === 8. Glossy Floor Mirror Reflection of the Dancer(s)! ===
      if (fullStage) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, floorY - figH * 0.015, w, h - floorY + figH * 0.08);
        ctx.clip();
        ctx.translate(0, floorY * 2 - figH * 0.02);
        ctx.scale(1, -0.58);
        ctx.globalAlpha = 0.26;
        if (isDuo) {
          drawDancerBody(ctx, p2, oxP2, oy, figW, figH, '#06B6D4', '#38BDF8', gold, beatPulse, true, pal.kind, floorY, activeBeat, hLag2.x, hLag2.y);
        }
        drawDancerBody(ctx, p, oxP1, oy, figW, figH, color, pal.accentAlt, gold, beatPulse, true, pal.kind, floorY, activeBeat, hLag1.x, hLag1.y);
        ctx.restore();

        // Glowing Floor Podium Ring beneath active dancer(s)
        const activeOx = isDuo ? (p1IsFront ? oxP1 : oxP2) : ox;
        const activeShift = isDuo ? (p1IsFront ? p.hipShift : p2.hipShift) : p.hipShift;
        const podX = activeOx + figW * 0.5 + activeShift * figW * 0.6;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(podX, floorY, figW * (0.28 + beatPulse * 0.08), figH * 0.036, 0, 0, Math.PI * 2);
        ctx.fillStyle = gold ? '#FDE047' : p1IsFront ? pal.rayA : '#00E5FF';
        ctx.globalAlpha = 0.22 + beatPulse * 0.34;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(podX, floorY, figW * (0.31 + beatPulse * 0.09), figH * 0.044, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = 0.55 + beatPulse * 0.4;
        ctx.lineWidth = Math.max(2, figW * 0.007);
        ctx.stroke();
        ctx.restore();
      }

      // === 9. Smooth Curved Energy Ribbon Hand Trails ===
      const trailPose = isDuo && !p1IsFront ? p2 : p;
      const trailOx = isDuo && !p1IsFront ? oxP2 : oxP1;
      const lwx = trailOx + trailPose.lHand[0] * figW;
      const lwy = oy + trailPose.lHand[1] * figH;
      const rwx = trailOx + trailPose.rHand[0] * figW;
      const rwy = oy + trailPose.rHand[1] * figH;

      trailsRef.current.left.push([lwx, lwy]);
      trailsRef.current.right.push([rwx, rwy]);
      if (trailsRef.current.left.length > 14) trailsRef.current.left.shift();
      if (trailsRef.current.right.length > 14) trailsRef.current.right.shift();

      const drawRibbon = (pts: Array<[number, number]>, ribbonColor: string) => {
        if (pts.length < 3) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = ribbonColor;
        ctx.shadowBlur = 14;
        for (let i = 1; i < pts.length; i++) {
          const ratio = i / pts.length;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
          ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.strokeStyle = ribbonColor;
          ctx.globalAlpha = ratio * 0.58;
          ctx.lineWidth = ratio * Math.max(10, figW * 0.036);
          ctx.stroke();
        }
        ctx.restore();
      };

      drawRibbon(trailsRef.current.left, gold ? GOLD_GLOVE : p1IsFront ? GLOVE_COLOR : '#00E5FF');
      drawRibbon(trailsRef.current.right, gold ? '#FFFFFF' : pal.accentAlt);

      // === 10. Animated Just Dance Directional Arrows ===
      if (fullStage && moveDef) {
        drawDirectionalArrows(
          ctx,
          moveDef.arrowType,
          w * 0.5,
          oy + figH * 0.45,
          figW,
          figH,
          phase,
          beatPulse,
          color,
          gold
        );
      }

      // === 11. Draw the Main Coach Silhouette(s) ===
      if (isDuo) {
        const drawBack = () => {
          ctx.save();
          ctx.globalAlpha = 0.82;
          if (p1IsFront) {
            drawDancerBody(ctx, p2, oxP2, oy - figH * 0.015, figW * 0.94, figH * 0.94, '#06B6D4', '#38BDF8', gold, beatPulse, false, pal.kind, floorY, activeBeat, hLag2.x, hLag2.y);
          } else {
            drawDancerBody(ctx, p, oxP1, oy - figH * 0.015, figW * 0.94, figH * 0.94, color, pal.accentAlt, gold, beatPulse, false, pal.kind, floorY, activeBeat, hLag1.x, hLag1.y);
          }
          ctx.restore();
        };
        const drawFront = () => {
          if (p1IsFront) {
            drawDancerBody(ctx, p, oxP1, oy, figW, figH, color, pal.accentAlt, gold, beatPulse, false, pal.kind, floorY, activeBeat, hLag1.x, hLag1.y);
          } else {
            drawDancerBody(ctx, p2, oxP2, oy, figW, figH, '#06B6D4', '#00E5FF', gold, beatPulse, false, pal.kind, floorY, activeBeat, hLag2.x, hLag2.y);
          }
        };
        drawBack();
        drawFront();
      } else {
        drawDancerBody(ctx, p, ox, oy, figW, figH, color, pal.accentAlt, gold, beatPulse, false, pal.kind, floorY, activeBeat, hLag1.x, hLag1.y);
      }

      // === 12. Gold Move Sparkle Stars Orbiting Coach ===
      if (fullStage && gold) {
        ctx.save();
        for (let i = 0; i < 8; i++) {
          const a = activeBeat * 0.0022 + (i * Math.PI * 2) / 8;
          const sx = w * 0.5 + Math.cos(a) * figW * 0.46;
          const sy = oy + figH * 0.42 + Math.sin(a * 1.3) * figH * 0.28;
          const sr = (8 + beatPulse * 7) * (w / 700);
          ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#FDE047';
          ctx.shadowColor = '#F5B700';
          ctx.shadowBlur = 14;
          drawStarShape(ctx, sx, sy, sr, sr * 0.35, a);
          ctx.fill();
        }
        ctx.restore();
      }

      // === 13. Celebratory Confetti & Star Bursts ===
      if (particlesRef.current.length > 0) {
        const nextParticles: Particle[] = [];
        for (const ptc of particlesRef.current) {
          ptc.life++;
          if (ptc.life >= ptc.maxLife) continue;
          ptc.x += ptc.vx * (w / 620);
          ptc.y += ptc.vy * (h / 420);
          ptc.vy += 0.1;
          ptc.rot += ptc.vrot;
          ctx.save();
          ctx.globalAlpha = 1 - ptc.life / ptc.maxLife;
          ctx.fillStyle = ptc.color;
          const s = ptc.size * (w / 680);
          if (ptc.kind === 'star') {
            drawStarShape(ctx, ptc.x, ptc.y, s * 1.5, s * 0.52, ptc.rot);
            ctx.fill();
          } else if (ptc.kind === 'confetti') {
            ctx.translate(ptc.x, ptc.y);
            ctx.rotate(ptc.rot);
            ctx.fillRect(-s, -s * 0.42, s * 2, s * 0.84);
          } else {
            ctx.beginPath();
            ctx.arc(ptc.x, ptc.y, s, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          nextParticles.push(ptc);
        }
        particlesRef.current = nextParticles;
      }

      // Close camera transform
      ctx.restore();

      // Subtle screen-edge dark contrast vignette for crisp Just Dance HUD readability
      if (fullStage) {
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.3, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(5,7,14,0.48)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [bpm, fullStage]);

  return <canvas ref={canvasRef} className="block h-full w-full" />;
}
