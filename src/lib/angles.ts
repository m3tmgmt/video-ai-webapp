// Расчёт углов суставов из MediaPipe landmarks
// Step B-04: полная реализация — calculateAngle, calculateJointAngles, calculateJointAngleArray
// Формулы: arctan2 между 3 точками для каждого сустава

import type { IPoseLandmark, IJointAngles, IJointAngle } from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Вспомогательные типы
// ═══════════════════════════════════════════════════════════════

interface Point2D {
  x: number;
  y: number;
}

// ═══════════════════════════════════════════════════════════════
// MediaPipe Landmark индексы (из POSE_LANDMARK_NAMES)
// ═══════════════════════════════════════════════════════════════

const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

// Минимальная видимость для расчёта угла
const VISIBILITY_THRESHOLD = 0.4;

// ═══════════════════════════════════════════════════════════════
// calculateAngle — угол в вершине B (градусы, 0-180)
// ═══════════════════════════════════════════════════════════════

/**
 * Расчёт угла в вершине B, образованного лучами BA и BC
 * @returns угол в градусах (0-180)
 */
export function calculateAngle(
  pointA: Point2D,
  pointB: Point2D,
  pointC: Point2D,
): number {
  const radBA = Math.atan2(pointA.y - pointB.y, pointA.x - pointB.x);
  const radBC = Math.atan2(pointC.y - pointB.y, pointC.x - pointB.x);

  let angle = Math.abs(radBA - radBC) * (180 / Math.PI);

  // Нормализация к 0-180 (внутренний угол)
  if (angle > 180) {
    angle = 360 - angle;
  }

  return angle;
}

// ═══════════════════════════════════════════════════════════════
// Вспомогательные функции
// ═══════════════════════════════════════════════════════════════

