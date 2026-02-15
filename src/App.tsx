// Video AI Web App — Router + URL params
// Открывается из Mini App по кнопке [🎥 Видео-диагностика]
// URL: /video-ai-webapp/?syncId=xxx&assessmentId=xxx

import { useState, useMemo, useCallback, useEffect } from 'react';
import { CameraSetup } from './pages/CameraSetup.tsx';
import { Recording } from './pages/Recording.tsx';
import { Results } from './pages/Results.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import type { AppPage, IUrlParams } from './types/index.ts';

/** Парсинг URL параметров */
function parseUrlParams(): IUrlParams {
  const params = new URLSearchParams(window.location.search);
  return {
    syncId: params.get('syncId'),
    assessmentId: params.get('assessmentId'),
    userId: params.get('userId'),
  };
}

function App() {
  const urlParams = useMemo(() => parseUrlParams(), []);
  const [page, setPage] = useState<AppPage>('setup');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  // Остановить все треки стрима
  const stopStream = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  }, [stream]);

  // Навигация с cleanup при переходе на results
  const navigate = useCallback((nextPage: AppPage) => {
    if (nextPage === 'results') {
      stopStream();
    }
    setPage(nextPage);
  }, [stopStream]);

  // Cleanup при закрытии страницы
  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  return (
    <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      {/* Навигация (debug) */}
      <nav style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        display: 'flex',
        gap: '8px',
        padding: '8px 16px',
        background: 'rgba(240, 240, 240, 0.9)',
        borderBottom: '1px solid #ddd',
        fontSize: '14px',
      }}>
        {(['setup', 'recording', 'results', 'dashboard'] as const).map((p) => (
          <button
            key={p}
            onClick={() => navigate(p)}
            style={{
              padding: '4px 12px',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              background: page === p ? '#2196F3' : '#e0e0e0',
              color: page === p ? 'white' : '#333',
            }}
          >
            {p}
          </button>
        ))}
      </nav>

      {/* Страницы */}
      {page === 'setup' && (
        <CameraSetup
          syncId={urlParams.syncId}
          assessmentId={urlParams.assessmentId}
          onNavigate={navigate}
          stream={stream}
          onStreamReady={setStream}
          selectedDeviceId={selectedDeviceId}
          onDeviceSelect={setSelectedDeviceId}
        />
      )}
      {page === 'recording' && (
        <Recording
          syncId={urlParams.syncId}
          onNavigate={navigate}
          stream={stream}
        />
      )}
      {page === 'results' && (
        <Results
          syncId={urlParams.syncId}
          assessmentId={urlParams.assessmentId}
          onNavigate={navigate}
        />
      )}
      {page === 'dashboard' && (
        <Dashboard
          userId={urlParams.userId}
          onNavigate={navigate}
        />
      )}
    </div>
  );
}

export default App;
