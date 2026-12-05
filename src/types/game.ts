export type RoomStatus = 'waiting' | 'briefing' | 'playing' | 'deduction' | 'finished';

export type ScenarioMode = 'jack_of_hearts' | 'slice_of_life_kos';

export type GamePhase =
  | 'round_intro'
  | 'social_turn'
  | 'solitary_booth'
  | 'round_result'
  | 'kos_morning'
  | 'kos_afternoon'
  | 'kos_evening'
  | 'kos_day_result';

export type CardSuit = 'spade' | 'heart' | 'diamond' | 'clover';

export type SecretRoleMode =
  | 'none'
  | 'single_target'
  | 'jack_of_hearts';

export interface ScenarioLocation {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  zone?: 'inside' | 'outside';
  x: number; // percentage 0..100 for mini-map layout
  y: number; // percentage 0..100 for mini-map layout
  isLockedInSocial?: boolean;
}

export interface ScenarioSecretRole {
  exists: boolean;
  name: string | null;
  mode: SecretRoleMode;
  canBeBot: boolean;
  holderGoal: string;
  othersGoal: string;
  holderWinCondition: string;
  othersWinCondition: string;
  reward: string;
}

export interface Scenario {
  id: string;
  modeType: ScenarioMode;
  name: string;
  subtitle: string;
  difficultyLabel: string;
  venue: string;
  tagline: string;
  openingDescription: string;
  locations: ScenarioLocation[];
  narrativeStyle: string;
  durationDays?: number;
  freeTypingUnlimited: boolean;
  socialDurationSeconds: number;
  tokensPerRound: number;
  boothTimerSeconds: number;
  secretRole: ScenarioSecretRole;
  additionalRules: string[];
}

export interface JoinedPlayer {
  name: string;
  isHost: boolean;
  ready: boolean;
}

export interface Room {
  code: string;
  hostName: string;
  scenarioId: string;
  participantCount: number; // 5, 6, or 8
  roundDurationSeconds: number; // 30-300s configurable per room
  invitedNames: string[];
  joinedPlayers: JoinedPlayer[];
  botEvilChance: number; // 0-100
  roomScores: Record<string, number>;
  lastScoredSessionId?: string;
  status: RoomStatus;
  createdAt: number;
  revision?: number;
}

export interface BotPersonality {
  mbti: string;
  alignment: string;
  alignmentCategory: 'good' | 'evil';
  habits: string[];
  speechStyle: string;
}

export type ActionType =
  | 'move'
  // Jack of Hearts actions
  | 'inspect_back'
  | 'tell_symbol'
  | 'ask_symbol'
  | 'eat_food'
  | 'search_milk'
  | 'drink_milk'
  | 'check_monitor'
  | 'public_statement'
  | 'private_whisper'
  | 'jack_drunk'
  | 'jack_poison'
  // Wisma Melati (Slice of Life) ordinary actions
  | 'kos_chat'
  | 'take_bath'
  | 'knock_bathroom'
  | 'tidy_room'
  | 'buy_groceries'
  | 'buy_electric_token'
  | 'cook_meal'
  | 'eat_own_meal'
  | 'store_in_fridge'
  | 'work_parttime'
  | 'fetch_water'
  | 'install_token'
  | 'lift_laundry'
  | 'pay_rent'
  | 'donate_renovation'
  | 'send_loan'
  // Wisma Melati (Slice of Life) special token actions
  | 'steal_fridge'
  | 'steal_room_cash'
  | 'offer_catering'
  | 'work_overtime'
  | 'resolve_theft'
  | 'respond_catering'
  | 'dismiss_interaction'
  | 'kos_narrator'
  | 'wait';

export type KosJobType = 'courier' | 'fishing' | 'market' | 'handyman';

export interface ActionIntent {
  slotNumber: number;
  actionType: ActionType;
  actionLabel: string;
  isCriticalToken: boolean;
  targetLocation?: string;
  targetSlot?: number;
  spokenSuit?: CardSuit;
  messageText?: string;
  interactionId?: string;
  jobType?: KosJobType;
  cateringChoice?: 'buy_cash' | 'debt_chore' | 'reject';
  theftResolution?: 'fine_cash' | 'wash_dishes' | 'forgive';
  aiReasoning?: string;
}

export interface PendingInteraction {
  id: string;
  round: number;
  type:
    | 'ask_symbol'
    | 'tell_symbol'
    | 'private_whisper'
    | 'catering_offer'
    | 'fridge_theft_confrontation'
    | 'bathroom_knock'
    | 'loan_received';
  fromSlot: number;
  toSlot: number;
  locationId: string;
  claimedSuit?: CardSuit;
  message?: string;
  amount?: number;
  itemName?: string;
  createdAt: number;
  resolved: boolean;
}

export interface ReceivedSymbolClaim {
  id: string;
  round: number;
  fromSlot: number;
  claimedSuit: CardSuit;
  source: 'direct_tell' | 'asked' | 'whisper';
}

export interface ObservedBackRecord {
  round: number;
  targetSlot: number;
  perceivedSuit: CardSuit;
}

