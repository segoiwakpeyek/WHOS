import { BotPersonality, GameSession, Participant, Scenario } from '../types/game';
import { randomSuit } from './cards';
import { createInitialKosState, getKosPhaseDurationMs } from './kos';

const MBTI_TYPES = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP',
  'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
  'ISTP', 'ISFP', 'ESTP', 'ESFP',
];

export const GOOD_ALIGNMENTS = [
  'Altruistik',
  'Pragmatis',
  'Analitis Netral',
  'Paranoid',
];

export const EVIL_ALIGNMENTS = [
  'Manipulatif',
  'Opportunis',
];

const HABIT_POOL = [
  'selalu memvalidasi detail lokasi dan waktu',
  'hemat bicara dan lebih banyak mengamati',
  'sering memancing reaksi dengan pertanyaan singkat',
  'cenderung berpindah lokasi secara berkala',
  'cepat mencurigai peserta lain saat situasi panik',
  'berusaha menenangkan suasana saat diskusi memanas',
  'mencatat kontradiksi ucapan peserta lain',
  'lebih suka membentuk kelompok kecil daripada sendirian',
];

const SPEECH_STYLES = [
  'singkat, lugas, langsung ke inti persoalan',
  'sopan, tenang, namun menyisipkan keraguan halus',
  'analitis, runtut, suka merangkum fakta yang terlihat',
  'agak defensif dan berhati-hati memilih kata',
  'kasual, terasa seperti manusia biasa yang sedang berpikir keras',
  'kritis, sering mempertanyakan alasan perpindahan lokasi orang lain',
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateBotPersonality(botEvilChance = 35): BotPersonality {
  const clampedEvilChance = Math.max(0, Math.min(100, botEvilChance));
  const isEvil =
    clampedEvilChance >= 100
      ? true
      : clampedEvilChance <= 0
      ? false
      : Math.random() * 100 < clampedEvilChance;

  const mbti = pickRandom(MBTI_TYPES);
  const alignment = isEvil
    ? pickRandom(EVIL_ALIGNMENTS)
    : pickRandom(GOOD_ALIGNMENTS);
  const habits = shuffle(HABIT_POOL).slice(0, 2);
  const speechStyle = pickRandom(SPEECH_STYLES);

  return {
    mbti,
    alignment,
    alignmentCategory: isEvil ? 'evil' : 'good',
    habits,
    speechStyle,
  };
}

export function createInitialGameSession(
  scenario: Scenario,
  humanNames: string[],
  participantCount = 6,
  botEvilChance = 35,
  roundDurationSeconds?: number
): GameSession {
  const totalSlots = Math.max(5, Math.min(8, participantCount));
  const clampedHumans = humanNames.slice(0, Math.min(3, totalSlots));
  const botCount = totalSlots - clampedHumans.length;

  const isKosMode = scenario.modeType === 'slice_of_life_kos';
  const unlockedLocations = scenario.locations.filter((l) => !l.isLockedInSocial);
  const defaultLoc = isKosMode ? 'teras' : unlockedLocations[0]?.id || 'main-hall';

  const rawParticipants: Omit<Participant, 'slotNumber'>[] = [];

  const createKosProfile = () =>
    isKosMode
      ? {
          money: 35000,
          energy: 100,
          isFresh: false,
          smellsBad: false,
          roomTidy: false,
          rawFood: 1,
          cookedMeals: 0,
          hasElectricToken: false,
          paidRentDays: [],
          sleptAtPosRondaDays: [],
          owesChoresToSlot: null,
          totalContributedRenovation: 0,
        }
      : undefined;

  clampedHumans.forEach((name, idx) => {
    rawParticipants.push({
      id: `human-${idx + 1}-${Date.now()}`,
      type: 'human',
      realName: name,
      currentLocation: isKosMode ? 'kamar' : defaultLoc,
      isEliminated: false,
      currentSuit: randomSuit(),
      hp: 100,
      hunger: 85,
      isPoisoned: false,
      hasMilk: false,
      isDrunkThisRound: false,
      drunkCooldown: 0,
      tokensRemaining: scenario.tokensPerRound,
      receivedClaims: [],
      observedBacks: [],
      kafetariaVisits: 0,
      kos: createKosProfile(),
      actionHistory: [],
    });
  });

  for (let i = 0; i < botCount; i++) {
    rawParticipants.push({
      id: `bot-${i + 1}-${Date.now()}-${i}`,
      type: 'bot',
      realName: `Bot-${i + 1}`,
      personality: generateBotPersonality(botEvilChance),
      currentLocation: isKosMode
        ? 'kamar'
        : i % 2 === 0
        ? defaultLoc
        : pickRandom(unlockedLocations).id,
      isEliminated: false,
      currentSuit: randomSuit(),
      hp: 100,
      hunger: 85,
      isPoisoned: false,
      hasMilk: false,
      isDrunkThisRound: false,
      drunkCooldown: 0,
      tokensRemaining: scenario.tokensPerRound,
      receivedClaims: [],
      observedBacks: [],
      kafetariaVisits: 0,
      kos: createKosProfile(),
      actionHistory: [],
    });
  }

  const shuffled = shuffle(rawParticipants);
  const participants: Participant[] = shuffled.map((p, index) => ({
    ...p,
    slotNumber: index + 1,
  }));

  let secretRoleHolders: number[] = [];
  if (scenario.secretRole.exists) {
    const eligible = scenario.secretRole.canBeBot
      ? participants
      : participants.filter((p) => p.type === 'human');
    const chosen = pickRandom(eligible.length > 0 ? eligible : participants);
    secretRoleHolders = [chosen.slotNumber];
  }

  const foodStockRemaining = Math.max(6, Math.round(totalSlots * 1.4));
  const milkStockRemaining = Math.max(2, Math.floor(totalSlots / 2));

  if (isKosMode) {
    const kosState = createInitialKosState(participants, totalSlots);
    const daySec = roundDurationSeconds || scenario.socialDurationSeconds;

    return {
      id: `session-${Date.now()}`,
      scenarioId: scenario.id,
      currentRound: 1,
      currentPhase: 'kos_morning',
      participants,
      secretRoleHolders: [],
      foodStockRemaining: 0,
      poisonedPortionsQueue: 0,
      milkStockRemaining: 0,
      socialDeadlineAt: Date.now() + getKosPhaseDurationMs('kos_morning', daySec),
      pendingInteractions: [],
      boothGuesses: {},
      boothSubmittedSlots: [],
      boothDeadlineAt: null,
      readySlots: [],
      lastBoothResults: [],
      events: [],
      chatMessages: [
        {
          id: `msg-kos-init-${Date.now()}`,
          round: 1,
          senderSlot: 0,
          senderLabel: 'Ibu Kos',
          content: `Selamat pagi anak-anak Wisma Melati! Event Hari 1: ${kosState.dailyEvent.title} — ${kosState.dailyEvent.description}`,
          timestamp: Date.now(),
        },
      ],
      latestCardFlashBySlot: {},
      kosState,
      scenarioOutcome: null,
      humanIdentityGuesses: {},
      submittedDeductions: [],
      scores: [],
    };
  }

  const openingMessage = {
    id: `msg-init-${Date.now()}`,
    round: 1,
    senderSlot: 0,
    senderLabel: 'Moderator',
    content: `Selamat datang di ${scenario.venue}. Sebanyak ${totalSlots} peserta telah diberi nomor acak Player 1 hingga Player ${totalSlots}. Satu di antara kalian adalah ${scenario.secretRole.name || 'pemegang peran rahasia'}. Ronde 1 dimulai.`,
    timestamp: Date.now(),
  };

  return {
    id: `session-${Date.now()}`,
    scenarioId: scenario.id,
    currentRound: 1,
    currentPhase: 'round_intro',
    participants,
    secretRoleHolders,
    foodStockRemaining,
    poisonedPortionsQueue: 0,
    milkStockRemaining,
    socialDeadlineAt: null,
    pendingInteractions: [],
    boothGuesses: {},
    boothSubmittedSlots: [],
    boothDeadlineAt: null,
    readySlots: [],
    lastBoothResults: [],
    events: [],
    chatMessages: [openingMessage],
    latestCardFlashBySlot: {},
    scenarioOutcome: null,
    humanIdentityGuesses: {},
    submittedDeductions: [],
    scores: [],
  };
}
