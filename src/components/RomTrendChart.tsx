// SVG Line Chart — ROM тренд за последние 30 дней
// B-08: Custom SVG (НЕ Recharts — бережём bundle size)

import type { IRomTrendPoint } from '../types/index.ts';

interface RomTrendChartProps {
  data: IRomTrendPoint[];
  normalRange?: { min: number; max: number };
  width?: number;
  height?: number;
}

const PADDING = { top: 20, right: 20, bottom: 40, left: 50 };

export function RomTrendChart({
  data,
  normalRange,
  width = 560,
  height = 280,
}: RomTrendChartProps) {
  if (data.length === 0) {
    return (
      <div style={{ padding: '32px', textAlign: 'center', background: '#f5f5f5', borderRadius: '8px' }}>
        <p style={{ color: '#666' }}>Нет данных ROM для графика</p>
      </div>
    );
  }

  const chartW = width - PADDING.left - PADDING.right;
  const chartH = height - PADDING.top - PADDING.bottom;

  // Вычислить диапазон значений
  const degrees = data.map((d) => d.degrees);
  const minDeg = Math.min(...degrees, normalRange?.min ?? Infinity);
  const maxDeg = Math.max(...degrees, normalRange?.max ?? -Infinity);
  const range = maxDeg - minDeg || 1;
  const yMin = Math.max(0, minDeg - range * 0.1);
  const yMax = maxDeg + range * 0.1;

  // Координаты точек
  const scaleX = (i: number) => PADDING.left + (i / Math.max(1, data.length - 1)) * chartW;
  const scaleY = (deg: number) => PADDING.top + chartH - ((deg - yMin) / (yMax - yMin)) * chartH;

  // Линия графика
  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(i)} ${scaleY(d.degrees)}`)
    .join(' ');

  // Y-axis тики (5 штук)
  const yTicks = Array.from({ length: 5 }, (_, i) => yMin + ((yMax - yMin) * i) / 4);

  // X-axis: показать каждую N-ю дату
  const xStep = Math.max(1, Math.floor(data.length / 5));

  return (
    <svg width={width} height={height} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* Нормальный диапазон (зелёная полоса) */}
      {normalRange && (
        <rect
          x={PADDING.left}
          y={scaleY(normalRange.max)}
          width={chartW}
          height={scaleY(normalRange.min) - scaleY(normalRange.max)}
          fill="rgba(76, 175, 80, 0.1)"
          stroke="rgba(76, 175, 80, 0.3)"
          strokeDasharray="4"
        />
      )}

      {/* Y-axis тики */}
      {yTicks.map((tick) => (
        <g key={tick}>
          <line
            x1={PADDING.left}
            y1={scaleY(tick)}
            x2={PADDING.left + chartW}
            y2={scaleY(tick)}
            stroke="#eee"
          />
          <text
            x={PADDING.left - 8}
            y={scaleY(tick) + 4}
            textAnchor="end"
            fontSize="11"
            fill="#999"
          >
            {Math.round(tick)}°
          </text>
        </g>
      ))}

      {/* X-axis даты */}
      {data.map((d, i) =>
        i % xStep === 0 ? (
          <text
            key={i}
            x={scaleX(i)}
            y={height - 8}
            textAnchor="middle"
            fontSize="10"
            fill="#999"
          >
            {d.date.slice(5)}
          </text>
        ) : null,
      )}

      {/* Линия тренда */}
      <path d={linePath} fill="none" stroke="#2196F3" strokeWidth="2" />

      {/* Точки */}
      {data.map((d, i) => (
        <circle
          key={i}
          cx={scaleX(i)}
          cy={scaleY(d.degrees)}
          r={d.milestone ? 6 : 3}
          fill={d.isNormal ? '#4CAF50' : '#FF5722'}
          stroke="white"
          strokeWidth="1"
        />
      ))}

      {/* Milestone маркеры */}
      {data
        .filter((d) => d.milestone)
        .map((d, i) => {
          const idx = data.indexOf(d);
          return (
            <text
              key={`ms-${i}`}
              x={scaleX(idx)}
              y={scaleY(d.degrees) - 12}
              textAnchor="middle"
              fontSize="10"
              fill="#FF9800"
              fontWeight="bold"
            >
              ★ {d.milestone}
            </text>
          );
        })}
    </svg>
  );
}
