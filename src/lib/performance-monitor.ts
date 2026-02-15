// Мониторинг производительности — FPS, frame drops, адаптивное качество
// Step B-06: LOW-OVERHEAD — запускается КАЖДЫЙ кадр в detection loop
// НЕ вызывает setState напрямую — возвращает данные, caller решает

import type {
  IFrameMetrics,
  IFrameDrop,
  IAdaptiveQualityConfig,
  IPerformanceStats,
  IPerformanceWarning,
  QualityLevel,
} from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Константы
// ═══════════════════════════════════════════════════════════════

/** Размер ring buffer для скользящего FPS (60 кадров) */
const RING_BUFFER_SIZE = 60;
/** Порог просадки кадра (мс) — >100ms считается frame drop */
const FRAME_DROP_THRESHOLD_MS = 100;
/** Порог предупреждения по памяти (MB) */
const MEMORY_WARNING_THRESHOLD_MB = 512;
/** Интервал пересчёта адаптивного качества (кадры) */
const QUALITY_REASSESS_INTERVAL = 30;
/** Максимум предупреждений (capped для предотвращения memory leak) */
const MAX_WARNINGS = 50;

// ═══════════════════════════════════════════════════════════════
// Конфигурации уровней качества
// ═══════════════════════════════════════════════════════════════

const QUALITY_CONFIGS: Record<QualityLevel, IAdaptiveQualityConfig> = {
  high: {
    level: 'high',
    useGpu: true,
    targetResolution: 720,
    frameSkip: 1,
    label: 'Высокое (GPU, 720p)',
  },
  medium: {
    level: 'medium',
    useGpu: true,
    targetResolution: 480,
    frameSkip: 1,
    label: 'Среднее (GPU, 480p)',
  },
  low: {
    level: 'low',
    useGpu: false,
    targetResolution: 360,
    frameSkip: 1,
    label: 'Низкое (CPU, 360p)',
  },
  minimal: {
    level: 'minimal',
    useGpu: false,
    targetResolution: 360,
    frameSkip: 2,
    label: 'Минимальное (CPU, 360p, skip)',
  },
};

/** Порядок уровней для сравнения */
const QUALITY_ORDER: QualityLevel[] = ['minimal', 'low', 'medium', 'high'];

// ═══════════════════════════════════════════════════════════════
// FpsMonitor — основной класс
// ═══════════════════════════════════════════════════════════════

export class FpsMonitor {
  // Ring buffer для timestamps последних N кадров (Float64Array = no GC)
  private frameTimes: Float64Array;
  private detectionTimes: Float64Array;
  private frameIndex = 0;
  private frameCount = 0;
  private totalFrameId = 0;

  // Frame drops
  private frameDrops: IFrameDrop[] = [];
  private lastFrameTimestamp = 0;

  // Адаптивное качество
  private currentQuality: QualityLevel = 'high';
  private qualityReassessCounter = 0;
  private gpuAvailable = true;
  // Счётчик стабильности для гистерезиса повышения качества
  private upgradeStabilityCount = 0;

  // Предупреждения
  private warnings: IPerformanceWarning[] = [];

  // Метрики для CSV экспорта (хранятся за последние 600 кадров ~= 20с при 30fps)
  private metricsHistory: IFrameMetrics[] = [];
  private readonly maxHistorySize = 600;

  constructor() {
    this.frameTimes = new Float64Array(RING_BUFFER_SIZE);
    this.detectionTimes = new Float64Array(RING_BUFFER_SIZE);
  }

  /**
   * Вызывается КАЖДЫЙ кадр из detection loop.
   * LOW-OVERHEAD: только запись в TypedArray + простые сравнения.
   * Единственное выделение памяти — return IFrameMetrics объект.
   */
  recordFrame(detectionStartMs: number, detectionEndMs: number): IFrameMetrics {
    const now = performance.now();
    const detectionTimeMs = detectionEndMs - detectionStartMs;

    // Ring buffer — записываем timestamp и время детекции
    const idx = this.frameIndex % RING_BUFFER_SIZE;
    this.frameTimes[idx] = now;
    this.detectionTimes[idx] = detectionTimeMs;
    this.frameIndex++;
    if (this.frameCount < RING_BUFFER_SIZE) {
      this.frameCount++;
    }
    this.totalFrameId++;

    // Frame drop detection (gap > 100ms)
    if (this.lastFrameTimestamp > 0) {
      const gap = now - this.lastFrameTimestamp;
      if (gap > FRAME_DROP_THRESHOLD_MS) {
        const fps = this.calculateRollingFps();
        this.frameDrops.push({ timestamp: now, gapMs: Math.round(gap), fpsAtDrop: fps });
        this.addWarning(
          'frame_drop',
          `Просадка: ${Math.round(gap)}мс (FPS: ${fps})`,
          gap > 500 ? 'critical' : 'warning',
        );
      }
    }
    this.lastFrameTimestamp = now;

    // Adaptive quality reassessment (каждые N кадров)
    this.qualityReassessCounter++;
    if (this.qualityReassessCounter >= QUALITY_REASSESS_INTERVAL) {
      this.qualityReassessCounter = 0;
      this.reassessQuality();
    }

    const fps = this.calculateRollingFps();
    const memoryUsageMb = this.getMemoryUsage();

    const metrics: IFrameMetrics = {
      frameId: this.totalFrameId,
      fps,
      detectionTimeMs: Math.round(detectionTimeMs * 10) / 10,
      renderTimeMs: 0, // Заполняется caller'ом если нужно
      gpuUtilization: this.gpuAvailable ? 0.7 : 0,
      memoryUsageMb,
      timestamp: now,
    };

    // Сохранение в историю для CSV (circular)
    if (this.metricsHistory.length >= this.maxHistorySize) {
      this.metricsHistory.shift();
    }
    this.metricsHistory.push(metrics);

    return metrics;
  }

