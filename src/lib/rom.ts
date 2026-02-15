// ROM (Range of Motion) задания, замеры и rep tracking
// Step B-04: полная реализация — exercise definitions, RomTracker state machine
// Поток: выбор упражнения → IROMTaskDef → RomTracker → IRepStatus каждый кадр

import type {
  IRomTask,
  IRomResult,
  IJointAngle,
  Exercise,
  IROMTaskDef,
  RepState,
  IRepStatus,
} from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Определения упражнений с нормальными ROM диапазонами
// ═══════════════════════════════════════════════════════════════

export const EXERCISE_DEFINITIONS: Record<Exercise, IROMTaskDef> = {
  shoulder_flexion: {
    exercise: 'shoulder_flexion',
    primaryJoint: 'leftShoulder_flexion',
    movementKey: 'flexion',
    targetRange: [0, 180],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Сгибание плеча',
  },
  shoulder_abduction: {
    exercise: 'shoulder_abduction',
    primaryJoint: 'leftShoulder_abduction',
    movementKey: 'abduction',
    targetRange: [0, 180],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Отведение плеча',
  },
  elbow_flexion: {
    exercise: 'elbow_flexion',
    primaryJoint: 'leftElbow_flexion',
    movementKey: 'flexion',
    targetRange: [0, 150],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Сгибание локтя',
  },
  hip_flexion: {
    exercise: 'hip_flexion',
    primaryJoint: 'leftHip_flexion',
    movementKey: 'flexion',
    targetRange: [0, 120],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Сгибание бедра',
  },
  hip_abduction: {
    exercise: 'hip_abduction',
    primaryJoint: 'leftHip_abduction',
    movementKey: 'abduction',
    targetRange: [0, 45],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Отведение бедра',
  },
  knee_flexion: {
    exercise: 'knee_flexion',
    primaryJoint: 'leftKnee_flexion',
    movementKey: 'flexion',
    targetRange: [0, 140],
    reps: 5,
    restTimeSeconds: 3,
    label: 'Сгибание колена',
  },
};

// ═══════════════════════════════════════════════════════════════
// Маппинг зон боли → упражнения ROM
// ═══════════════════════════════════════════════════════════════

const PAIN_ZONE_TO_EXERCISES: Record<string, Exercise[]> = {
  'shoulder': ['shoulder_flexion', 'shoulder_abduction'],
  'left_shoulder': ['shoulder_flexion', 'shoulder_abduction'],
  'right_shoulder': ['shoulder_flexion', 'shoulder_abduction'],
  'elbow': ['elbow_flexion'],
  'left_elbow': ['elbow_flexion'],
  'right_elbow': ['elbow_flexion'],
  'hip': ['hip_flexion', 'hip_abduction'],
  'left_hip': ['hip_flexion', 'hip_abduction'],
  'right_hip': ['hip_flexion', 'hip_abduction'],
  'knee': ['knee_flexion'],
  'left_knee': ['knee_flexion'],
  'right_knee': ['knee_flexion'],
  'lower_back': ['hip_flexion'],
  'upper_back': ['shoulder_flexion'],
};

// ═══════════════════════════════════════════════════════════════
// createRomTaskQueue — очередь IRomTask из зон боли
// ═══════════════════════════════════════════════════════════════

/**
 * Создание очереди ROM заданий на основе жалоб клиента
 * @param painZones - массив зон боли (e.g. ['left_shoulder', 'knee'])
 * @returns IRomTask[] — очередь для последовательного выполнения
 */
export function createRomTaskQueue(painZones: string[]): IRomTask[] {
  // Если зон нет — вернуть базовый набор (все суставы)
  if (painZones.length === 0) {
    return Object.values(EXERCISE_DEFINITIONS).map((def, i) => ({
      id: `rom-${i + 1}`,
      joint: def.primaryJoint,
      movement: def.movementKey,
      voiceInstruction: getVoiceInstruction(def.exercise),
      normalRange: { min: def.targetRange[0], max: def.targetRange[1] },
      durationSeconds: 5,
      priority: 'medium' as const,
    }));
  }

  // Собрать уникальные упражнения из зон боли
  const exerciseSet = new Set<Exercise>();
  for (const zone of painZones) {
    const exercises = PAIN_ZONE_TO_EXERCISES[zone.toLowerCase()];
    if (exercises) {
      for (const ex of exercises) {
        exerciseSet.add(ex);
      }
    }
  }

  return Array.from(exerciseSet).map((exercise, i) => {
    const def = EXERCISE_DEFINITIONS[exercise];
    return {
      id: `rom-${i + 1}`,
      joint: def.primaryJoint,
      movement: def.movementKey,
      voiceInstruction: getVoiceInstruction(exercise),
      normalRange: { min: def.targetRange[0], max: def.targetRange[1] },
      durationSeconds: 5,
      priority: 'high' as const,
    };
  });
}

/** Голосовая инструкция (русский) */
function getVoiceInstruction(exercise: Exercise): string {
  const instructions: Record<Exercise, string> = {
    shoulder_flexion: 'Поднимите руку вперёд и вверх, насколько можете',
    shoulder_abduction: 'Отведите руку в сторону и вверх, насколько можете',
    elbow_flexion: 'Согните руку в локте, насколько можете',
    hip_flexion: 'Поднимите ногу вперёд, согнув в бедре, насколько можете',
    hip_abduction: 'Отведите ногу в сторону, насколько можете',
    knee_flexion: 'Согните ногу в колене, насколько можете',
  };
  return instructions[exercise];
}

