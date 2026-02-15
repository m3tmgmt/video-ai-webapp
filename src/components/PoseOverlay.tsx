// 2D скелет на canvas поверх видео
// Step B.3: полная реализация — точки + соединения + FPS + active joint

import { useRef, useEffect } from 'react';
import type { IPoseLandmark } from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Соединения скелета (пары индексов landmark'ов)
// ═══════════════════════════════════════════════════════════════

const SKELETON_CONNECTIONS: [number, number][] = [
  // Торс
  [11, 12], [11, 23], [12, 24], [23, 24],
  // Левая рука
  [11, 13], [13, 15],
  // Правая рука
  [12, 14], [14, 16],
  // Левая нога
  [23, 25], [25, 27],
  // Правая нога
  [24, 26], [26, 28],
  // Левая кисть
  [15, 17], [15, 19], [15, 21],
  // Правая кисть
  [16, 18], [16, 20], [16, 22],
  // Левая стопа
  [27, 29], [27, 31], [29, 31],
  // Правая стопа
  [28, 30], [28, 32], [30, 32],
  // Лицо
  [0, 1], [1, 2], [2, 3], [3, 7],
  [0, 4], [4, 5], [5, 6], [6, 8],
  [9, 10],
];

// ═══════════════════════════════════════════════════════════════
// Цвета по уровню confidence
// ═══════════════════════════════════════════════════════════════

function getConfidenceColor(visibility: number): string {
  if (visibility > 0.8) return '#00FF00'; // зелёный
  if (visibility > 0.5) return '#FFFF00'; // жёлтый
  return '#FF4444'; // красный
}

function getFpsColor(fps: number): string {
  if (fps > 20) return '#00FF00';
  if (fps > 15) return '#FFFF00';
  return '#FF4444';
}

// ═══════════════════════════════════════════════════════════════
// PoseOverlay компонент
// ═══════════════════════════════════════════════════════════════

interface PoseOverlayProps {
  landmarks: IPoseLandmark[] | null;
  width: number;
  height: number;
  /** Индекс активного сустава для подсветки */
  activeJoint?: number;
  /** Текущий FPS для overlay */
  fps?: number;
  /** Зеркалить canvas (для фронтальной камеры) */
  mirrored?: boolean;
}

export function PoseOverlay({
  landmarks,
  width,
  height,
  activeJoint,
  fps,
  mirrored = true,
}: PoseOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Очистка canvas
    ctx.clearRect(0, 0, width, height);

    // Зеркалирование для фронтальной камеры
    ctx.save();
    if (mirrored) {
      ctx.scale(-1, 1);
      ctx.translate(-width, 0);
    }

    // Отрисовка скелета
    if (landmarks && landmarks.length > 0) {
      drawConnections(ctx, landmarks, width, height);
      drawLandmarks(ctx, landmarks, width, height);
      drawActiveJoint(ctx, landmarks, width, height, activeJoint);
    }

    ctx.restore();

    // FPS counter (не зеркалится — всегда в правом верхнем углу)
    if (fps !== undefined) {
      drawFpsCounter(ctx, fps, width);
    }
  }, [landmarks, width, height, activeJoint, fps, mirrored]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

// ═══════════════════════════════════════════════════════════════
// Функции отрисовки
// ═══════════════════════════════════════════════════════════════

/** Соединения (линии между точками) */
function drawConnections(
  ctx: CanvasRenderingContext2D,
  landmarks: IPoseLandmark[],
  w: number,
  h: number,
): void {
  ctx.lineWidth = 2;

  for (const [a, b] of SKELETON_CONNECTIONS) {
    const lmA = landmarks[a];
    const lmB = landmarks[b];

    // Показывать только если обе точки достаточно видимы
    if (!lmA || !lmB || lmA.visibility < 0.5 || lmB.visibility < 0.5) continue;

    ctx.beginPath();
    ctx.moveTo(lmA.x * w, lmA.y * h);
    ctx.lineTo(lmB.x * w, lmB.y * h);
    ctx.strokeStyle = '#00FF00';
    ctx.stroke();
  }
}

/** Точки (circles для каждого landmark) */
function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  landmarks: IPoseLandmark[],
  w: number,
  h: number,
): void {
  for (const lm of landmarks) {
    if (lm.visibility < 0.5) continue;

    const x = lm.x * w;
    const y = lm.y * h;

    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 2 * Math.PI);
    ctx.fillStyle = getConfidenceColor(lm.visibility);
    ctx.fill();
  }
}

/** Подсветка активного сустава (пульсирующий оранжевый круг) */
function drawActiveJoint(
  ctx: CanvasRenderingContext2D,
  landmarks: IPoseLandmark[],
  w: number,
  h: number,
  activeJoint?: number,
): void {
  if (activeJoint === undefined) return;

  const lm = landmarks[activeJoint];
  if (!lm || lm.visibility < 0.3) return;

  const x = lm.x * w;
  const y = lm.y * h;

  // Пульсация через синус от времени
  const pulse = Math.sin(Date.now() / 200) * 0.3 + 0.7; // 0.4 — 1.0
  const radius = 15 * pulse;

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.strokeStyle = '#FF8C00';
  ctx.lineWidth = 3;
  ctx.globalAlpha = pulse;
  ctx.stroke();
  ctx.globalAlpha = 1.0;
}

/** FPS counter в правом верхнем углу */
function drawFpsCounter(
  ctx: CanvasRenderingContext2D,
  fps: number,
  canvasWidth: number,
): void {
  const text = `${fps} FPS`;
  const padding = 6;
  const fontSize = 14;

  ctx.font = `bold ${fontSize}px monospace`;
  const textMetrics = ctx.measureText(text);
  const textWidth = textMetrics.width;

  const x = canvasWidth - textWidth - padding * 2 - 8;
  const y = 8;

  // Фон для читаемости
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(x, y, textWidth + padding * 2, fontSize + padding * 2);

  // Текст
  ctx.fillStyle = getFpsColor(fps);
  ctx.fillText(text, x + padding, y + padding + fontSize - 2);
}
