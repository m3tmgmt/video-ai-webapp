// Performance Dashboard — overlay для мониторинга в реальном времени
// Step B-06: FPS gauge, detection time, GPU, memory, sync status, CSV export
// Обновляется 2x/сек (НЕ каждый кадр — минимальный overhead)

import { useState, useEffect, useCallback } from 'react';
import type { FpsMonitor } from '../lib/performance-monitor.ts';
import type { IPerformanceStats, SyncStatus } from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Props
// ═══════════════════════════════════════════════════════════════

interface PerformanceDashboardProps {
  /** Ссылка на FpsMonitor (singleton) */
  monitor: FpsMonitor;
  /** Текущий статус Session Sync */
  syncStatus: SyncStatus;
  /** Размер offline очереди */
  syncQueueSize: number;
  /** Видимость полной панели */
  visible: boolean;
  /** Toggle callback */
  onToggle: () => void;
}

/** Частота обновления dashboard (мс) */
const REFRESH_INTERVAL_MS = 500;

// ═══════════════════════════════════════════════════════════════
// Цвета по значениям
// ═══════════════════════════════════════════════════════════════

function getFpsColor(fps: number): string {
  if (fps > 20) return '#4CAF50';  // зелёный
  if (fps > 15) return '#FFC107';  // жёлтый
  return '#F44336';                // красный
}

function getDetectionTimeColor(ms: number): string {
  if (ms < 33) return '#4CAF50';   // в пределах 30fps budget
  if (ms < 66) return '#FFC107';   // 15fps budget
  return '#F44336';                // слишком медленно
}

function getSyncStatusColor(status: SyncStatus): string {
  switch (status) {
    case 'synced': return '#4CAF50';
    case 'syncing': return '#2196F3';
    case 'offline': return '#FF9800';
    case 'error': return '#F44336';
    default: return '#9E9E9E';
  }
}

function getSyncStatusLabel(status: SyncStatus, queueSize: number): string {
  switch (status) {
    case 'synced': return 'Sync';
    case 'syncing': return 'Connecting...';
    case 'offline': return `Offline (${queueSize})`;
    case 'error': return 'Error';
    default: return 'Idle';
  }
}

// ═══════════════════════════════════════════════════════════════
// Компонент
// ═══════════════════════════════════════════════════════════════

