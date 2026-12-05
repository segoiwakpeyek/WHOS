import React, { useState } from 'react';
import { CheckSquare, Square } from 'lucide-react';
import { getScenarioById } from '../data/scenarios';
import { useGame } from '../store/GameContext';

export const FinalDeduction: React.FC = () => {
  const { room, session, myParticipant, submitFinalHumanDeduction } = useGame();
  const [selectedHumanSlots, setSelectedHumanSlots] = useState<number[]>([]);

  if (!room || !session || !myParticipant) return null;

  const scenario = getScenarioById(room.scenarioId);
  const mySlot = myParticipant.slotNumber;
  const totalHumans = session.participants.filter((p) => p.type === 'human').length;
  const otherHumanCount = Math.max(0, totalHumans - 1);
  const hasSubmitted = session.submittedDeductions.includes(mySlot);

  const otherSlots = session.participants
    .filter((p) => p.slotNumber !== mySlot)
    .sort((a, b) => a.slotNumber - b.slotNumber);

  const toggleSlot = (slot: number) => {
    if (hasSubmitted) return;
    setSelectedHumanSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const handleLock = async () => {
    await submitFinalHumanDeduction(selectedHumanSlots);
  };

  return (
    <div className="flex flex-col gap-6" style={{ maxWidth: '860px', margin: '0 auto' }}>
      {/* Phase 4: In-game Moderator Result Narrative */}
      <div className="panel">
        <span className="section-label">Narasi Hasil Akhir Skenario</span>
        <h1 className="serif-title" style={{ fontSize: '2.25rem', marginBottom: '1rem' }}>
          {scenario.name} — Babak Penutup
        </h1>
        <div className="narrative-box mb-4">
          {session.scenarioOutcome?.summaryNarrative ||
            'Seluruh rangkaian hari di skenario ini telah berakhir.'}
        </div>
        {session.scenarioOutcome && (
          <p className="text-sm text-muted">
            <strong>Pemenang Skenario (+3 poin):</strong>{' '}
            {session.scenarioOutcome.winnerSlots.length > 0
              ? session.scenarioOutcome.winnerSlots.map((s) => `Player ${s}`).join(', ')
              : 'Tidak ada'}
          </p>
        )}
      </div>

      {/* Phase 5: Universal "Who is the Player?" Guessing Session */}
      <div className="panel">
        <span className="section-label">Sesi Deduksi Universal (Prioritas Tertinggi)</span>
        <h2 className="serif-title" style={{ fontSize: '1.85rem', marginBottom: '0.5rem' }}>
          Who is the Player?
        </h2>
        <p className="text-sm text-muted mb-4">
          {otherHumanCount > 0
            ? `Selain dirimu (Player ${mySlot}), terdapat ${otherHumanCount} player manusia lainnya di antara peserta di bawah ini. Tandai siapa yang kamu yakini sebagai manusia asli. Tebakan tepat bernilai +5 poin per orang.`
            : `Kamu bermain dalam sesi solo (0 player manusia lain, seluruh ${otherSlots.length} peserta lain adalah bot AI). Verifikasi pengamatanmu untuk membuka pengungkapan lengkap kepribadian bot${scenario.secretRole.exists && scenario.secretRole.name ? ` dan identitas ${scenario.secretRole.name}` : ''}.`}
        </p>

        {hasSubmitted ? (
          <div className="alert alert-info">
            Tebakan deduksimu telah dikunci. Menunggu pemain manusia lain menyelesaikan tebakannya...
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2 mb-6">
              {otherSlots.map((p) => {
                const markedHuman = selectedHumanSlots.includes(p.slotNumber);
                return (
                  <button
                    key={p.slotNumber}
                    type="button"
                    className={`action-option flex items-center justify-between ${
                      markedHuman ? 'selected' : ''
                    }`}
                    onClick={() => toggleSlot(p.slotNumber)}
                  >
                    <div className="flex items-center gap-3">
                      {markedHuman ? (
                        <CheckSquare size={18} strokeWidth={1.5} color="var(--accent)" />
                      ) : (
                        <Square size={18} strokeWidth={1.5} color="var(--text-muted)" />
                      )}
                      <div>
                        <span className="mono" style={{ fontWeight: 600 }}>
                          Player {p.slotNumber}
                        </span>
                        <span className="text-xs text-muted" style={{ marginLeft: '0.75rem' }}>
                          {p.isEliminated
                            ? `Gugur di Ronde ${p.eliminatedRound || '-'}`
                            : 'Bertahan hingga akhir'}
                        </span>
                      </div>
                    </div>
                    <span className={`tag ${markedHuman ? 'tag-accent' : ''}`}>
                      {markedHuman ? 'Diduga Manusia' : 'Diduga Bot AI'}
                    </span>
                  </button>
                );
              })}
            </div>

            <button type="button" className="btn btn-primary" onClick={handleLock}>
              Kunci Tebakan & Lihat Skor Akhir
            </button>
          </>
        )}
      </div>
    </div>
  );
};
