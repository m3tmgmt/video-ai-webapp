// Хук для загрузки истории ROM, расписания и AI coaching
// B-08: Dashboard data fetching с fallback

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase.ts';
import type {
  IRomTrendPoint,
  IRomCoachingResult,
  IRomSchedule,
} from '../types/index.ts';

interface UseRomHistoryResult {
  /** Данные для графика тренда */
  trendData: IRomTrendPoint[];
  /** AI coaching результат */
  coaching: IRomCoachingResult | null;
  /** Расписания пользователя */
  schedules: IRomSchedule[];
  /** Следующий запланированный замер */
  nextScheduled: IRomSchedule | null;
  /** Доступные суставы */
  availableJoints: string[];
  /** Загрузка */
  loading: boolean;
  /** Ошибка */
  error: string | null;
  /** Перезагрузить данные */
  refresh: () => void;
}

// Supabase Edge Function URL
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

/** Загрузка AI coaching через Edge Function (Level 1 → 2 → 3 fallback) */
async function fetchCoaching(
  userId: string,
  joint?: string,
): Promise<IRomCoachingResult> {
  // Level 1: Edge Function (Groq AI внутри)
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/rom-coaching`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ userId, joint }),
    });

    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('[Dashboard] Edge Function fallback:', err);
  }

  // Level 3: Hardcoded (Level 2 rule-based — внутри Edge Function)
  return {
    improvement: 'Данные загружаются. Выполните замер ROM для анализа прогресса.',
    nextSteps: [
      'Выполните замер ROM',
      'Делайте замеры регулярно для отслеживания прогресса',
    ],
    insights: 'Начните отслеживать ROM для получения персонализированных рекомендаций.',
    milestones: [],
    weekOverWeek: null,
    confidence: 0,
    source: 'hardcoded',
  };
}

export function useRomHistory(
  userId: string | null,
  selectedJoint?: string,
): UseRomHistoryResult {
  const [trendData, setTrendData] = useState<IRomTrendPoint[]>([]);
  const [coaching, setCoaching] = useState<IRomCoachingResult | null>(null);
  const [schedules, setSchedules] = useState<IRomSchedule[]>([]);
  const [availableJoints, setAvailableJoints] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Загрузить историю ROM (последние 90 дней)
      const ninetyDaysAgo = new Date();
      ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

      let historyQuery = supabase
        .from('rom_measurements')
        .select('degrees, joint, movement, measured_at, confidence, normal_range, is_normal')
        .eq('client_id', userId)
        .gte('measured_at', ninetyDaysAgo.toISOString())
        .order('measured_at', { ascending: true });

      if (selectedJoint) {
        historyQuery = historyQuery.eq('joint', selectedJoint);
      }

      const { data: history, error: historyError } = await historyQuery;

      if (historyError) {
        console.error('[Dashboard] History error:', historyError);
        setError('Ошибка загрузки данных ROM');
        setLoading(false);
        return;
      }

      // Определить доступные суставы
      const joints = [...new Set((history ?? []).map((h) => h.joint as string))];
      setAvailableJoints(joints);

      // Преобразовать в IRomTrendPoint[]
      const points: IRomTrendPoint[] = (history ?? []).map((h) => ({
        date: (h.measured_at as string).slice(0, 10),
        degrees: h.degrees as number,
        joint: h.joint as string,
        confidence: h.confidence as number,
        isNormal: h.is_normal as boolean,
      }));
      setTrendData(points);

      // 2. Загрузить расписания
      const { data: schedData } = await supabase
        .from('rom_schedules')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('next_due_at', { ascending: true });

      const mappedSchedules: IRomSchedule[] = (schedData ?? []).map((s) => ({
        id: s.id as string,
        userId: s.user_id as string,
        clientId: (s.client_id as string) ?? null,
        joint: s.joint as string,
        exercise: s.exercise as string,
        frequencyDays: s.frequency_days as number,
        lastMeasuredAt: (s.last_measured_at as string) ?? null,
        nextDueAt: s.next_due_at as string,
        weekNumber: s.week_number as number,
        isActive: s.is_active as boolean,
        createdAt: s.created_at as string,
        updatedAt: s.updated_at as string,
      }));
      setSchedules(mappedSchedules);

      // 3. Загрузить AI coaching
      const coachingResult = await fetchCoaching(userId, selectedJoint);
      setCoaching(coachingResult);
    } catch (err) {
      console.error('[Dashboard] Error:', err);
      setError('Ошибка загрузки данных');
    } finally {
      setLoading(false);
    }
  }, [userId, selectedJoint]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const nextScheduled = schedules.length > 0 ? schedules[0] : null;

  return {
    trendData,
    coaching,
    schedules,
    nextScheduled,
    availableJoints,
    loading,
    error,
    refresh: loadData,
  };
}