export function PerformanceDashboard({
  monitor,
  syncStatus,
  syncQueueSize,
  visible,
  onToggle,
}: PerformanceDashboardProps) {
  const [stats, setStats] = useState<IPerformanceStats | null>(null);

  // Polling stats at 2Hz (только когда видимо)
  useEffect(() => {
    // Всегда обновляем хотя бы для compact badge
    const interval = setInterval(() => {
      setStats(monitor.getStats());
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [monitor]);

  // CSV export
  const handleExport = useCallback(() => {
    const csv = monitor.exportMetrics();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `performance_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [monitor]);

  // ─── Compact mode (свёрнутый) ───

  if (!visible) {
    return (
      <button
        onClick={onToggle}
        style={{
          position: 'absolute',
          top: '100px',
          right: '8px',
          padding: '4px 10px',
          borderRadius: '12px',
          border: 'none',
          fontSize: '12px',
          fontFamily: 'monospace',
          fontWeight: 600,
          background: 'rgba(0, 0, 0, 0.6)',
          color: stats ? getFpsColor(stats.avgFps) : '#9E9E9E',
          cursor: 'pointer',
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <span style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: getSyncStatusColor(syncStatus),
          display: 'inline-block',
        }} />
        {stats?.avgFps ?? '—'} FPS
      </button>
    );
  }

  // ─── Full dashboard (развёрнутый) ───

  return (
    <div style={{
      position: 'absolute',
      top: '100px',
      right: '8px',
      width: '260px',
      background: 'rgba(0, 0, 0, 0.88)',
      borderRadius: '12px',
      padding: '12px',
      color: 'white',
      zIndex: 30,
      fontSize: '12px',
      fontFamily: 'monospace',
      backdropFilter: 'blur(8px)',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '10px',
        paddingBottom: '6px',
        borderBottom: '1px solid rgba(255,255,255,0.15)',
      }}>
        <span style={{ fontWeight: 700, fontSize: '13px' }}>Performance</span>
        <button
          onClick={onToggle}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255,255,255,0.5)',
            cursor: 'pointer',
            fontSize: '16px',
            padding: '0 4px',
          }}
        >
          ✕
        </button>
      </div>

      {stats && (
        <>
          {/* FPS Gauge */}
          <MetricRow
            label="FPS"
            value={`${stats.avgFps}`}
            detail={`min ${stats.minFps} / max ${stats.maxFps}`}
            barValue={Math.min(stats.avgFps / 30, 1)}
            barColor={getFpsColor(stats.avgFps)}
          />

          {/* Detection Time */}
          <MetricRow
            label="Detection"
            value={`${stats.avgDetectionTimeMs}ms`}
            detail={`budget: 33ms`}
            barValue={Math.min(stats.avgDetectionTimeMs / 66, 1)}
            barColor={getDetectionTimeColor(stats.avgDetectionTimeMs)}
          />

          {/* GPU */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: stats.avgGpuUtilization > 0 ? '#4CAF50' : '#FF9800',
              display: 'inline-block',
            }} />
            <span style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>GPU</span>
            <span>{stats.avgGpuUtilization > 0 ? 'Active' : 'CPU fallback'}</span>
          </div>

          {/* Memory */}
          {stats.currentMemoryMb > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>Memory</span>
              <span>{stats.currentMemoryMb} MB</span>
            </div>
          )}

          {/* Quality Level */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>Quality</span>
            <span style={{
              padding: '2px 6px',
              borderRadius: '4px',
              fontSize: '11px',
              background: stats.qualityLevel === 'high'
                ? 'rgba(76,175,80,0.3)'
                : stats.qualityLevel === 'medium'
                  ? 'rgba(33,150,243,0.3)'
                  : 'rgba(255,152,0,0.3)',
            }}>
              {stats.qualityLevel}
            </span>
          </div>

          {/* Frame Drops */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>Frame drops</span>
            <span style={{ color: stats.totalFrameDrops > 0 ? '#FF9800' : '#4CAF50' }}>
              {stats.totalFrameDrops}
            </span>
          </div>

          {/* Sync Status */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '8px',
            paddingTop: '6px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
          }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: getSyncStatusColor(syncStatus),
              display: 'inline-block',
            }} />
            <span style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>Sync</span>
            <span>{getSyncStatusLabel(syncStatus, syncQueueSize)}</span>
          </div>

          {/* Warnings */}
          {stats.warnings.length > 0 && (
            <div style={{
              marginTop: '6px',
              paddingTop: '6px',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              maxHeight: '80px',
              overflowY: 'auto',
            }}>
              {stats.warnings.slice(-5).map((w, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: '11px',
                    color: w.severity === 'critical'
                      ? '#EF5350'
                      : w.severity === 'warning'
                        ? '#FFA726'
                        : 'rgba(255,255,255,0.5)',
                    marginBottom: '3px',
                    lineHeight: 1.3,
                  }}
                >
                  {w.message}
                </div>
              ))}
            </div>
          )}

          {/* Export Button */}
          <button
            onClick={handleExport}
            style={{
              marginTop: '8px',
              width: '100%',
              padding: '6px',
              fontSize: '11px',
              fontFamily: 'monospace',
              background: 'rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.7)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '6px',
              cursor: 'pointer',
              transition: 'background 0.2s',
            }}
          >
            Download CSV Report
          </button>

          {/* Total Frames */}
          <div style={{
            marginTop: '6px',
            fontSize: '10px',
            color: 'rgba(255,255,255,0.3)',
            textAlign: 'center',
          }}>
            {monitor.getTotalFrames()} frames processed
          </div>
        </>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MetricRow — строка метрики с progress bar
// ═══════════════════════════════════════════════════════════════

function MetricRow({
  label,
  value,
  detail,
  barValue,
  barColor,
}: {
  label: string;
  value: string;
  detail: string;
  barValue: number;
  barColor: string;
}) {
  return (
    <div style={{ marginBottom: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
        <span style={{ color: 'rgba(255,255,255,0.7)' }}>{label}</span>
        <span style={{ color: barColor, fontWeight: 600 }}>{value}</span>
      </div>
      {/* Progress bar */}
      <div style={{
        width: '100%',
        height: '4px',
        background: 'rgba(255,255,255,0.1)',
        borderRadius: '2px',
        overflow: 'hidden',
      }}>
        <div style={{
          width: `${Math.max(0, Math.min(100, barValue * 100))}%`,
          height: '100%',
          background: barColor,
          borderRadius: '2px',
          transition: 'width 0.3s ease',
        }} />
      </div>
      <div style={{
        fontSize: '10px',
        color: 'rgba(255,255,255,0.35)',
        marginTop: '2px',
      }}>
        {detail}
      </div>
    </div>
  );
}
