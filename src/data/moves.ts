import { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ChoreographyStep, CustomPoseFrame, CustomStepPose, MoveDefinition, MoveId } from '../types/game';

export interface PoseCoords {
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
  torsoLean: number; // -1 left to +1 right visual tilt hint
  hipShift: number;
}

export const POSE_KEYS: Array<keyof Omit<PoseCoords, 'torsoLean' | 'hipShift'>> = [
  'head',
  'lShoulder',
  'rShoulder',
  'lElbow',
  'rElbow',
  'lHand',
  'rHand',
  'lHip',
  'rHip',
  'lKnee',
  'rKnee',
  'lFoot',
  'rFoot',
];

export const MOVE_DEFINITIONS: Record<MoveId, MoveDefinition> = {
  nossa_hands: {
    id: 'nossa_hands',
    label: 'Mãos na Cabeça',
    shortLabel: 'Nossa!',
    tip: 'Leve as duas mãos aos lados da cabeça e balance pros lados no ritmo',
    accent: '#F5B700',
    arrowType: 'sides',
  },
  assim_heart: {
    id: 'assim_heart',
    label: 'Mão no Coração',
    shortLabel: 'Coração',
    tip: 'Toque o peito com a mão direita e estique o braço pra frente',
    accent: '#FF4D5A',
    arrowType: 'right',
  },
  delicia_wave: {
    id: 'delicia_wave',
    label: 'Mãos na Cintura',
    shortLabel: 'Cintura',
    tip: 'Deslize as mãos pela cintura balançando o quadril de um lado pro outro',
    accent: '#10B981',
    arrowType: 'hip',
  },
  side_step_left: {
    id: 'side_step_left',
    label: 'Passo à Esquerda',
    shortLabel: 'Esq.',
    tip: 'Dê um passo largo pra esquerda esticando o braço esquerdo pro lado',
    accent: '#3B82F6',
    arrowType: 'left',
  },
  side_step_right: {
    id: 'side_step_right',
    label: 'Passo à Direita',
    shortLabel: 'Dir.',
    tip: 'Dê um passo largo pra direita esticando o braço direito pro lado',
    accent: '#10B981',
    arrowType: 'right',
  },
  step_touch_clap: {
    id: 'step_touch_clap',
    label: 'Passo + Palma',
    shortLabel: 'Palma',
    tip: 'Bata palma na frente do peito trocando o peso entre os pés',
    accent: '#FF4D5A',
    arrowType: 'clap',
  },
  hip_sway: {
    id: 'hip_sway',
    label: 'Rebolado Lateral',
    shortLabel: 'Quadril',
    tip: 'Balance bem o quadril esquerda–direita com os joelhos soltos',
    accent: '#F5B700',
    arrowType: 'hip',
  },
  disco_point: {
    id: 'disco_point',
    label: 'Aponta Disco',
    shortLabel: 'Disco',
    tip: 'Aponte pro alto em diagonal e desça a outra mão no quadril',
    accent: '#F5B700',
    arrowType: 'diagonal',
  },
  hands_up_jump: {
    id: 'hands_up_jump',
    label: 'Braços pro Alto',
    shortLabel: 'Alto',
    tip: 'Erga os dois braços bem alto em V pulando no tempo da batida',
    accent: '#F5B700',
    arrowType: 'up',
  },
  clap_high: {
    id: 'clap_high',
    label: 'Palma no Alto',
    shortLabel: 'Palma ↑',
    tip: 'Bata palmas acima da cabeça no ritmo do refrão',
    accent: '#FF4D5A',
    arrowType: 'up',
  },
  cross_chest_drop: {
    id: 'cross_chest_drop',
    label: 'Cruza e Desce',
    shortLabel: 'Cruza',
    tip: 'Cruze os braços no peito dobrando os joelhos',
    accent: '#3B82F6',
    arrowType: 'down',
  },
  crouch_bounce: {
    id: 'crouch_bounce',
    label: 'Desce no Beat',
    shortLabel: 'Desce',
    tip: 'Flexione os joelhos e dê dois quiques baixos na batida',
    accent: '#FF4D5A',
    arrowType: 'down',
  },
  double_wave: {
    id: 'double_wave',
    label: 'Onda dos Braços',
    shortLabel: 'Onda',
    tip: 'Balance os dois braços erguidos juntos da esquerda pra direita',
    accent: '#3B82F6',
    arrowType: 'sides',
  },
  lasso_spin: {
    id: 'lasso_spin',
    label: 'Gira no Alto',
    shortLabel: 'Laço',
    tip: 'Gire o braço direito acima da cabeça como um laço',
    accent: '#F5B700',
    arrowType: 'circle',
  },
  shoulder_shimmy: {
    id: 'shoulder_shimmy',
    label: 'Balança Ombros',
    shortLabel: 'Ombros',
    tip: 'Alterne os ombros rápido pra cima e pra baixo',
    accent: '#10B981',
    arrowType: 'sides',
  },
  gangnam_ride: {
    id: 'gangnam_ride',
    label: 'Passo do Cavalo',
    shortLabel: 'Cavalo',
    tip: 'Cruze os punhos na frente e pule alternando os pés com o laço',
    accent: '#3B82F6',
    arrowType: 'circle',
  },
  rasputin_kick: {
    id: 'rasputin_kick',
    label: 'Chute Alternado',
    shortLabel: 'Chute',
    tip: 'Cruze os braços no peito e chute alternando perna esquerda e direita',
    accent: '#FF4D5A',
    arrowType: 'sides',
  },
  ymca_y: {
    id: 'ymca_y',
    label: 'Letra Y',
    shortLabel: 'Y',
    tip: 'Abra os dois braços pro alto formando um Y',
    accent: '#F5B700',
    arrowType: 'up',
  },
  ymca_m: {
    id: 'ymca_m',
    label: 'Letra M',
    shortLabel: 'M',
    tip: 'Dobre os cotovelos e encoste as pontas dos dedos no alto da cabeça',
    accent: '#10B981',
    arrowType: 'down',
  },
  ymca_c: {
    id: 'ymca_c',
    label: 'Letra C',
    shortLabel: 'C',
    tip: 'Curve os dois braços para a esquerda formando um C',
    accent: '#3B82F6',
    arrowType: 'left',
  },
  ymca_a: {
    id: 'ymca_a',
    label: 'Letra A',
    shortLabel: 'A',
    tip: 'Junte as mãos em ponta acima da cabeça formando um A',
    accent: '#FF4D5A',
    arrowType: 'up',
  },
  macarena_pose: {
    id: 'macarena_pose',
    label: 'Sequência Macarena',
    shortLabel: 'Macarena',
    tip: 'Braços à frente, mãos nos ombros, na cabeça e rebola',
    accent: '#F5B700',
    arrowType: 'hip',
  },
  t_open_step: {
    id: 't_open_step',
    label: 'Braços Abertos',
    shortLabel: 'Abrir',
    tip: 'Abra os dois braços na altura dos ombros alternando o pé',
    accent: '#F5B700',
    arrowType: 'sides',
  },
  star_jump: {
    id: 'star_jump',
    label: 'Pose Estrela',
    shortLabel: 'Estrela',
    tip: 'Salte abrindo braços e pernas ao mesmo tempo!',
    accent: '#F5B700',
    arrowType: 'up',
  },
  moonwalk_slide: {
    id: 'moonwalk_slide',
    label: 'Slide Suave',
    shortLabel: 'Slide',
    tip: 'Deslize o corpo lateralmente com um ombro à frente e joelhos soltos',
    accent: '#38BDF8',
    arrowType: 'left',
  },
  robot_pop: {
    id: 'robot_pop',
    label: 'Trava Robô',
    shortLabel: 'Robô',
    tip: 'Movimente os braços em ângulos retos com travadas secas na batida',
    accent: '#10B981',
    arrowType: 'diagonal',
  },
  shuffle_feet: {
    id: 'shuffle_feet',
    label: 'Shuffle Rápido',
    shortLabel: 'Shuffle',
    tip: 'Alterne os pés rapidamente de um lado para o outro com braços curtos',
    accent: '#FF4D5A',
    arrowType: 'sides',
  },
  heart_bloom: {
    id: 'heart_bloom',
    label: 'Coração no Alto',
    shortLabel: 'Coração ↑',
    tip: 'Junte as duas mãos acima da cabeça desenhando um coração',
    accent: '#FF2E88',
    arrowType: 'up',
  },
  samba_spin: {
    id: 'samba_spin',
    label: 'Giro de Samba',
    shortLabel: 'Samba',
    tip: 'Abra os braços balançando o quadril rápido em ritmo brasileiro',
    accent: '#FDE047',
    arrowType: 'circle',
  },
  superman_fly: {
    id: 'superman_fly',
    label: 'Voo Herói',
    shortLabel: 'Herói',
    tip: 'Estique um braço bem alto em diagonal inclinando o tronco com força',
    accent: '#3B82F6',
    arrowType: 'diagonal',
  },
  wave_roll: {
    id: 'wave_roll',
    label: 'Onda Corporal',
    shortLabel: 'Onda 2x',
    tip: 'Passe uma onda fluida da mão esquerda até a direita cruzando o peito',
    accent: '#38BDF8',
    arrowType: 'sides',
  },
  victory_v: {
    id: 'victory_v',
    label: 'Pose Vitória',
    shortLabel: 'Vitória',
    tip: 'Salte com braços em V bem abertos para celebrar o refrão final!',
    accent: '#F5B700',
    arrowType: 'up',
  },
};

