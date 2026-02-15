// Страница результатов — ROM замеры, отклонения, рекомендации
// Step B.4-B.5: полная реализация

import type { AppPage, IRomResult } from '../types/index.ts';

interface ResultsProps {
  syncId: string | null;
  assessmentId: string | null;
  onNavigate: (page: AppPage) => void;
}

export function Results({ syncId, assessmentId, onNavigate }: ResultsProps) {
  // Placeholder — в реальной реализации берём из state/Supabase
  const romResults: IRomResult[] = [];

  return (
    <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto' }}>
      <h1>📊 Результаты</h1>

      <div style={{ padding: '16px', background: '#f5f5f5', borderRadius: '8px', marginBottom: '16px' }}>
        <p><strong>Session Sync ID:</strong> {syncId || '—'}</p>
        <p><strong>Assessment ID:</strong> {assessmentId || '—'}</p>
      </div>

      {romResults.length === 0 ? (
        <div style={{ padding: '32px', textAlign: 'center', background: '#fff3e0', borderRadius: '8px' }}>
          <p style={{ fontSize: '18px', margin: 0 }}>
            ROM замеры пока не выполнены
          </p>
          <p style={{ color: '#666', marginTop: '8px' }}>
            Реализация в Step B.4
          </p>
        </div>
      ) : (
        <div>
          {romResults.map((result) => (
            <div
              key={result.taskId}
              style={{
                padding: '12px',
                marginBottom: '8px',
                background: result.isNormal ? '#e8f5e9' : '#ffebee',
                borderRadius: '6px',
              }}
            >
              <strong>{result.joint}</strong> — {result.movement}
              <br />
              {result.degrees}° (норма: {result.normalRange.min}°–{result.normalRange.max}°)
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: '12px', marginTop: '20px', flexWrap: 'wrap' }}>
        <button
          onClick={() => onNavigate('dashboard')}
          style={{
            flex: '1 1 100%',
            padding: '16px',
            fontSize: '16px',
            background: '#2196F3',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          📊 Dashboard прогресса
        </button>
        <button
          onClick={() => onNavigate('setup')}
          style={{
            flex: 1,
            padding: '16px',
            fontSize: '16px',
            background: '#9E9E9E',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          Новый замер
        </button>
        <button
          onClick={() => {
            // TODO: вернуться в Mini App (window.close() или postMessage)
            window.close();
          }}
          style={{
            flex: 1,
            padding: '16px',
            fontSize: '16px',
            background: '#4CAF50',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          Вернуться в Mini App
        </button>
      </div>
    </div>
  );
}
