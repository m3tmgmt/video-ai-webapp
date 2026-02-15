// ROM Measurement Analytics — агрегация, сравнение с baseline, persistence
// Step B-05: analyzeSession, compareWithBaseline, assessQuality, saveSessionData
// Поток: IRomFrame[] (каждый кадр) → IROMMeasurement (агрегация) → Supabase

import type {
  IROMMeasurement,
  ISessionAnalytics,
  IBaselineComparison,
  IRomFrame,
  IRomResult,
  IROMTaskDef,
} from '../types/index.ts';
import { supabase } from './supabase.ts';

// ═══════════════════════════════════════════════════════════════
// Константы качества
// ═══════════════════════════════════════════════════════════════

/** Минимум кадров на повторение для валидного замера */
const MIN_FRAMES_PER_REP = 20;
/** Минимальная средняя уверенность для валидных данных */
const MIN_AVG_CONFIDENCE = 0.5;
/** Максимальная доля низкокачественных кадров (confidence < 0.5) */
const MAX_LOW_CONFIDENCE_RATIO = 0.3;

// ═══════════════════════════════════════════════════════════════
// analyzeSession — агрегация кадров в IROMMeasurement
// ═══════════════════════════════════════════════════════════════

/**
 * Агрегация собранных кадров в IROMMeasurement
 * Вызывается после завершения всех повторений одного упражнения
 *
 * @param sessionId - ID сессии (session_sync_id)
 * @param frames - массив IRomFrame[] собранных за упражнение
 * @param task - определение упражнения (для нормальных диапазонов)
 * @param repPeaks - пиковые углы каждого повторения (из RomTracker)
 * @param repBaselines - baseline углы каждого повторения
 */
export function analyzeSession(
  sessionId: string,
  frames: IRomFrame[],
  task: IROMTaskDef,
  repPeaks: number[],
  repBaselines: number[],
): IROMMeasurement | null {
  // Проверка минимального количества кадров
  if (frames.length === 0 || repPeaks.length === 0) {
    return null;
  }

  // Фильтрация кадров с достаточной уверенностью
  const validFrames = frames.filter((f) => f.confidence >= MIN_AVG_CONFIDENCE);
  if (validFrames.length < MIN_FRAMES_PER_REP) {
    return null;
  }

  // Извлечение данных
  const angles = validFrames.map((f) => Math.round(f.angle * 10) / 10);
  const confidence = validFrames.map((f) => Math.round(f.confidence * 100) / 100);

  // ROM каждого повторения = peak - baseline
  const roms: number[] = [];
  for (let i = 0; i < repPeaks.length; i++) {
    const baseline = i < repBaselines.length ? repBaselines[i] : 0;
    const rom = Math.round(repPeaks[i] - baseline);
    roms.push(Math.max(0, rom));
  }

  // Средний ROM
  const avgROM = roms.length > 0
    ? Math.round(roms.reduce((sum, r) => sum + r, 0) / roms.length)
    : 0;

  return {
    sessionId,
    joint: task.primaryJoint,
    timestamp: frames[0].timestamp,
    angles,
    peaks: repPeaks.map((p) => Math.round(p)),
    roms,
    avgROM,
    confidence,
  };
}

// ═══════════════════════════════════════════════════════════════
// compareWithBaseline — сравнение с предыдущим замером
// ═══════════════════════════════════════════════════════════════

/**
 * Сравнение текущего замера с baseline (предыдущий замер)
 *
 * @param measurement - текущий IROMMeasurement
 * @param baseline - предыдущий IROMMeasurement (null = первое измерение)
 */
export function compareWithBaseline(
  measurement: IROMMeasurement,
  baseline: IROMMeasurement | null,
): IBaselineComparison {
  // Первое измерение — нет baseline
  if (!baseline) {
    return {
      improvement: 0,
      improvementPercent: 0,
      confidence: avgConfidence(measurement.confidence),
      feedback: 'Первое измерение — базовая линия установлена',
    };
  }

  const improvement = measurement.avgROM - baseline.avgROM;
  const improvementPercent = baseline.avgROM > 0
    ? Math.round((improvement / baseline.avgROM) * 100)
    : 0;

  // Confidence = минимум из двух замеров
  const currentConf = avgConfidence(measurement.confidence);
  const baselineConf = avgConfidence(baseline.confidence);
  const confidence = Math.min(currentConf, baselineConf);

  // Обратная связь на русском
  let feedback: string;
  if (improvement > 5) {
    feedback = `Отличный прогресс! ROM увеличился на ${Math.round(improvement)}° (+${improvementPercent}%)`;
  } else if (improvement > 0) {
    feedback = `Небольшое улучшение: +${Math.round(improvement)}°. Продолжайте в том же духе!`;
  } else if (improvement > -5) {
    feedback = `Результат стабильный. ROM практически не изменился (${Math.round(improvement)}°)`;
  } else {
    feedback = `Внимание: ROM снизился на ${Math.abs(Math.round(improvement))}°. Рекомендуется консультация`;
  }

  return {
    improvement: Math.round(improvement),
    improvementPercent,
    confidence,
    feedback,
  };
}

// ═══════════════════════════════════════════════════════════════
// assessQuality — оценка качества собранных данных
// ═══════════════════════════════════════════════════════════════