// Consistent human anatomical proportions (normalized 0..1 stage space)
export const HUMAN_RIG = {
  shoulderHalf: 0.092,
  hipHalf: 0.062,
  torsoLen: 0.23,
  neckLen: 0.112,
  upperArmLen: 0.138,
  forearmLen: 0.128,
  thighLen: 0.168,
  shinLen: 0.168,
  floorY: 0.85,
} as const;

function clampVal(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Analytical 2-bone IK solver preserving exact human bone lengths (l1, l2).
 * Uses `hintMid` to pick the natural bend side smoothly without elbow/knee flipping.
 */
function solveTwoBoneIK(
  root: [number, number],
  target: [number, number],
  l1: number,
  l2: number,
  hintMid: [number, number],
  minReachRatio = 0.22
): { mid: [number, number]; end: [number, number] } {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const rawDist = Math.hypot(dx, dy);
  const maxReach = (l1 + l2) * 0.985;
  const minReach = Math.max(Math.abs(l1 - l2) + 0.015, (l1 + l2) * minReachRatio);
  const dist = clampVal(rawDist, minReach, maxReach);

  let ux = 0;
  let uy = 1;
  if (rawDist > 0.0001) {
    ux = dx / rawDist;
    uy = dy / rawDist;
  }

  const end: [number, number] = [root[0] + ux * dist, root[1] + uy * dist];

  // Law of cosines for shoulder/hip angle offset
  const cosAngle = clampVal((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Two candidate bend positions (left / right perpendicular)
  const px = -uy;
  const py = ux;
  const midA: [number, number] = [
    root[0] + ux * l1 * cosAngle + px * l1 * sinAngle,
    root[1] + uy * l1 * cosAngle + py * l1 * sinAngle,
  ];
  const midB: [number, number] = [
    root[0] + ux * l1 * cosAngle - px * l1 * sinAngle,
    root[1] + uy * l1 * cosAngle - py * l1 * sinAngle,
  ];

  // Choose the candidate closest to the choreographed/hinted elbow or knee
  const dA = (midA[0] - hintMid[0]) ** 2 + (midA[1] - hintMid[1]) ** 2;
  const dB = (midB[0] - hintMid[0]) ** 2 + (midB[1] - hintMid[1]) ** 2;
  return { mid: dA <= dB ? midA : midB, end };
}

/**
 * Enforces exact real human bone lengths and smooth joint placement on any PoseCoords.
 * Prevents rubbery stretching, shrunk arms, detached joints, and knee/elbow popping.
 */
export function enforceHumanProportions(p: PoseCoords, allowFloorClamp = false): PoseCoords {
  // Stabilize head distance above shoulder midpoint while keeping natural tilt
  const shMidX = (p.lShoulder[0] + p.rShoulder[0]) * 0.5;
  const shMidY = (p.lShoulder[1] + p.rShoulder[1]) * 0.5;
  let hdx = p.head[0] - shMidX;
  let hdy = p.head[1] - shMidY;
  const hDist = Math.hypot(hdx, hdy);
  if (hDist > 0.001) {
    const clampedH = clampVal(hDist, HUMAN_RIG.neckLen * 0.88, HUMAN_RIG.neckLen * 1.12);
    hdx = (hdx / hDist) * clampedH;
    hdy = (hdy / hDist) * clampedH;
  } else {
    hdx = 0;
    hdy = -HUMAN_RIG.neckLen;
  }
  const head: [number, number] = [shMidX + hdx, Math.min(shMidY - 0.06, shMidY + hdy)];

  // Stabilize torso height subtly between shoulder midpoint and hip midpoint
  const lArm = solveTwoBoneIK(p.lShoulder, p.lHand, HUMAN_RIG.upperArmLen, HUMAN_RIG.forearmLen, p.lElbow, 0.25);
  const rArm = solveTwoBoneIK(p.rShoulder, p.rHand, HUMAN_RIG.upperArmLen, HUMAN_RIG.forearmLen, p.rElbow, 0.25);

  const lFootTarget: [number, number] = allowFloorClamp
    ? [p.lFoot[0], Math.min(HUMAN_RIG.floorY + 0.04, p.lFoot[1])]
    : p.lFoot;
  const rFootTarget: [number, number] = allowFloorClamp
    ? [p.rFoot[0], Math.min(HUMAN_RIG.floorY + 0.04, p.rFoot[1])]
    : p.rFoot;

  // Bias knee hints slightly forward/outward so standing knees never invert awkwardly
  const lKneeHint: [number, number] = [p.lKnee[0] - 0.015, p.lKnee[1]];
  const rKneeHint: [number, number] = [p.rKnee[0] + 0.015, p.rKnee[1]];

  const lLeg = solveTwoBoneIK(p.lHip, lFootTarget, HUMAN_RIG.thighLen, HUMAN_RIG.shinLen, lKneeHint, 0.42);
  const rLeg = solveTwoBoneIK(p.rHip, rFootTarget, HUMAN_RIG.thighLen, HUMAN_RIG.shinLen, rKneeHint, 0.42);

  return {
    torsoLean: p.torsoLean,
    hipShift: p.hipShift,
    head,
    lShoulder: p.lShoulder,
    rShoulder: p.rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lHand: lArm.end,
    rHand: rArm.end,
    lHip: p.lHip,
    rHip: p.rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lFoot: lLeg.end,
    rFoot: rLeg.end,
  };
}

function easeOutCubic(x: number): number {
  const c = clampVal(x, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

/** Smoothly blends discrete choreography stages (e.g. Macarena / Robot) with crisp snap & hold */
function getSteppedStage(t: number, stages: number, snapFrac = 0.28): { idx: number; prevIdx: number; blend: number } {
  const scaled = ((t % 1) + 1) % 1 * stages;
  const idx = Math.floor(scaled) % stages;
  const prevIdx = (idx + stages - 1) % stages;
  const local = scaled - Math.floor(scaled);
  const blend = easeOutCubic(Math.min(1, local / snapFrac));
  return { idx, prevIdx, blend };
}

function blendPoseSimple(a: PoseCoords, b: PoseCoords, t: number): PoseCoords {
  const out = {
    torsoLean: a.torsoLean + (b.torsoLean - a.torsoLean) * t,
    hipShift: a.hipShift + (b.hipShift - a.hipShift) * t,
  } as PoseCoords;
  for (const k of POSE_KEYS) {
    out[k] = lerpPair(a[k], b[k], t);
  }
  return out;
}

/**
 * Generates exact, anatomically expressive keyframes for every single dance move.
 * t is normalized 0..1 inside the move cycle (synced to 2 or 4 beats).
 */
export function getMovePose(move: MoveId, t: number): PoseCoords {
  const s = Math.sin(t * Math.PI * 2);
  const c = Math.cos(t * Math.PI * 2);
  const absS = Math.abs(s);
  const pulse = Math.pow(Math.abs(Math.sin(t * Math.PI * 2)), 1.6); // natural rounded beat bounce (double-time)
  const microBreath = Math.sin(t * Math.PI * 4) * 0.005;

  // Helper to build a natural standing base with real contrapposto, figure-8 hip feel & beat bounce
  const base = (xShift = 0, yBounce = 0, hipSway = 0): PoseCoords => {
    const shTilt = hipSway * 0.34;
    const ribShift = -hipSway * 0.22;
    const hipY = 0.525 + yBounce * 0.72;
    const shY = 0.295 + yBounce - microBreath;
    return {
      head: [0.5 + xShift + ribShift * 1.15, shY - HUMAN_RIG.neckLen + yBounce * 0.08],
      lShoulder: [0.5 - HUMAN_RIG.shoulderHalf + xShift + ribShift, shY + shTilt],
      rShoulder: [0.5 + HUMAN_RIG.shoulderHalf + xShift + ribShift, shY - shTilt],
      lElbow: [0.5 - HUMAN_RIG.shoulderHalf - 0.068 + xShift + ribShift * 0.7, shY + 0.125 + shTilt * 0.6],
      rElbow: [0.5 + HUMAN_RIG.shoulderHalf + 0.068 + xShift + ribShift * 0.7, shY + 0.125 - shTilt * 0.6],
      lHand: [0.5 - HUMAN_RIG.shoulderHalf - 0.088 + xShift + ribShift * 0.4, shY + 0.242 + shTilt * 0.4],
      rHand: [0.5 + HUMAN_RIG.shoulderHalf + 0.088 + xShift + ribShift * 0.4, shY + 0.242 - shTilt * 0.4],
      lHip: [0.5 - HUMAN_RIG.hipHalf + xShift + hipSway, hipY - shTilt * 0.35],
      rHip: [0.5 + HUMAN_RIG.hipHalf + xShift + hipSway, hipY + shTilt * 0.35],
      lKnee: [0.5 - HUMAN_RIG.hipHalf - 0.022 + xShift + hipSway * 0.45, 0.69 + yBounce * 0.28],
      rKnee: [0.5 + HUMAN_RIG.hipHalf + 0.022 + xShift + hipSway * 0.45, 0.69 + yBounce * 0.28],
      lFoot: [0.5 - HUMAN_RIG.hipHalf - 0.028 + xShift, HUMAN_RIG.floorY],
      rFoot: [0.5 + HUMAN_RIG.hipHalf + 0.028 + xShift, HUMAN_RIG.floorY],
      torsoLean: hipSway * 2.1,
      hipShift: hipSway,
    };
  };

  // Shorthand to offset a joint cleanly from a shoulder or hip so every limb rides the kinetic chain
  const fromSh = (b: PoseCoords, side: 'l' | 'r', dx: number, dy: number): [number, number] => {
    const sh = side === 'l' ? b.lShoulder : b.rShoulder;
    return [sh[0] + dx, sh[1] + dy];
  };
  const fromHip = (b: PoseCoords, side: 'l' | 'r', dx: number, dy: number): [number, number] => {
    const h = side === 'l' ? b.lHip : b.rHip;
    return [h[0] + dx, h[1] + dy];
  };

  const finalize = (raw: PoseCoords) => enforceHumanProportions(raw, false);

  switch (move) {
    // === Ai Se Eu Te Pego — Signature Moves ===
    case 'nossa_hands': {
      // Classic "Nossa, nossa!" — hands framing head, rhythmic knee bounce & head tilt side-to-side
      const sway = s * 0.042;
      const b = base(sway * 0.5, pulse * 0.032, -sway * 0.52);
      return finalize({
        ...b,
        head: [b.head[0] + sway * 0.25, b.head[1] + 0.008],
        lElbow: fromSh(b, 'l', -0.125, -0.055),
        rElbow: fromSh(b, 'r', 0.125, -0.055),
        lHand: [b.head[0] - 0.072 + sway * 0.18, b.head[1] - 0.032],
        rHand: [b.head[0] + 0.072 + sway * 0.18, b.head[1] - 0.032],
        lKnee: fromHip(b, 'l', -0.052, 0.155),
        rKnee: fromHip(b, 'r', 0.052, 0.155),
        lFoot: [0.365, HUMAN_RIG.floorY],
        rFoot: [0.635, HUMAN_RIG.floorY],
      });
    }

    case 'assim_heart': {
      // "Assim você me mata" — right hand taps chest then extends outward on beat 2!
      const extend = easeOutCubic(Math.max(0, s));
      const b = base(extend * 0.028, pulse * 0.024, s * 0.032);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.092, 0.105),
        lHand: fromHip(b, 'l', -0.025, 0.005), // hand naturally resting on hip
        rElbow: fromSh(b, 'r', 0.078 + extend * 0.048, 0.078 - extend * 0.1),
        rHand: fromSh(b, 'r', -0.068 + extend * 0.275, 0.07 - extend * 0.155), // heart -> forward out!
        rKnee: fromHip(b, 'r', 0.04 + extend * 0.028, 0.152),
        rFoot: [0.625 + extend * 0.058, HUMAN_RIG.floorY - extend * 0.025],
      });
    }

    case 'delicia_wave': {
      // "Delícia, delícia" — hands trace up the waist while hips roll clearly side to side
      const hip = s * 0.064;
      const b = base(0, pulse * 0.028, hip);
      const handLift = (0.5 + 0.5 * c) * 0.088;
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.098, 0.118 - handLift * 0.35),
        rElbow: fromSh(b, 'r', 0.098, 0.118 - handLift * 0.35),
        lHand: fromHip(b, 'l', -0.015, -0.005 - handLift),
        rHand: fromHip(b, 'r', 0.015, -0.005 - handLift),
        lKnee: fromHip(b, 'l', -0.035, 0.155),
        rKnee: fromHip(b, 'r', 0.035, 0.155),
      });
    }

    case 'side_step_left': {
      const step = easeOutCubic(absS);
      const b = base(-0.07 * step, step * 0.024, -0.042 * step);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.105, -0.05 - step * 0.04),
        lHand: fromSh(b, 'l', -0.215, -0.135 - step * 0.055),
        rElbow: fromSh(b, 'r', 0.085, 0.108),
        rHand: fromHip(b, 'r', 0.025, 0.005),
        lKnee: fromHip(b, 'l', -0.092 * (0.4 + step * 0.6), 0.152),
        lFoot: [0.33 - step * 0.095, HUMAN_RIG.floorY - step * 0.022],
        rFoot: [0.575, HUMAN_RIG.floorY],
      });
    }

    case 'side_step_right': {
      const step = easeOutCubic(absS);
      const b = base(0.07 * step, step * 0.024, 0.042 * step);
      return finalize({
        ...b,
        rElbow: fromSh(b, 'r', 0.105, -0.05 - step * 0.04),
        rHand: fromSh(b, 'r', 0.215, -0.135 - step * 0.055),
        lElbow: fromSh(b, 'l', -0.085, 0.108),
        lHand: fromHip(b, 'l', -0.025, 0.005),
        rKnee: fromHip(b, 'r', 0.092 * (0.4 + step * 0.6), 0.152),
        rFoot: [0.67 + step * 0.095, HUMAN_RIG.floorY - step * 0.022],
        lFoot: [0.425, HUMAN_RIG.floorY],
      });
    }

    case 'step_touch_clap': {
      const shift = s * 0.065;
      const clapClose = Math.pow(Math.max(0, c), 1.4);
      const b = base(shift, pulse * 0.026, shift * 0.42);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.085, 0.088),
        rElbow: fromSh(b, 'r', 0.085, 0.088),
        lHand: [b.head[0] - 0.105 + clapClose * 0.088, b.lShoulder[1] + 0.042],
        rHand: [b.head[0] + 0.105 - clapClose * 0.088, b.rShoulder[1] + 0.042],
        lFoot: [shift > 0 ? 0.44 + shift * 0.8 : 0.34, HUMAN_RIG.floorY - (shift < 0 ? absS * 0.032 : 0)],
        rFoot: [shift < 0 ? 0.56 + shift * 0.8 : 0.66, HUMAN_RIG.floorY - (shift > 0 ? absS * 0.032 : 0)],
      });
    }

    case 'hip_sway': {
      const hip = s * 0.072;
      const b = base(0, pulse * 0.026, hip);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.098, 0.112),
        rElbow: fromSh(b, 'r', 0.098, 0.112),
        lHand: fromHip(b, 'l', -0.018, 0.0),
        rHand: fromHip(b, 'r', 0.018, 0.0),
        lKnee: fromHip(b, 'l', -0.035, 0.155),
        rKnee: fromHip(b, 'r', 0.035, 0.155),
      });
    }

    case 'disco_point': {
      // Smooth diagonal disco fever point transitioning naturally across center
      const swing = Math.sin(t * Math.PI * 2);
      const blendR = 0.5 + 0.5 * Math.tanh(swing * 3.2); // smooth energetic cross-over
      const punch = Math.abs(swing);
      const b = base((blendR - 0.5) * 0.055, pulse * 0.022, -(blendR - 0.5) * 0.085);
      const lHigh: [number, number] = fromSh(b, 'l', -0.195, -0.195 - punch * 0.025);
      const lLow: [number, number] = fromSh(b, 'l', -0.092, 0.215);
      const rHigh: [number, number] = fromSh(b, 'r', 0.195, -0.195 - punch * 0.025);
      const rLow: [number, number] = fromSh(b, 'r', 0.092, 0.215);
      return finalize({
        ...b,
        lElbow: lerpPair(fromSh(b, 'l', -0.1, -0.09), fromSh(b, 'l', -0.08, 0.125), blendR),
        rElbow: lerpPair(fromSh(b, 'r', 0.08, 0.125), fromSh(b, 'r', 0.1, -0.09), blendR),
        lHand: lerpPair(lHigh, lLow, blendR),
        rHand: lerpPair(rLow, rHigh, blendR),
        lFoot: [0.365, HUMAN_RIG.floorY],
        rFoot: [0.635, HUMAN_RIG.floorY],
      });
    }

    case 'hands_up_jump': {
      const jump = absS * 0.055;
      const b = base(0, -jump, s * 0.018);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.078, -0.098),
        rElbow: fromSh(b, 'r', 0.078, -0.098),
        lHand: fromSh(b, 'l', -0.135, -0.215),
        rHand: fromSh(b, 'r', 0.135, -0.215),
        lKnee: fromHip(b, 'l', -0.052, 0.155 - jump * 0.35),
        rKnee: fromHip(b, 'r', 0.052, 0.155 - jump * 0.35),
        lFoot: [0.375, HUMAN_RIG.floorY - jump * 1.08],
        rFoot: [0.625, HUMAN_RIG.floorY - jump * 1.08],
      });
    }

    case 'clap_high': {
      const close = Math.pow(Math.max(0, c), 1.5);
      const b = base(s * 0.018, pulse * 0.025, s * 0.025);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.088, -0.092),
        rElbow: fromSh(b, 'r', 0.088, -0.092),
        lHand: [b.head[0] - 0.105 + close * 0.088, b.head[1] - 0.095],
        rHand: [b.head[0] + 0.105 - close * 0.088, b.head[1] - 0.095],
      });
    }

    case 'cross_chest_drop': {
      const drop = 0.055 + absS * 0.042;
      const b = base(0, drop, 0);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.078, 0.092),
        rElbow: fromSh(b, 'r', 0.078, 0.092),
        lHand: fromSh(b, 'r', -0.032, 0.068),
        rHand: fromSh(b, 'l', 0.032, 0.092),
        lKnee: fromHip(b, 'l', -0.09, 0.132),
        rKnee: fromHip(b, 'r', 0.09, 0.132),
        lFoot: [0.345, HUMAN_RIG.floorY],
        rFoot: [0.655, HUMAN_RIG.floorY],
      });
    }

    case 'crouch_bounce': {
      const drop = 0.072 + pulse * 0.05;
      const b = base(s * 0.018, drop, s * 0.02);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.108, 0.1),
        rElbow: fromSh(b, 'r', 0.108, 0.1),
        lHand: fromSh(b, 'l', -0.035, 0.032),
        rHand: fromSh(b, 'r', 0.035, 0.032),
        lKnee: fromHip(b, 'l', -0.115, 0.125),
        rKnee: fromHip(b, 'r', 0.115, 0.125),
        lFoot: [0.345, HUMAN_RIG.floorY],
        rFoot: [0.655, HUMAN_RIG.floorY],
      });
    }

    case 'double_wave': {
      const wave = s * 0.135;
      const b = base(wave * 0.25, pulse * 0.022, -wave * 0.32);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.065 + wave * 0.55, -0.095),
        rElbow: fromSh(b, 'r', 0.065 + wave * 0.55, -0.095),
        lHand: fromSh(b, 'l', -0.02 + wave * 0.9, -0.205 + Math.abs(c) * 0.025),
        rHand: fromSh(b, 'r', 0.02 + wave * 0.9, -0.205 + Math.abs(c) * 0.025),
        lFoot: [0.39, HUMAN_RIG.floorY],
        rFoot: [0.61, HUMAN_RIG.floorY],
      });
    }

    case 'lasso_spin': {
      // Orbiting hand with elbow naturally following the spin via IK (zero forearm stretching!)
      const spinA = t * Math.PI * 4;
      const b = base(Math.cos(spinA) * 0.015, pulse * 0.028, s * 0.045);
      const handX = b.rShoulder[0] + 0.04 + Math.cos(spinA) * 0.125;
      const handY = b.rShoulder[1] - 0.155 + Math.sin(spinA) * 0.055;
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.092, 0.112),
        lHand: fromHip(b, 'l', -0.018, 0.004),
        rElbow: fromSh(b, 'r', 0.095 + Math.cos(spinA) * 0.035, -0.075),
        rHand: [handX, handY],
        lKnee: fromHip(b, 'l', -0.045, 0.155),
        rKnee: fromHip(b, 'r', 0.045, 0.155),
        lFoot: [0.365, HUMAN_RIG.floorY],
        rFoot: [0.635, HUMAN_RIG.floorY],
      });
    }

    case 'shoulder_shimmy': {
      const shim = Math.sin(t * Math.PI * 8);
      const b = base(0, pulse * 0.022, s * 0.032);
      const ls: [number, number] = [b.lShoulder[0], b.lShoulder[1] + shim * 0.028];
      const rs: [number, number] = [b.rShoulder[0], b.rShoulder[1] - shim * 0.028];
      return finalize({
        ...b,
        lShoulder: ls,
        rShoulder: rs,
        lElbow: [ls[0] - 0.095, ls[1] + 0.105],
        rElbow: [rs[0] + 0.095, rs[1] + 0.105],
        lHand: [ls[0] - 0.025, ls[1] + 0.022],
        rHand: [rs[0] + 0.025, rs[1] + 0.022],
      });
    }

    case 'gangnam_ride': {
      const gallop = s >= 0 ? 1 : -1;
      const bounce = pulse * 0.042;
      const b = base(s * 0.03, bounce, s * 0.036);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.048, 0.105),
        rElbow: fromSh(b, 'r', 0.048, 0.105),
        lHand: [b.head[0] + 0.025, b.lShoulder[1] + 0.115],
        rHand: [b.head[0] - 0.025, b.rShoulder[1] + 0.132],
        lKnee: fromHip(b, 'l', -0.072, 0.135 - (gallop < 0 ? 0.028 : 0)),
        rKnee: fromHip(b, 'r', 0.072, 0.135 - (gallop > 0 ? 0.028 : 0)),
        lFoot: [0.34, HUMAN_RIG.floorY - (gallop < 0 ? 0.068 : 0)],
        rFoot: [0.66, HUMAN_RIG.floorY - (gallop > 0 ? 0.068 : 0)],
      });
    }

    case 'rasputin_kick': {
      // Smooth Kazachok alternating kick with crossed arms riding the low bounce
      const kickL = Math.max(0, s);
      const kickR = Math.max(0, -s);
      const b = base((kickL - kickR) * 0.028, 0.055, (kickR - kickL) * 0.02);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.062, 0.1),
        rElbow: fromSh(b, 'r', 0.062, 0.1),
        lHand: fromSh(b, 'r', -0.038, 0.095),
        rHand: fromSh(b, 'l', 0.038, 0.112),
        lKnee: fromHip(b, 'l', -0.06 - kickL * 0.08, 0.14 - kickL * 0.05),
        rKnee: fromHip(b, 'r', 0.06 + kickR * 0.08, 0.14 - kickR * 0.05),
        lFoot: [0.4 - kickL * 0.16, HUMAN_RIG.floorY - kickL * 0.175],
        rFoot: [0.6 + kickR * 0.16, HUMAN_RIG.floorY - kickR * 0.175],
      });
    }

    case 'ymca_y': {
      const b = base(0, pulse * 0.022, s * 0.018);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.082, -0.098),
        rElbow: fromSh(b, 'r', 0.082, -0.098),
        lHand: fromSh(b, 'l', -0.175, -0.195),
        rHand: fromSh(b, 'r', 0.175, -0.195),
      });
    }

    case 'ymca_m': {
      const b = base(0, pulse * 0.022, s * 0.018);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.118, -0.072),
        rElbow: fromSh(b, 'r', 0.118, -0.072),
        lHand: [b.head[0] - 0.048, b.head[1] - 0.052],
        rHand: [b.head[0] + 0.048, b.head[1] - 0.052],
      });
    }

    case 'ymca_c': {
      // Natural clean C-shape to the left without elbow colliding with head!
      const b = base(-0.022, pulse * 0.022, 0.024);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.135, -0.025),
        lHand: fromSh(b, 'l', -0.055, -0.145),
        rElbow: fromSh(b, 'r', -0.068, -0.115),
        rHand: [b.head[0] - 0.125, b.head[1] + 0.085],
      });
    }

    case 'ymca_a': {
      const b = base(0, pulse * 0.022, s * 0.018);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.078, -0.108),
        rElbow: fromSh(b, 'r', 0.078, -0.108),
        lHand: [b.head[0] - 0.018, b.head[1] - 0.122],
        rHand: [b.head[0] + 0.018, b.head[1] - 0.122],
      });
    }

    case 'macarena_pose': {
      // Smooth snap-and-hold transitions between the 4 iconic Macarena poses!
      const b = base(0, pulse * 0.024, s * 0.055);
      const stages: PoseCoords[] = [
        // 0: Arms forward
        { ...b, lElbow: fromSh(b, 'l', -0.068, 0.07), rElbow: fromSh(b, 'r', 0.068, 0.07), lHand: fromSh(b, 'l', -0.052, 0.042), rHand: fromSh(b, 'r', 0.052, 0.042) },
        // 1: Crossed hands on opposite shoulders
        { ...b, lElbow: fromSh(b, 'l', -0.105, 0.082), rElbow: fromSh(b, 'r', 0.105, 0.082), lHand: [b.rShoulder[0] - 0.032, b.rShoulder[1] + 0.015], rHand: [b.lShoulder[0] + 0.032, b.lShoulder[1] + 0.015] },
        // 2: Hands on head
        { ...b, lElbow: fromSh(b, 'l', -0.122, -0.065), rElbow: fromSh(b, 'r', 0.122, -0.065), lHand: [b.head[0] - 0.062, b.head[1] - 0.032], rHand: [b.head[0] + 0.062, b.head[1] - 0.032] },
        // 3: Hands on hips
        { ...b, lElbow: fromSh(b, 'l', -0.105, 0.118), rElbow: fromSh(b, 'r', 0.105, 0.118), lHand: fromHip(b, 'l', -0.018, 0.004), rHand: fromHip(b, 'r', 0.018, 0.004) },
      ];
      const { idx, prevIdx, blend } = getSteppedStage(t, 4, 0.34);
      return finalize(blendPoseSimple(stages[prevIdx], stages[idx], blend));
    }

    case 't_open_step': {
      const shift = s * 0.05;
      const b = base(shift, pulse * 0.022, shift * 0.38);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.132, 0.015),
        rElbow: fromSh(b, 'r', 0.132, 0.015),
        lHand: fromSh(b, 'l', -0.252, -0.005),
        rHand: fromSh(b, 'r', 0.252, -0.005),
        lFoot: [0.355, HUMAN_RIG.floorY],
        rFoot: [0.645, HUMAN_RIG.floorY],
      });
    }

    case 'moonwalk_slide': {
      const glide = s * 0.075;
      const b = base(glide, Math.abs(c) * 0.018, -glide * 0.34);
      return finalize({
        ...b,
        torsoLean: -s * 0.14,
        lElbow: fromSh(b, 'l', -0.095, 0.088),
        lHand: fromSh(b, 'l', -0.155, -0.012),
        rElbow: fromSh(b, 'r', 0.088, 0.112),
        rHand: fromHip(b, 'r', 0.025, 0.005),
        lKnee: fromHip(b, 'l', -0.025, 0.155 - Math.max(0, s) * 0.032),
        rKnee: fromHip(b, 'r', 0.025, 0.155 - Math.max(0, -s) * 0.032),
        lFoot: [0.36 + glide * 0.55, HUMAN_RIG.floorY],
        rFoot: [0.64 + glide * 0.55, HUMAN_RIG.floorY],
      });
    }

    case 'robot_pop': {
      // Crisp mechanical snap-and-hold (fast easeOut without raw instant teleport!)
      const { idx, prevIdx, blend } = getSteppedStage(t, 4, 0.18);
      const b = base(0, idx % 2 === 0 ? 0.012 : 0.028, 0);
      const stages: PoseCoords[] = [
        { ...b, lElbow: fromSh(b, 'l', -0.132, 0.005), lHand: fromSh(b, 'l', -0.132, -0.125), rElbow: fromSh(b, 'r', 0.132, 0.005), rHand: fromSh(b, 'r', 0.255, 0.005) },
        { ...b, lElbow: fromSh(b, 'l', -0.132, 0.005), lHand: fromSh(b, 'l', -0.255, 0.005), rElbow: fromSh(b, 'r', 0.132, 0.005), rHand: fromSh(b, 'r', 0.132, -0.125) },
        { ...b, lElbow: fromSh(b, 'l', -0.125, 0.098), lHand: fromSh(b, 'l', 0.005, 0.098), rElbow: fromSh(b, 'r', 0.132, 0.005), rHand: fromSh(b, 'r', 0.132, -0.125) },
        { ...b, lElbow: fromSh(b, 'l', -0.132, 0.005), lHand: fromSh(b, 'l', -0.132, -0.125), rElbow: fromSh(b, 'r', 0.125, 0.098), rHand: fromSh(b, 'r', -0.005, 0.098) },
      ];
      return finalize(blendPoseSimple(stages[prevIdx], stages[idx], blend));
    }

    case 'shuffle_feet': {
      const fast = Math.sin(t * Math.PI * 8);
      const b = base(fast * 0.032, Math.abs(fast) * 0.03, fast * 0.038);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.092, 0.095),
        rElbow: fromSh(b, 'r', 0.092, 0.095),
        lHand: fromSh(b, 'l', -0.015 + fast * 0.035, 0.055),
        rHand: fromSh(b, 'r', 0.015 + fast * 0.035, 0.055),
        lKnee: fromHip(b, 'l', -0.06 + fast * 0.05, 0.15 - Math.max(0, fast) * 0.038),
        rKnee: fromHip(b, 'r', 0.06 + fast * 0.05, 0.15 - Math.max(0, -fast) * 0.038),
        lFoot: [0.33 + fast * 0.08, HUMAN_RIG.floorY - Math.max(0, fast) * 0.052],
        rFoot: [0.67 + fast * 0.08, HUMAN_RIG.floorY - Math.max(0, -fast) * 0.052],
      });
    }

    case 'heart_bloom': {
      const open = 0.012 + absS * 0.022;
      const b = base(0, pulse * 0.024, s * 0.032);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.105 - open, -0.092),
        rElbow: fromSh(b, 'r', 0.105 + open, -0.092),
        lHand: [b.head[0] - 0.016, b.head[1] - 0.095 + absS * 0.018],
        rHand: [b.head[0] + 0.016, b.head[1] - 0.095 + absS * 0.018],
        lFoot: [0.38, HUMAN_RIG.floorY],
        rFoot: [0.62, HUMAN_RIG.floorY],
      });
    }

    case 'samba_spin': {
      const swirl = Math.sin(t * Math.PI * 4);
      const b = base(Math.cos(t * Math.PI * 4) * 0.03, pulse * 0.03, swirl * 0.072);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.125, -0.012 + swirl * 0.035),
        rElbow: fromSh(b, 'r', 0.125, -0.012 - swirl * 0.035),
        lHand: fromSh(b, 'l', -0.225, -0.075 + swirl * 0.055),
        rHand: fromSh(b, 'r', 0.225, -0.075 - swirl * 0.055),
        lKnee: fromHip(b, 'l', -0.045, 0.155),
        rKnee: fromHip(b, 'r', 0.045, 0.155),
      });
    }

    case 'superman_fly': {
      const blendR = 0.5 + 0.5 * Math.tanh(s * 3.0);
      const b = base((blendR - 0.5) * 0.075, 0.015, -(blendR - 0.5) * 0.095);
      return finalize({
        ...b,
        torsoLean: (blendR - 0.5) * 0.36,
        lElbow: lerpPair(fromSh(b, 'l', -0.1, -0.092), fromSh(b, 'l', -0.092, 0.108), blendR),
        lHand: lerpPair(fromSh(b, 'l', -0.2, -0.185), fromSh(b, 'l', -0.145, 0.205), blendR),
        rElbow: lerpPair(fromSh(b, 'r', 0.092, 0.108), fromSh(b, 'r', 0.1, -0.092), blendR),
        rHand: lerpPair(fromSh(b, 'r', 0.145, 0.205), fromSh(b, 'r', 0.2, -0.185), blendR),
        lFoot: [0.325, HUMAN_RIG.floorY],
        rFoot: [0.675, HUMAN_RIG.floorY],
      });
    }

    case 'wave_roll': {
      const wL = Math.sin(t * Math.PI * 2) * 0.085;
      const wR = Math.sin(t * Math.PI * 2 - 1.35) * 0.085;
      const b = base(wL * 0.16, pulse * 0.02, wR * 0.36);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.125, 0.032 - wL * 0.9),
        rElbow: fromSh(b, 'r', 0.125, 0.032 - wR * 0.9),
        lHand: fromSh(b, 'l', -0.242, -0.015 - wL * 1.25),
        rHand: fromSh(b, 'r', 0.242, -0.015 - wR * 1.25),
      });
    }

    case 'victory_v': {
      const jump = absS * 0.065;
      const b = base(0, -jump, 0);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.092, -0.092),
        rElbow: fromSh(b, 'r', 0.092, -0.092),
        lHand: fromSh(b, 'l', -0.182, -0.192),
        rHand: fromSh(b, 'r', 0.182, -0.192),
        lKnee: fromHip(b, 'l', -0.075, 0.15),
        rKnee: fromHip(b, 'r', 0.075, 0.15),
        lFoot: [0.295, HUMAN_RIG.floorY - jump],
        rFoot: [0.705, HUMAN_RIG.floorY - jump],
      });
    }

    case 'star_jump':
    default: {
      const jump = absS * 0.058;
      const b = base(0, -jump, 0);
      return finalize({
        ...b,
        lElbow: fromSh(b, 'l', -0.112, -0.078),
        rElbow: fromSh(b, 'r', 0.112, -0.078),
        lHand: fromSh(b, 'l', -0.215, -0.168),
        rHand: fromSh(b, 'r', 0.215, -0.168),
        lKnee: fromHip(b, 'l', -0.095, 0.145),
        rKnee: fromHip(b, 'r', 0.095, 0.145),
        lFoot: [0.265, HUMAN_RIG.floorY - jump * 1.08],
        rFoot: [0.735, HUMAN_RIG.floorY - jump * 1.08],
      });
    }
  }
}

