// MediaPipe Pose Landmarker — инициализация и детекция
// Step B.3: полная реализация с GPU→CPU fallback, retry, cleanup

import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { POSE_LANDMARK_NAMES, type IPoseLandmark } from '../types/index.ts';

/** Статус инициализации MediaPipe */
export interface IMediaPipeStatus {
  ready: boolean;
  loading: boolean;
  error: string | null;
}

// ─── Singleton PoseLandmarker instance ───
let landmarker: PoseLandmarker | null = null;

// CDN пути (версия пиннится к установленному пакету)
const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

// Количество попыток загрузки модели
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

/**
 * Задержка между попытками
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Создание PoseLandmarker с указанным delegate
 */
async function createLandmarker(
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  delegateType: 'GPU' | 'CPU',
): Promise<PoseLandmarker> {
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_URL,
      delegate: delegateType,
    },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

/**
 * Инициализация PoseLandmarker с WASM backend
 * GPU → CPU fallback, retry до 3 раз при ошибке загрузки модели
 */
export async function initPoseLandmarker(): Promise<IMediaPipeStatus> {
  // Уже инициализирован
  if (landmarker) {
    return { ready: true, loading: false, error: null };
  }

  console.log('[MediaPipe] Инициализация...');

  // Загрузка WASM
  let vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
  try {
    vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[MediaPipe] WASM не поддерживается:', msg);
    return { ready: false, loading: false, error: `WASM не поддерживается: ${msg}` };
  }

  // Попытка GPU → fallback CPU, с retry
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    // Сначала GPU
    try {
      console.log(`[MediaPipe] Попытка ${attempt}/${MAX_RETRIES}: GPU delegate`);
      landmarker = await createLandmarker(vision, 'GPU');
      console.log('[MediaPipe] Инициализация завершена (GPU)');
      return { ready: true, loading: false, error: null };
    } catch (gpuErr) {
      console.warn('[MediaPipe] GPU delegate не удался:', gpuErr);
    }

    // Fallback на CPU
    try {
      console.log(`[MediaPipe] Попытка ${attempt}/${MAX_RETRIES}: CPU delegate (fallback)`);
      landmarker = await createLandmarker(vision, 'CPU');
      console.log('[MediaPipe] Инициализация завершена (CPU fallback)');
      return { ready: true, loading: false, error: null };
    } catch (cpuErr) {
      console.warn(`[MediaPipe] CPU delegate не удался (попытка ${attempt}):`, cpuErr);
    }

    // Задержка перед следующей попыткой
    if (attempt < MAX_RETRIES) {
      await delay(RETRY_DELAY_MS);
    }
  }

  return {
    ready: false,
    loading: false,
    error: `Не удалось загрузить модель после ${MAX_RETRIES} попыток`,
  };
}

/**
 * Обработка видеокадра → 33 точки IPoseLandmark[]
 * Конвертирует NormalizedLandmark[] из MediaPipe в наш контракт
 */
export function detectPose(
  video: HTMLVideoElement,
  timestampMs: number,
): IPoseLandmark[] | null {
  if (!landmarker) return null;
  // Ждём пока видео имеет достаточно данных (HAVE_CURRENT_DATA)
  if (video.readyState < 2) return null;

  try {
    const result = landmarker.detectForVideo(video, timestampMs);

    if (!result.landmarks || result.landmarks.length === 0) {
      return null;
    }

    // Конвертация NormalizedLandmark[] → IPoseLandmark[]
    return result.landmarks[0].map((lm, i) => ({
      index: i,
      name: POSE_LANDMARK_NAMES[i],
      x: lm.x,
      y: lm.y,
      z: lm.z,
      visibility: lm.visibility ?? 0,
    }));
  } catch (err) {
    console.error('[MediaPipe] Ошибка детекции:', err);
    return null;
  }
}

/**
 * Очистка ресурсов PoseLandmarker
 * Вызывать при unmount компонента
 */
export function destroyPoseLandmarker(): void {
  if (landmarker) {
    console.log('[MediaPipe] Очистка ресурсов');
    landmarker.close();
    landmarker = null;
  }
}

/**
 * Измерение FPS для контроля качества
 * Chromium WASM баг: ~7-8 FPS (рекомендовать Firefox)
 */
export function measureFps(startTime: number, frameCount: number): number {
  const elapsed = performance.now() - startTime;
  if (elapsed <= 0) return 0;
  return Math.round((frameCount / elapsed) * 1000);
}
