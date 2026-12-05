import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { getScenarioById } from '../data/scenarios';
import { getDistortedSuit } from '../engine/cards';
import {
  executeSingleAction,
  prepareNextRoundParticipants,
  resolveRoundEnd,
} from '../engine/executor';
import { advanceKosPhase, prepareNextKosDay } from '../engine/kos';
import { calculateFinalScores, evaluateScenarioOutcome } from '../engine/scoring';
import { createInitialGameSession } from '../engine/setup';
import { GeminiClient } from '../services/gemini';
import {
  createRoomOnServer,
  dispatchActionOnServer,
  fetchRoomState,
  getSocket,
  joinRoomOnServer,
  markPhaseReadyOnServer,
  reconnectRoomOnServer,
  returnToRoomOnServer,
  submitBoothGuessOnServer,
  submitFinalDeductionOnServer,
  submitLeaderboardEntries,
  syncStateToServer,
  toggleReadyOnServer,
} from '../services/socket';
import {
  ActionIntent,
  CardFlashEvent,
  CardSuit,
  GameSession,
  Participant,
  PendingInteraction,
  Room,
} from '../types/game';

interface GameContextValue {
  room: Room | null;
  session: GameSession | null;
  localPlayerName: string;
  isHost: boolean;
  isOfflineSolo: boolean;
  hostGeminiKey: string;
  aiBusyMsg: string;
  myParticipant: Participant | null;
  activeCardFlash: CardFlashEvent | null;
  setHostGeminiKey: (key: string) => void;
  clearActiveCardFlash: () => void;
  triggerTellSymbolPreview: (targetSlot: number) => void;
  createRoom: (params: {
    hostName: string;
    geminiApiKey: string;
    scenarioId: string;
    participantCount: number;
    roundDurationSeconds: number;
    invitedNames: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  joinRoom: (params: {
    code: string;
    playerName: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  toggleBriefingReady: () => Promise<void>;
  updateBotEvilChance: (percent: number) => void;
  updateRoundDuration: (seconds: number) => void;
  startGameFromBriefing: () => Promise<void>;
  submitHumanAction: (intent: ActionIntent) => Promise<{ ok: boolean; error?: string }>;
  submitBoothGuess: (suit: CardSuit | null) => Promise<void>;
  markPhaseReady: () => Promise<void>;
  submitFinalHumanDeduction: (guessedHumanSlots: number[]) => Promise<void>;
  returnToRoom: () => Promise<void>;
  leaveRoom: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);
const LOCAL_KEY_STORAGE = 'witp_host_gemini_key';
const SESSION_TAB_STORAGE = 'witp_active_tab_room';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [room, setRoom] = useState<Room | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const [localPlayerName, setLocalPlayerName] = useState<string>('');
  const [isOfflineSolo, setIsOfflineSolo] = useState<boolean>(false);
  const [aiBusyMsg, setAiBusyMsg] = useState<string>('');
  const [activeCardFlash, setActiveCardFlash] = useState<CardFlashEvent | null>(null);

  const [hostGeminiKey, setHostGeminiKeyState] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });

  const lastShownFlashIdRef = useRef<string | null>(null);
  const leaderboardRecordedRef = useRef<string | null>(null);
  const revisionRef = useRef<number>(0);
  const roomRef = useRef<Room | null>(room);
  const sessionRef = useRef<GameSession | null>(session);
  const botScheduleRef = useRef<Record<number, number>>({});
  const botInteractionDueRef = useRef<Record<string, number>>({});
  const botBusySlotsRef = useRef<Set<number>>(new Set());
  const lastProcessedChatIdRef = useRef<string | null>(null);
  const lastNarratedPhaseKeyRef = useRef<string | null>(null);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const setHostGeminiKey = (key: string) => {
    setHostGeminiKeyState(key);
    try {
      if (key.trim()) {
        localStorage.setItem(LOCAL_KEY_STORAGE, key.trim());
      } else {
        localStorage.removeItem(LOCAL_KEY_STORAGE);
      }
    } catch {
      // ignore storage errors
    }
  };

  const isHost = Boolean(
    room &&
      localPlayerName &&
      room.hostName.toLowerCase() === localPlayerName.toLowerCase()
  );

  const myParticipant =
    session?.participants.find(
      (p) => p.type === 'human' && p.realName.toLowerCase() === localPlayerName.toLowerCase()
    ) || null;

  const applyServerSnapshot = (payload: {
    room?: Room;
    session?: GameSession | null;
    revision?: number;
  }) => {
    if (typeof payload.revision === 'number') {
      if (payload.revision < revisionRef.current) return;
      revisionRef.current = payload.revision;
    }
    if (payload.room) setRoom(payload.room);
    if (payload.session !== undefined) setSession(payload.session);
  };

  // Listen for remote real-time updates & auto-rejoin on reconnect
  useEffect(() => {
    const socket = getSocket();
    const handleUpdate = (payload: {
      room?: Room;
      session?: GameSession | null;
      revision?: number;
    }) => {
      applyServerSnapshot(payload);
    };

    const handleConnect = async () => {
      const activeCode = roomRef.current?.code;
      if (activeCode) {
        const res = await reconnectRoomOnServer(activeCode);
        if (res.ok) applyServerSnapshot(res);
      }
    };

    socket.on('roomStateUpdated', handleUpdate);
    socket.on('connect', handleConnect);
    return () => {
      socket.off('roomStateUpdated', handleUpdate);
      socket.off('connect', handleConnect);
    };
  }, []);

  // Restore active tab room if refreshed
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_TAB_STORAGE);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (parsed?.code && parsed?.playerName) {
        joinRoomOnServer(parsed.code, parsed.playerName).then((res) => {
          if (res.ok && res.room) {
            setIsOfflineSolo(false);
            setLocalPlayerName(parsed.playerName);
            applyServerSnapshot(res);
          }
        });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Safety-net reconciliation poll every 1.5s in multiplayer
  useEffect(() => {
    if (!room || isOfflineSolo) return;
    const interval = setInterval(async () => {
      const res = await fetchRoomState(room.code);
      if (res.ok && typeof res.revision === 'number' && res.revision > revisionRef.current) {
        applyServerSnapshot(res);
        reconnectRoomOnServer(room.code);
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [room?.code, isOfflineSolo]);

  // Display large card reveal whenever latestCardFlashBySlot updates for this human
  useEffect(() => {
    if (!session || !myParticipant) return;
    const flash = session.latestCardFlashBySlot?.[myParticipant.slotNumber];
    if (flash && flash.id !== lastShownFlashIdRef.current) {
      lastShownFlashIdRef.current = flash.id;
      setActiveCardFlash(flash);
    }
  }, [session?.latestCardFlashBySlot, myParticipant?.slotNumber]);

  // Record leaderboard once when room reaches finished state
  useEffect(() => {
    if (!room || !session || room.status !== 'finished') return;
    if (leaderboardRecordedRef.current === session.id) return;
    if (!session.scores || session.scores.length === 0) return;

    leaderboardRecordedRef.current = session.id;
    if (!isHost && !isOfflineSolo) return; // Host records once for the whole room

    const winnerSlots = session.scenarioOutcome?.winnerSlots || [];
    const entries = session.scores
      .filter((s) => s.type === 'human')
      .map((s) => ({
        playerName: s.realName,
        won: winnerSlots.includes(s.slotNumber),
        totalPoints: s.totalPoints,
        correctHumanGuesses: Math.round(s.guessHumanPoints / 5),
        timesExposed: Math.round(Math.abs(s.exposedPenalty) / 2),
      }));
    submitLeaderboardEntries(entries);
  }, [room?.status, session?.id, session?.scores, isHost, isOfflineSolo]);

  const clearActiveCardFlash = () => setActiveCardFlash(null);

  const triggerTellSymbolPreview = (targetSlot: number) => {
    if (!session || !myParticipant) return;
    const target = session.participants.find((p) => p.slotNumber === targetSlot);
    if (!target || target.isEliminated) return;
    if (target.currentLocation !== myParticipant.currentLocation) return;

    const perceivedSuit = myParticipant.isDrunkThisRound
      ? getDistortedSuit(
          target.currentSuit,
          session.currentRound,
          myParticipant.slotNumber,
          target.slotNumber
        )
      : target.currentSuit;

    setActiveCardFlash({
      id: `preview-${session.currentRound}-${targetSlot}-${Date.now()}`,
      viewerSlot: myParticipant.slotNumber,
      targetSlot: target.slotNumber,
      perceivedSuit,
      mode: 'tell_preview',
      createdAt: Date.now(),
    });
  };

  const pushState = async (nextRoom: Room, nextSession: GameSession | null) => {
    setRoom(nextRoom);
    setSession(nextSession);
    if (!isOfflineSolo) {
      const res = await syncStateToServer(nextRoom.code, nextRoom, nextSession);
      if (typeof res.revision === 'number' && res.revision > revisionRef.current) {
        revisionRef.current = res.revision;
      }
    }
  };

  // Host Real-Time Randomized Bot Scheduler (Jack of Hearts + Wisma Melati)
  useEffect(() => {
    const activePhase = session?.currentPhase;
    const isRealtimePhase =
      activePhase === 'social_turn' ||
      activePhase === 'kos_morning' ||
      activePhase === 'kos_afternoon' ||
      activePhase === 'kos_evening';

    if (!room || !session || !isHost || room.status !== 'playing' || !isRealtimePhase) {
      botScheduleRef.current = {};
      botInteractionDueRef.current = {};
      return;
    }

    const scenario = getScenarioById(room.scenarioId);
    const isKosMode = scenario.modeType === 'slice_of_life_kos';
    const gemini = new GeminiClient(hostGeminiKey);

    const buildKosBotInteractionReply = (
      bot: Participant,
      incoming: PendingInteraction
    ): ActionIntent => {
      if (incoming.type === 'catering_offer') {
        const canPay = (bot.kos?.money || 0) >= (incoming.amount || 12000);
        const choice =
          canPay && bot.hunger < 75
            ? 'buy_cash'
            : bot.hunger < 45
            ? 'debt_chore'
            : 'reject';
        return {
          slotNumber: bot.slotNumber,
          actionType: 'respond_catering',
          actionLabel: 'Tanggapi Katering',
          isCriticalToken: false,
          interactionId: incoming.id,
          cateringChoice: choice,
        };
      }
      if (incoming.type === 'fridge_theft_confrontation') {
        const resChoice =
          bot.personality?.alignmentCategory === 'evil'
            ? 'fine_cash'
            : Math.random() < 0.55
            ? 'wash_dishes'
            : 'forgive';
        return {
          slotNumber: bot.slotNumber,
          actionType: 'resolve_theft',
          actionLabel: 'Tanggapi Kulkas',
          isCriticalToken: false,
          interactionId: incoming.id,
          theftResolution: resChoice,
        };
      }
      return {
        slotNumber: bot.slotNumber,
        actionType: 'dismiss_interaction',
        actionLabel: 'Tutup Interaksi',
        isCriticalToken: false,
        interactionId: incoming.id,
      };
    };

    const dispatchBotIntent = async (curRoom: Room, intent: ActionIntent) => {
      if (isOfflineSolo) {
        setSession((prev) =>
          prev ? executeSingleAction(prev, scenario, intent).session : prev
        );
      } else {
        await dispatchActionOnServer(curRoom.code, intent);
      }
    };

    // Initialize staggered random schedules for each active bot
    const now = Date.now();
    session.participants
      .filter((p) => p.type === 'bot' && !p.isEliminated)
      .forEach((bot) => {
        if (!botScheduleRef.current[bot.slotNumber]) {
          botScheduleRef.current[bot.slotNumber] = isKosMode
            ? now + 1800 + Math.random() * 5500
            : now + 2500 + Math.random() * 8500;
        }
      });

    const tick = setInterval(async () => {
      const curRoom = roomRef.current;
      const curSess = sessionRef.current;
      const curPhase = curSess?.currentPhase;
      const stillActive =
        curPhase === 'social_turn' ||
        curPhase === 'kos_morning' ||
        curPhase === 'kos_afternoon' ||
        curPhase === 'kos_evening';

      if (!curRoom || !curSess || curRoom.status !== 'playing' || !stillActive) {
        return;
      }

      const tickNow = Date.now();
      const activeBots = curSess.participants.filter(
        (p) => p.type === 'bot' && !p.isEliminated
      );

      for (const bot of activeBots) {
        if (botBusySlotsRef.current.has(bot.slotNumber)) continue;

        // 1) Check incoming PendingInteractions targeting this bot
        const incoming = curSess.pendingInteractions.find(
          (pi) => !pi.resolved && pi.toSlot === bot.slotNumber
        );
        if (incoming) {
          if (!botInteractionDueRef.current[incoming.id]) {
            // Natural randomized reply delay to disguise human vs bot
            botInteractionDueRef.current[incoming.id] =
              tickNow + (isKosMode ? 1600 : 2200) + Math.random() * 2600;
          }
          if (tickNow >= botInteractionDueRef.current[incoming.id]) {
            botBusySlotsRef.current.add(bot.slotNumber);
            try {
              const replyIntent = isKosMode
                ? buildKosBotInteractionReply(bot, incoming)
                : await gemini.decideBotInteractionReply(bot, incoming, curSess, scenario);
              if (replyIntent) {
                await dispatchBotIntent(curRoom, replyIntent);
              }
            } finally {
              botBusySlotsRef.current.delete(bot.slotNumber);
              delete botInteractionDueRef.current[incoming.id];
            }
          }
          continue;
        }

        // 2) Autonomous real-time bot action on randomized schedule
        const dueAt = botScheduleRef.current[bot.slotNumber] || tickNow + 4500;
        if (tickNow >= dueAt) {
          botScheduleRef.current[bot.slotNumber] = isKosMode
            ? tickNow + 4200 + Math.random() * 6800
            : tickNow + 5500 + Math.random() * 9000;
          botBusySlotsRef.current.add(bot.slotNumber);
          try {
            if (isKosMode) {
              let intent = await gemini.decideKosBotAction(bot, curSess, scenario);
              if (intent.actionType === 'wait') {
                if (Math.random() < 0.45) {
                  const line = await gemini.generateKosDialogue(bot, curSess, scenario);
                  intent = {
                    slotNumber: bot.slotNumber,
                    actionType: 'kos_chat',
                    actionLabel: 'Dialog Kos',
                    isCriticalToken: false,
                    messageText: line,
                  };
                } else {
                  continue;
                }
              }
              await dispatchBotIntent(curRoom, intent);
            } else {
              const intent = await gemini.decideBotAction(bot, curSess, scenario);
              if (intent.actionType === 'wait' && Math.random() < 0.7) {
                continue;
              }
              await dispatchBotIntent(curRoom, intent);
            }
          } finally {
            botBusySlotsRef.current.delete(bot.slotNumber);
          }
        }
      }
    }, 900);

    return () => clearInterval(tick);
  }, [
    room?.code,
    room?.scenarioId,
    room?.status,
    session?.currentPhase,
    session?.currentRound,
    isHost,
    isOfflineSolo,
    hostGeminiKey,
  ]);

  // Host Reactive Bot Dialogue & AI Narrator Enhancer (Wisma Melati)
  useEffect(() => {
    if (!room || !session || !isHost || room.status !== 'playing') return;
    const scenario = getScenarioById(room.scenarioId);
    if (scenario.modeType !== 'slice_of_life_kos') return;

    const isKosActive =
      session.currentPhase === 'kos_morning' ||
      session.currentPhase === 'kos_afternoon' ||
      session.currentPhase === 'kos_evening';

    if (!isKosActive) return;

    const lastMsg = session.chatMessages[session.chatMessages.length - 1];
    if (!lastMsg || lastMsg.id === lastProcessedChatIdRef.current) return;
    lastProcessedChatIdRef.current = lastMsg.id;

    const sender = session.participants.find((p) => p.slotNumber === lastMsg.senderSlot);
    if (!sender || sender.type !== 'human') return;

    const gemini = new GeminiClient(hostGeminiKey);
    const delayMs = 1500 + Math.random() * 2000;
    const timer = setTimeout(async () => {
      const curRoom = roomRef.current;
      const curSess = sessionRef.current;
      if (!curRoom || !curSess || curRoom.status !== 'playing') return;

      const bots = curSess.participants.filter((p) => p.type === 'bot' && !p.isEliminated);
      if (bots.length === 0) return;

      const nearbyBots = bots.filter((b) => b.currentLocation === sender.currentLocation);
      const chosenPool = nearbyBots.length > 0 ? nearbyBots : bots;
      const chosenBot = chosenPool[Math.floor(Math.random() * chosenPool.length)];
      if (botBusySlotsRef.current.has(chosenBot.slotNumber)) return;

      botBusySlotsRef.current.add(chosenBot.slotNumber);
      try {
        const reply = await gemini.generateKosDialogue(chosenBot, curSess, scenario);
        if (!reply.trim()) return;
        const intent: ActionIntent = {
          slotNumber: chosenBot.slotNumber,
          actionType: 'kos_chat',
          actionLabel: 'Dialog Kos',
          isCriticalToken: false,
          messageText: reply,
        };
        if (isOfflineSolo) {
          setSession((prev) =>
            prev ? executeSingleAction(prev, scenario, intent).session : prev
          );
        } else {
          await dispatchActionOnServer(curRoom.code, intent);
        }
      } finally {
        botBusySlotsRef.current.delete(chosenBot.slotNumber);
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    session?.chatMessages.length,
    session?.currentPhase,
    room?.code,
    room?.scenarioId,
    room?.status,
    isHost,
    isOfflineSolo,
    hostGeminiKey,
  ]);

  // Host Optional Gemini AI Narrator Commentary on Wisma Melati Phase Shifts
  useEffect(() => {
    if (!room || !session || !isHost || room.status !== 'playing') return;
    if (!hostGeminiKey.trim()) return;
    const scenario = getScenarioById(room.scenarioId);
    if (scenario.modeType !== 'slice_of_life_kos') return;

    const phaseLabels: Record<string, string> = {
      kos_morning: `Pagi Hari ${session.currentRound}`,
      kos_afternoon: `Siang-Sore Hari ${session.currentRound}`,
      kos_evening: `Malam Tagihan Hari ${session.currentRound}`,
      kos_day_result: `Rekap Malam Hari ${session.currentRound}`,
    };
    const phaseLabel = phaseLabels[session.currentPhase];
    if (!phaseLabel) return;

    const phaseKey = `${session.id}-${session.currentRound}-${session.currentPhase}`;
    if (lastNarratedPhaseKeyRef.current === phaseKey) return;
    lastNarratedPhaseKeyRef.current = phaseKey;

    const gemini = new GeminiClient(hostGeminiKey);
    const timer = setTimeout(async () => {
      const curRoom = roomRef.current;
      const curSess = sessionRef.current;
      if (!curRoom || !curSess || curRoom.status !== 'playing') return;
      const hostActor = curSess.participants.find((p) => p.type === 'human') || curSess.participants[0];
      if (!hostActor) return;

      const narLine = await gemini.generateKosNarratorLine(curSess, scenario, phaseLabel);
      if (!narLine.trim()) return;
      const intent: ActionIntent = {
        slotNumber: hostActor.slotNumber,
        actionType: 'kos_narrator',
        actionLabel: 'Narator',
        isCriticalToken: false,
        messageText: narLine,
      };
      if (isOfflineSolo) {
        setSession((prev) =>
          prev ? executeSingleAction(prev, scenario, intent).session : prev
        );
      } else {
        await dispatchActionOnServer(curRoom.code, intent);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [
    session?.id,
    session?.currentRound,
    session?.currentPhase,
    room?.code,
    room?.scenarioId,
    room?.status,
    isHost,
    isOfflineSolo,
    hostGeminiKey,
  ]);

  // Offline Solo deadline watcher (in Online mode, server/index.ts monitors deadlines atomically)
  useEffect(() => {
    if (!isOfflineSolo || !room || !session || room.status !== 'playing') return;
    const scenario = getScenarioById(room.scenarioId);

    const interval = setInterval(() => {
      const cur = sessionRef.current;
      if (!cur) return;
      const now = Date.now();

      if (
        (cur.currentPhase === 'kos_morning' ||
          cur.currentPhase === 'kos_afternoon' ||
          cur.currentPhase === 'kos_evening') &&
        cur.socialDeadlineAt &&
        now >= cur.socialDeadlineAt
      ) {
        const curRoom = roomRef.current;
        const durSec = Number(curRoom?.roundDurationSeconds) || scenario.socialDurationSeconds;
        setSession(advanceKosPhase(cur, scenario, durSec));
        return;
      }

      if (cur.currentPhase === 'social_turn' && cur.socialDeadlineAt && now >= cur.socialDeadlineAt) {
        setSession({
          ...cur,
          currentPhase: 'solitary_booth',
          socialDeadlineAt: null,
          boothGuesses: {},
          boothSubmittedSlots: [],
          boothDeadlineAt: now + scenario.boothTimerSeconds * 1000,
          readySlots: [],
          chatMessages: [
            ...cur.chatMessages,
            {
              id: `msg-booth-r${cur.currentRound}-${now}`,
              round: cur.currentRound,
              senderSlot: 0,
              senderLabel: 'Moderator',
              content: `Waktu sosial Ronde ${cur.currentRound} selesai. Bilik Soliter terbuka selama ${scenario.boothTimerSeconds} detik.`,
              timestamp: now,
            },
          ],
        });
      } else if (cur.currentPhase === 'solitary_booth' && cur.boothDeadlineAt && now >= cur.boothDeadlineAt) {
        const res = resolveRoundEnd(cur);
        setSession({
          ...cur,
          participants: res.participants,
          lastBoothResults: res.boothResults,
          currentPhase: 'round_result',
          boothDeadlineAt: null,
          readySlots: [],
          latestCardFlashBySlot: {},
          chatMessages: [
            ...cur.chatMessages,
            {
              id: `msg-res-r${cur.currentRound}-${now}`,
              round: cur.currentRound,
              senderSlot: 0,
              senderLabel: 'Moderator',
              content: res.moderatorSummary,
              timestamp: now,
            },
          ],
        });
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isOfflineSolo, room?.status, session?.currentPhase]);

  const createRoom: GameContextValue['createRoom'] = async ({
    hostName,
    geminiApiKey,
    scenarioId,
    participantCount,
    roundDurationSeconds,
    invitedNames,
  }) => {
    const cleanHost = hostName.trim();
    if (!cleanHost) return { ok: false, error: 'Nama host wajib diisi.' };

    setHostGeminiKey(geminiApiKey);
    const code = generateRoomCode();
    const clampedDuration = Math.max(30, Math.min(300, Math.round(roundDurationSeconds || 90)));
    const newRoom: Room = {
      code,
      hostName: cleanHost,
      scenarioId,
      participantCount: Math.max(5, Math.min(8, participantCount)),
      roundDurationSeconds: clampedDuration,
      invitedNames,
      joinedPlayers: [{ name: cleanHost, isHost: true, ready: true }],
      botEvilChance: 35,
      roomScores: { [cleanHost]: 0 },
      status: 'briefing',
      createdAt: Date.now(),
    };

    setLocalPlayerName(cleanHost);
    const res = await createRoomOnServer(newRoom, null);

    if (!res.ok && res.error === 'SERVER_UNREACHABLE') {
      setIsOfflineSolo(true);
      setRoom(newRoom);
      setSession(null);
      return { ok: true };
    }

    if (!res.ok) {
      return { ok: false, error: res.error || 'Gagal membuat room.' };
    }

    setIsOfflineSolo(false);
    revisionRef.current = res.revision || 1;
    setRoom(res.room || newRoom);
    setSession(null);
    try {
      sessionStorage.setItem(
        SESSION_TAB_STORAGE,
        JSON.stringify({ code: newRoom.code, playerName: cleanHost })
      );
    } catch {
      // ignore
    }
    return { ok: true };
  };

  const joinRoom: GameContextValue['joinRoom'] = async ({ code, playerName }) => {
    const cleanName = playerName.trim();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !cleanName) {
      return { ok: false, error: 'Kode room dan nama wajib diisi.' };
    }

    const res = await joinRoomOnServer(cleanCode, cleanName);
    if (!res.ok || !res.room) {
      return { ok: false, error: res.error || 'Gagal masuk ke room.' };
    }

    setIsOfflineSolo(false);
    setLocalPlayerName(cleanName);
    revisionRef.current = res.revision || 1;
    setRoom(res.room);
    setSession(res.session || null);
    try {
      sessionStorage.setItem(
        SESSION_TAB_STORAGE,
        JSON.stringify({ code: res.room.code, playerName: cleanName })
      );
    } catch {
      // ignore
    }
    return { ok: true };
  };

  const toggleBriefingReady = async () => {
    if (!room || !localPlayerName) return;
    if (!isOfflineSolo) {
      const res = await toggleReadyOnServer(room.code, localPlayerName);
      if (res.ok && res.room) {
        applyServerSnapshot(res);
        return;
      }
    }
    const nextJoined = room.joinedPlayers.map((p) =>
      p.name.toLowerCase() === localPlayerName.toLowerCase()
        ? { ...p, ready: !p.ready }
        : p
    );
    await pushState({ ...room, joinedPlayers: nextJoined }, session);
  };

  const updateBotEvilChance = (percent: number) => {
    if (!room || !isHost) return;
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    pushState({ ...room, botEvilChance: clamped }, session);
  };

  const updateRoundDuration = (seconds: number) => {
    if (!room || !isHost) return;
    const clamped = Math.max(30, Math.min(300, Math.round(seconds)));
    pushState({ ...room, roundDurationSeconds: clamped }, session);
  };

  const startGameFromBriefing = async () => {
    if (!room || !isHost) return;
    const scenario = getScenarioById(room.scenarioId);

    setAiBusyMsg(
      scenario.modeType === 'slice_of_life_kos'
        ? 'Menyiapkan kamar Kos Wisma Melati, jadwal Ibu Kos, dan penghuni...'
        : 'Mengacak posisi Player, simbol kartu punggung, dan peran rahasia...'
    );
    try {
      let latestRoom = room;
      if (!isOfflineSolo) {
        const snap = await fetchRoomState(room.code);
        if (snap.ok && snap.room) {
          latestRoom = {
            ...snap.room,
            botEvilChance: room.botEvilChance ?? snap.room.botEvilChance,
            roundDurationSeconds:
              room.roundDurationSeconds ?? snap.room.roundDurationSeconds,
          };
        }
      }

      const humanNames = latestRoom.joinedPlayers.map((p) => p.name).slice(0, 3);
      const initialSession = createInitialGameSession(
        scenario,
        humanNames,
        latestRoom.participantCount || 6,
        latestRoom.botEvilChance ?? 35,
        latestRoom.roundDurationSeconds
      );
      await pushState({ ...latestRoom, status: 'playing' }, initialSession);
    } finally {
      setAiBusyMsg('');
    }
  };

  const submitHumanAction = async (
    intent: ActionIntent
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!room || !session || !myParticipant) {
      return { ok: false, error: 'Sesi tidak aktif.' };
    }
    const scenario = getScenarioById(room.scenarioId);

    if (isOfflineSolo) {
      const res = executeSingleAction(session, scenario, intent);
      if (!res.ok) return { ok: false, error: res.error };
      setSession(res.session);
      return { ok: true };
    }

    const res = await dispatchActionOnServer(room.code, intent);
    if (!res.ok) {
      return { ok: false, error: res.error || 'Gagal mengirim aksi.' };
    }
    if (res.session) {
      applyServerSnapshot({ session: res.session, revision: res.revision });
    }
    return { ok: true };
  };

  const submitBoothGuess = async (suit: CardSuit | null) => {
    if (!room || !session || !myParticipant) return;
    if (session.boothSubmittedSlots.includes(myParticipant.slotNumber)) return;

    if (isOfflineSolo) {
      const nextSess: GameSession = {
        ...session,
        boothGuesses: { ...session.boothGuesses, [myParticipant.slotNumber]: suit },
        boothSubmittedSlots: [...session.boothSubmittedSlots, myParticipant.slotNumber],
      };
      const res = resolveRoundEnd(nextSess);
      setSession({
        ...nextSess,
        participants: res.participants,
        lastBoothResults: res.boothResults,
        currentPhase: 'round_result',
        boothDeadlineAt: null,
        readySlots: [],
        latestCardFlashBySlot: {},
        chatMessages: [
          ...nextSess.chatMessages,
          {
            id: `msg-res-r${nextSess.currentRound}-${Date.now()}`,
            round: nextSess.currentRound,
            senderSlot: 0,
            senderLabel: 'Moderator',
            content: res.moderatorSummary,
            timestamp: Date.now(),
          },
        ],
      });
      return;
    }

    const res = await submitBoothGuessOnServer(room.code, myParticipant.slotNumber, suit);
    if (res.ok && res.session) {
      applyServerSnapshot({ session: res.session, revision: res.revision });
    }
  };

  const markPhaseReady = async () => {
    if (!room || !session || !myParticipant) return;
    if (session.readySlots.includes(myParticipant.slotNumber)) return;

    if (isOfflineSolo) {
      const scenario = getScenarioById(room.scenarioId);
      const durationSec =
        Number(room.roundDurationSeconds) || scenario.socialDurationSeconds;

      if (
        session.currentPhase === 'kos_morning' ||
        session.currentPhase === 'kos_afternoon' ||
        session.currentPhase === 'kos_evening'
      ) {
        setSession(advanceKosPhase(session, scenario, durationSec));
        return;
      }

      if (session.currentPhase === 'kos_day_result') {
        const outcome = evaluateScenarioOutcome(session, scenario);
        if (outcome?.finished) {
          setRoom({ ...room, status: 'deduction' });
          setSession({ ...session, scenarioOutcome: outcome, readySlots: [] });
        } else {
          setSession(prepareNextKosDay(session, scenario, durationSec));
        }
        return;
      }

      if (session.currentPhase === 'round_intro') {
        const durationSec =
          Number(room.roundDurationSeconds) || scenario.socialDurationSeconds;
        setSession({
          ...session,
          currentPhase: 'social_turn',
          socialDeadlineAt: Date.now() + durationSec * 1000,
          readySlots: [],
        });
      } else if (session.currentPhase === 'social_turn') {
        setSession({
          ...session,
          currentPhase: 'solitary_booth',
          socialDeadlineAt: null,
          boothGuesses: {},
          boothSubmittedSlots: [],
          boothDeadlineAt: Date.now() + scenario.boothTimerSeconds * 1000,
          readySlots: [],
        });
      } else if (session.currentPhase === 'round_result') {
        const outcome = evaluateScenarioOutcome(session, scenario);
        if (outcome?.finished) {
          setRoom({ ...room, status: 'deduction' });
          setSession({ ...session, scenarioOutcome: outcome, readySlots: [] });
        } else {
          const nextRound = session.currentRound + 1;
          setSession({
            ...session,
            currentRound: nextRound,
            currentPhase: 'round_intro',
            participants: prepareNextRoundParticipants(session.participants, scenario),
            pendingInteractions: [],
            boothGuesses: {},
            boothSubmittedSlots: [],
            boothDeadlineAt: null,
            socialDeadlineAt: null,
            readySlots: [],
            lastBoothResults: [],
            latestCardFlashBySlot: {},
          });
        }
      }
      return;
    }

    const res = await markPhaseReadyOnServer(room.code, myParticipant.slotNumber);
    if (res.ok) {
      applyServerSnapshot(res);
    }
  };

  const submitFinalHumanDeduction = async (guessedHumanSlots: number[]) => {
    if (!room || !session || !myParticipant) return;
    if (session.submittedDeductions.includes(myParticipant.slotNumber)) return;

    if (isOfflineSolo) {
      const nextSession: GameSession = {
        ...session,
        humanIdentityGuesses: {
          ...session.humanIdentityGuesses,
          [myParticipant.slotNumber]: guessedHumanSlots,
        },
        submittedDeductions: [...session.submittedDeductions, myParticipant.slotNumber],
      };
      nextSession.scores = calculateFinalScores(nextSession);
      const updatedRoomScores: Record<string, number> = { ...(room.roomScores || {}) };
      if (room.lastScoredSessionId !== nextSession.id) {
        for (const sc of nextSession.scores) {
          if (sc.type === 'human' && sc.realName) {
            updatedRoomScores[sc.realName] =
              (Number(updatedRoomScores[sc.realName]) || 0) + Number(sc.totalPoints || 0);
          }
        }
      }
      setRoom({
        ...room,
        status: 'finished',
        roomScores: updatedRoomScores,
        lastScoredSessionId: nextSession.id,
      });
      setSession(nextSession);
      return;
    }

    const res = await submitFinalDeductionOnServer(
      room.code,
      myParticipant.slotNumber,
      guessedHumanSlots
    );
    if (res.ok) {
      applyServerSnapshot(res);
    }
  };

  const returnToRoom = async () => {
    if (!room || !isHost) return;
    if (isOfflineSolo) {
      setRoom({
        ...room,
        status: 'briefing',
        joinedPlayers: room.joinedPlayers.map((p) => ({ ...p, ready: Boolean(p.isHost) })),
      });
      setSession(null);
      setActiveCardFlash(null);
      return;
    }

    const res = await returnToRoomOnServer(room.code);
    if (res.ok) {
      setActiveCardFlash(null);
      applyServerSnapshot(res);
    }
  };

  const leaveRoom = () => {
    revisionRef.current = 0;
    try {
      sessionStorage.removeItem(SESSION_TAB_STORAGE);
    } catch {
      // ignore
    }
    setRoom(null);
    setSession(null);
    setAiBusyMsg('');
    setActiveCardFlash(null);
  };

  return (
    <GameContext.Provider
      value={{
        room,
        session,
        localPlayerName,
        isHost,
        isOfflineSolo,
        hostGeminiKey,
        aiBusyMsg,
        myParticipant,
        activeCardFlash,
        setHostGeminiKey,
        clearActiveCardFlash,
        triggerTellSymbolPreview,
        createRoom,
        joinRoom,
        toggleBriefingReady,
        updateBotEvilChance,
        updateRoundDuration,
        startGameFromBriefing,
        submitHumanAction,
        submitBoothGuess,
        markPhaseReady,
        submitFinalHumanDeduction,
        returnToRoom,
        leaveRoom,
      }}
    >
      {children}
    </GameContext.Provider>
  );
};

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used inside GameProvider');
  return ctx;
}
