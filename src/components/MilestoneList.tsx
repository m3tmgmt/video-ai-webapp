// Список достигнутых milestones с бейджами
// B-08: Dashboard milestones component

import type { IRomMilestone } from '../types/index.ts';

interface MilestoneListProps {
  milestones: IRomMilestone[];
}

const MILESTONE_ICONS: Record<string, string> = {
  first_measurement: '📏',
  improvement_5: '📈',
  improvement_10: '🚀',
  normal_range: '✅',
  streak_7: '🔥',
  streak_30: '💎',
};

export function MilestoneList({ milestones }: MilestoneListProps) {
  if (milestones.length === 0) {
    return (
      <div style={{ padding: '16px', textAlign: 'center', background: '#f5f5f5', borderRadius: '8px' }}>
        <p style={{ color: '#666', margin: 0, fontSize: '14px' }}>
          Пока нет достижений — начните замеры ROM
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {milestones.map((m, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '10px 14px',
            background: '#FFFDE7',
            borderRadius: '8px',
            border: '1px solid #FFF9C4',
          }}
        >
          <span style={{ fontSize: '20px' }}>
            {MILESTONE_ICONS[m.type] ?? '🏆'}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: '14px', color: '#333' }}>
              {m.label}
            </div>
            <div style={{ fontSize: '12px', color: '#999', marginTop: '2px' }}>
              {m.achievedAt.slice(0, 10)}
              {m.degrees != null && ` · ${m.degrees}°`}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