// ═══════════════════════════════════════════════════════════════
// RomTracker — state machine для счёта повторений
// ═══════════════════════════════════════════════════════════════

// Пороги для шумоподавления
const NOISE_THRESHOLD = 3;         // Игнорировать изменения < 3°
const ASCEND_THRESHOLD = 5;        // Начало подъёма: +5° от baseline
const DESCEND_THRESHOLD = 10;      // Переход к спуску: -10° от пика
const COMPLETE_THRESHOLD = 15;     // Завершение: угол < baseline + 15°

/**
 * Stateful трекер повторений для одного упражнения
 * State machine: IDLE → ASCENDING → DESCENDING → COMPLETE → IDLE (repeat)
 */
export class RomTracker {
  private state: RepState = 'IDLE';
  private repsCompleted = 0;
  private peakAngle = 0;
  private baselineAngle = 0;
  private currentAngle = 0;
  private lastStableAngle = 0;
  private readonly task: IROMTaskDef;

  constructor(task: IROMTaskDef) {
    this.task = task;
  }

  /** Получить текущее задание */
  getTask(): IROMTaskDef {
    return this.task;
  }

  /** Сброс трекера */
  reset(): void {
    this.state = 'IDLE';
    this.repsCompleted = 0;
    this.peakAngle = 0;
    this.baselineAngle = 0;
    this.currentAngle = 0;
    this.lastStableAngle = 0;
  }

  /**
   * Обновление состояния (вызывается каждый кадр)
   * @param jointAngles - массив IJointAngle[] из calculateJointAngleArray
   * @returns IRepStatus — текущий статус
   */
  update(jointAngles: IJointAngle[]): IRepStatus {
    // Найти угол нужного сустава
    const jointAngle = jointAngles.find((ja) => ja.joint === this.task.primaryJoint);

    if (!jointAngle || !jointAngle.isActive) {
      return this.buildStatus();
    }

    const newAngle = jointAngle.angle;

    // Шумоподавление: игнорировать мелкие изменения
    if (Math.abs(newAngle - this.lastStableAngle) < NOISE_THRESHOLD) {
      return this.buildStatus();
    }

    this.lastStableAngle = newAngle;
    this.currentAngle = newAngle;

    // ─── State Machine ───

    switch (this.state) {
      case 'IDLE':
        // Запомнить baseline и ждать начала движения вверх
        if (this.baselineAngle === 0) {
          this.baselineAngle = newAngle;
        }
        if (newAngle > this.baselineAngle + ASCEND_THRESHOLD) {
          this.state = 'ASCENDING';
          this.peakAngle = newAngle;
        }
        break;

      case 'ASCENDING':
        // Обновлять пик, ждать начала спуска
        if (newAngle > this.peakAngle) {
          this.peakAngle = newAngle;
        }
        if (newAngle < this.peakAngle - DESCEND_THRESHOLD) {
          this.state = 'DESCENDING';
        }
        break;

      case 'DESCENDING':
        // Ждать возврата к baseline
        if (newAngle <= this.baselineAngle + COMPLETE_THRESHOLD) {
          this.state = 'COMPLETE';
          this.repsCompleted++;
          // Автосброс для следующего повторения
          this.peakAngle = 0;
          this.baselineAngle = newAngle;
          // Если все reps завершены — остаёмся в COMPLETE
          if (this.repsCompleted < this.task.reps) {
            this.state = 'IDLE';
          }
        }
        break;

      case 'COMPLETE':
        // Все повторения завершены — ничего не делаем
        break;
    }

    return this.buildStatus();
  }

  /** Собрать IRepStatus */
  private buildStatus(): IRepStatus {
    const targetMax = this.task.targetRange[1];
    const progress = targetMax > 0
      ? Math.min(1, Math.max(0, this.currentAngle / targetMax))
      : 0;

    return {
      state: this.state,
      currentAngle: this.currentAngle,
      peakAngle: this.peakAngle,
      repsCompleted: this.repsCompleted,
      totalReps: this.task.reps,
      progress,
    };
  }
}

// ═══════════════════════════════════════════════════════════════
// measureRom — итоговый замер ROM (обновлённый)
// ═══════════════════════════════════════════════════════════════

/**
 * Создание IRomResult из трекера
 * Вызывается после завершения всех повторений
 */
export function createRomResult(
  task: IRomTask,
  peakAngle: number,
  stability: number,
  fps: number,
): IRomResult {
  const isNormal = peakAngle >= task.normalRange.min && peakAngle <= task.normalRange.max;
  const normalMid = (task.normalRange.min + task.normalRange.max) / 2;
  const deviationPercent = normalMid > 0
    ? Math.round(Math.abs(peakAngle - normalMid) / normalMid * 100)
    : 0;

  return {
    taskId: task.id,
    joint: task.joint,
    movement: task.movement,
    degrees: Math.round(peakAngle),
    normalRange: task.normalRange,
    isNormal,
    deviationPercent,
    confidence: stability > 0.8 ? 0.9 : stability > 0.5 ? 0.7 : 0.5,
    fps,
    stability,
    measuredAt: new Date(),
  };
}
