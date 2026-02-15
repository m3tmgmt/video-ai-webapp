// Session Sync — Video AI producer side
// Отправляет события в Supabase Realtime для Mini App и Bot
// Канал: session-sync:{syncId}, событие: 'sync'
// Совпадает с masterbot-miniapp/src/hooks/useSessionSync.ts (consumer)
// 3-level fallback: Realtime → offline queue → localStorage

import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase.ts';
import type {
  ISessionSyncEvent,
  SessionSyncEventType,
  ISyncQueueItem,
  SyncStatus,
  IRomResult,
} from '../types/index.ts';

// ═══════════════════════════════════════════════════════════════
// Константы
// ═══════════════════════════════════════════════════════════════

/** Максимум попыток отправки */
const MAX_RETRIES = 3;
/** Базовая задержка для exponential backoff (мс): 1s → 2s → 4s */
const BASE_RETRY_DELAY_MS = 1000;
/** Batch размер для upload кадров */
const BATCH_SIZE = 250;
/** Ключ localStorage для offline очереди */
const OFFLINE_QUEUE_KEY = 'plemya_videoai_sync_queue';
/** Интервал попыток переподключения (мс) */
const RECONNECT_INTERVAL_MS = 5000;

// ═══════════════════════════════════════════════════════════════
// VideoAiSessionSync — класс синхронизации
// ═══════════════════════════════════════════════════════════════

export class VideoAiSessionSync {
  private sessionSyncId: string;
  private channel: RealtimeChannel | null = null;
  private status: SyncStatus = 'idle';
  private offlineQueue: ISyncQueueItem[] = [];
  private onStatusChange?: (status: SyncStatus) => void;
  private onRemoteEvent?: (event: ISessionSyncEvent) => void;
  private reconnectTimer: ReturnType<typeof setInterval> | null = null;
  private queueIdCounter = 0;

  constructor(
    sessionSyncId: string,
    options?: {
      onStatusChange?: (status: SyncStatus) => void;
      onRemoteEvent?: (event: ISessionSyncEvent) => void;
    },
  ) {
    this.sessionSyncId = sessionSyncId;
    this.onStatusChange = options?.onStatusChange;
    this.onRemoteEvent = options?.onRemoteEvent;

    // Восстановление offline queue из localStorage
    this.restoreOfflineQueue();
  }

  // ─── Подключение ───

  /** Подключение к Supabase Realtime каналу */
  connect(): void {
    if (this.channel) return;

    this.setStatus('syncing');

    // Канал совпадает с Mini App: session-sync:{syncId}
    // Событие: 'sync' (совпадает с useSessionSync.ts:168)
    this.channel = supabase
      .channel(`session-sync:${this.sessionSyncId}`)
      .on('broadcast', { event: 'sync' }, (payload) => {
        const event = payload.payload as ISessionSyncEvent;
        // Обработка входящих событий от Mini App / Bot (не от себя)
        if (event.source !== 'video_ai') {
          this.onRemoteEvent?.(event);
        }
      })
      .subscribe((status, err) => {
        if (status === 'SUBSCRIBED') {
          this.setStatus('synced');
          this.stopReconnect();
          // Flush offline queue при успешном подключении
          void this.flushOfflineQueue();
          // Broadcast channel_connected
          void this.sendEvent('channel_connected', { channel: 'video_ai' });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.setStatus('offline');
          console.warn(`[VideoAiSync] ${status}:`, err?.message);
          this.startReconnect();
        } else if (status === 'CLOSED') {
          this.setStatus('idle');
        }
      });
  }

  // ─── Отправка событий ───

