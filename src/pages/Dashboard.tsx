// Dashboard — ROM прогресс, AI coaching, milestones, PDF экспорт
// B-08: Основная страница дашборда

import { useRef, useState, useCallback } from 'react';
import { useRomHistory } from '../hooks/useRomHistory.ts';
import { RomTrendChart } from '../components/RomTrendChart.tsx';
import { WeekComparison } from '../components/WeekComparison.tsx';
import { MilestoneList } from '../components/MilestoneList.tsx';
import { CoachingPanel } from '../components/CoachingPanel.tsx';
import type { AppPage } from '../types/index.ts';

interface DashboardProps {
  userId: string | null;
  onNavigate: (page: AppPage) => void;
}

export function Dashboard({ userId, onNavigate }: DashboardProps) {
  const [selectedJoint, setSelectedJoint] = useState<string | undefined>();
  const [exporting, setExporting] = useState(false);
  const dashboardRef = useRef<HTMLDivElement>(null);

  const {
    trendData,
    coaching,
    schedules,
    nextScheduled,
    availableJoints,
    loading,
    error,
    refresh,
  } = useRomHistory(userId, selectedJoint);

  // PDF экспорт (dynamic import)
  const handleExportPdf = useCallback(async () => {
    if (!dashboardRef.current) return;
    setExporting(true);
    try {
      const { exportDashboardPdf } = await import('../lib/pdf-export.ts');
      await exportDashboardPdf(dashboardRef.current);
    } catch (err) {
      console.error('[Dashboard] PDF export error:', err);
    } finally {
      setExporting(false);
    }
  }, []);

  if (!userId) {
    return (
      <div style={{ padding: '60px 20px 20px', textAlign: 'center' }}>
        <h2 style={{ color: '#333' }}>Dashboard</h2>
        <p style={{ color: '#666' }}>userId не указан в URL параметрах</p>
        <button
          onClick={() => onNavigate('setup')}
          style={btnStyle}
        >
          Назад к настройке
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '60px 16px 20px', maxWidth: '640px', margin: '0 auto' }}>
      <div ref={dashboardRef}>
        {/* Заголовок */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ margin: 0, fontSize: '20px', color: '#333' }}>ROM Dashboard</h2>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={refresh} style={smallBtnStyle} disabled={loading}>
              Обновить
            </button>
            <button onClick={handleExportPdf} style={smallBtnStyle} disabled={exporting || loading}>
              {exporting ? 'Экспорт...' : 'PDF'}
            </button>
          </div>
        </div>

        {/* Ошибка */}
        {error && (
          <div style={{
            padding: '12px',
            background: '#FFEBEE',
            borderRadius: '8px',
            color: '#C62828',
            fontSize: '14px',
            marginBottom: '16px',
          }}>
            {error}
          </div>
        )}

        {/* Фильтр по суставу */}
        {availableJoints.length > 1 && (
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '13px', color: '#666', marginRight: '8px' }}>
              Сустав:
            </label>
            <select
              value={selectedJoint ?? ''}
              onChange={(e) => setSelectedJoint(e.target.value || undefined)}
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid #ddd',
                fontSize: '13px',
              }}
            >
              <option value="">Все суставы</option>
              {availableJoints.map((j) => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </div>
        )}

        {/* ROM тренд */}
        <Section title="Тренд ROM">
          {loading ? <Skeleton height={280} /> : (
            <RomTrendChart
              data={trendData}
              normalRange={
                trendData.length > 0
                  ? undefined // normalRange передаётся если доступен
                  : undefined
              }
            />
          )}
        </Section>

        {/* Сравнение недель */}
        <Section title="Неделя к неделе">
          {loading ? <Skeleton height={160} /> : (
            <WeekComparison data={coaching?.weekOverWeek ?? null} />
          )}
        </Section>

        {/* AI Coaching */}
        <Section title="">
          <CoachingPanel coaching={coaching} loading={loading} />
        </Section>

        {/* Milestones */}
        <Section title="Достижения">
          {loading ? <Skeleton height={120} /> : (
            <MilestoneList milestones={coaching?.milestones ?? []} />
          )}
        </Section>

        {/* Следующий замер */}
        {nextScheduled && (
          <Section title="Следующий замер">
            <div style={{
              padding: '14px',
              background: '#E3F2FD',
              borderRadius: '8px',
              fontSize: '14px',
              color: '#1565C0',
            }}>
              <strong>{nextScheduled.joint}</strong> — {nextScheduled.exercise}
              <br />
              <span style={{ fontSize: '12px', color: '#1976D2' }}>
                Запланирован: {new Date(nextScheduled.nextDueAt).toLocaleDateString('ru-RU')}
                {' · '}Каждые {nextScheduled.frequencyDays} дн.
                {' · '}Неделя {nextScheduled.weekNumber}
              </span>
            </div>
          </Section>
        )}

        {/* Расписание */}
        {schedules.length > 1 && (
          <Section title="Расписание">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {schedules.slice(1).map((s) => (
                <div key={s.id} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  background: '#FAFAFA',
                  borderRadius: '6px',
                  fontSize: '13px',
                }}>
                  <span style={{ color: '#333' }}>{s.joint} — {s.exercise}</span>
                  <span style={{ color: '#999' }}>
                    {new Date(s.nextDueAt).toLocaleDateString('ru-RU')}
                  </span>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>

      {/* Навигация */}
      <div style={{ marginTop: '24px', display: 'flex', gap: '12px' }}>
        <button onClick={() => onNavigate('setup')} style={btnStyle}>
          Новый замер
        </button>
        <button onClick={() => onNavigate('results')} style={{ ...btnStyle, background: '#757575' }}>
          Результаты
        </button>
      </div>
    </div>
  );
}

// Секция с заголовком
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '20px' }}>
      {title && (
        <h3 style={{ margin: '0 0 8px', fontSize: '15px', color: '#555' }}>{title}</h3>
      )}
      {children}
    </div>
  );
}

// Skeleton placeholder
function Skeleton({ height }: { height: number }) {
  return (
    <div style={{
      height: `${height}px`,
      background: 'linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%)',
      backgroundSize: '200% 100%',
      borderRadius: '8px',
      animation: 'shimmer 1.5s infinite',
    }}>
      <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
    </div>
  );
}

// Стили кнопок
const btnStyle: React.CSSProperties = {
  padding: '10px 20px',
  background: '#2196F3',
  color: 'white',
  border: 'none',
  borderRadius: '8px',
  fontSize: '14px',
  cursor: 'pointer',
  flex: 1,
};

const smallBtnStyle: React.CSSProperties = {
  padding: '6px 12px',
  background: '#e0e0e0',
  color: '#333',
  border: 'none',
  borderRadius: '6px',
  fontSize: '12px',
  cursor: 'pointer',
};
