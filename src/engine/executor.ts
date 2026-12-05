import {
  ActionIntent,
  BoothSubmission,
  ChatMessage,
  CardSuit,
  GameEvent,
  GameSession,
  Participant,
  PendingInteraction,
  Scenario,
} from '../types/game';
import {
  containsForbiddenOath,
  getDistortedSuit,
  randomSuit,
  SUIT_LABELS,
} from './cards';
import { executeKosAction } from './kos';

/**
 * Executes ONE action immediately in real time for a single participant (human or bot).
 * Routes Slice-of-Life Kos mode cleanly via executeKosAction.
 */
export function executeSingleAction(
  session: GameSession,
  scenario: Scenario,
  intent: ActionIntent
): { session: GameSession; ok: boolean; error?: string } {
  if (scenario.modeType === 'slice_of_life_kos') {
    return executeKosAction(session, scenario, intent);
  }

  if (session.currentPhase !== 'social_turn') {
    return { session, ok: false, error: 'Fase sosial sedang tidak aktif.' };
  }

  const actorIndex = session.participants.findIndex(
    (p) => p.slotNumber === intent.slotNumber
  );
  if (actorIndex === -1) {
    return { session, ok: false, error: 'Peserta tidak ditemukan.' };
  }

  const participants: Participant[] = session.participants.map((p) => ({
    ...p,
    receivedClaims: [...p.receivedClaims],
    observedBacks: [...p.observedBacks],
    actionHistory: [...p.actionHistory],
  }));

  const actor = participants[actorIndex];
  if (actor.isEliminated) {
    return { session, ok: false, error: 'Peserta sudah gugur.' };
  }

  if (
    (intent.actionType === 'public_statement' ||
      intent.actionType === 'private_whisper') &&
    intent.messageText &&
    containsForbiddenOath(intent.messageText)
  ) {
    return {
      session,
      ok: false,
      error:
        'Peringatan Moderator: Dilarang bersumpah atas nama agama atau Tuhan dalam permainan ini.',
    };
  }

  if (intent.isCriticalToken && actor.tokensRemaining <= 0) {
    return { session, ok: false, error: 'Token Aksi Kritis untuk ronde ini sudah habis.' };
  }

  const round = session.currentRound;
  const now = Date.now();
  let foodStockRemaining = session.foodStockRemaining;
  let poisonedPortionsQueue = session.poisonedPortionsQueue;
  let milkStockRemaining = session.milkStockRemaining;
  const latestCardFlashBySlot = { ...session.latestCardFlashBySlot };
  let pendingInteractions: PendingInteraction[] = session.pendingInteractions.map((i) => ({
    ...i,
  }));

  const newEvents: GameEvent[] = [];
  const newChats: ChatMessage[] = [];

  const getWitnessesAt = (locId: string, extra: number[] = []): number[] => {
    const atLoc = participants
      .filter((p) => !p.isEliminated && p.currentLocation === locId)
      .map((p) => p.slotNumber);
    return Array.from(new Set([...atLoc, ...extra]));
  };

  const locName = (locId: string) =>
    scenario.locations.find((l) => l.id === locId)?.name || locId;

  const currentLoc = actor.currentLocation;
  let isSuccess = true;
  let outcomeText = '';
  let visibleTo: number[] = [actor.slotNumber];
  let eventLoc = currentLoc;

  if (intent.isCriticalToken) {
    actor.tokensRemaining = Math.max(0, actor.tokensRemaining - 1);
  }

  switch (intent.actionType) {
    case 'move': {
      const destConfig = scenario.locations.find(
        (l) => l.id === intent.targetLocation && !l.isLockedInSocial
      );
      if (!destConfig || destConfig.id === currentLoc) {
        isSuccess = false;
        outcomeText = `Player ${actor.slotNumber} tetap berada di ${locName(currentLoc)}.`;
        visibleTo = [actor.slotNumber];
      } else {
        const oldWitnesses = getWitnessesAt(currentLoc, [actor.slotNumber]);
        actor.currentLocation = destConfig.id;
        eventLoc = destConfig.id;
        if (destConfig.id === 'kafetaria') {
          actor.kafetariaVisits += 1;
        }
        const newWitnesses = getWitnessesAt(destConfig.id, [actor.slotNumber]);
        visibleTo = Array.from(new Set([...oldWitnesses, ...newWitnesses]));
        outcomeText = `Player ${actor.slotNumber} bergerak dari ${locName(currentLoc)} menuju ${destConfig.name}.`;
      }
      break;
    }

    case 'inspect_back': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      if (!target || target.isEliminated || target.slotNumber === actor.slotNumber) {
        isSuccess = false;
        outcomeText = `Target tidak valid.`;
        visibleTo = [actor.slotNumber];
      } else if (target.currentLocation !== currentLoc) {
        isSuccess = false;
        outcomeText = `Player ${target.slotNumber} sudah berpindah meninggalkan ${locName(currentLoc)}.`;
        visibleTo = [actor.slotNumber];
      } else {
        const perceivedSuit = actor.isDrunkThisRound
          ? getDistortedSuit(target.currentSuit, round, actor.slotNumber, target.slotNumber)
          : target.currentSuit;

        actor.observedBacks.push({
          round,
          targetSlot: target.slotNumber,
          perceivedSuit,
        });

        if (actor.type === 'human') {
          latestCardFlashBySlot[actor.slotNumber] = {
            id: `flash-${round}-${actor.slotNumber}-${now}`,
            viewerSlot: actor.slotNumber,
            targetSlot: target.slotNumber,
            perceivedSuit,
            mode: 'inspect',
            createdAt: now,
          };
        }

        visibleTo = [actor.slotNumber];
        outcomeText = `Kamu memeriksa punggung Player ${target.slotNumber} di ${locName(currentLoc)}. Kartu yang terlihat sekilas: ${SUIT_LABELS[perceivedSuit]}.`;

        const witnesses = getWitnessesAt(currentLoc).filter((s) => s !== actor.slotNumber);
        if (witnesses.length > 0) {
          newEvents.push({
            id: `evt-obs-${round}-${actor.slotNumber}-${now}`,
            round,
            phase: 'social_turn',
            actorSlot: actor.slotNumber,
            actionType: 'inspect_back',
            outcomeText: `Player ${actor.slotNumber} mendekat dan mengamati punggung Player ${target.slotNumber} di ${locName(currentLoc)}.`,
            isSuccess: true,
            location: currentLoc,
            visibleTo: witnesses,
            timestamp: now,
          });
        }
      }
      break;
    }

    case 'tell_symbol': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      const spokenSuit: CardSuit = intent.spokenSuit || 'spade';
      if (!target || target.isEliminated || target.slotNumber === actor.slotNumber) {
        isSuccess = false;
        outcomeText = `Target tidak aktif.`;
        visibleTo = [actor.slotNumber];
      } else if (target.currentLocation !== currentLoc) {
        isSuccess = false;
        outcomeText = `Player ${target.slotNumber} sudah meninggalkan ${locName(currentLoc)} sebelum sempat diberitahu.`;
        visibleTo = [actor.slotNumber];
      } else {
        target.receivedClaims.push({
          id: `claim-${round}-${actor.slotNumber}-${now}`,
          round,
          fromSlot: actor.slotNumber,
          claimedSuit: spokenSuit,
          source: 'direct_tell',
        });

        // Resolve matching pending interaction if actor was replying to target's ask_symbol
        if (intent.interactionId) {
          pendingInteractions = pendingInteractions.map((pi) =>
            pi.id === intent.interactionId ? { ...pi, resolved: true } : pi
          );
        } else {
          // Also auto-resolve any open ask_symbol from target to actor
          pendingInteractions = pendingInteractions.map((pi) =>
            !pi.resolved &&
            pi.type === 'ask_symbol' &&
            pi.fromSlot === target.slotNumber &&
            pi.toSlot === actor.slotNumber
              ? { ...pi, resolved: true }
              : pi
          );
        }

        // Create incoming tell notification so target can react if human
        if (target.type === 'human') {
          pendingInteractions.push({
            id: `int-tell-${round}-${actor.slotNumber}-${now}`,
            round,
            type: 'tell_symbol',
            fromSlot: actor.slotNumber,
            toSlot: target.slotNumber,
            locationId: currentLoc,
            claimedSuit: spokenSuit,
            createdAt: now,
            resolved: false,
          });
        }

        visibleTo = [actor.slotNumber, target.slotNumber];
        outcomeText = `Player ${actor.slotNumber} memberitahu Player ${target.slotNumber} bahwa simbol punggungnya adalah ${SUIT_LABELS[spokenSuit]}.`;
        newChats.push({
          id: `msg-tell-${round}-${actor.slotNumber}-${now}`,
          round,
          senderSlot: actor.slotNumber,
          senderLabel: `Player ${actor.slotNumber}`,
          locationId: currentLoc,
          recipientSlot: target.slotNumber,
          content: `Simbol di punggungmu ronde ini adalah ${SUIT_LABELS[spokenSuit]}.`,
          timestamp: now,
        });
      }
      break;
    }

    case 'ask_symbol': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      if (!target || target.isEliminated || target.slotNumber === actor.slotNumber) {
        isSuccess = false;
        outcomeText = `Target tidak valid.`;
        visibleTo = [actor.slotNumber];
      } else if (target.currentLocation !== currentLoc) {
        isSuccess = false;
        outcomeText = `Player ${target.slotNumber} tidak lagi berada di ${locName(currentLoc)}.`;
        visibleTo = [actor.slotNumber];
      } else {
        // Create an open PendingInteraction for target (whether human OR bot — bots reply after random delay!)
        const alreadyOpen = pendingInteractions.some(
          (pi) =>
            !pi.resolved &&
            pi.type === 'ask_symbol' &&
            pi.fromSlot === actor.slotNumber &&
            pi.toSlot === target.slotNumber
        );
        if (!alreadyOpen) {
          pendingInteractions.push({
            id: `int-ask-${round}-${actor.slotNumber}-${target.slotNumber}-${now}`,
            round,
            type: 'ask_symbol',
            fromSlot: actor.slotNumber,
            toSlot: target.slotNumber,
            locationId: currentLoc,
            createdAt: now,
            resolved: false,
          });
        }
        visibleTo = [actor.slotNumber, target.slotNumber];
        outcomeText = `Player ${actor.slotNumber} menanyakan simbol punggungnya kepada Player ${target.slotNumber} di ${locName(currentLoc)}.`;
        newChats.push({
          id: `msg-askreq-${round}-${actor.slotNumber}-${now}`,
          round,
          senderSlot: actor.slotNumber,
          senderLabel: `Player ${actor.slotNumber}`,
          locationId: currentLoc,
          recipientSlot: target.slotNumber,
          content: `Bisa lihat dan beritahu simbol di punggungku sekarang?`,
          timestamp: now,
        });
      }
      break;
    }

    case 'dismiss_interaction': {
      if (intent.interactionId) {
        pendingInteractions = pendingInteractions.map((pi) =>
          pi.id === intent.interactionId ? { ...pi, resolved: true } : pi
        );
      }
      return {
        session: { ...session, pendingInteractions },
        ok: true,
      };
    }

    case 'eat_food': {
      if (currentLoc !== 'kafetaria') {
        isSuccess = false;
        outcomeText = `Kamu harus berada di Kafetaria untuk makan.`;
        visibleTo = [actor.slotNumber];
      } else if (foodStockRemaining <= 0) {
        isSuccess = false;
        outcomeText = `Peti makanan di Kafetaria sudah habis.`;
        visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      } else {
        foodStockRemaining -= 1;
        actor.hunger = Math.min(100, actor.hunger + 45);
        if (poisonedPortionsQueue > 0) {
          poisonedPortionsQueue -= 1;
          actor.isPoisoned = true;
          visibleTo = [actor.slotNumber];
          outcomeText = `Kamu memakan jatah Kafetaria, namun terasa pahit menyengat! Tubuhmu mulai terkena racun (sisa stok: ${foodStockRemaining}).`;
          const witnesses = getWitnessesAt(currentLoc).filter((s) => s !== actor.slotNumber);
          if (witnesses.length > 0) {
            newEvents.push({
              id: `evt-eat-w-${round}-${actor.slotNumber}-${now}`,
              round,
              phase: 'social_turn',
              actorSlot: actor.slotNumber,
              actionType: 'eat_food',
              outcomeText: `Player ${actor.slotNumber} mengambil makanan di Kafetaria (sisa stok: ${foodStockRemaining}).`,
              isSuccess: true,
              location: currentLoc,
              visibleTo: witnesses,
              timestamp: now,
            });
          }
        } else {
          visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
          outcomeText = `Player ${actor.slotNumber} menyantap jatah makanan di Kafetaria (sisa stok: ${foodStockRemaining}).`;
        }
      }
      break;
    }

    case 'search_milk': {
      if (currentLoc !== 'gudang' && currentLoc !== 'kafetaria') {
        isSuccess = false;
        outcomeText = `Tidak ada Susu di ${locName(currentLoc)}.`;
        visibleTo = [actor.slotNumber];
      } else if (actor.hasMilk) {
        isSuccess = false;
        outcomeText = `Kamu sudah membawa 1 botol Susu penawar.`;
        visibleTo = [actor.slotNumber];
      } else if (milkStockRemaining <= 0) {
        isSuccess = false;
        outcomeText = `Seluruh botol Susu di fasilitas sudah diambil.`;
        visibleTo = [actor.slotNumber];
      } else {
        const chance = currentLoc === 'gudang' ? 0.72 : 0.45;
        if (Math.random() < chance) {
          milkStockRemaining -= 1;
          actor.hasMilk = true;
          visibleTo = [actor.slotNumber];
          outcomeText = `Kamu menggeledah ${locName(currentLoc)} dan menemukan 1 botol Susu penawar racun!`;
        } else {
          isSuccess = false;
          visibleTo = [actor.slotNumber];
          outcomeText = `Kamu menyisir sudut ${locName(currentLoc)}, namun belum menemukan Susu.`;
        }
      }
      break;
    }

    case 'drink_milk': {
      if (!actor.hasMilk) {
        isSuccess = false;
        outcomeText = `Kamu tidak memiliki Susu.`;
        visibleTo = [actor.slotNumber];
      } else {
        actor.hasMilk = false;
        actor.isPoisoned = false;
        actor.hp = Math.min(100, actor.hp + 15);
        visibleTo = [actor.slotNumber];
        outcomeText = `Kamu meminum Susu penawar. Racun di tubuhmu netral (+15 HP).`;
      }
      break;
    }

    case 'check_monitor': {
      if (currentLoc !== 'monitor') {
        isSuccess = false;
        outcomeText = `Papan Monitor hanya dapat dibaca dari ruang Monitor Status.`;
        visibleTo = [actor.slotNumber];
      } else {
        const aliveCount = participants.filter((p) => !p.isEliminated).length;
        const topVisitors = [...participants]
          .filter((p) => !p.isEliminated && p.kafetariaVisits > 0)
          .sort((a, b) => b.kafetariaVisits - a.kafetariaVisits)
          .slice(0, 2)
          .map((p) => `Player ${p.slotNumber} (${p.kafetariaVisits}x ke Kafetaria)`);

        visibleTo = [actor.slotNumber];
        outcomeText = `Monitor Status mencatat ${aliveCount} peserta hidup. Lalu lintas Kafetaria: ${
          topVisitors.length > 0 ? topVisitors.join(', ') : 'belum ada kunjungan mencolok.'
        }`;
      }
      break;
    }

    case 'public_statement': {
      const text = (intent.messageText || '').trim();
      if (!text) {
        return { session, ok: false, error: 'Pesan tidak boleh kosong.' };
      }
      visibleTo = getWitnessesAt(currentLoc, [actor.slotNumber]);
      outcomeText = `Player ${actor.slotNumber} berbicara terbuka di ${locName(currentLoc)}: "${text}"`;
      newChats.push({
        id: `msg-pub-${round}-${actor.slotNumber}-${now}`,
        round,
        senderSlot: actor.slotNumber,
        senderLabel: `Player ${actor.slotNumber}`,
        locationId: currentLoc,
        content: text,
        timestamp: now,
      });
      break;
    }

    case 'private_whisper': {
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      const text = (intent.messageText || '').trim();
      if (!target || target.isEliminated || !text || target.currentLocation !== currentLoc) {
        isSuccess = false;
        outcomeText = `Bisikan gagal karena target sudah berpindah atau tidak valid.`;
        visibleTo = [actor.slotNumber];
      } else {
        visibleTo = [actor.slotNumber, target.slotNumber];
        outcomeText = `Player ${actor.slotNumber} berbisik rahasia kepada Player ${target.slotNumber} di ${locName(currentLoc)}.`;
        newChats.push({
          id: `msg-whisp-${round}-${actor.slotNumber}-${now}`,
          round,
          senderSlot: actor.slotNumber,
          senderLabel: `Player ${actor.slotNumber}`,
          locationId: currentLoc,
          recipientSlot: target.slotNumber,
          content: text,
          timestamp: now,
        });

        if (target.type === 'human') {
          pendingInteractions.push({
            id: `int-whisp-${round}-${actor.slotNumber}-${now}`,
            round,
            type: 'private_whisper',
            fromSlot: actor.slotNumber,
            toSlot: target.slotNumber,
            locationId: currentLoc,
            message: text,
            createdAt: now,
            resolved: false,
          });
        }

        const bystanders = getWitnessesAt(currentLoc).filter(
          (s) => s !== actor.slotNumber && s !== target.slotNumber
        );
        if (bystanders.length > 0) {
          newEvents.push({
            id: `evt-whisp-b-${round}-${actor.slotNumber}-${now}`,
            round,
            phase: 'social_turn',
            actorSlot: actor.slotNumber,
            actionType: 'private_whisper',
            outcomeText: `Di ${locName(currentLoc)}, kamu melihat Player ${actor.slotNumber} dan Player ${target.slotNumber} berbisik berdua.`,
            isSuccess: true,
            location: currentLoc,
            visibleTo: bystanders,
            timestamp: now,
          });
        }
      }
      break;
    }

    case 'jack_drunk': {
      const isJack = session.secretRoleHolders.includes(actor.slotNumber);
      const target = participants.find((p) => p.slotNumber === intent.targetSlot);
      if (!isJack || !target || target.isEliminated || actor.drunkCooldown > 0) {
        isSuccess = false;
        outcomeText = `Skill Drunk gagal diaktifkan.`;
        visibleTo = [actor.slotNumber];
      } else {
        target.isDrunkThisRound = true;
        actor.drunkCooldown = 2;
        visibleTo = [actor.slotNumber];
        outcomeText = `Skill Drunk aktif diam-diam pada Player ${target.slotNumber}. Sepanjang ronde ini penglihatan simbolnya terdistorsi.`;
      }
      break;
    }

    case 'jack_poison': {
      const isJack = session.secretRoleHolders.includes(actor.slotNumber);
      if (!isJack || currentLoc !== 'kafetaria' || foodStockRemaining <= 0) {
        isSuccess = false;
        outcomeText = `Gagal meracuni makanan (harus berada di Kafetaria dan stok tersedia).`;
        visibleTo = [actor.slotNumber];
      } else {
        poisonedPortionsQueue += 1;
        visibleTo = [actor.slotNumber];
        outcomeText = `Kamu mengoleskan racun ke salah satu porsi makanan di Kafetaria.`;
      }
      break;
    }

    case 'wait':
    default: {
      visibleTo = [actor.slotNumber];
      outcomeText = `Player ${actor.slotNumber} tetap diam mengamati situasi di ${locName(currentLoc)}.`;
      break;
    }
  }

  actor.lastActionAt = now;
  actor.actionHistory.push({
    round,
    actionLabel: intent.actionLabel,
    targetSlot: intent.targetSlot,
    reason: intent.aiReasoning,
    success: isSuccess,
  });

  newEvents.push({
    id: `evt-r${round}-p${actor.slotNumber}-${now}-${Math.random().toString(36).slice(2, 6)}`,
    round,
    phase: 'social_turn',
    actorSlot: actor.slotNumber,
    actionType: intent.actionType,
    outcomeText,
    isSuccess,
    location: eventLoc,
    visibleTo,
    timestamp: now,
  });

  return {
    ok: true,
    session: {
      ...session,
      participants,
      foodStockRemaining,
      poisonedPortionsQueue,
      milkStockRemaining,
      latestCardFlashBySlot,
      pendingInteractions,
      events: [...session.events, ...newEvents],
      chatMessages: [...session.chatMessages, ...newChats],
    },
  };
}

