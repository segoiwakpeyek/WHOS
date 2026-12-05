import React, { useEffect, useState } from 'react';
import { SUIT_FULL_LABELS } from '../engine/cards';
import { CardFlashEvent } from '../types/game';
import { SuitSymbol } from './SuitSymbol';

interface Props {
  flash: CardFlashEvent | null;
  onDone: () => void;
}

export const CardRevealOverlay: React.FC<Props> = ({ flash, onDone }) => {
  const durationMs = flash?.mode === 'tell_preview' ? 2800 : 3800;
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (!flash) return;
    setProgress(100);
    const start = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.max(0, 100 - (elapsed / durationMs) * 100);
      setProgress(pct);
      if (elapsed >= durationMs) {
        clearInterval(interval);
        onDone();
      }
    }, 50);

    return () => clearInterval(interval);
  }, [flash?.id, durationMs]);

  if (!flash) return null;

  return (
    <div className="card-reveal-backdrop" onClick={onDone}>
      <div className="card-reveal-stage" onClick={(e) => e.stopPropagation()}>
        <div className="card-reveal-card">
          <div className="flex items-center justify-between w-full">
            <span className="mono text-xs text-subtle">KERAH PUNGGUNG</span>
            <span className="mono text-xs" style={{ color: 'var(--accent)' }}>
              PLAYER {flash.targetSlot}
            </span>
          </div>

          <div className="card-reveal-center">
            <div className="card-reveal-emblem">
              <SuitSymbol suit={flash.perceivedSuit} size={92} />
            </div>
            <div className="serif-title" style={{ fontSize: '2rem', marginTop: '0.75rem' }}>
              {SUIT_FULL_LABELS[flash.perceivedSuit]}
            </div>
            <p className="text-xs text-muted mt-1">
              {flash.mode === 'tell_preview'
                ? 'Simbol terlihat sekilas — pilih simbol yang ingin kamu sampaikan.'
                : 'Simbol hanya ditampilkan sementara. Segera ingat atau catat.'}
            </p>
          </div>

          <div className="w-full">
            <div className="card-timer-track">
              <div className="card-timer-fill" style={{ width: `${progress}%` }} />
            </div>
            <button
              type="button"
              className="btn btn-secondary w-full mt-3 text-xs"
              onClick={onDone}
            >
              Ingat & Tutup Kartu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
