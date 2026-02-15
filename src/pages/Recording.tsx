// Страница записи — MediaPipe Pose Landmarker + realtime скелет + ROM замеры
// Step B-04: Joint Angle calculation + ROMSession integration
// Step B-06: FPS Monitor + Session Sync + Performance Dashboard

import { useState, useRef, useEffect, useCallback } from 'react';
import { PoseOverlay } from '../components/PoseOverlay.tsx';
import { ROMSession } from '../components/ROMSession.tsx';
import { BrowserWarning } from '../components/BrowserWarning.tsx';
import { PerformanceDashboard } from '../components/PerformanceDashboard.tsx';
import { initPoseLandmarker, detectPose, destroyPoseLandmarker } from '../lib/mediapipe.ts';
import { calculateJointAngleArray } from '../lib/angles.ts';
import { FpsMonitor } from '../lib/performance-monitor.ts';
import { VideoAiSessionSync } from '../lib/session-sync.ts';
import type { IPoseLandmark, IJointAngle, IRomResult, SyncStatus } from '../types/index.ts';
import type { AppPage } from '../types/index.ts';

interface RecordingProps {
  syncId: string | null;
  onNavigate: (page: AppPage) => void;
  stream: MediaStream | null;
}

export function Recording({ syncId, onNavigate, stream }: RecordingProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // MediaPipe состояние
  const [landmarks, setLandmarks] = useState<IPoseLandmark[] | null>(null);
  const [mediapipeReady, setMediapipeReady] = useState(false);
  const [mediapipeLoading, setMediapipeLoading] = useState(true);
  const [mediapipeError, setMediapipeError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [poseDetected, setPoseDetected] = useState(false);

  // Joint Angles состояние (B-04)
  const [jointAngles, setJointAngles] = useState<IJointAngle[]>([]);
  const prevAnglesRef = useRef<IJointAngle[]>([]);
  const prevTimestampRef = useRef<number>(0);

  // ROM результаты
  const [romResults, setRomResults] = useState<IRomResult[]>([]);

  // Размеры canvas (совпадают с размером видео-контейнера)
  const [canvasSize, setCanvasSize] = useState({ width: 640, height: 480 });

  // ─── Performance Monitor (B-06) ───
  const fpsMonitorRef = useRef(new FpsMonitor());
  const [perfDashVisible, setPerfDashVisible] = useState(false);

  // ─── Session Sync (B-06) ───
  const sessionSyncRef = useRef<VideoAiSessionSync | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncQueueSize, setSyncQueueSize] = useState(0);

  // ─── Привязка стрима к <video> ───

  useEffect(() => {
    const video = videoRef.current;
    if (video && stream) {
      video.srcObject = stream;
    }
    return () => {
      if (video) {
        video.srcObject = null;
      }
    };
  }, [stream]);

  // ─── Отслеживание размеров контейнера для canvas ───

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setCanvasSize({ width: Math.round(width), height: Math.round(height) });
        }
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // ─── Инициализация MediaPipe при монтировании ───

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setMediapipeLoading(true);
      const status = await initPoseLandmarker();

      if (cancelled) return;

      setMediapipeReady(status.ready);
      setMediapipeLoading(false);
      if (status.error) {
        setMediapipeError(status.error);
      }

      // Сообщить FpsMonitor о доступности GPU (из status)
      fpsMonitorRef.current.setGpuAvailable(status.ready);
    }

    init();

    return () => {
      cancelled = true;
      destroyPoseLandmarker();
    };
  }, []);

  // ─── Session Sync подключение (B-06) ───

  useEffect(() => {
    if (!syncId) return;

    const sync = new VideoAiSessionSync(syncId, {
      onStatusChange: (status) => {
        setSyncStatus(status);
        setSyncQueueSize(sync.getQueueSize());
      },
      onRemoteEvent: (event) => {
        console.log('[Session Sync] Remote event:', event.type);
        // Обработка входящих событий от Mini App / Bot
      },
    });

    sync.connect();
    sessionSyncRef.current = sync;

    return () => {
      void sync.disconnect();
      sessionSyncRef.current = null;
    };
  }, [syncId]);

  // Отправить video_started когда MediaPipe готов
  useEffect(() => {
    if (mediapipeReady && sessionSyncRef.current) {
      void sessionSyncRef.current.sendEvent('video_started', { timestamp: Date.now() });
    }
  }, [mediapipeReady]);

  // ─── Detection loop (requestAnimationFrame) с FpsMonitor (B-06) ───

  useEffect(() => {
    if (!mediapipeReady || !stream) return;

    let animFrameId = 0;
    let frameCount = 0;
    let fpsStartTime = performance.now();
    let lastVideoTime = -1;
    const monitor = fpsMonitorRef.current;

    function detect() {
      const video = videoRef.current;

      if (!video || video.paused || video.ended) {
        animFrameId = requestAnimationFrame(detect);
        return;
      }

      // Обработка только новых кадров
      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;

        const now = performance.now();

        // ─── Detection с замером времени (B-06) ───
        const detectionStart = performance.now();
        const result = detectPose(video, now);
        const detectionEnd = performance.now();

        // Записываем метрики в FpsMonitor (LOW overhead)
        const metrics = monitor.recordFrame(detectionStart, detectionEnd);

        if (result) {
          setLandmarks(result);
          setPoseDetected(true);

          // ─── Расчёт углов суставов (B-04) ───
          const dtSeconds = prevTimestampRef.current > 0
            ? (now - prevTimestampRef.current) / 1000
            : 1 / 30;

          const angles = calculateJointAngleArray(
            result,
            prevAnglesRef.current,
            dtSeconds,
          );

          setJointAngles(angles);
          prevAnglesRef.current = angles;
          prevTimestampRef.current = now;
        } else {
          setPoseDetected(false);
        }

        // FPS обновление (1Hz — из monitor rolling average)
        frameCount++;
        const elapsed = performance.now() - fpsStartTime;
        if (elapsed >= 1000) {
          setFps(metrics.fps);
          frameCount = 0;
          fpsStartTime = performance.now();
        }
      }

      animFrameId = requestAnimationFrame(detect);
    }

    animFrameId = requestAnimationFrame(detect);

    return () => {
      cancelAnimationFrame(animFrameId);
    };
  }, [mediapipeReady, stream]);

  // ─── ROM завершение + Session Sync broadcast (B-06) ───

  const handleRomComplete = useCallback((results: IRomResult[]) => {
    setRomResults(results);

    // B-06: Broadcast ROM результаты через Session Sync
    const sync = sessionSyncRef.current;
    if (sync) {
      void sync.sendRomResults(results).then((sent) => {
        if (sent) {
          console.log('[ROM] Результаты отправлены через Realtime');
        } else {
          console.log('[ROM] Результаты сохранены в offline очередь');
        }
        setSyncQueueSize(sync.getQueueSize());
      });
    } else {
      console.log('[ROM] Результаты:', results);
    }
  }, []);

  // ─── Повторная попытка инициализации ───

  const retryInit = useCallback(async () => {
    setMediapipeError(null);
    setMediapipeLoading(true);
    destroyPoseLandmarker();

    const status = await initPoseLandmarker();
    setMediapipeReady(status.ready);
    setMediapipeLoading(false);
    if (status.error) {
      setMediapipeError(status.error);
    }
    fpsMonitorRef.current.setGpuAvailable(status.ready);
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  return (
    <div
      data-sync-id={syncId}
      style={{
        position: 'relative',
        width: '100%',
        height: '100vh',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      {/* ─── Видео + PoseOverlay ─── */}
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
        }}
      >
        {stream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: 'scaleX(-1)',
            }}
          />
        ) : (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: '#888',
            fontSize: '16px',
          }}>
            Камера не подключена. Вернитесь к настройке.
          </div>
        )}

        {/* Скелет overlay */}
        <PoseOverlay
          landmarks={landmarks}
          width={canvasSize.width}
          height={canvasSize.height}
          fps={fps}
          mirrored={true}
        />
      </div>

      {/* ─── Верхняя панель: статус ─── */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        padding: '44px 16px 12px',
        background: 'linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)',
        pointerEvents: 'auto',
        zIndex: 10,
      }}>
        <BrowserWarning />

        {/* Статусные бейджи */}
        <div style={{
          display: 'flex',
          gap: '8px',
          marginTop: '8px',
          flexWrap: 'wrap',
        }}>
          {/* MediaPipe статус */}
          <StatusBadge
            label={mediapipeLoading ? 'MediaPipe...' : mediapipeReady ? 'MediaPipe' : 'MediaPipe'}
            ok={mediapipeReady}
            loading={mediapipeLoading}
          />

          {/* Pose detected */}
          <StatusBadge
            label={poseDetected ? 'Поза найдена' : 'Нет позы'}
            ok={poseDetected}
          />

          {/* FPS */}
          <StatusBadge
            label={`${fps} FPS`}
            ok={fps >= 15}
          />

          {/* Angles active (B-04) */}
          <StatusBadge
            label={`${jointAngles.filter((a) => a.isActive).length} углов`}
            ok={jointAngles.filter((a) => a.isActive).length >= 4}
          />

          {/* Sync status (B-06) */}
          <StatusBadge
            label={syncStatus === 'synced'
              ? 'Sync'
              : syncStatus === 'offline'
                ? `Offline (${syncQueueSize})`
                : syncStatus === 'syncing'
                  ? 'Sync...'
                  : syncStatus === 'error'
                    ? 'Sync err'
                    : 'No sync'}
            ok={syncStatus === 'synced'}
            loading={syncStatus === 'syncing'}
          />
        </div>

        {/* Ошибка MediaPipe */}
        {mediapipeError && (
          <div style={{
            marginTop: '8px',
            padding: '8px 12px',
            background: 'rgba(244, 67, 54, 0.3)',
            borderRadius: '6px',
            color: '#ffcdd2',
            fontSize: '13px',
          }}>
            {mediapipeError}
            <button
              onClick={retryInit}
              style={{
                marginLeft: '8px',
                padding: '4px 10px',
                background: 'rgba(255,255,255,0.2)',
                border: 'none',
                borderRadius: '4px',
                color: 'white',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Повторить
            </button>
          </div>
        )}
      </div>

      {/* ─── Performance Dashboard overlay (B-06) ─── */}
      <PerformanceDashboard
        monitor={fpsMonitorRef.current}
        syncStatus={syncStatus}
        syncQueueSize={syncQueueSize}
        visible={perfDashVisible}
        onToggle={() => setPerfDashVisible((v) => !v)}
      />

      {/* ─── Загрузка MediaPipe (overlay) ─── */}
      {mediapipeLoading && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
          color: 'white',
          zIndex: 20,
        }}>
          <div style={{
            width: '40px',
            height: '40px',
            margin: '0 auto 12px',
            border: '3px solid rgba(255,255,255,0.3)',
            borderTopColor: 'white',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
          }} />
          <p>Загрузка MediaPipe...</p>
          <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>
            Первый запуск может занять 10-20 секунд
          </p>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {/* ─── Нижняя панель: ROM Session + кнопка завершения ─── */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        padding: '16px',
        background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)',
        zIndex: 10,
        maxHeight: '50vh',
        overflowY: 'auto',
      }}>
        {/* ROM Session (B-04) */}
        <ROMSession
          jointAngles={jointAngles}
          fps={fps}
          onComplete={handleRomComplete}
        />

        {/* Результаты ROM (если завершены) */}
        {romResults.length > 0 && (
          <div style={{
            marginTop: '8px',
            padding: '8px 12px',
            background: 'rgba(76, 175, 80, 0.2)',
            borderRadius: '8px',
            fontSize: '13px',
            color: '#a5d6a7',
          }}>
            ROM замеры сохранены: {romResults.length} упражнений
          </div>
        )}

        {/* Кнопка завершения */}
        <button
          onClick={() => onNavigate('results')}
          style={{
            marginTop: '12px',
            width: '100%',
            padding: '16px',
            fontSize: '18px',
            fontWeight: 600,
            background: '#2196F3',
            color: 'white',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
            transition: 'background 0.2s',
          }}
        >
          Завершить запись
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// StatusBadge — бейдж статуса (аналог QualityBadge из CameraSetup)
// ═══════════════════════════════════════════════════════════════

function StatusBadge({ label, ok, loading }: { label: string; ok: boolean; loading?: boolean }) {
  return (
    <span style={{
      padding: '4px 10px',
      borderRadius: '12px',
      fontSize: '13px',
      fontWeight: 500,
      background: loading
        ? 'rgba(33, 150, 243, 0.3)'
        : ok
          ? 'rgba(76, 175, 80, 0.3)'
          : 'rgba(255, 152, 0, 0.3)',
      color: loading
        ? '#90caf9'
        : ok
          ? '#a5d6a7'
          : '#ffcc80',
    }}>
      {loading ? '\u23F3' : ok ? '\u2713' : '\u26A0'} {label}
    </span>
  );
}