/** Средняя точка двух landmarks */
function midpoint(a: IPoseLandmark, b: IPoseLandmark): Point2D {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

/** Все 3 landmark'а достаточно видимы? */
function areVisible(lm: IPoseLandmark[]): boolean {
  return lm.every((l) => l.visibility >= VISIBILITY_THRESHOLD);
}

/** Угол между линией и вертикалью (вниз = 0°) */
function angleToVertical(bottom: Point2D, top: Point2D): number {
  // Вертикаль идёт вниз (y увеличивается), поэтому reference = (0, 1)
  const dx = top.x - bottom.x;
  const dy = top.y - bottom.y;
  // Угол от вертикали (вниз)
  const angle = Math.atan2(dx, -dy) * (180 / Math.PI);
  return Math.abs(angle);
}

/** Боковой наклон — отклонение от вертикали влево/вправо */
function lateralAngle(bottom: Point2D, top: Point2D): number {
  const dx = top.x - bottom.x;
  const dy = bottom.y - top.y; // Инвертируем Y (экранные координаты)
  // Угол от вертикали — положительный = наклон вправо
  return Math.atan2(dx, dy) * (180 / Math.PI);
}

// ═══════════════════════════════════════════════════════════════
// calculateJointAngles — все суставы из 33 landmarks
// ═══════════════════════════════════════════════════════════════

/**
 * Расчёт углов ВСЕХ суставов из MediaPipe landmarks
 * Возвращает структурированный объект IJointAngles
 *
 * Индексы MediaPipe:
 * - Shoulder flexion: hip(23/24) → shoulder(11/12) → elbow(13/14)
 * - Shoulder abduction: r.shoulder/torso → shoulder → elbow
 * - Elbow flexion: shoulder(11/12) → elbow(13/14) → wrist(15/16)
 * - Hip flexion: shoulder(11/12) → hip(23/24) → knee(25/26)
 * - Hip abduction: opposite hip → hip → knee
 * - Knee flexion: hip(23/24) → knee(25/26) → ankle(27/28)
 * - Trunk: midpoint(hips) → midpoint(shoulders) vs vertical
 * - Neck: midpoint(shoulders) → nose vs vertical
 */
export function calculateJointAngles(
  landmarks: IPoseLandmark[],
): IJointAngles | null {
  if (!landmarks || landmarks.length < 33) return null;

  const lm = landmarks;

  // ─── Shoulder flexion ───
  // Угол: hip → shoulder → elbow (движение руки вперёд-вверх)
  const leftShoulderFlexion = areVisible([lm[LM.LEFT_HIP], lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW]])
    ? calculateAngle(lm[LM.LEFT_HIP], lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW])
    : 0;

  const rightShoulderFlexion = areVisible([lm[LM.RIGHT_HIP], lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW]])
    ? calculateAngle(lm[LM.RIGHT_HIP], lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW])
    : 0;

  // ─── Shoulder abduction ───
  // Угол: opposite shoulder → shoulder → elbow (отведение руки в сторону)
  const leftShoulderAbduction = areVisible([lm[LM.RIGHT_SHOULDER], lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW]])
    ? calculateAngle(lm[LM.RIGHT_SHOULDER], lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW])
    : 0;

  const rightShoulderAbduction = areVisible([lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW]])
    ? calculateAngle(lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW])
    : 0;

  // ─── Elbow flexion ───
  // Угол: shoulder → elbow → wrist (сгибание локтя)
  const leftElbowFlexion = areVisible([lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW], lm[LM.LEFT_WRIST]])
    ? calculateAngle(lm[LM.LEFT_SHOULDER], lm[LM.LEFT_ELBOW], lm[LM.LEFT_WRIST])
    : 0;

  const rightElbowFlexion = areVisible([lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW], lm[LM.RIGHT_WRIST]])
    ? calculateAngle(lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_ELBOW], lm[LM.RIGHT_WRIST])
    : 0;

  // ─── Hip flexion ───
  // Угол: shoulder → hip → knee (сгибание бедра)
  const leftHipFlexion = areVisible([lm[LM.LEFT_SHOULDER], lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE]])
    ? calculateAngle(lm[LM.LEFT_SHOULDER], lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE])
    : 0;

  const rightHipFlexion = areVisible([lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE]])
    ? calculateAngle(lm[LM.RIGHT_SHOULDER], lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE])
    : 0;

  // ─── Hip abduction ───
  // Угол: opposite hip → hip → knee (отведение ноги)
  const leftHipAbduction = areVisible([lm[LM.RIGHT_HIP], lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE]])
    ? calculateAngle(lm[LM.RIGHT_HIP], lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE])
    : 0;

  const rightHipAbduction = areVisible([lm[LM.LEFT_HIP], lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE]])
    ? calculateAngle(lm[LM.LEFT_HIP], lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE])
    : 0;

  // ─── Knee flexion ───
  // Угол: hip → knee → ankle (сгибание колена)
  const leftKneeFlexion = areVisible([lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE], lm[LM.LEFT_ANKLE]])
    ? calculateAngle(lm[LM.LEFT_HIP], lm[LM.LEFT_KNEE], lm[LM.LEFT_ANKLE])
    : 0;

  const rightKneeFlexion = areVisible([lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE], lm[LM.RIGHT_ANKLE]])
    ? calculateAngle(lm[LM.RIGHT_HIP], lm[LM.RIGHT_KNEE], lm[LM.RIGHT_ANKLE])
    : 0;

  // ─── Trunk ───
  const hipMid = midpoint(lm[LM.LEFT_HIP], lm[LM.RIGHT_HIP]);
  const shoulderMid = midpoint(lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER]);

  const trunkForwardFlexion = areVisible([lm[LM.LEFT_HIP], lm[LM.RIGHT_HIP], lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER]])
    ? angleToVertical(hipMid, shoulderMid)
    : 0;

  const trunkLateralFlexion = areVisible([lm[LM.LEFT_HIP], lm[LM.RIGHT_HIP], lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER]])
    ? lateralAngle(hipMid, shoulderMid)
    : 0;

  // ─── Neck ───
  const neckFlexion = areVisible([lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER], lm[LM.NOSE]])
    ? angleToVertical(shoulderMid, lm[LM.NOSE])
    : 0;

  const neckLateralFlexion = areVisible([lm[LM.LEFT_SHOULDER], lm[LM.RIGHT_SHOULDER], lm[LM.NOSE]])
    ? lateralAngle(shoulderMid, lm[LM.NOSE])
    : 0;

  return {
    leftShoulder: { flexion: leftShoulderFlexion, abduction: leftShoulderAbduction },
    rightShoulder: { flexion: rightShoulderFlexion, abduction: rightShoulderAbduction },
    leftElbow: { flexion: leftElbowFlexion },
    rightElbow: { flexion: rightElbowFlexion },
    leftHip: { flexion: leftHipFlexion, abduction: leftHipAbduction },
    rightHip: { flexion: rightHipFlexion, abduction: rightHipAbduction },
    leftKnee: { flexion: leftKneeFlexion },
    rightKnee: { flexion: rightKneeFlexion },
    trunk: { forwardFlexion: trunkForwardFlexion, lateralFlexion: trunkLateralFlexion },
    neck: { flexion: neckFlexion, lateralFlexion: neckLateralFlexion },
  };
}