export interface KosParticipantState {
  money: number;
  energy: number; // 0..100
  isFresh: boolean;
  smellsBad: boolean;
  roomTidy: boolean;
  rawFood: number;
  cookedMeals: number;
  hasElectricToken: boolean;
  paidRentDays: number[];
  sleptAtPosRondaDays: number[];
  owesChoresToSlot: number | null;
  totalContributedRenovation: number;
}

export interface Participant {
  id: string;
  slotNumber: number;
  type: 'human' | 'bot';
  realName: string;
  personality?: BotPersonality;
  currentLocation: string;
  isEliminated: boolean;
  eliminatedReason?: string;
  eliminatedRound?: number;
  currentSuit: CardSuit;
  hp: number;
  hunger: number;
  isPoisoned: boolean;
  hasMilk: boolean;
  isDrunkThisRound: boolean;
  drunkCooldown: number;
  tokensRemaining: number;
  receivedClaims: ReceivedSymbolClaim[];
  observedBacks: ObservedBackRecord[];
  kafetariaVisits: number;
  lastActionAt?: number;
  kos?: KosParticipantState;
  actionHistory: {
    round: number;
    actionLabel: string;
    targetSlot?: number;
    reason?: string;
    success: boolean;
  }[];
}

export interface GameEvent {
  id: string;
  round: number;
  phase: GamePhase;
  actorSlot: number;
  actionType: ActionType;
  outcomeText: string;
  isSuccess: boolean;
  location: string;
  visibleTo: number[];
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  round: number;
  senderSlot: number; // 0 = Moderator/Ibu Kos, -1 = Narator, 1..N = Player slot
  senderLabel: string;
  locationId?: string;
  recipientSlot?: number;
  content: string;
  timestamp: number;
}

export interface BoothSubmission {
  slotNumber: number;
  chosenSuit: CardSuit | null;
  actualSuit: CardSuit;
  survived: boolean;
  reason: string;
}

export interface ScenarioOutcome {
  finished: boolean;
  winnerSide: 'players' | 'secret_role' | 'coop_perfect' | 'coop_pass' | 'coop_fail';
  winnerSlots: number[];
  summaryNarrative: string;
  reason: string;
}

export interface ScoreRecord {
  slotNumber: number;
  realName: string;
  type: 'human' | 'bot';
  scenarioPoints: number;
  guessHumanPoints: number;
  exposedPenalty: number;
  totalPoints: number;
  details: string[];
}

export interface CardFlashEvent {
  id: string;
  viewerSlot: number;
  targetSlot: number;
  perceivedSuit: CardSuit;
  mode: 'inspect' | 'tell_preview';
  createdAt: number;
}

export type KosDailyEventId =
  | 'air-mati'
  | 'listrik-jepret'
  | 'razia-ibu-kos'
  | 'bonus-lembur'
  | 'promo-warung';

export interface KosFridgeItem {
  id: string;
  ownerSlot: number;
  name: string;
  hungerRestore: number;
}

export interface KosFridgeTheft {
  id: string;
  day: number;
  thiefSlot: number;
  victimSlot: number;
  itemName: string;
  resolved: boolean;
  witnessSlots: number[];
}

export interface KosNarratorEntry {
  id: string;
  day: number;
  speaker: 'Narator' | 'Ibu Kos';
  text: string;
  timestamp: number;
}

export interface KosSessionState {
  dailyEvent: {
    id: KosDailyEventId;
    title: string;
    description: string;
    waterFetchedCount: number;
    electricityFixed: boolean;
  };
  isRaining: boolean;
  laundryOutside: boolean;
  laundrySavedBySlot: number | null;
  bathroomOccupants: number[];
  bathroomCapacity: number;
  stoveCount: number;
  renovationFund: number;
  renovationTarget: number;
  renovationMaterials: number;
  renovationMaterialsTarget: number;
  renovationUpgraded: boolean;
  dailyRentAmount: number;
  fridgeItems: KosFridgeItem[];
  fridgeThefts: KosFridgeTheft[];
  narratorFeed: KosNarratorEntry[];
  lastDaySummary: string[];
}

export interface GameSession {
  id: string;
  scenarioId: string;
  currentRound: number; // Round in Jack of Hearts, or Day 1..5 in Wisma Melati
  currentPhase: GamePhase;
  participants: Participant[];
  secretRoleHolders: number[];
  foodStockRemaining: number;
  poisonedPortionsQueue: number;
  milkStockRemaining: number;
  socialDeadlineAt: number | null;
  pendingInteractions: PendingInteraction[];
  boothGuesses: Record<number, CardSuit | null>;
  boothSubmittedSlots: number[];
  boothDeadlineAt: number | null;
  readySlots: number[];
  lastBoothResults: BoothSubmission[];
  events: GameEvent[];
  chatMessages: ChatMessage[];
  latestCardFlashBySlot: Record<number, CardFlashEvent | null>;
  kosState?: KosSessionState;
  scenarioOutcome: ScenarioOutcome | null;
  humanIdentityGuesses: Record<number, number[]>;
  submittedDeductions: number[];
  scores: ScoreRecord[];
}

export interface LeaderboardEntry {
  playerName: string;
  gamesPlayed: number;
  wins: number;
  totalPoints: number;
  correctHumanGuesses: number;
  timesExposed: number;
  updatedAt: string;
}
