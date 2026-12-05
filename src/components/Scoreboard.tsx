import React, { useEffect, useState } from 'react';
import { RotateCcw, LogOut } from 'lucide-react';
import { getScenarioById } from '../data/scenarios';
import { fetchLeaderboard } from '../services/socket';
import { useGame } from '../store/GameContext';
import { LeaderboardEntry } from '../types/game';

export const Scoreboard: React.FC = () => {
  const { room, session, isHost, myParticipant, returnToRoom, leaveRoom } = useGame();
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    fetchLeaderboard().then(setLeaderboard);
  }, [session?.id]);

  if (!room || !session) return null;
  const scenario = getScenarioById(room.scenarioId);
  const roomScores = room.roomScores || {};

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="panel flex items-center justify-between flex-wrap gap-4">
        <div>
          <span className="section-label">Hasil & Pembongkaran Identitas</span>
          <h1 className="serif-title" style={{ fontSize: '2.25rem' }}>
            {scenario.name} — Skor Akhir
          </h1>
          <p className="text-sm text-muted mt-1">{session.scenarioOutcome?.reason}</p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {isHost ? (
            <button type="button" className="btn btn-primary" onClick={returnToRoom}>
              <RotateCcw size={15} strokeWidth={1.5} />
              Kembali ke Room (Main Lagi)
            </button>
          ) : (
            <span className="tag tag-accent">
              Menunggu Host kembali ke Room untuk lanjut main...
            </span>
          )}

          <button type="button" className="btn btn-secondary" onClick={leaveRoom}>
            <LogOut size={15} strokeWidth={1.5} />
            Keluar ke Lobi
          </button>
        </div>
      </div>

      {/* Score Breakdown Table */}
      <div className="panel">
        <span className="section-label">
          Perolehan Poin Game Ini & Akumulasi Poin Room
        </span>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Slot</th>
                <th>Identitas Asli</th>
                <th>Tipe</th>
                <th>Skenario</th>
                <th>Tebak Player</th>
                <th>Tertebak</th>
                <th>Poin Game</th>
                <th>Total Poin Room</th>
                <th>Rincian</th>
              </tr>
            </thead>
            <tbody>
              {session.scores.map((sc) => {
                const isMe = myParticipant?.slotNumber === sc.slotNumber;
                const cumulativeRoomPts =
                  sc.type === 'human'
                    ? roomScores[sc.realName] ?? sc.totalPoints
                    : sc.totalPoints;

                return (
                  <tr key={sc.slotNumber}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      Player {sc.slotNumber}
                      {isMe && (
                        <span className="tag tag-accent" style={{ marginLeft: '0.4rem' }}>
                          Kamu
                        </span>
                      )}
                    </td>
                    <td style={{ fontWeight: 500 }}>{sc.realName}</td>
                    <td>
                      <span className={`tag ${sc.type === 'human' ? 'tag-success' : ''}`}>
                        {sc.type === 'human' ? 'Manusia' : 'Bot AI'}
                      </span>
                    </td>
                    <td className="mono">
                      {sc.scenarioPoints >= 0 ? `+${sc.scenarioPoints}` : sc.scenarioPoints}
                    </td>
                    <td className="mono">
                      {sc.guessHumanPoints >= 0
                        ? `+${sc.guessHumanPoints}`
                        : sc.guessHumanPoints}
                    </td>
                    <td
                      className="mono"
                      style={{ color: sc.exposedPenalty < 0 ? 'var(--danger)' : undefined }}
                    >
                      {sc.exposedPenalty}
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {sc.totalPoints > 0 ? `+${sc.totalPoints}` : sc.totalPoints}
                    </td>
                    <td
                      className="mono"
                      style={{
                        color:
                          cumulativeRoomPts < 0 ? 'var(--danger)' : 'var(--accent)',
                        fontWeight: 600,
                      }}
                    >
                      {sc.type === 'human'
                        ? cumulativeRoomPts > 0
                          ? `+${cumulativeRoomPts}`
                          : cumulativeRoomPts
                        : '-'}
                    </td>
                    <td className="text-xs text-muted">{sc.details.join(' · ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Reveal: Secret Role & Bot Personalities */}
      <div className="panel">
        <span className="section-label">
          Pembongkaran Kepribadian Bot & Peran Rahasia
        </span>
        <div className="flex flex-col gap-3">
          {session.participants
            .slice()
            .sort((a, b) => a.slotNumber - b.slotNumber)
            .map((p) => {
              const heldSecret = session.secretRoleHolders.includes(p.slotNumber);
              return (
                <div key={p.slotNumber} className="subpanel flex flex-col gap-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="mono" style={{ fontWeight: 600 }}>
                        Player {p.slotNumber}
                      </span>
                      <span>—</span>
                      <span style={{ fontWeight: 500 }}>
                        {p.type === 'human' ? p.realName : 'Bot AI'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {heldSecret && scenario.secretRole.name && (
                        <span className="tag tag-accent">{scenario.secretRole.name}</span>
                      )}
                      {p.personality && (
                        <>
                          <span className="tag">{p.personality.mbti}</span>
                          <span
                            className={`tag ${
                              p.personality.alignmentCategory === 'evil'
                                ? 'tag-danger'
                                : 'tag-success'
                            }`}
                          >
                            {p.personality.alignment}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {p.personality && (
                    <p className="text-xs text-muted">
                      Kebiasaan tersembunyi: {p.personality.habits.join('; ')}. Gaya bicara:{' '}
                      {p.personality.speechStyle}.
                    </p>
                  )}

                  {p.type === 'bot' && p.actionHistory.length > 0 && (
                    <div className="text-xs text-subtle mt-1">
                      <strong>Log Keputusan Internal Bot:</strong>{' '}
                      {p.actionHistory
                        .map(
                          (a) =>
                            `R${a.round}: ${a.actionLabel}${
                              a.reason ? ` (${a.reason})` : ''
                            }`
                        )
                        .join(' | ')}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      {/* Cross-Session Leaderboard */}
      <div className="panel">
        <span className="section-label">Papan Peringkat Lintas Sesi</span>
        {leaderboard.length === 0 ? (
          <p className="text-sm text-muted">Belum ada data peringkat tersimpan.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Pemain</th>
                  <th>Total Sesi</th>
                  <th>Menang</th>
                  <th>Tebak Player</th>
                  <th>Total Poin</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.slice(0, 10).map((lb, idx) => (
                  <tr key={lb.playerName}>
                    <td className="mono text-subtle">{String(idx + 1).padStart(2, '0')}</td>
                    <td style={{ fontWeight: 500 }}>{lb.playerName}</td>
                    <td className="mono">{lb.gamesPlayed}</td>
                    <td className="mono">{lb.wins}</td>
                    <td className="mono">{lb.correctHumanGuesses}</td>
                    <td className="mono" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      {lb.totalPoints}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
