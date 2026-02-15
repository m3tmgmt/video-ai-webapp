// ROM Session — UI для отслеживания упражнений ROM
// Step B-04: угол, прогресс-бар, счётчик повторений, аудио-сигнал, выбор упражнения

import { useState, useEffect, useRef, useCallback } from 'react';
import { EXERCISE_DEFINITIONS, RomTracker, createRomResult, createRomTaskQueue } from '../lib/rom.ts';
import type { IJointAngle, Exercise, IRepStatus, IRomResult } from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Web Audio API — beep при достижении ROM
// ═══════════════════════════════════════════════════════════════

let audioCtx: AudioContext | null = null;

function playBeep(frequency = 880, durationMs = 150): void {
  try {
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    oscillator.connect(gain);
    gain.connect(audioCtx.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = 'sine';
    gain.gain.value = 0.3;

    // Плавное затухание
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationMs / 1000);

    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + durationMs / 1000);
  } catch {
    // Web Audio API не поддерживается — тихо игнорируем
  }
}

// ═══════════════════════════════════════════════════════════════
// ROMSession компонент
// ═══════════════════════════════════════════════════════════════

interface ROMSessionProps {
  /** Массив углов суставов (обновляется каждый кадр) */
  jointAngles: IJointAngle[];
  /** Текущий FPS (для IRomResult) */
  fps: number;
  /** Callback при завершении всех упражнений */
  onComplete?: (results: IRomResult[]) => void;
}

