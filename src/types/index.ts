// Типы Video AI Web App
// Источник контрактов: packages/shared/src/types/video-ai.ts (ЗАМОРОЖЕН!)
// Локальная копия для scaffold — при интеграции с monorepo заменить на import из @plemya/shared

// ═══════════════════════════════════════════════════════════════
// VIDEO AI STATE
// ═══════════════════════════════════════════════════════════════

/** Этапы Video AI flow */
export type VideoAiStage =
  | 'camera_setup'
  | 'calibration'
  | 'recording'
  | 'rom_measurement'
  | 'processing'
  | 'review'
  | 'completed'
  | 'error';

/** Страница приложения (для state-based роутинга) */
export type AppPage = 'setup' | 'recording' | 'results' | 'dashboard';

/** URL параметры из Mini App */
export interface IUrlParams {
  syncId: string | null;
  userId: string | null;
  assessmentId: string | null;
}

// ═══════════════════════════════════════════════════════════════
// MEDIAPIPE POSE
// ═══════════════════════════════════════════════════════════════

/** Точка MediaPipe Pose Landmarker */
export interface IPoseLandmark {
  index: number;
  name: string;
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** Названия 33 точек MediaPipe Pose */
export const POSE_LANDMARK_NAMES = [
  'nose', 'left_eye_inner', 'left_eye', 'left_eye_outer',
  'right_eye_inner', 'right_eye', 'right_eye_outer',
  'left_ear', 'right_ear',
  'mouth_left', 'mouth_right',
  'left_shoulder', 'right_shoulder',
  'left_elbow', 'right_elbow',
  'left_wrist', 'right_wrist',
  'left_pinky', 'right_pinky',
  'left_index', 'right_index',
  'left_thumb', 'right_thumb',
  'left_hip', 'right_hip',
  'left_knee', 'right_knee',
  'left_ankle', 'right_ankle',
  'left_heel', 'right_heel',
  'left_foot_index', 'right_foot_index',
] as const;

/** Рассчитанные углы суставов */
export interface IJointAngles {
  leftShoulder: { flexion: number; abduction: number };
  rightShoulder: { flexion: number; abduction: number };
  leftElbow: { flexion: number };
  rightElbow: { flexion: number };
  leftHip: { flexion: number; abduction: number };
  rightHip: { flexion: number; abduction: number };
  leftKnee: { flexion: number };
  rightKnee: { flexion: number };
  trunk: { forwardFlexion: number; lateralFlexion: number };
  neck: { flexion: number; lateralFlexion: number };
}

// ═══════════════════════════════════════════════════════════════
// ROM (Range of Motion)
// ═══════════════════════════════════════════════════════════════

/** Задание на ROM замер */
export interface IRomTask {
  id: string;
  joint: string;
  movement: string;
  voiceInstruction: string;
  normalRange: { min: number; max: number };
  durationSeconds: number;
  priority: 'high' | 'medium' | 'low';
}

/** Результат ROM замера */
export interface IRomResult {
  taskId: string;
  joint: string;
  movement: string;
  degrees: number;
  normalRange: { min: number; max: number };
  isNormal: boolean;
  deviationPercent: number;
  confidence: number;
  fps: number;
  stability: number;
  measuredAt: Date;
}

// ═══════════════════════════════════════════════════════════════
// CAMERA SETUP STATE
// ═══════════════════════════════════════════════════════════════

/** Состояние камеры */
export type CameraStatus =
  | 'idle'           // Ещё не запрашивали
  | 'requesting'     // getUserMedia() в процессе
  | 'active'         // Стрим активен, превью показывается
  | 'denied'         // Пользователь отклонил доступ
  | 'not_supported'  // API не поддерживается браузером
  | 'error';         // Другая ошибка

/** Результат проверки качества камеры */
export interface ICameraQuality {
  width: number;
  height: number;
  fps: number;
  isResolutionOk: boolean;  // >= 480p
  isFpsOk: boolean;         // >= 15 FPS
}

/** Информация о камере */
export interface ICameraDevice {
  deviceId: string;
  label: string;
}

// ═══════════════════════════════════════════════════════════════
// JOINT ANGLES (B-04: ROM Task System)
// ═══════════════════════════════════════════════════════════════

/** Один угол сустава (элемент массива для итерации/ROM) */
export interface IJointAngle {
  /** Название сустава (e.g. 'leftElbow', 'rightKnee') */
  joint: string;
  /** Текущий угол (градусы, 0-180) */
  angle: number;
  /** Скорость изменения угла (градусы/сек) */
  velocity: number;
  /** Сустав видим (visibility > threshold) */
  isActive: boolean;
}

/** Состояние счёта повторений (state machine) */
export type RepState = 'IDLE' | 'ASCENDING' | 'DESCENDING' | 'COMPLETE';

/** Статус отслеживания повторения */
export interface IRepStatus {
  /** Текущее состояние state machine */
  state: RepState;
  /** Текущий угол (градусы) */
  currentAngle: number;
  /** Пиковый угол в текущем повторении */
  peakAngle: number;
  /** Завершённых повторений */
  repsCompleted: number;
  /** Всего повторений */
  totalReps: number;
  /** Прогресс текущего повторения (0-1) */
  progress: number;
}

/** Тип упражнения ROM */
export type Exercise =
  | 'shoulder_flexion'
  | 'shoulder_abduction'
  | 'elbow_flexion'
  | 'hip_flexion'
  | 'hip_abduction'
  | 'knee_flexion';

/** Определение ROM задания (расширенное, для системы задач) */
export interface IROMTaskDef {
  /** Тип упражнения */
  exercise: Exercise;
  /** Ключ сустава в IJointAngles (e.g. 'leftShoulder') */
  primaryJoint: string;
  /** Ключ движения (flexion | abduction) */
  movementKey: string;
  /** Целевой диапазон [minDeg, maxDeg] */
  targetRange: [number, number];
  /** Количество повторений */
  reps: number;
  /** Время отдыха между подходами (сек) */
  restTimeSeconds: number;
  /** Название на русском для UI */
  label: string;
}

// ═══════════════════════════════════════════════════════════════
// ROM ANALYTICS (B-05: ROM Measurement Logic + Analytics)
// ═══════════════════════════════════════════════════════════════

/** Агрегированные данные замера одного упражнения (все повторения) */
export interface IROMMeasurement {
  /** ID сессии (session_sync_id) */
  sessionId: string;
  /** Ключ сустава (e.g. 'leftShoulder_flexion') */
  joint: string;
  /** Timestamp начала замера (ms) */
  timestamp: number;
  /** Все семплированные углы (каждый кадр) */
  angles: number[];
  /** Пиковый угол каждого повторения */
  peaks: number[];
  /** ROM каждого повторения (peak - baseline) */
  roms: number[];
  /** Средний ROM по всем повторениям */
  avgROM: number;
  /** Confidence каждого семпла (0-1) */
  confidence: number[];
}

/** Аналитика всей сессии (все упражнения) */
export interface ISessionAnalytics {
  /** ID сессии */
  sessionId: string;
  /** Замеры по каждому упражнению */
  measurements: IROMMeasurement[];
  /** Общее качество данных (0-1) */
  overallQuality: number;
  /** Timestamp завершения */
  timestamp: number;
  /** Длительность сессии (мс) */
  durationMs: number;
}

/** Результат сравнения с baseline */
export interface IBaselineComparison {
  /** Изменение ROM в градусах (положительное = улучшение) */
  improvement: number;
  /** Процент изменения */
  improvementPercent: number;
  /** Уверенность в сравнении (0-1) */
  confidence: number;
  /** Обратная связь на русском */
  feedback: string;
}

/** Кадр данных для ROM анализа (собирается в detection loop) */
export interface IRomFrame {
  /** Угол сустава (градусы) */
  angle: number;
  /** Уверенность детекции (visibility, 0-1) */
  confidence: number;
  /** Timestamp кадра (ms) */
  timestamp: number;
}

// ═══════════════════════════════════════════════════════════════
// PERFORMANCE MONITORING (B-06: FPS Monitor + Optimization)
// ═══════════════════════════════════════════════════════════════

/** Метрики одного кадра (LOW overhead — собирается КАЖДЫЙ кадр) */
export interface IFrameMetrics {
  /** Порядковый номер кадра в текущей сессии */
  frameId: number;
  /** Текущий rolling average FPS (за последние 60 кадров) */
  fps: number;
  /** Время детекции позы (мс) — detectPose() */
  detectionTimeMs: number;
  /** Время рендеринга (мс) — requestAnimationFrame delta */
  renderTimeMs: number;
  /** Использование GPU (0-1, estimated) */
  gpuUtilization: number;
  /** Использование памяти (MB, из performance.memory если доступно) */
  memoryUsageMb: number;
  /** Timestamp кадра */
  timestamp: number;
}

/** Событие просадки FPS (frame drop) */
export interface IFrameDrop {
  /** Timestamp начала просадки */
  timestamp: number;
  /** Длительность gap между кадрами (мс, >100ms = drop) */
  gapMs: number;
  /** FPS в момент просадки */
  fpsAtDrop: number;
}

/** Уровень качества для адаптивной оптимизации */
export type QualityLevel = 'high' | 'medium' | 'low' | 'minimal';

/** Конфигурация адаптивного качества */
export interface IAdaptiveQualityConfig {
  /** Текущий уровень */
  level: QualityLevel;
  /** Использовать GPU delegate */
  useGpu: boolean;
  /** Целевое разрешение видео */
  targetResolution: 360 | 480 | 720;
  /** Пропускать кадры (1 = каждый, 2 = каждый второй) */
  frameSkip: number;
  /** Описание для UI */
  label: string;
}

/** Агрегированная статистика для dashboard */
export interface IPerformanceStats {
  /** Rolling average FPS */
  avgFps: number;
  /** Минимальный FPS за окно */
  minFps: number;
  /** Максимальный FPS за окно */
  maxFps: number;
  /** Среднее время детекции (мс) */
  avgDetectionTimeMs: number;
  /** Среднее GPU utilization (0-1) */
  avgGpuUtilization: number;
  /** Текущая память (MB) */
  currentMemoryMb: number;
  /** Количество frame drops за сессию */
  totalFrameDrops: number;
  /** Текущий уровень качества */
  qualityLevel: QualityLevel;
  /** Предупреждения */
  warnings: IPerformanceWarning[];
}

/** Предупреждение о производительности */
export interface IPerformanceWarning {
  /** Тип предупреждения */
  type: 'frame_drop' | 'gpu_unavailable' | 'memory_high' | 'fps_low';
  /** Сообщение */
  message: string;
  /** Severity */
  severity: 'info' | 'warning' | 'critical';
  /** Timestamp */
  timestamp: number;
}

// ═══════════════════════════════════════════════════════════════
// SESSION SYNC — Video AI producer side (B-06)
// ═══════════════════════════════════════════════════════════════

/** Статус синхронизации */
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

/** Элемент offline очереди */
export interface ISyncQueueItem {
  /** Уникальный ID */
  id: string;
  /** Тип события */
  type: SessionSyncEventType;
  /** Payload */
  payload: unknown;
  /** Количество попыток отправки */
  retries: number;
  /** Timestamp создания */
  createdAt: number;
}

/** Типы событий синхронизации (локальная копия shared контракта) */
export type SessionSyncEventType =
  | 'session_created'
  | 'session_updated'
  | 'session_completed'
  | 'channel_connected'
  | 'channel_disconnected'
  | 'intake_completed'
  | 'body_map_updated'
  | 'photo_uploaded'
  | 'photo_analyzed'
  | 'video_started'
  | 'pose_detected'
  | 'rom_measured'
  | 'video_completed'
  | 'test_result_added'
  | 'assessment_generated'
  | 'plan_generated'
  | 'plan_approved'
  | 'bot_copilot_query'
  | 'bot_notification_sent'
  | 'bot_dialog_update';

/** Событие синхронизации (совпадает с shared/types/session-sync.ts) */
export interface ISessionSyncEvent {
  /** ID синхронизации */
  sessionSyncId: string;
  /** Откуда пришло событие */
  source: 'mini_app' | 'video_ai' | 'bot' | 'manual';
  /** Тип события */
  type: SessionSyncEventType;
  /** Payload (зависит от type) */
  payload: unknown;
  /** Timestamp */
  timestamp: number;
}

// ═══════════════════════════════════════════════════════════════
// DASHBOARD — ROM Scheduling + AI Coaching (B-08)
// Локальная копия из packages/shared/src/types/rom-schedule.ts
// ═══════════════════════════════════════════════════════════════

/** Расписание ROM замера */
export interface IRomSchedule {
  id: string;
  userId: string;
  clientId: string | null;
  joint: string;
  exercise: string;
  frequencyDays: number;
  lastMeasuredAt: string | null;
  nextDueAt: string;
  weekNumber: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Результат AI coaching анализа */
export interface IRomCoachingResult {
  improvement: string;
  nextSteps: string[];
  insights: string;
  milestones: IRomMilestone[];
  weekOverWeek: IWeekComparison | null;
  confidence: number;
  source: 'groq' | 'rule_based' | 'hardcoded';
}

/** ROM milestone */
export interface IRomMilestone {
  type: string;
  label: string;
  achievedAt: string;
  degrees?: number;
}

/** Сравнение неделя-к-неделе */
export interface IWeekComparison {
  currentWeekAvg: number;
  previousWeekAvg: number;
  changeDegrees: number;
  changePercent: number;
}

/** Точка графика ROM тренда */
export interface IRomTrendPoint {
  date: string;
  degrees: number;
  joint: string;
  confidence: number;
  isNormal: boolean;
  milestone?: string;
}
