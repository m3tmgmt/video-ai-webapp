// Страница настройки камеры — запрос разрешений, превью, проверка FPS
// Step B.2: полная реализация с camera permissions и quality check

import { useState, useEffect, useRef, useCallback } from 'react';
import { BrowserWarning } from '../components/BrowserWarning.tsx';
import type { AppPage, CameraStatus, ICameraQuality, ICameraDevice } from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Стили (вынесены для чистоты JSX)
// ═══════════════════════════════════════════════════════════════

const overlayMessageStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  height: '100vh',
  padding: '20px',
  color: 'white',
  textAlign: 'center',
};

const retryButtonStyle: React.CSSProperties = {
  marginTop: '16px',
  padding: '12px 24px',
  fontSize: '16px',
  background: '#2196F3',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
};

// ═══════════════════════════════════════════════════════════════
// QualityBadge — индикатор качества (resolution / FPS)
// ═══════════════════════════════════════════════════════════════

function QualityBadge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span style={{
      padding: '4px 10px',
      borderRadius: '12px',
      fontSize: '13px',
      fontWeight: 500,
      background: ok ? 'rgba(76, 175, 80, 0.3)' : 'rgba(255, 152, 0, 0.3)',
      color: ok ? '#a5d6a7' : '#ffcc80',
    }}>
      {ok ? '\u2713' : '\u26A0'} {label}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════
// CameraSetup
// ═══════════════════════════════════════════════════════════════

interface CameraSetupProps {
  syncId: string | null;
  assessmentId: string | null;
  onNavigate: (page: AppPage) => void;
  stream: MediaStream | null;
  onStreamReady: (stream: MediaStream) => void;
  selectedDeviceId: string | null;
  onDeviceSelect: (deviceId: string) => void;
}

