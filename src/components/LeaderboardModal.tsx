import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fetchLeaderboard } from '../services/socket';
import { LeaderboardEntry } from '../types/game';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<Props> = ({ open, onClose }) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetchLeaderboard()
      .then(setEntries)
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="section-label">Arsip Skor Lintas Sesi</span>
            <h2 className="serif-title" style={{ fontSize: '1.85rem' }}>
              Papan Peringkat Pemain
            </h2>
          </div>
          <button className="btn btn-ghost" onClick={onClose} aria-label="Tutup">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <p className="text-sm text-muted mb-4">
          Akumulasi poin dari seluruh sesi: menang skenario (+3), tepat menebak player manusia lain (+5), identitas terbongkar (-2).
        </p>

        {loading ? (
          <p className="text-sm text-muted">Memuat papan peringkat...</p>
        ) : entries.length === 0 ? (
          <div className="subpanel text-sm text-muted">
            Belum ada riwayat pertandingan yang tercatat. Selesaikan satu sesi untuk mencatat skor pertama.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Nama Pemain</th>
                  <th>Sesi</th>
                  <th>Menang</th>
                  <th>Tebak Player</th>
                  <th>Terbongkar</th>
                  <th>Total Poin</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, idx) => (
                  <tr key={entry.playerName}>
                    <td className="mono text-subtle">{String(idx + 1).padStart(2, '0')}</td>
                    <td style={{ fontWeight: 500 }}>{entry.playerName}</td>
                    <td className="mono">{entry.gamesPlayed}</td>
                    <td className="mono">{entry.wins}</td>
                    <td className="mono">{entry.correctHumanGuesses}</td>
                    <td className="mono">{entry.timesExposed}</td>
                    <td className="mono" style={{ color: 'var(--accent)', fontWeight: 500 }}>
                      {entry.totalPoints}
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
