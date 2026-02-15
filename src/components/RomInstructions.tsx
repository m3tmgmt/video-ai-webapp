// Инструкции для ROM замера
// Текстовые (Week 1-2), голосовые через Pipecat (Week 5-6)

import type { IRomTask } from '../types/index.ts';

interface RomInstructionsProps {
  currentTask: IRomTask | null;
}

export function RomInstructions({ currentTask }: RomInstructionsProps) {
  if (!currentTask) {
    return (
      <div style={{
        marginTop: '16px',
        padding: '16px',
        background: '#f5f5f5',
        borderRadius: '8px',
        textAlign: 'center',
      }}>
        <p style={{ margin: 0, color: '#666' }}>
          Нет активного ROM задания
        </p>
      </div>
    );
  }

  return (
    <div style={{
      marginTop: '16px',
      padding: '16px',
      background: '#e3f2fd',
      borderRadius: '8px',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>ROM замер</strong>
        <span style={{
          padding: '2px 8px',
          borderRadius: '4px',
          fontSize: '12px',
          background: currentTask.priority === 'high' ? '#ffebee' : '#f5f5f5',
          color: currentTask.priority === 'high' ? '#c62828' : '#666',
        }}>
          {currentTask.priority}
        </span>
      </div>
      <p style={{ margin: '8px 0 4px', fontSize: '14px', color: '#666' }}>
        {currentTask.joint} — {currentTask.movement}
      </p>
      <p style={{ margin: '4px 0', fontSize: '16px' }}>
        💬 {currentTask.voiceInstruction}
      </p>
      <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#999' }}>
        Норма: {currentTask.normalRange.min}°–{currentTask.normalRange.max}° | {currentTask.durationSeconds}с
      </p>
    </div>
  );
}