/**
 * Оценка качества данных ROM замера
 *
 * @param frameCount - количество кадров
 * @param repsCount - количество повторений
 * @param confidences - массив confidence каждого кадра
 * @returns качество 0-1
 */
export function assessQuality(
  frameCount: number,
  repsCount: number,
  confidences: number[],
): number {
  if (frameCount === 0 || repsCount === 0 || confidences.length === 0) {
    return 0;
  }

  // Проверка 1: достаточно кадров на повторение
  const framesPerRep = frameCount / repsCount;
  const frameScore = Math.min(1, framesPerRep / MIN_FRAMES_PER_REP);

  // Проверка 2: средняя уверенность
  const avgConf = avgConfidence(confidences);
  const confScore = Math.min(1, avgConf / MIN_AVG_CONFIDENCE);

  // Проверка 3: доля низкокачественных кадров
  const lowConfCount = confidences.filter((c) => c < MIN_AVG_CONFIDENCE).length;
  const lowConfRatio = lowConfCount / confidences.length;
  const lowConfScore = lowConfRatio <= MAX_LOW_CONFIDENCE_RATIO
    ? 1
    : 1 - (lowConfRatio - MAX_LOW_CONFIDENCE_RATIO);

  // Итоговое качество (взвешенное)
  const quality = frameScore * 0.3 + confScore * 0.4 + Math.max(0, lowConfScore) * 0.3;

  return Math.round(quality * 100) / 100;
}

// ═══════════════════════════════════════════════════════════════
// buildSessionAnalytics — сборка ISessionAnalytics из нескольких замеров
// ═══════════════════════════════════════════════════════════════

/**
 * Сборка аналитики всей сессии из отдельных замеров
 *
 * @param sessionId - ID сессии
 * @param measurements - массив IROMMeasurement (по одному на упражнение)
 * @param startTime - время начала сессии (ms)
 */
export function buildSessionAnalytics(
  sessionId: string,
  measurements: IROMMeasurement[],
  startTime: number,
): ISessionAnalytics {
  // Среднее качество по всем замерам
  const allConfidences = measurements.flatMap((m) => m.confidence);
  const overallQuality = allConfidences.length > 0
    ? avgConfidence(allConfidences)
    : 0;

  return {
    sessionId,
    measurements,
    overallQuality: Math.round(overallQuality * 100) / 100,
    timestamp: Date.now(),
    durationMs: Date.now() - startTime,
  };
}

// ═══════════════════════════════════════════════════════════════
// saveSessionData — persistence в Supabase
// ═══════════════════════════════════════════════════════════════

/**
 * Сохранение ROM результатов в Supabase
 * - Вставка в rom_measurements (одна строка на упражнение)
 * - Обновление objective_data в pre_session_assessments
 *
 * @param results - массив IRomResult из createRomResult()
 * @param measurements - массив IROMMeasurement из analyzeSession()
 * @param sessionSyncId - ID session_sync
 * @param assessmentId - ID assessment
 * @param practitionerId - ID мастера
 * @param clientId - ID клиента
 */
export async function saveSessionData(
  results: IRomResult[],
  measurements: IROMMeasurement[],
  sessionSyncId: string,
  assessmentId: string,
  practitionerId: string,
  clientId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Вставка в rom_measurements
    const rows = results.map((result) => {
      const measurement = measurements.find((m) => m.joint === result.joint);
      return {
        session_sync_id: sessionSyncId,
        assessment_id: assessmentId,
        practitioner_id: practitionerId,
        client_id: clientId,
        joint: result.joint,
        movement: result.movement,
        degrees: result.degrees,
        normal_range: result.normalRange,
        is_normal: result.isNormal,
        deviation_percent: result.deviationPercent,
        confidence: result.confidence,
        fps: result.fps,
        stability: result.stability,
        source: 'video_ai',
        raw_data: measurement ?? null,
        measured_at: result.measuredAt instanceof Date
          ? result.measuredAt.toISOString()
          : result.measuredAt,
      };
    });

    const { error: insertError } = await supabase
      .from('rom_measurements')
      .insert(rows);

    if (insertError) {
      console.error('[ROM Analysis] Ошибка сохранения rom_measurements:', insertError);
      return { success: false, error: insertError.message };
    }

    // 2. Обновление objective_data в assessment
    // Формируем IRomMeasurement[] для SOAP objective section
    const romForAssessment = results.map((r) => ({
      joint: r.joint,
      movement: r.movement,
      degrees: r.degrees,
      normalRange: r.normalRange,
      source: 'video_ai' as const,
      confidence: r.confidence,
    }));

    const { error: updateError } = await supabase
      .from('pre_session_assessments')
      .update({
        objective_data: {
          romMeasurements: romForAssessment,
        },
      })
      .eq('id', assessmentId);

    if (updateError) {
      console.warn('[ROM Analysis] Ошибка обновления assessment:', updateError);
      // Не считаем критичной ошибкой — основные данные сохранены
    }

    console.log(`[ROM Analysis] Сохранено ${rows.length} ROM замеров`);
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[ROM Analysis] Ошибка:', msg);
    return { success: false, error: msg };
  }
}

// ═══════════════════════════════════════════════════════════════
// Вспомогательные функции
// ═══════════════════════════════════════════════════════════════

/** Среднее значение массива confidence */
function avgConfidence(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