export function ROMSession({ jointAngles, fps, onComplete }: ROMSessionProps) {
  const [selectedExercise, setSelectedExercise] = useState<Exercise>('shoulder_flexion');
  const [isActive, setIsActive] = useState(false);
  const [repStatus, setRepStatus] = useState<IRepStatus | null>(null);
  const [results, setResults] = useState<IRomResult[]>([]);
  const [lastRepCount, setLastRepCount] = useState(0);

  const trackerRef = useRef<RomTracker | null>(null);

  // ─── Инициализация трекера при смене упражнения ───

  useEffect(() => {
    const def = EXERCISE_DEFINITIONS[selectedExercise];
    trackerRef.current = new RomTracker(def);
    setRepStatus(null);
    setLastRepCount(0);
  }, [selectedExercise]);

  // ─── Обновление трекера каждый кадр ───

  useEffect(() => {
    if (!isActive || !trackerRef.current || jointAngles.length === 0) return;

    const status = trackerRef.current.update(jointAngles);
    setRepStatus(status);

    // Аудио-сигнал при завершении повторения
    if (status.repsCompleted > lastRepCount) {
      setLastRepCount(status.repsCompleted);
      if (status.state === 'COMPLETE') {
        // Завершение всех повторений — двойной сигнал
        playBeep(1100, 200);
        setTimeout(() => playBeep(1320, 200), 250);
      } else {
        // Одно повторение — одиночный сигнал
        playBeep(880, 150);
      }
    }

    // Все повторения завершены
    if (status.state === 'COMPLETE' && status.repsCompleted >= status.totalReps) {
      setIsActive(false);
      const task = trackerRef.current.getTask();
      const romTasks = createRomTaskQueue([]);
      const matchingTask = romTasks.find((t) => t.joint === task.primaryJoint);
      if (matchingTask) {
        const result = createRomResult(matchingTask, status.peakAngle, 0.8, fps);
        setResults((prev) => [...prev, result]);
      }
    }
  }, [jointAngles, isActive, lastRepCount, fps]);

  // ─── Start/Stop ───

  const handleStart = useCallback(() => {
    trackerRef.current?.reset();
    setIsActive(true);
    setRepStatus(null);
    setLastRepCount(0);
    // Инициализация AudioContext по user gesture
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
  }, []);

  const handleStop = useCallback(() => {
    setIsActive(false);
  }, []);

  // ─── Завершить все ───

  const handleFinish = useCallback(() => {
    onComplete?.(results);
  }, [results, onComplete]);

  // ─── Текущий угол для отображения ───

  const def = EXERCISE_DEFINITIONS[selectedExercise];
  const currentJointAngle = jointAngles.find((ja) => ja.joint === def.primaryJoint);

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  return (
    <div style={{
      padding: '12px',
      background: 'rgba(0, 0, 0, 0.75)',
      borderRadius: '12px',
      color: 'white',
    }}>
      {/* ─── Выбор упражнения ─── */}
      {!isActive && (
        <div style={{ marginBottom: '12px' }}>
          <div style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            marginBottom: '10px',
          }}>
            {(Object.keys(EXERCISE_DEFINITIONS) as Exercise[]).map((ex) => (
              <button
                key={ex}
                onClick={() => setSelectedExercise(ex)}
                style={{
                  padding: '6px 10px',
                  fontSize: '12px',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  background: selectedExercise === ex ? '#2196F3' : 'rgba(255,255,255,0.15)',
                  color: 'white',
                  transition: 'background 0.2s',
                }}
              >
                {EXERCISE_DEFINITIONS[ex].label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ─── Текущий угол + Target ─── */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginBottom: '8px',
      }}>
        <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.7)' }}>
          {def.label}
        </span>
        <span style={{ fontSize: '20px', fontWeight: 700, fontFamily: 'monospace' }}>
          {currentJointAngle?.isActive
            ? `${Math.round(currentJointAngle.angle)}°`
            : '--°'}
          <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)' }}>
            {' '}/ {def.targetRange[1]}°
          </span>
        </span>
      </div>

      {/* ─── Progress bar ─── */}
      <div style={{
        width: '100%',
        height: '8px',
        background: 'rgba(255,255,255,0.15)',
        borderRadius: '4px',
        overflow: 'hidden',
        marginBottom: '8px',
      }}>
        <div style={{
          width: `${(repStatus?.progress ?? 0) * 100}%`,
          height: '100%',
          background: getProgressColor(repStatus?.progress ?? 0),
          borderRadius: '4px',
          transition: 'width 0.1s ease-out',
        }} />
      </div>

      {/* ─── Статус + Reps ─── */}
      {isActive && repStatus && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '8px',
        }}>
          <RepStateBadge state={repStatus.state} />
          <span style={{ fontSize: '16px', fontWeight: 600, fontFamily: 'monospace' }}>
            {repStatus.repsCompleted} / {repStatus.totalReps}
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', marginLeft: '4px' }}>
              повторений
            </span>
          </span>
        </div>
      )}

      {/* ─── Velocity индикатор ─── */}
      {isActive && currentJointAngle?.isActive && (
        <div style={{
          fontSize: '12px',
          color: 'rgba(255,255,255,0.5)',
          marginBottom: '8px',
          fontFamily: 'monospace',
        }}>
          {currentJointAngle.velocity > 0 ? '\u2191' : currentJointAngle.velocity < 0 ? '\u2193' : '\u2022'}{' '}
          {Math.abs(Math.round(currentJointAngle.velocity))}°/с
        </div>
      )}

      {/* ─── Кнопки Start / Stop ─── */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {!isActive ? (
          <button
            onClick={handleStart}
            style={{
              flex: 1,
              padding: '12px',
              fontSize: '16px',
              fontWeight: 600,
              background: '#4CAF50',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
            }}
          >
            Начать
          </button>
        ) : (
          <button
            onClick={handleStop}
            style={{
              flex: 1,
              padding: '12px',
              fontSize: '16px',
              fontWeight: 600,
              background: '#f44336',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
            }}
          >
            Остановить
          </button>
        )}

        {results.length > 0 && !isActive && (
          <button
            onClick={handleFinish}
            style={{
              flex: 1,
              padding: '12px',
              fontSize: '16px',
              fontWeight: 600,
              background: '#2196F3',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
            }}
          >
            Завершить ({results.length})
          </button>
        )}
      </div>

      {/* ─── Результаты (если есть) ─── */}
      {results.length > 0 && !isActive && (
        <div style={{ marginTop: '10px' }}>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', marginBottom: '4px' }}>
            Завершённые замеры:
          </div>
          {results.map((r) => (
            <div
              key={r.taskId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '4px 0',
                fontSize: '13px',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <span>{r.joint} — {r.movement}</span>
              <span style={{ color: r.isNormal ? '#4CAF50' : '#FF9800' }}>
                {r.degrees}° {r.isNormal ? '\u2713' : '\u26A0'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Вспомогательные компоненты
// ═══════════════════════════════════════════════════════════════

function RepStateBadge({ state }: { state: IRepStatus['state'] }) {
  const config: Record<IRepStatus['state'], { label: string; color: string }> = {
    IDLE: { label: 'Ожидание', color: '#90caf9' },
    ASCENDING: { label: 'Подъём', color: '#66bb6a' },
    DESCENDING: { label: 'Спуск', color: '#ffa726' },
    COMPLETE: { label: 'Готово!', color: '#4CAF50' },
  };

  const { label, color } = config[state];

  return (
    <span style={{
      padding: '3px 8px',
      borderRadius: '4px',
      fontSize: '12px',
      fontWeight: 600,
      background: `${color}33`,
      color,
    }}>
      {label}
    </span>
  );
}

function getProgressColor(progress: number): string {
  if (progress >= 0.8) return '#4CAF50';
  if (progress >= 0.5) return '#FFC107';
  return '#2196F3';
}