  // ─── Вычисление FPS ───

  /** Rolling average FPS из ring buffer */
  private calculateRollingFps(): number {
    if (this.frameCount < 2) return 0;

    const newestIdx = (this.frameIndex - 1 + RING_BUFFER_SIZE) % RING_BUFFER_SIZE;
    const oldestIdx = (this.frameIndex - this.frameCount + RING_BUFFER_SIZE) % RING_BUFFER_SIZE;
    const newest = this.frameTimes[newestIdx];
    const oldest = this.frameTimes[oldestIdx];
    const elapsed = newest - oldest;

    if (elapsed <= 0) return 0;
    return Math.round(((this.frameCount - 1) / elapsed) * 1000);
  }

  // ─── Адаптивное качество ───

  /** Переоценка уровня качества на основе текущего FPS */
  private reassessQuality(): void {
    const fps = this.calculateRollingFps();
    if (fps === 0) return;

    let targetLevel: QualityLevel;

    if (fps > 25) {
      targetLevel = 'high';
    } else if (fps > 20) {
      targetLevel = 'medium';
    } else if (fps > 12) {
      targetLevel = 'low';
    } else {
      targetLevel = 'minimal';
    }

    const currentIdx = QUALITY_ORDER.indexOf(this.currentQuality);
    const targetIdx = QUALITY_ORDER.indexOf(targetLevel);

    if (targetIdx > currentIdx) {
      // Повышение качества — требует стабильности (гистерезис)
      this.upgradeStabilityCount++;
      if (this.upgradeStabilityCount >= 3) {
        // Повышаем на один уровень за раз
        const newLevel = QUALITY_ORDER[Math.min(currentIdx + 1, QUALITY_ORDER.length - 1)];
        this.setQuality(newLevel, fps);
        this.upgradeStabilityCount = 0;
      }
    } else if (targetIdx < currentIdx) {
      // Понижение качества — немедленно
      this.setQuality(targetLevel, fps);
      this.upgradeStabilityCount = 0;
    } else {
      // Тот же уровень — сброс счётчика стабильности
      this.upgradeStabilityCount = 0;
    }
  }

  /** Установить новый уровень качества */
  private setQuality(level: QualityLevel, fps: number): void {
    if (level === this.currentQuality) return;

    const oldLevel = this.currentQuality;
    this.currentQuality = level;

    const direction = QUALITY_ORDER.indexOf(level) > QUALITY_ORDER.indexOf(oldLevel)
      ? 'повышено'
      : 'понижено';

    this.addWarning(
      'fps_low',
      `Качество ${direction}: ${oldLevel} → ${level} (FPS: ${fps})`,
      fps < 15 ? 'warning' : 'info',
    );
  }

  // ─── Память (Chrome-only API) ───

