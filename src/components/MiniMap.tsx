import React, { useState } from 'react';
import { Maximize2, Minimize2, MapPin, Lock } from 'lucide-react';
import { GameEvent, KosSessionState, Participant, Scenario } from '../types/game';

interface Props {
  scenario: Scenario;
  participants: Participant[];
  mySlot: number;
  myLocationId: string;
  foodStockRemaining: number;
  kosState?: KosSessionState | null;
  canQuickMove?: boolean;
  recentVisibleEvents?: GameEvent[];
  onQuickMove?: (locId: string) => void;
}

export const MiniMap: React.FC<Props> = ({
  scenario,
  participants,
  mySlot,
  myLocationId,
  foodStockRemaining,
  kosState,
  canQuickMove,
  recentVisibleEvents = [],
  onQuickMove,
}) => {
  const [expanded, setExpanded] = useState(false);

  const isKosMode = scenario.modeType === 'slice_of_life_kos';
  const living = participants.filter((p) => !p.isEliminated);
  const playersInMyRoom = living.filter((p) => p.currentLocation === myLocationId);
  const now = Date.now();

  const renderMapCanvas = (heightPx: number) => (
    <div
      className={`minimap-canvas ${isKosMode ? 'minimap-canvas-kos' : ''}`}
      style={{ height: `${heightPx}px` }}
    >
      {isKosMode && (
        <div className="minimap-zone-headers" aria-hidden="true">
          <span>AREA DALAM KOS</span>
          <span>AREA SEKITAR</span>
        </div>
      )}

      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="minimap-lines"
        aria-hidden="true"
      >
        {isKosMode ? (
          <>
            <line
              x1="58"
              y1="4"
              x2="58"
              y2="96"
              strokeDasharray="3 3"
              style={{ stroke: 'rgba(203, 162, 88, 0.35)' }}
            />
            <line x1="18" y1="22" x2="42" y2="22" />
            <line x1="18" y1="22" x2="18" y2="54" />
            <line x1="42" y1="22" x2="42" y2="54" />
            <line x1="18" y1="54" x2="42" y2="54" />
            <line x1="42" y1="54" x2="78" y2="22" />
            <line x1="42" y1="54" x2="78" y2="54" />
            <line x1="42" y1="54" x2="60" y2="82" strokeDasharray="2 2" />
            <line x1="78" y1="22" x2="78" y2="54" strokeDasharray="2 2" />
            <line x1="78" y1="54" x2="60" y2="82" strokeDasharray="2 2" />
          </>
        ) : (
          <>
            <line x1="20" y1="26" x2="50" y2="44" />
            <line x1="80" y1="26" x2="50" y2="44" />
            <line x1="22" y1="78" x2="50" y2="44" />
            <line x1="78" y1="78" x2="50" y2="44" />
            <line x1="20" y1="26" x2="80" y2="26" strokeDasharray="2 2" />
            <line x1="22" y1="78" x2="78" y2="78" strokeDasharray="2 2" />
          </>
        )}
      </svg>

      {scenario.locations.map((loc) => {
        const isHere = loc.id === myLocationId;
        const clickable =
          Boolean(canQuickMove) && !loc.isLockedInSocial && loc.id !== myLocationId;
        const occupants = living.filter((p) => p.currentLocation === loc.id);
        const hasRecentAction = occupants.some(
          (p) => p.lastActionAt && now - p.lastActionAt < 4500
        );

        let subBadgeText: string | null = null;
        let subBadgeWarn = false;
        if (!isKosMode && loc.id === 'kafetaria') {
          subBadgeText = `Stok: ${foodStockRemaining}`;
        } else if (isKosMode && kosState) {
          if (loc.id === 'kamar-mandi') {
            subBadgeText = `Bilik: ${kosState.bathroomOccupants.length}/${kosState.bathroomCapacity}`;
            subBadgeWarn = kosState.bathroomOccupants.length >= kosState.bathroomCapacity;
          } else if (loc.id === 'dapur') {
            subBadgeText = `Kulkas: ${kosState.fridgeItems.length} | Kompor ${kosState.stoveCount}`;
          } else if (loc.id === 'teras') {
            if (kosState.isRaining && kosState.laundryOutside) {
              subBadgeText = 'HUJAN: Jemuran!';
              subBadgeWarn = true;
            } else {
              subBadgeText = `Kas: ${Math.round(kosState.renovationFund / 1000)}rb`;
            }
          }
        }

        return (
          <button
            key={loc.id}
            type="button"
            disabled={!clickable}
            onClick={() => clickable && onQuickMove?.(loc.id)}
            className={`minimap-node ${isKosMode ? 'minimap-node-kos' : ''} ${
              isHere ? 'here' : ''
            } ${loc.isLockedInSocial ? 'locked' : ''} ${clickable ? 'clickable' : ''} ${
              hasRecentAction ? 'pulsing' : ''
            }`}
            style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
            title={
              clickable
                ? `Klik untuk langsung pindah ke ${loc.name}`
                : loc.description
            }
          >
            <div className="flex items-center gap-1">
              {isHere && <MapPin size={11} strokeWidth={2} color="#111215" />}
              {loc.isLockedInSocial && <Lock size={10} strokeWidth={1.75} />}
              <span>{loc.shortLabel}</span>
            </div>

            {subBadgeText && (
              <span
                className="minimap-subbadge"
                style={
                  subBadgeWarn && !isHere
                    ? { color: 'var(--accent)', fontWeight: 700 }
                    : undefined
                }
              >
                {subBadgeText}
              </span>
            )}

            {isHere ? (
              <div className="minimap-dots">
                {playersInMyRoom.map((p) => (
                  <span
                    key={p.slotNumber}
                    className={`minimap-dot ${p.slotNumber === mySlot ? 'self' : ''}`}
                    title={`Player ${p.slotNumber}`}
                  >
                    P{p.slotNumber}
                  </span>
                ))}
              </div>
            ) : (
              !loc.isLockedInSocial &&
              occupants.length > 0 && (
                <div className="minimap-anon-count">
                  <span className="anon-pulse-dot" />
                  <span>{occupants.length} hadir</span>
                </div>
              )
            )}
          </button>
        );
      })}
    </div>
  );

  const latestMoveFeed = recentVisibleEvents.slice(0, 2);

  return (
    <>
      <div className="panel-compact minimap-card">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="live-indicator-dot" />
            <span className="section-label" style={{ marginBottom: 0 }}>
              {isKosMode ? 'Peta Live Wisma Melati' : 'Peta Live Blok C'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost text-xs"
            style={{ padding: '0.2rem 0.45rem' }}
            onClick={() => setExpanded(true)}
            title="Perbesar Peta"
          >
            <Maximize2 size={13} strokeWidth={1.5} />
          </button>
        </div>

        {renderMapCanvas(isKosMode ? 235 : 205)}

        <div className="flex items-center justify-between text-xs text-muted mt-2 flex-wrap gap-1">
          <span>
            {isKosMode ? 'Lokasi sama:' : 'Sekamar:'}{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {playersInMyRoom.map((p) => `P${p.slotNumber}`).join(', ')}
            </strong>
          </span>
          {canQuickMove && (
            <span style={{ color: 'var(--accent)' }}>Klik lokasi = langsung pindah</span>
          )}
        </div>

        {latestMoveFeed.length > 0 && (
          <div className="mt-2 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            {latestMoveFeed.map((ev) => (
              <div key={ev.id} className="text-xs text-subtle" style={{ lineHeight: 1.45 }}>
                {ev.outcomeText}
              </div>
            ))}
          </div>
        )}
      </div>

      {expanded && (
        <div className="modal-backdrop" onClick={() => setExpanded(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="section-label">Denah Taktis Real-Time</span>
                <h3 className="serif-title" style={{ fontSize: '1.75rem' }}>
                  {scenario.venue}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setExpanded(false)}
              >
                <Minimize2 size={16} strokeWidth={1.5} />
              </button>
            </div>

            {renderMapCanvas(isKosMode ? 360 : 340)}

            <div className="flex flex-col gap-2 mt-4">
              {scenario.locations.map((l) => (
                <div key={l.id} className="subpanel text-xs flex justify-between gap-2">
                  <strong>
                    {l.name}
                    {l.zone ? ` (${l.zone === 'inside' ? 'Dalam Kos' : 'Luar Kos'})` : ''}
                  </strong>
                  <span className="text-muted">{l.description}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