/**
 * Resolves Solitary Booth submissions + Hunger/Poison survival tick at the end of each round.
 */
export function resolveRoundEnd(
  session: GameSession
): {
  participants: Participant[];
  boothResults: BoothSubmission[];
  moderatorSummary: string;
} {
  const round = session.currentRound;
  const boothResults: BoothSubmission[] = [];

  const updatedParticipants = session.participants.map((p) => {
    if (p.isEliminated) return p;

    const isJack = session.secretRoleHolders.includes(p.slotNumber);
    let chosenSuit: CardSuit | null = null;

    if (p.type === 'human') {
      chosenSuit = session.boothGuesses[p.slotNumber] ?? null;
    } else {
      const roundClaims = p.receivedClaims.filter((c) => c.round === round);
      if (roundClaims.length > 0) {
        const counts: Record<CardSuit, number> = {
          spade: 0,
          heart: 0,
          diamond: 0,
          clover: 0,
        };
        roundClaims.forEach((c) => {
          counts[c.claimedSuit] += 1;
        });
        chosenSuit = (Object.keys(counts) as CardSuit[]).sort(
          (a, b) => counts[b] - counts[a]
        )[0];
      } else {
        chosenSuit = randomSuit();
      }
    }

    let survived = chosenSuit === p.currentSuit;
    let reason = survived
      ? `Berhasil menebak simbol ${SUIT_LABELS[p.currentSuit]}.`
      : chosenSuit === null
      ? `Terlambat menginput jawaban sebelum timer 60 detik berakhir (simbol asli: ${SUIT_LABELS[p.currentSuit]}).`
      : `Salah menebak (${SUIT_LABELS[chosenSuit]} padahal ${SUIT_LABELS[p.currentSuit]}).`;

    let nextHunger = p.hunger - (isJack ? 28 : 16);
    let nextHp = p.hp;

    if (p.isPoisoned) {
      nextHunger -= 10;
      nextHp -= 20;
    }

    if (nextHunger <= 0) {
      nextHunger = 0;
      nextHp -= 30;
    }

    if (survived && nextHp <= 0) {
      survived = false;
      reason = p.isPoisoned
        ? 'Gugur akibat kombinasi racun dan kelaparan tanpa sempat meminum Susu.'
        : 'Mati kelaparan akibat kehabisan energi di fasilitas.';
    }

    boothResults.push({
      slotNumber: p.slotNumber,
      chosenSuit,
      actualSuit: p.currentSuit,
      survived,
      reason,
    });

    return {
      ...p,
      hp: Math.max(0, nextHp),
      hunger: Math.max(0, nextHunger),
      isEliminated: !survived,
      eliminatedReason: !survived ? reason : undefined,
      eliminatedRound: !survived ? round : undefined,
    };
  });

  const fallen = boothResults.filter((r) => !r.survived);
  const moderatorSummary =
    fallen.length === 0
      ? `Ronde ${round} selesai. Seluruh peserta berhasil melewati Bilik Soliter dengan selamat.`
      : `Ronde ${round} selesai. Papan Monitor mencoret merah: ${fallen
          .map((f) => `Player ${f.slotNumber}`)
          .join(', ')}.`;

  return {
    participants: updatedParticipants,
    boothResults,
    moderatorSummary,
  };
}

export function prepareNextRoundParticipants(
  participants: Participant[],
  scenario: Scenario
): Participant[] {
  return participants.map((p) => {
    if (p.isEliminated) return p;
    return {
      ...p,
      currentSuit: randomSuit(),
      isDrunkThisRound: false,
      drunkCooldown: Math.max(0, p.drunkCooldown - 1),
      tokensRemaining: scenario.tokensPerRound,
    };
  });
}