export function CameraSetup({
  syncId,
  assessmentId,
  onNavigate,
  stream,
  onStreamReady,
  selectedDeviceId,
  onDeviceSelect,
}: CameraSetupProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>(stream ? 'active' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<ICameraDevice[]>([]);
  const [quality, setQuality] = useState<ICameraQuality | null>(null);
  const [isCheckingQuality, setIsCheckingQuality] = useState(false);

  // ─── Запрос камеры ───

  const requestCamera = useCallback(async (deviceId?: string) => {
    // Проверка поддержки API
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('not_supported');
      return;
    }

    setCameraStatus('requesting');
    setErrorMessage(null);

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: deviceId ? undefined : 'user',
          deviceId: deviceId ? { exact: deviceId } : undefined,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      };

      const newStream = await navigator.mediaDevices.getUserMedia(constraints);
      onStreamReady(newStream);
      setCameraStatus('active');
    } catch (err: unknown) {
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setCameraStatus('denied');
          setErrorMessage('Доступ к камере отклонён. Разрешите камеру в настройках браузера.');
        } else if (err.name === 'NotFoundError') {
          setCameraStatus('error');
          setErrorMessage('Камера не найдена. Подключите камеру и обновите страницу.');
        } else {
          setCameraStatus('error');
          setErrorMessage(`Ошибка камеры: ${err.message}`);
        }
      } else {
        setCameraStatus('error');
        setErrorMessage('Неизвестная ошибка при запросе камеры.');
      }
    }
  }, [onStreamReady]);

  // ─── Авто-запрос камеры при монтировании (если стрим ещё не создан) ───

  useEffect(() => {
    if (!stream) {
      requestCamera(selectedDeviceId ?? undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Привязка стрима к <video> элементу ───

  useEffect(() => {
    const video = videoRef.current;
    if (video && stream) {
      video.srcObject = stream;
    }
    // Cleanup: отвязать srcObject, НО НЕ останавливать стрим (он в App.tsx)
    return () => {
      if (video) {
        video.srcObject = null;
      }
    };
  }, [stream]);

  // ─── Перечисление камер (после получения разрешения) ───

  useEffect(() => {
    if (cameraStatus !== 'active') return;

    async function enumerate() {
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices: ICameraDevice[] = allDevices
          .filter((d) => d.kind === 'videoinput')
          .map((d, index) => ({
            deviceId: d.deviceId,
            label: d.label || `Камера ${index + 1}`,
          }));
        setDevices(videoDevices);
      } catch {
        // Не критично — dropdown просто не покажется
      }
    }

    enumerate();
  }, [cameraStatus]);

  // ─── Проверка качества камеры (FPS + resolution) ───

  const checkQuality = useCallback(async () => {
    if (!stream) return;

    setIsCheckingQuality(true);

    const videoTrack = stream.getVideoTracks()[0];
    const settings = videoTrack?.getSettings();
    const width = settings?.width ?? 0;
    const height = settings?.height ?? 0;

    // Измерение FPS через requestAnimationFrame (2 секунды)
    const fps = await new Promise<number>((resolve) => {
      let frameCount = 0;
      const startTime = performance.now();
      let rafId = 0;

      function countFrame() {
        frameCount++;
        const elapsed = performance.now() - startTime;
        if (elapsed >= 2000) {
          resolve(Math.round((frameCount / elapsed) * 1000));
        } else {
          rafId = requestAnimationFrame(countFrame);
        }
      }

      rafId = requestAnimationFrame(countFrame);

      // Safety timeout — не зависнуть навечно
      setTimeout(() => {
        cancelAnimationFrame(rafId);
        const elapsed = performance.now() - startTime;
        resolve(elapsed > 0 ? Math.round((frameCount / elapsed) * 1000) : 0);
      }, 3000);
    });

    setQuality({
      width,
      height,
      fps,
      isResolutionOk: Math.min(width, height) >= 480,
      isFpsOk: fps >= 15,
    });

    setIsCheckingQuality(false);
  }, [stream]);

  // ─── Авто-проверка качества после активации камеры ───

  useEffect(() => {
    if (cameraStatus === 'active' && stream && !quality) {
      // Задержка чтобы камера стабилизировалась
      const timer = setTimeout(() => {
        checkQuality();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [cameraStatus, stream, quality, checkQuality]);

  // ─── Смена камеры ───

  const handleDeviceChange = useCallback(async (deviceId: string) => {
    // Остановить текущий стрим перед запросом нового
    stream?.getTracks().forEach((track) => track.stop());
    onDeviceSelect(deviceId);
    setQuality(null);
    await requestCamera(deviceId);
  }, [stream, onDeviceSelect, requestCamera]);

  // ─── Кнопка "Начать запись" ───

  const canStartRecording = cameraStatus === 'active' && quality && !isCheckingQuality;

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  return (
    <div
      data-sync-id={syncId}
      data-assessment-id={assessmentId}
      style={{
        position: 'relative',
        width: '100%',
        height: '100vh',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      {/* ─── Состояние: не поддерживается ─── */}
      {cameraStatus === 'not_supported' && (
        <div style={overlayMessageStyle}>
          <BrowserWarning />
          <h2 style={{ marginTop: '20px' }}>Камера не поддерживается</h2>
          <p>Ваш браузер не поддерживает доступ к камере.</p>
          <p>Используйте Firefox или Chrome на мобильном устройстве.</p>
        </div>
      )}

      {/* ─── Состояние: доступ отклонён ─── */}
      {cameraStatus === 'denied' && (
        <div style={overlayMessageStyle}>
          <h2>Камера заблокирована</h2>
          <p>{errorMessage}</p>
          <div style={{
            textAlign: 'left',
            maxWidth: '400px',
            background: 'rgba(255,255,255,0.1)',
            padding: '16px 24px',
            borderRadius: '8px',
            marginTop: '12px',
          }}>
            <p style={{ fontWeight: 600, marginBottom: '8px' }}>Как включить:</p>
            <ol style={{ margin: 0, paddingLeft: '20px', lineHeight: '1.8' }}>
              <li>Нажмите на иконку замка в адресной строке</li>
              <li>Найдите &laquo;Камера&raquo; и выберите &laquo;Разрешить&raquo;</li>
              <li>Обновите страницу</li>
            </ol>
          </div>
          <button onClick={() => window.location.reload()} style={retryButtonStyle}>
            Обновить страницу
          </button>
        </div>
      )}

      {/* ─── Состояние: ошибка ─── */}
      {cameraStatus === 'error' && (
        <div style={overlayMessageStyle}>
          <h2>Ошибка камеры</h2>
          <p>{errorMessage}</p>
          <button
            onClick={() => requestCamera(selectedDeviceId ?? undefined)}
            style={retryButtonStyle}
          >
            Попробовать снова
          </button>
        </div>
      )}

      {/* ─── Состояние: загрузка ─── */}
      {(cameraStatus === 'idle' || cameraStatus === 'requesting') && (
        <div style={overlayMessageStyle}>
          <div style={{
            width: '40px',
            height: '40px',
            border: '3px solid rgba(255,255,255,0.3)',
            borderTopColor: 'white',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
          }} />
          <p style={{ marginTop: '16px' }}>Запрашиваем доступ к камере...</p>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {/* ─── Живое видео-превью ─── */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: cameraStatus === 'active' ? 'block' : 'none',
          // Зеркалить фронтальную камеру
          transform: 'scaleX(-1)',
        }}
      />

      {/* ─── Рамка позиционирования (overlay) ─── */}
      {cameraStatus === 'active' && (
        <div style={{
          position: 'absolute',
          top: '10%',
          left: '15%',
          width: '70%',
          height: '70%',
          border: '2px dashed rgba(255, 255, 255, 0.4)',
          borderRadius: '16px',
          pointerEvents: 'none',
        }}>
          <div style={{
            position: 'absolute',
            top: '-28px',
            left: '50%',
            transform: 'translateX(-50%)',
            color: 'rgba(255, 255, 255, 0.6)',
            fontSize: '13px',
            whiteSpace: 'nowrap',
          }}>
            Встаньте так, чтобы силуэт был в рамке
          </div>
        </div>
      )}

      {/* ─── Верхняя панель: BrowserWarning + выбор камеры ─── */}
      {cameraStatus === 'active' && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          padding: '44px 16px 16px',  // 44px top для debug nav bar
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)',
          pointerEvents: 'auto',
        }}>
          <BrowserWarning />

          {devices.length > 1 && (
            <select
              value={selectedDeviceId ?? ''}
              onChange={(e) => handleDeviceChange(e.target.value)}
              style={{
                padding: '8px 12px',
                borderRadius: '6px',
                border: 'none',
                background: 'rgba(255,255,255,0.2)',
                color: 'white',
                fontSize: '14px',
                width: '100%',
                marginTop: '8px',
              }}
            >
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId} style={{ color: '#333' }}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* ─── Нижняя панель: качество + кнопка ─── */}
      {cameraStatus === 'active' && (
        <div style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          padding: '24px 16px 24px',
          background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent)',
        }}>
          {/* Индикаторы качества */}
          {quality && (
            <div style={{
              display: 'flex',
              gap: '8px',
              marginBottom: '12px',
              justifyContent: 'center',
            }}>
              <QualityBadge
                label={`${quality.width}\u00D7${quality.height}`}
                ok={quality.isResolutionOk}
              />
              <QualityBadge
                label={`${quality.fps} FPS`}
                ok={quality.isFpsOk}
              />
            </div>
          )}

          {isCheckingQuality && (
            <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.7)', fontSize: '14px', margin: '0 0 12px' }}>
              Проверка качества камеры...
            </p>
          )}

          {/* Предупреждения качества */}
          {quality && !quality.isResolutionOk && (
            <p style={{ textAlign: 'center', color: '#ff9800', fontSize: '13px', margin: '0 0 8px' }}>
              Разрешение ниже 480p. Результаты могут быть менее точными.
            </p>
          )}
          {quality && !quality.isFpsOk && (
            <p style={{ textAlign: 'center', color: '#ff9800', fontSize: '13px', margin: '0 0 8px' }}>
              FPS ниже 15. Рекомендуем Firefox для лучшей производительности.
            </p>
          )}

          {/* Кнопка начала записи */}
          <button
            onClick={() => onNavigate('recording')}
            disabled={!canStartRecording}
            style={{
              width: '100%',
              padding: '16px',
              fontSize: '18px',
              fontWeight: 600,
              background: canStartRecording ? '#4CAF50' : 'rgba(255,255,255,0.2)',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              cursor: canStartRecording ? 'pointer' : 'default',
              transition: 'background 0.2s',
            }}
          >
            {isCheckingQuality ? 'Проверка камеры...' : 'Начать запись'}
          </button>
        </div>
      )}
    </div>
  );
}
