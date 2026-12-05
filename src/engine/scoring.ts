import {
  GameSession,
  Scenario,
  ScenarioOutcome,
  ScoreRecord,
} from '../types/game';

/**
 * Evaluates end-of-game outcome generically by Scenario modeType.
 */
export function evaluateScenarioOutcome(
  session: GameSession,
  scenario: Scenario
): ScenarioOutcome | null {
  if (scenario.modeType === 'slice_of_life_kos' && session.kosState) {
    const totalDays = scenario.durationDays || 5;
    if (session.currentRound < totalDays) return null;

    const kos = session.kosState;
    const paidFinal = session.participants.filter((p) =>
      p.kos?.paidRentDays.includes(totalDays)
    );
    const strandedFinal = session.participants.filter(
      (p) => !p.kos?.paidRentDays.includes(totalDays)
    );
    const renoDone =
      kos.renovationFund >= kos.renovationTarget &&
      kos.renovationMaterials >= kos.renovationMaterialsTarget;

    if (strandedFinal.length === 0 && renoDone) {
      return {
        finished: true,
        winnerSide: 'coop_perfect',
        winnerSlots: session.participants.map((p) => p.slotNumber),
        reason: `Akhir bulan tiba! Seluruh sewa Wisma Melati lunas dan target renovasi tercapai penuh.`,
        summaryNarrative: `Ibu Kos tersenyum bangga di teras yang kini terang benderang: "Selamat anak-anak! Semua sewa lunas, kamar mandi & dapur baru selesai dibangun!" Malam ditutup dengan Pesta BBQ meriah bersama seluruh penghuni.`,
      };
    }

    if (paidFinal.length >= Math.ceil(session.participants.length / 2)) {
      return {
        finished: true,
        winnerSide: 'coop_pass',
        winnerSlots: paidFinal.map((p) => p.slotNumber),
        reason: `${paidFinal.length} dari ${session.participants.length} penghuni bertahan lunas hingga akhir bulan (${
          renoDone ? 'renovasi lunas' : 'renovasi belum tercapai penuh'
        }).`,
        summaryNarrative: `Meski akhir bulan berlangsung penuh drama antrean dan isi kulkas yang misterius, sebagian besar penghuni berhasil bertahan hingga gajian tiba. ${
          strandedFinal.length > 0
            ? `Sementara ${strandedFinal.map((s) => `Player ${s.slotNumber}`).join(', ')} harus menginap di Pos Ronda.`
            : 'Seluruh penghuni saling menolong agar tidak ada yang diusir!'
        }`,
      };
    }

    return {
      finished: true,
      winnerSide: 'coop_fail',
      winnerSlots: paidFinal.map((p) => p.slotNumber),
      reason: `Banyak tagihan Wisma Melati yang menunggak hingga batas hari ke-${totalDays}.`,
      summaryNarrative: `Ibu Kos menggeleng melihat kotak kas yang masih kurang. Hanya penghuni yang melunasi sewanya (${
        paidFinal.map((p) => `Player ${p.slotNumber}`).join(', ') || 'tidak ada'
      }) yang boleh tidur di dalam kos malam ini; sisanya menjaga Pos Ronda.`,
    };
  }

  const holders = session.secretRoleHolders;
  const roleName = scenario.secretRole.name || 'Pemegang Peran Rahasia';

  const aliveHolders = session.participants.filter(
    (p) => !p.isEliminated && holders.includes(p.slotNumber)
  );
  const aliveNonHolders = session.participants.filter(
    (p) => !p.isEliminated && !holders.includes(p.slotNumber)
  );

  // Condition 1: Secret Role Holder eliminated -> Non-Holders win (GAME CLEAR)
  if (holders.length > 0 && aliveHolders.length === 0) {
    const winners = aliveNonHolders.map((p) => p.slotNumber);
    return {
      finished: true,
      winnerSide: 'players',
      winnerSlots: winners,
      reason: `${roleName} (Player ${holders.join(', ')}) tereliminasi pada ronde ke-${session.currentRound}.`,
      summaryNarrative: `Suara pengumuman menggema di seluruh Blok C: "${roleName} telah tereliminasi." Kerah besi milik peserta yang masih hidup terbuka secara otomatis. Game Clear!`,
    };
  }

  // Condition 2: All Non-Holders eliminated -> Secret Role wins
  if (aliveNonHolders.length === 0) {
    const winners = aliveHolders.map((p) => p.slotNumber);
    return {
      finished: true,
      winnerSide: 'secret_role',
      winnerSlots: winners,
      reason: `Seluruh peserta non-${roleName} gugur hingga ronde ke-${session.currentRound}.`,
      summaryNarrative: `Tidak ada lagi peserta non-${roleName} yang tersisa di Papan Monitor. Player ${holders.join(', ')} berhasil mempertahankan peran ${roleName} dan memenangkan permainan soliter ini sendirian.`,
    };
  }

  return null;
}

/**
 * Computes final score:
 * - Win/survive scenario: +3
 * - Correctly identify another human player: +5 per correct guess
 * - Own identity guessed by another human: -2 per exposure
 */
export function calculateFinalScores(session: GameSession): ScoreRecord[] {
  const winnerSlots = session.scenarioOutcome?.winnerSlots || [];
  const realHumanSlots = session.participants
    .filter((p) => p.type === 'human')
    .map((p) => p.slotNumber);

  return session.participants
    .slice()
    .sort((a, b) => a.slotNumber - b.slotNumber)
    .map((p) => {
      const details: string[] = [];
      let scenarioPoints = 0;
      let guessHumanPoints = 0;
      let exposedPenalty = 0;

      if (winnerSlots.includes(p.slotNumber)) {
        scenarioPoints = 3;
        details.push('Menang skenario (+3)');
      } else {
        details.push('Tidak menang skenario (0)');
      }

      if (p.type === 'human') {
        const myGuesses = session.humanIdentityGuesses[p.slotNumber] || [];
        const correctHumanHits = myGuesses.filter(
          (slot) => slot !== p.slotNumber && realHumanSlots.includes(slot)
        );
        if (correctHumanHits.length > 0) {
          guessHumanPoints = correctHumanHits.length * 5;
          details.push(
            `Berhasil menebak ${correctHumanHits.length} player manusia (${correctHumanHits
              .map((s) => `Player ${s}`)
              .join(', ')}) (+${guessHumanPoints})`
          );
        } else if (realHumanSlots.length > 1) {
          details.push('Belum berhasil menebak player manusia lain (0)');
        }

        let timesExposed = 0;
        for (const otherSlot of realHumanSlots) {
          if (otherSlot === p.slotNumber) continue;
          const otherGuesses = session.humanIdentityGuesses[otherSlot] || [];
          if (otherGuesses.includes(p.slotNumber)) {
            timesExposed += 1;
          }
        }
        if (timesExposed > 0) {
          exposedPenalty = timesExposed * -2;
          details.push(
            `Identitas manusia terbongkar oleh ${timesExposed} player lain (${exposedPenalty})`
          );
        }
      }

      const totalPoints = scenarioPoints + guessHumanPoints + exposedPenalty;
      return {
        slotNumber: p.slotNumber,
        realName: p.type === 'human' ? p.realName : `Bot (${p.personality?.mbti || 'AI'})`,
        type: p.type,
        scenarioPoints,
        guessHumanPoints,
        exposedPenalty,
        totalPoints,
        details,
      };
    });
}
