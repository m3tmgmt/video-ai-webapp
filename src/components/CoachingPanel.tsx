// AI Coaching Panel — инсайты, рекомендации, источник
// B-08: Dashboard coaching component с source badge

import type { IRomCoachingResult } from '../types/index.ts';

interface CoachingPanelProps {
  coaching: IRomCoachingResult | null;
  loading: boolean;
}

const SOURCE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  groq: { label: 'AI', color: '#1565C0', bg: '#E3F2FD' },
  rule_based: { label: 'Анализ', color: '#E65100', bg: '#FFF3E0' },
  hardcoded: { label: 'Базовый', color: '#616161', bg: '#F5F5F5' },
};

export function CoachingPanel({ coaching, loading }: CoachingPanelProps) {
  if (loading) {
    return (
      <div style={{
        padding: '24px',
        textAlign: 'center',
        background: '#f5f5f5',
        borderRadius: '12px',
      }}>
        <div style={{
          display: 'inline-block',
          width: '24px',
          height: '24px',
          border: '3px solid #ddd',
          borderTopColor: '#2196F3',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <p style={{ color: '#666', marginTop: '12px', fontSize: '14px' }}>
          Анализируем ваш прогресс...
        </p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!coaching) {
    return null;
  }

  const sourceMeta = SOURCE_LABELS[coaching.source] ?? SOURCE_LABELS.hardcoded;

  return (
    <div style={{
      background: 'white',
      borderRadius: '12px',
      border: '1px solid #e0e0e0',
      overflow: 'hidden',
    }}>
      {/* Заголовок с source badge */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 16px',
        background: '#FAFAFA',
        borderBottom: '1px solid #eee',
      }}>
        <span style={{ fontWeight: 600, fontSize: '15px', color: '#333' }}>
          Рекомендации
        </span>
        <span style={{
          padding: '2px 8px',
          borderRadius: '12px',
          fontSize: '11px',
          fontWeight: 600,
          color: sourceMeta.color,
          background: sourceMeta.bg,
        }}>
          {sourceMeta.label}
        </span>
      </div>

      <div style={{ padding: '16px' }}>
        {/* Improvement */}
        <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#333', lineHeight: 1.5 }}>
          {coaching.improvement}
        </p>

        {/* Next Steps */}
        {coaching.nextSteps.length > 0 && (
          <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: '12px', color: '#999', marginBottom: '6px', fontWeight: 600 }}>
              Следующие шаги:
            </div>
            <ul style={{ margin: 0, paddingLeft: '20px' }}>
              {coaching.nextSteps.map((step, i) => (
                <li key={i} style={{ fontSize: '13px', color: '#555', marginBottom: '4px' }}>
                  {step}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Insights */}
        {coaching.insights && (
          <div style={{
            padding: '10px 12px',
            background: '#F3E5F5',
            borderRadius: '8px',
            fontSize: '13px',
            color: '#6A1B9A',
            lineHeight: 1.5,
          }}>
            {coaching.insights}
          </div>
        )}

        {/* Confidence */}
        {coaching.confidence > 0 && (
          <div style={{
            marginTop: '12px',
            fontSize: '11px',
            color: '#bbb',
            textAlign: 'right',
          }}>
            Уверенность: {Math.round(coaching.confidence * 100)}%
          </div>
        )}
      </div>
    </div>
  );
}
