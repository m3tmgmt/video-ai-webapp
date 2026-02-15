// Предупреждение о Chrome WASM баге (низкий FPS MediaPipe)
// Chromium: ~7-8 FPS | Firefox: ~25-30 FPS

import { useMemo } from 'react';

/** Определение браузера */
function detectBrowser(): 'chrome' | 'firefox' | 'safari' | 'other' {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('firefox')) return 'firefox';
  if (ua.includes('safari') && !ua.includes('chrome')) return 'safari';
  if (ua.includes('chrome')) return 'chrome';
  return 'other';
}

export function BrowserWarning() {
  const browser = useMemo(() => detectBrowser(), []);
  const showWarning = browser === 'chrome';

  if (!showWarning) return null;

  return (
    <div style={{
      padding: '12px 16px',
      background: '#fff3e0',
      border: '1px solid #ff9800',
      borderRadius: '8px',
      marginBottom: '16px',
    }}>
      <strong>⚠️ Chrome WASM</strong>
      <p style={{ margin: '4px 0 0', fontSize: '14px' }}>
        В Chrome MediaPipe может работать на ~7-8 FPS из-за WASM бага.
        Для лучшей производительности рекомендуем <strong>Firefox</strong> (~25-30 FPS).
      </p>
    </div>
  );
}