// ═══════════════════════════════════════════════════════════════
// calculateJointAngleArray — массив IJointAngle[] с velocity
// ═══════════════════════════════════════════════════════════════

/** Маппинг jointKey → индексы landmark'ов для проверки видимости */
const JOINT_VISIBILITY_MAP: Record<string, number[]> = {
  leftShoulder_flexion: [LM.LEFT_HIP, LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  leftShoulder_abduction: [LM.RIGHT_SHOULDER, LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  rightShoulder_flexion: [LM.RIGHT_HIP, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  rightShoulder_abduction: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  leftElbow_flexion: [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
  rightElbow_flexion: [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  leftHip_flexion: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE],
  leftHip_abduction: [LM.RIGHT_HIP, LM.LEFT_HIP, LM.LEFT_KNEE],
  rightHip_flexion: [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE],
  rightHip_abduction: [LM.LEFT_HIP, LM.RIGHT_HIP, LM.RIGHT_KNEE],
  leftKnee_flexion: [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
  rightKnee_flexion: [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
};

/**
 * Расчёт массива IJointAngle[] с velocity
 * Вызывается каждый кадр в detection loop
 *
 * @param landmarks - текущие 33 точки MediaPipe
 * @param prevAngles - углы предыдущего кадра (для velocity)
 * @param dtSeconds - время между кадрами (секунды)
 */
export function calculateJointAngleArray(
  landmarks: IPoseLandmark[],
  prevAngles?: IJointAngle[],
  dtSeconds?: number,
): IJointAngle[] {
  const angles = calculateJointAngles(landmarks);
  if (!angles) return [];

  const dt = dtSeconds && dtSeconds > 0 ? dtSeconds : 1 / 30; // Default 30 FPS

  // Создание предыдущих значений для lookup
  const prevMap = new Map<string, number>();
  if (prevAngles) {
    for (const pa of prevAngles) {
      prevMap.set(pa.joint, pa.angle);
    }
  }

  const result: IJointAngle[] = [];

  // Развернуть IJointAngles в массив IJointAngle[]
  const entries: Array<{ joint: string; angle: number; visKey: string }> = [
    { joint: 'leftShoulder_flexion', angle: angles.leftShoulder.flexion, visKey: 'leftShoulder_flexion' },
    { joint: 'leftShoulder_abduction', angle: angles.leftShoulder.abduction, visKey: 'leftShoulder_abduction' },
    { joint: 'rightShoulder_flexion', angle: angles.rightShoulder.flexion, visKey: 'rightShoulder_flexion' },
    { joint: 'rightShoulder_abduction', angle: angles.rightShoulder.abduction, visKey: 'rightShoulder_abduction' },
    { joint: 'leftElbow_flexion', angle: angles.leftElbow.flexion, visKey: 'leftElbow_flexion' },
    { joint: 'rightElbow_flexion', angle: angles.rightElbow.flexion, visKey: 'rightElbow_flexion' },
    { joint: 'leftHip_flexion', angle: angles.leftHip.flexion, visKey: 'leftHip_flexion' },
    { joint: 'leftHip_abduction', angle: angles.leftHip.abduction, visKey: 'leftHip_abduction' },
    { joint: 'rightHip_flexion', angle: angles.rightHip.flexion, visKey: 'rightHip_flexion' },
    { joint: 'rightHip_abduction', angle: angles.rightHip.abduction, visKey: 'rightHip_abduction' },
    { joint: 'leftKnee_flexion', angle: angles.leftKnee.flexion, visKey: 'leftKnee_flexion' },
    { joint: 'rightKnee_flexion', angle: angles.rightKnee.flexion, visKey: 'rightKnee_flexion' },
  ];

  for (const entry of entries) {
    const prevAngle = prevMap.get(entry.joint);
    const velocity = prevAngle !== undefined ? (entry.angle - prevAngle) / dt : 0;

    // Проверка видимости по индексам landmark'ов
    const visIndices = JOINT_VISIBILITY_MAP[entry.visKey];
    const isActive = visIndices
      ? visIndices.every((idx) => landmarks[idx] && landmarks[idx].visibility >= VISIBILITY_THRESHOLD)
      : false;

    result.push({
      joint: entry.joint,
      angle: Math.round(entry.angle * 10) / 10, // Округление до 0.1°
      velocity: Math.round(velocity * 10) / 10,
      isActive,
    });
  }

  return result;
}