  /**
   * Отправка события с retry + offline fallback.
   * Level 1: Realtime broadcast (3 попытки, exponential backoff)
   * Level 2: Offline queue (persisted в localStorage)
   */
  async sendEvent(type: SessionSyncEventType, payload: unknown): Promise<boolean> {
    const event: ISessionSyncEvent = {
      sessionSyncId: this.sessionSyncId,
      source: 'video_ai',
      type,
      payload,
      timestamp: Date.now(),
    };

    // Level 1: Realtime broadcast
    if (this.channel && this.status === 'synced') {
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
          await this.channel.send({
            type: 'broadcast',
            event: 'sync',
            payload: event,
          });
          return true;
        } catch (err) {
          console.warn(`[VideoAiSync] Retry ${attempt + 1}/${MAX_RETRIES}:`, err);
          if (attempt < MAX_RETRIES - 1) {
            await this.delay(BASE_RETRY_DELAY_MS * Math.pow(2, attempt));
          }
        }
      }
    }

    // Level 2: Offline queue (persisted to localStorage)
    this.enqueue(type, payload);
    return false;
  }

  /**
   * Отправка ROM результатов.
   * Каждый результат отправляется как отдельное rom_measured событие,
   * совпадая с Mini App accumulator (useSessionSync.ts:74-85).
   */
  async sendRomResults(results: IRomResult[]): Promise<boolean> {
    let allSent = true;

    for (const result of results) {
      // Payload shape совпадает с accumulateVideoAiResult в Mini App
      const sent = await this.sendEvent('rom_measured', {
        joint: result.joint,
        movement: result.movement,
        degrees: result.degrees,
        confidence: result.confidence,
      });
      if (!sent) allSent = false;
    }

    return allSent;
  }

  /**
   * Отправка video_completed с итоговыми данными.
   * Payload shape совпадает с IVideoAiSyncResult (useSessionSync.ts:100-109).
   */
  async sendVideoCompleted(payload: {
    romMeasurements: Array<{ joint: string; movement: string; degrees: number; confidence: number }>;
    asymmetries: Array<{ joint: string; leftDegrees: number; rightDegrees: number; differencePercent: number }>;
    snapshots: Array<{ timestamp: number; imageUrl: string; annotation: string }>;
    quality: number;
  }): Promise<boolean> {
    return this.sendEvent('video_completed', {
      ...payload,
      status: 'completed',
    });
  }

  /**
   * Batch upload кадров (250 за раз).
   * Вставляет в Supabase таблицу rom_frame_data.
   * При ошибке — добавляет в offline queue.
   */
  async batchUploadFrames(
    sessionId: string,
    frames: Array<{ angle: number; confidence: number; timestamp: number }>,
  ): Promise<{ success: boolean; error?: string }> {
    if (frames.length === 0) {
      return { success: true };
    }

    let lastError: string | undefined;

    for (let i = 0; i < frames.length; i += BATCH_SIZE) {
      const batch = frames.slice(i, i + BATCH_SIZE);

      try {
        const { error } = await supabase
          .from('rom_frame_data')
          .insert(
            batch.map((f) => ({
              session_sync_id: sessionId,
              angle: f.angle,
              confidence: f.confidence,
              measured_at: new Date(f.timestamp).toISOString(),
            })),
          );

        if (error) {
          console.warn(`[VideoAiSync] Batch upload error:`, error.message);
          lastError = error.message;
          // Level 2: queue for retry
          this.enqueue('session_updated', { batchFrames: batch, sessionId });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[VideoAiSync] Batch upload failed:`, msg);
        lastError = msg;
        this.enqueue('session_updated', { batchFrames: batch, sessionId });
      }
    }

    return lastError ? { success: false, error: lastError } : { success: true };
  }

  // ─── Публичное API ───

  /** Получить текущий статус */
  getStatus(): SyncStatus {
    return this.status;
  }

  /** Получить размер offline очереди */
  getQueueSize(): number {
    return this.offlineQueue.length;
  }

  /** Disconnect и cleanup */
  async disconnect(): Promise<void> {
    // Broadcast channel_disconnected before leaving
    if (this.channel && this.status === 'synced') {
      try {
        await this.channel.send({
          type: 'broadcast',
          event: 'sync',
          payload: {
            sessionSyncId: this.sessionSyncId,
            source: 'video_ai',
            type: 'channel_disconnected',
            payload: { channel: 'video_ai' },
            timestamp: Date.now(),
          } satisfies ISessionSyncEvent,
        });
      } catch {
        // Игнорируем ошибки при disconnect
      }
    }

    this.stopReconnect();
    this.persistOfflineQueue();

    if (this.channel) {
      await supabase.removeChannel(this.channel);
      this.channel = null;
    }
    this.setStatus('idle');
  }

  // ─── Private методы ───

  /** Обновить статус и уведомить callback */
  private setStatus(status: SyncStatus): void {
    this.status = status;
    this.onStatusChange?.(status);
  }

  /** Добавить элемент в offline очередь */
  private enqueue(type: SessionSyncEventType, payload: unknown): void {
    this.offlineQueue.push({
      id: `q_${++this.queueIdCounter}_${Date.now()}`,
      type,
      payload,
      retries: 0,
      createdAt: Date.now(),
    });
    if (this.status !== 'offline') {
      this.setStatus('offline');
    }
    this.persistOfflineQueue();
  }

  /** Flush offline очереди при восстановлении соединения */
  private async flushOfflineQueue(): Promise<void> {
    if (this.offlineQueue.length === 0) return;

    console.log(`[VideoAiSync] Flushing ${this.offlineQueue.length} queued events...`);

    const queue = [...this.offlineQueue];
    this.offlineQueue = [];

    for (const item of queue) {
      if (item.retries >= MAX_RETRIES) {
        console.warn(`[VideoAiSync] Dropping exhausted item: ${item.type} (${MAX_RETRIES} retries)`);
        continue;
      }

      const success = await this.sendEvent(item.type, item.payload);
      if (!success) {
        item.retries++;
        this.offlineQueue.push(item);
      }
    }

    this.persistOfflineQueue();

    if (this.offlineQueue.length === 0 && this.channel) {
      this.setStatus('synced');
    }
  }

  /** Сохранить offline очередь в localStorage */
  private persistOfflineQueue(): void {
    try {
      const key = `${OFFLINE_QUEUE_KEY}_${this.sessionSyncId}`;
      if (this.offlineQueue.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(this.offlineQueue));
      }
    } catch {
      // localStorage может быть полным или недоступным
    }
  }

  /** Восстановить offline очередь из localStorage */
  private restoreOfflineQueue(): void {
    try {
      const stored = localStorage.getItem(`${OFFLINE_QUEUE_KEY}_${this.sessionSyncId}`);
      if (stored) {
        this.offlineQueue = JSON.parse(stored) as ISyncQueueItem[];
        if (this.offlineQueue.length > 0) {
          console.log(`[VideoAiSync] Restored ${this.offlineQueue.length} queued events`);
        }
      }
    } catch {
      this.offlineQueue = [];
    }
  }

  /** Запустить таймер переподключения */
  private startReconnect(): void {
    if (this.reconnectTimer) return;

    this.reconnectTimer = setInterval(() => {
      if (this.status === 'offline' || this.status === 'error') {
        console.log('[VideoAiSync] Attempting reconnect...');
        // Удаляем текущий канал и пробуем заново
        if (this.channel) {
          void supabase.removeChannel(this.channel);
          this.channel = null;
        }
        this.connect();
      } else {
        this.stopReconnect();
      }
    }, RECONNECT_INTERVAL_MS);
  }

  /** Остановить таймер переподключения */
  private stopReconnect(): void {
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /** Задержка (для exponential backoff) */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