  /** Получить текущую память (MB) */
  private getMemoryUsage(): number {
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number };
    };
    if (perf.memory) {
      return Math.round(perf.memory.usedJSHeapSize / 1024 / 1024);
    }
    return 0;
  }

  // ─── Публичное API ───

  /** Установить доступность GPU */
  setGpuAvailable(available: boolean): void {
    if (this.gpuAvailable && !available) {
      this.addWarning('gpu_unavailable', 'GPU недоступен, используется CPU fallback', 'warning');
    }
    this.gpuAvailable = available;
  }

  /** Получить текущую конфигурацию качества */
  getQualityConfig(): IAdaptiveQualityConfig {
    return { ...QUALITY_CONFIGS[this.currentQuality] };
  }

  /** Получить текущий уровень качества */
  getQualityLevel(): QualityLevel {
    return this.currentQuality;
  }

  /**
   * Получить агрегированную статистику (для dashboard).
   * Вызывается с частотой 2Hz (НЕ каждый кадр).
   */
  getStats(): IPerformanceStats {
    const fps = this.calculateRollingFps();

    // Min/Max FPS: вычисляем из попарных дельт в ring buffer
    let minFps = fps;
    let maxFps = fps;
    if (this.frameCount > 2) {
      for (let i = 1; i < this.frameCount; i++) {
        const prevIdx = (this.frameIndex - i - 1 + RING_BUFFER_SIZE) % RING_BUFFER_SIZE;
        const currIdx = (this.frameIndex - i + RING_BUFFER_SIZE) % RING_BUFFER_SIZE;
        const delta = this.frameTimes[currIdx] - this.frameTimes[prevIdx];
        if (delta > 0) {
          const instantFps = Math.round(1000 / delta);
          if (instantFps < minFps) minFps = instantFps;
          if (instantFps > maxFps) maxFps = instantFps;
        }
      }
    }

    // Среднее время детекции
    let sumDetection = 0;
    for (let i = 0; i < this.frameCount; i++) {
      sumDetection += this.detectionTimes[i];
    }
    const avgDetection = this.frameCount > 0 ? sumDetection / this.frameCount : 0;

    // Memory warnings
    const memMb = this.getMemoryUsage();
    if (memMb > MEMORY_WARNING_THRESHOLD_MB) {
      // Добавляем только если последнее предупреждение по памяти было >10с назад
      const lastMemWarning = this.warnings.findLast((w: IPerformanceWarning) => w.type === 'memory_high');
      if (!lastMemWarning || (performance.now() - lastMemWarning.timestamp) > 10000) {
        this.addWarning('memory_high', `Память: ${memMb}MB (>${MEMORY_WARNING_THRESHOLD_MB}MB)`, 'warning');
      }
    }

    return {
      avgFps: fps,
      minFps,
      maxFps,
      avgDetectionTimeMs: Math.round(avgDetection * 10) / 10,
      avgGpuUtilization: this.gpuAvailable ? 0.7 : 0,
      currentMemoryMb: memMb,
      totalFrameDrops: this.frameDrops.length,
      qualityLevel: this.currentQuality,
      warnings: this.warnings.slice(-10),
    };
  }

  /** Получить все frame drops за сессию */
  getFrameDrops(): IFrameDrop[] {
    return [...this.frameDrops];
  }

  /** Экспорт метрик в CSV */
  exportMetrics(): string {
    const header = 'frameId,fps,detectionTimeMs,renderTimeMs,gpuUtilization,memoryUsageMb,timestamp\n';
    const rows = this.metricsHistory.map((m) =>
      `${m.frameId},${m.fps},${m.detectionTimeMs},${m.renderTimeMs},${m.gpuUtilization},${m.memoryUsageMb},${Math.round(m.timestamp)}`
    ).join('\n');

    const dropsHeader = '\n\n# Frame Drops\ntimestamp,gapMs,fpsAtDrop\n';
    const dropsRows = this.frameDrops.map((d) =>
      `${Math.round(d.timestamp)},${d.gapMs},${d.fpsAtDrop}`
    ).join('\n');

    const summary = `\n\n# Summary\n`
      + `Total Frames,${this.totalFrameId}\n`
      + `Total Frame Drops,${this.frameDrops.length}\n`
      + `Quality Level,${this.currentQuality}\n`
      + `GPU Available,${this.gpuAvailable}\n`;

    return header + rows + dropsHeader + dropsRows + summary;
  }

  /** Общее число обработанных кадров */
  getTotalFrames(): number {
    return this.totalFrameId;
  }

  /** Reset (при начале новой сессии) */
  reset(): void {
    this.frameIndex = 0;
    this.frameCount = 0;
    this.totalFrameId = 0;
    this.frameDrops = [];
    this.warnings = [];
    this.metricsHistory = [];
    this.lastFrameTimestamp = 0;
    this.currentQuality = 'high';
    this.qualityReassessCounter = 0;
    this.upgradeStabilityCount = 0;
  }

  // ─── Внутренние утилиты ───

  /** Добавить предупреждение (capped для предотвращения memory leak) */
  private addWarning(
    type: IPerformanceWarning['type'],
    message: string,
    severity: IPerformanceWarning['severity'],
  ): void {
    this.warnings.push({ type, message, severity, timestamp: performance.now() });
    if (this.warnings.length > MAX_WARNINGS) {
      this.warnings = this.warnings.slice(-MAX_WARNINGS / 2);
    }
  }
}