function clamp01(n: number, min = 0.04, max = 0.96): number {
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(min, Math.min(max, n));
}

function lerpPair(a: [number, number], b: [number, number], t: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Expands a compact video-extracted pose frame into a full 13-joint anatomical skeleton
 * compatible with CoachCanvas and MediaPipe similarity scoring.
 */
export function expandCustomPoseFrame(frame: CustomPoseFrame): PoseCoords {
  const hipShift = Math.max(-0.12, Math.min(0.12, Number(frame.hipShift) || 0));
  const torsoLean = Math.max(-0.2, Math.min(0.2, Number(frame.torsoLean) || 0));
  const shShift = hipShift * 0.46 + torsoLean * 0.28;
  const shTilt = hipShift * 0.3 + torsoLean * 0.14;
  const shY = 0.295;
  const hipY = 0.525;

  return enforceHumanProportions(
    {
      torsoLean,
      hipShift,
      head: [clamp01(0.5 + shShift * 1.12 + torsoLean * 0.14, 0.2, 0.8), shY - HUMAN_RIG.neckLen],
      lShoulder: [clamp01(0.5 - HUMAN_RIG.shoulderHalf + shShift, 0.18, 0.68), clamp01(shY + shTilt, 0.18, 0.42)],
      rShoulder: [clamp01(0.5 + HUMAN_RIG.shoulderHalf + shShift, 0.32, 0.82), clamp01(shY - shTilt, 0.18, 0.42)],
      lElbow: [clamp01(frame.lElbow[0]), clamp01(frame.lElbow[1])],
      rElbow: [clamp01(frame.rElbow[0]), clamp01(frame.rElbow[1])],
      lHand: [clamp01(frame.lHand[0]), clamp01(frame.lHand[1])],
      rHand: [clamp01(frame.rHand[0]), clamp01(frame.rHand[1])],
      lHip: [clamp01(0.5 - HUMAN_RIG.hipHalf + hipShift, 0.22, 0.7), hipY],
      rHip: [clamp01(0.5 + HUMAN_RIG.hipHalf + hipShift, 0.3, 0.78), hipY],
      lKnee: [clamp01(frame.lKnee[0]), clamp01(frame.lKnee[1], 0.5, 0.82)],
      rKnee: [clamp01(frame.rKnee[0]), clamp01(frame.rKnee[1], 0.5, 0.82)],
      lFoot: [clamp01(frame.lFoot[0]), clamp01(frame.lFoot[1], 0.66, 0.92)],
      rFoot: [clamp01(frame.rFoot[0]), clamp01(frame.rFoot[1], 0.66, 0.92)],
    },
    true
  );
}

/**
 * Smoothly swings between start and end video-extracted keyframes with a crisp Just Dance
 * beat accent (punchy transition into each key pose + expressive micro-bounce + IK bone lock).
 */
export function interpolateCustomPose(custom: CustomStepPose, phase: number): PoseCoords {
  const rawCos = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  const ease = rawCos * rawCos * (3 - 2 * rawCos);
  const bounce = Math.pow(Math.abs(Math.sin(phase * Math.PI * 2)), 1.5) * 0.02;
  const a = expandCustomPoseFrame(custom.start);
  const b = expandCustomPoseFrame(custom.end);
  const shiftY = (p: [number, number], k: number): [number, number] => [p[0], clamp01(p[1] + bounce * k, 0.04, 0.94)];
  return enforceHumanProportions(
    {
      torsoLean: a.torsoLean + (b.torsoLean - a.torsoLean) * ease,
      hipShift: a.hipShift + (b.hipShift - a.hipShift) * ease,
      head: shiftY(lerpPair(a.head, b.head, ease), 1.0),
      lShoulder: shiftY(lerpPair(a.lShoulder, b.lShoulder, ease), 0.95),
      rShoulder: shiftY(lerpPair(a.rShoulder, b.rShoulder, ease), 0.95),
      lElbow: shiftY(lerpPair(a.lElbow, b.lElbow, ease), 0.82),
      rElbow: shiftY(lerpPair(a.rElbow, b.rElbow, ease), 0.82),
      lHand: shiftY(lerpPair(a.lHand, b.lHand, ease), 0.72),
      rHand: shiftY(lerpPair(a.rHand, b.rHand, ease), 0.72),
      lHip: shiftY(lerpPair(a.lHip, b.lHip, ease), 0.65),
      rHip: shiftY(lerpPair(a.rHip, b.rHip, ease), 0.65),
      lKnee: shiftY(lerpPair(a.lKnee, b.lKnee, ease), 0.25),
      rKnee: shiftY(lerpPair(a.rKnee, b.rKnee, ease), 0.25),
      lFoot: lerpPair(a.lFoot, b.lFoot, ease),
      rFoot: lerpPair(a.rFoot, b.rFoot, ease),
    },
    true
  );
}

/**
 * Returns the exact pose for a step: real video-extracted customPose when available,
 * otherwise falls back to the built-in MoveId keyframe library.
 */
export function resolveStepPose(step: ChoreographyStep | undefined, phase: number): PoseCoords {
  if (step?.customPose?.start && step?.customPose?.end) {
    return interpolateCustomPose(step.customPose, phase);
  }
  return getMovePose(step?.move ?? 'step_touch_clap', phase);
}

/**
 * Converts a live MediaPipe 33-landmark skeleton from a real video dancer into
 * normalized CoachCanvas coordinates centered around the dancer's torso.
 */
export function landmarksToPoseCoords(
  lm: NormalizedLandmark[] | null | undefined,
  mirror = false
): PoseCoords | null {
  if (!lm || lm.length < 29) return null;
  const ls = lm[11];
  const rs = lm[12];
  const lh = lm[23];
  const rh = lm[24];
  if (!ls || !rs || !lh || !rh) return null;
  if ((ls.visibility ?? 1) < 0.25 || (rs.visibility ?? 1) < 0.25) return null;

  const midHipX = (lh.x + rh.x) * 0.5;
  const midHipY = (lh.y + rh.y) * 0.5;
  const midShX = (ls.x + rs.x) * 0.5;
  const midShY = (ls.y + rs.y) * 0.5;
  const torsoH = Math.max(0.08, Math.hypot(midShX - midHipX, midShY - midHipY));
  const scale = 0.26 / torsoH;

  const map = (idx: number, fallback: [number, number]): [number, number] => {
    const pt = lm[idx];
    if (!pt || (pt.visibility ?? 1) < 0.18) return fallback;
    const dx = (pt.x - midHipX) * scale * (mirror ? -1 : 1);
    const dy = (pt.y - midHipY) * scale;
    return [clamp01(0.5 + dx, 0.06, 0.94), clamp01(0.54 + dy, 0.04, 0.92)];
  };

  const head = map(0, [0.5, 0.16]);
  const lShoulderRaw = map(11, [0.39, 0.28]);
  const rShoulderRaw = map(12, [0.61, 0.28]);
  const lElbowRaw = map(13, [0.29, 0.39]);
  const rElbowRaw = map(14, [0.71, 0.39]);
  const lHandRaw = map(15, [0.24, 0.5]);
  const rHandRaw = map(16, [0.76, 0.5]);
  const lHipRaw = map(23, [0.42, 0.54]);
  const rHipRaw = map(24, [0.58, 0.54]);
  const lKneeRaw = map(25, [0.4, 0.69]);
  const rKneeRaw = map(26, [0.6, 0.69]);
  const lFootRaw = map(27, [0.38, 0.85]);
  const rFootRaw = map(28, [0.62, 0.85]);

  const lSh = mirror ? rShoulderRaw : lShoulderRaw;
  const rSh = mirror ? lShoulderRaw : rShoulderRaw;
  const lEl = mirror ? rElbowRaw : lElbowRaw;
  const rEl = mirror ? lElbowRaw : rElbowRaw;
  const lHa = mirror ? rHandRaw : lHandRaw;
  const rHa = mirror ? lHandRaw : rHandRaw;
  const lHi = mirror ? rHipRaw : lHipRaw;
  const rHi = mirror ? lHipRaw : rHipRaw;
  const lKn = mirror ? rKneeRaw : lKneeRaw;
  const rKn = mirror ? lKneeRaw : rKneeRaw;
  const lFo = mirror ? rFootRaw : lFootRaw;
  const rFo = mirror ? lFootRaw : rFootRaw;

  const torsoLean = Math.max(-0.22, Math.min(0.22, ((lSh[0] + rSh[0]) * 0.5 - 0.5) * 1.4));
  const hipShift = Math.max(-0.14, Math.min(0.14, (lHi[0] + rHi[0]) * 0.5 - 0.5));

  return {
    head,
    lShoulder: lSh,
    rShoulder: rSh,
    lElbow: lEl,
    rElbow: rEl,
    lHand: lHa,
    rHand: rHa,
    lHip: lHi,
    rHip: rHi,
    lKnee: lKn,
    rKnee: rKn,
    lFoot: lFo,
    rFoot: rFo,
    torsoLean,
    hipShift,
  };
}

/**
 * Compacts a live PoseCoords snapshot into a serializable CustomPoseFrame
 * for storing video-captured choreography in localStorage.
 */
export function poseCoordsToCustomFrame(pose: PoseCoords): CustomPoseFrame {
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    lElbow: [round(pose.lElbow[0]), round(pose.lElbow[1])],
    rElbow: [round(pose.rElbow[0]), round(pose.rElbow[1])],
    lHand: [round(pose.lHand[0]), round(pose.lHand[1])],
    rHand: [round(pose.rHand[0]), round(pose.rHand[1])],
    lKnee: [round(pose.lKnee[0]), round(pose.lKnee[1])],
    rKnee: [round(pose.rKnee[0]), round(pose.rKnee[1])],
    lFoot: [round(pose.lFoot[0]), round(pose.lFoot[1])],
    rFoot: [round(pose.rFoot[0]), round(pose.rFoot[1])],
    hipShift: round(pose.hipShift),
    torsoLean: round(pose.torsoLean),
  };
}
