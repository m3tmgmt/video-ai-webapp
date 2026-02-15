// SVG Bar Chart — сравнение текущей и предыдущей недели
// B-08: Custom SVG (НЕ Recharts — бережём bundle size)

import type { IWeekComparison } from '../types/index.ts';

interface WeekComparisonProps {
  data: IWeekComparison | null;
  width?: number;
  height?: number;
}

export function WeekComparison({ data, width = 320, height = 160 }: WeekComparisonProps) {
  if (!data) {
    return (
      <div style={{ padding: '16px', textAlign: 'center', background: '#f5f5f5', borderRadius: '8px' }}>
        <p style={{ color: '#666', margin: 0, fontSize: '14px' }}>
          Нужны данные за 2 недели для сравнения
        </p>
      </div>
    );
  }

  const maxVal = Math.max(data.currentWeekAvg, data.previousWeekAvg, 1);
  const barMaxH = height - 60;
  const barW = 60;
  const gap = 40;
  const startX = (width - barW * 2 - gap) / 2;

  const prevH = (data.previousWeekAvg / maxVal) * barMaxH;
  const currH = (data.currentWeekAvg / maxVal) * barMaxH;
  const barY = height - 30;

  const isPositive = data.changeDegrees >= 0;
  const changeColor = isPositive ? '#4CAF50' : '#FF5722';
  const changeSign = isPositive ? '+' : '';

  return (
    <svg width={width} height={height} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* Прошлая неделя */}
      <rect
        x={startX}
        y={barY - prevH}
        width={barW}
        height={prevH}
        fill="#B0BEC5"
        rx={4}
      />
      <text
        x={startX + barW / 2}
        y={barY - prevH - 8}
        textAnchor="middle"
        fontSize="13"
        fontWeight="bold"
        fill="#607D8B"
      >
        {data.previousWeekAvg}°
      </text>
      <text
        x={startX + barW / 2}
        y={barY + 16}
        textAnchor="middle"
        fontSize="11"
        fill="#999"
      >
        Прошлая
      </text>

      {/* Текущая неделя */}
      <rect
        x={startX + barW + gap}
        y={barY - currH}
        width={barW}
        height={currH}
        fill="#2196F3"
        rx={4}
      />
      <text
        x={startX + barW + gap + barW / 2}
        y={barY - currH - 8}
        textAnchor="middle"
        fontSize="13"
        fontWeight="bold"
        fill="#1976D2"
      >
        {data.currentWeekAvg}°
      </text>
      <text
        x={startX + barW + gap + barW / 2}
        y={barY + 16}
        textAnchor="middle"
        fontSize="11"
        fill="#999"
      >
        Текущая
      </text>

      {/* Изменение */}
      <text
        x={width / 2}
        y={20}
        textAnchor="middle"
        fontSize="14"
        fontWeight="bold"
        fill={changeColor}
      >
        {changeSign}{data.changeDegrees}° ({changeSign}{data.changePercent}%)
      </text>
    </svg>
  );
}
