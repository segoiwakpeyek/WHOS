import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, initDatabase } from './db';
import { getScenarioById } from '../src/data/scenarios';
import {
  executeSingleAction,
  prepareNextRoundParticipants,
  resolveRoundEnd,
} from '../src/engine/executor';
import { advanceKosPhase, prepareNextKosDay } from '../src/engine/kos';
import {
  calculateFinalScores,
  evaluateScenarioOutcome,
} from '../src/engine/scoring';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const allowedOriginsRaw = (process.env.ALLOWED_ORIGIN || '').trim();
const corsOrigin = allowedOriginsRaw
  ? allowedOriginsRaw.split(',').map((s) => s.trim()).filter(Boolean)
  : '*';

const app = express();
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '5mb' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
  },
});

interface StoredRoomRecord {
  room: Record<string, any>;
  session: Record<string, any> | null;
  revision: number;
}

const STATUS_RANK: Record<string, number> = {
  waiting: 0,
  briefing: 1,
  playing: 2,
  deduction: 3,
  finished: 4,
};

const memoryRooms = new Map<string, StoredRoomRecord>();
const memoryLeaderboard = new Map<string, any>();

let dbAvailable = false;

async function saveRoomToStore(
  code: string,
  room: any,
  session: any | null,
  revision: number
) {
  const normalizedCode = code.toUpperCase();
  const sanitizedRoom = { ...room, revision };
  delete sanitizedRoom.geminiApiKey;

  memoryRooms.set(normalizedCode, { room: sanitizedRoom, session, revision });

  if (dbAvailable && pool) {
    try {
      await pool.query(
        `INSERT INTO witp_rooms (room_code, room_data, session_data, updated_at)
         VALUES ($1, $2::jsonb, $3::jsonb, NOW())
         ON CONFLICT (room_code)
         DO UPDATE SET room_data = $2::jsonb, session_data = $3::jsonb, updated_at = NOW()`,
        [normalizedCode, JSON.stringify(sanitizedRoom), session ? JSON.stringify(session) : null]
      );
    } catch (err) {
      console.error('[DB] Error saving room:', err);
    }
  }
}

async function getRoomFromStore(code: string): Promise<StoredRoomRecord | null> {
  const normalizedCode = code.toUpperCase();
  const cached = memoryRooms.get(normalizedCode);
  if (cached) return cached;

  if (dbAvailable && pool) {
    try {
      const result = await pool.query(
        `SELECT room_data, session_data FROM witp_rooms WHERE room_code = $1`,
        [normalizedCode]
      );
      if (result.rows.length > 0) {
        const roomData = result.rows[0].room_data;
        const record: StoredRoomRecord = {
          room: roomData,
          session: result.rows[0].session_data,
          revision: Number(roomData?.revision) || 1,
        };
        memoryRooms.set(normalizedCode, record);
        return record;
      }
    } catch (err) {
      console.error('[DB] Error reading room:', err);
    }
  }
  return null;
}

function mergeSafeState(
  current: StoredRoomRecord | null,
  incomingRoom: any,
  incomingSession: any | null | undefined
): { room: any; session: any | null; revision: number } | null {
  if (!incomingRoom && !current?.room) return null;

  const baseRoom = current?.room;
  let nextRoom = incomingRoom ? { ...incomingRoom } : { ...baseRoom };

  if (baseRoom) {
    const curRank = STATUS_RANK[baseRoom.status] ?? 0;
    const incRank = STATUS_RANK[nextRoom.status] ?? 0;
    if (incRank < curRank) {
      nextRoom = { ...baseRoom };
    }
  }

  let nextSession =
    incomingSession !== undefined ? incomingSession : current?.session || null;

  if (!nextSession && current?.session && (STATUS_RANK[nextRoom.status] ?? 0) >= 2) {
    nextSession = current.session;
  }

  const nextRevision = (current?.revision || 0) + 1;
  return { room: nextRoom, session: nextSession, revision: nextRevision };
}

function broadcastRoomUpdate(code: string, record: { room: any; session: any; revision: number }) {
  io.to(code.toUpperCase()).emit('roomStateUpdated', {
    room: record.room,
    session: record.session,
    revision: record.revision,
  });
}

function transitionSocialToBooth(session: any, scenario: any): any {
  const boothNotice = {
    id: `msg-booth-r${session.currentRound}-${Date.now()}`,
    round: session.currentRound,
    senderSlot: 0,
    senderLabel: 'Moderator',
    content: `Waktu sosial Ronde ${session.currentRound} selesai. Pintu Bilik Soliter terbuka selama ${scenario.boothTimerSeconds} detik.`,
    timestamp: Date.now(),
  };

  return {
    ...session,
    currentPhase: 'solitary_booth',
    socialDeadlineAt: null,
    boothGuesses: {},
    boothSubmittedSlots: [],
    boothDeadlineAt: Date.now() + scenario.boothTimerSeconds * 1000,
    readySlots: [],
    chatMessages: [...session.chatMessages, boothNotice],
  };
}

function transitionBoothToResult(session: any): any {
  const resolution = resolveRoundEnd(session);
  const summaryChat = {
    id: `msg-res-r${session.currentRound}-${Date.now()}`,
    round: session.currentRound,
    senderSlot: 0,
    senderLabel: 'Moderator',
    content: resolution.moderatorSummary,
    timestamp: Date.now(),
  };

  return {
    ...session,
    participants: resolution.participants,
    lastBoothResults: resolution.boothResults,
    currentPhase: 'round_result',
    boothDeadlineAt: null,
    readySlots: [],
    latestCardFlashBySlot: {},
    chatMessages: [...session.chatMessages, summaryChat],
  };
}

// Server-side deadline monitor for active real-time rounds & 60s Solitary Booths
setInterval(async () => {
  const now = Date.now();
  for (const [code, record] of memoryRooms.entries()) {
    const { room, session } = record;
    if (!room || !session || room.status !== 'playing') continue;

    const scenario = getScenarioById(room.scenarioId);
    const daySec = Number(room.roundDurationSeconds) || scenario.socialDurationSeconds;

    if (scenario.modeType === 'slice_of_life_kos') {
      if (
        (session.currentPhase === 'kos_morning' ||
          session.currentPhase === 'kos_afternoon' ||
          session.currentPhase === 'kos_evening') &&
        session.socialDeadlineAt &&
        now >= session.socialDeadlineAt
      ) {
        const nextSession = advanceKosPhase(session as any, scenario, daySec);
        const nextRev = record.revision + 1;
        await saveRoomToStore(code, room, nextSession, nextRev);
        broadcastRoomUpdate(code, { room, session: nextSession, revision: nextRev });
      }
      continue;
    }

    if (
      session.currentPhase === 'social_turn' &&
      session.socialDeadlineAt &&
      now >= session.socialDeadlineAt
    ) {
      const nextSession = transitionSocialToBooth(session, scenario);
      const nextRev = record.revision + 1;
      await saveRoomToStore(code, room, nextSession, nextRev);
      broadcastRoomUpdate(code, { room, session: nextSession, revision: nextRev });
    } else if (
      session.currentPhase === 'solitary_booth' &&
      session.boothDeadlineAt &&
      now >= session.boothDeadlineAt
    ) {
      const nextSession = transitionBoothToResult(session);
      const nextRev = record.revision + 1;
      await saveRoomToStore(code, room, nextSession, nextRev);
      broadcastRoomUpdate(code, { room, session: nextSession, revision: nextRev });
    }
  }
}, 1000);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dbAvailable });
});

app.get('/api/rooms/:code', async (req, res) => {
  const normalizedCode = String(req.params.code || '').toUpperCase().trim();
  const record = await getRoomFromStore(normalizedCode);
  if (!record) {
    return res.status(404).json({ ok: false, error: 'Room tidak ditemukan.' });
  }
  return res.json({
    ok: true,
    room: record.room,
    session: record.session,
    revision: record.revision,
  });
});

app.post('/api/rooms/:code/sync', async (req, res) => {
  const normalizedCode = String(req.params.code || '').toUpperCase().trim();
  const current = await getRoomFromStore(normalizedCode);
  const merged = mergeSafeState(current, req.body?.room, req.body?.session);
  if (!merged) {
    return res.status(404).json({ ok: false, error: 'Room tidak ditemukan.' });
  }

  await saveRoomToStore(normalizedCode, merged.room, merged.session, merged.revision);
  broadcastRoomUpdate(normalizedCode, merged);

  return res.json({
    ok: true,
    room: merged.room,
    session: merged.session,
    revision: merged.revision,
  });
});

app.post('/api/rooms/:code/action', async (req, res) => {
  const normalizedCode = String(req.params.code || '').toUpperCase().trim();
  const current = await getRoomFromStore(normalizedCode);
  if (!current || !current.session) {
    return res.status(404).json({ ok: false, error: 'Sesi room tidak ditemukan.' });
  }
  const scenario = getScenarioById(current.room.scenarioId);
  const result = executeSingleAction(current.session as any, scenario, req.body?.intent);
  if (!result.ok) {
    return res.status(400).json({ ok: false, error: result.error });
  }
  const nextRev = current.revision + 1;
  await saveRoomToStore(normalizedCode, current.room, result.session, nextRev);
  broadcastRoomUpdate(normalizedCode, {
    room: current.room,
    session: result.session,
    revision: nextRev,
  });
  return res.json({ ok: true, room: current.room, session: result.session, revision: nextRev });
});

app.get('/api/leaderboard', async (_req, res) => {
  if (dbAvailable && pool) {
    try {
      const result = await pool.query(
        `SELECT player_name AS "playerName",
                games_played AS "gamesPlayed",
                wins,
                total_points AS "totalPoints",
                correct_human_guesses AS "correctHumanGuesses",
                times_exposed AS "timesExposed",
                updated_at AS "updatedAt"
         FROM witp_leaderboard
         ORDER BY total_points DESC, wins DESC
         LIMIT 50`
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[DB] Error fetching leaderboard:', err);
    }
  }
  const rows = Array.from(memoryLeaderboard.values()).sort(
    (a, b) => b.totalPoints - a.totalPoints
  );
  res.json(rows);
});

app.post('/api/leaderboard/record', async (req, res) => {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  for (const entry of entries) {
    if (!entry.playerName) continue;
    const key = String(entry.playerName).trim();
    const existing = memoryLeaderboard.get(key) || {
      playerName: key,
      gamesPlayed: 0,
      wins: 0,
      totalPoints: 0,
      correctHumanGuesses: 0,
      timesExposed: 0,
      updatedAt: new Date().toISOString(),
    };

    const updated = {
      playerName: key,
      gamesPlayed: existing.gamesPlayed + 1,
      wins: existing.wins + (entry.won ? 1 : 0),
      totalPoints: existing.totalPoints + (Number(entry.totalPoints) || 0),
      correctHumanGuesses:
        existing.correctHumanGuesses + (Number(entry.correctHumanGuesses) || 0),
      timesExposed: existing.timesExposed + (Number(entry.timesExposed) || 0),
      updatedAt: new Date().toISOString(),
    };
    memoryLeaderboard.set(key, updated);

    if (dbAvailable && pool) {
      try {
        await pool.query(
          `INSERT INTO witp_leaderboard (
             player_name, games_played, wins, total_points, correct_human_guesses, times_exposed, updated_at
           )
           VALUES ($1, 1, $2, $3, $4, $5, NOW())
           ON CONFLICT (player_name)
           DO UPDATE SET
             games_played = witp_leaderboard.games_played + 1,
             wins = witp_leaderboard.wins + $2,
             total_points = witp_leaderboard.total_points + $3,
             correct_human_guesses = witp_leaderboard.correct_human_guesses + $4,
             times_exposed = witp_leaderboard.times_exposed + $5,
             updated_at = NOW()`,
          [
            key,
            entry.won ? 1 : 0,
            Number(entry.totalPoints) || 0,
            Number(entry.correctHumanGuesses) || 0,
            Number(entry.timesExposed) || 0,
          ]
        );
      } catch (err) {
        console.error('[DB] Error updating leaderboard:', err);
      }
    }
  }
  res.json({ ok: true });
});

io.on('connection', (socket) => {
  socket.on('createRoom', async ({ room, session }, callback) => {
    try {
      const code = String(room.code).toUpperCase();
      await saveRoomToStore(code, room, session || null, 1);
      socket.join(code);
      if (callback) callback({ ok: true, room, session: session || null, revision: 1 });
    } catch (err: any) {
      if (callback) callback({ ok: false, error: err?.message || 'Gagal membuat room.' });
    }
  });

  socket.on('joinRoom', async ({ code, playerName }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const cleanName = String(playerName).trim();
      const record = await getRoomFromStore(normalizedCode);

      if (!record) {
        if (callback) callback({ ok: false, error: 'Kode room tidak ditemukan.' });
        return;
      }

      const room = { ...record.room };
      const joinedPlayers: any[] = Array.isArray(room.joinedPlayers)
        ? [...room.joinedPlayers]
        : [];

      const existing = joinedPlayers.find(
        (p) => p.name.toLowerCase() === cleanName.toLowerCase()
      );

      let nextRevision = record.revision;

      if (!existing) {
        if (room.status !== 'waiting' && room.status !== 'briefing') {
          if (callback) {
            callback({ ok: false, error: 'Permainan di room ini sudah dimulai.' });
          }
          return;
        }
        if (joinedPlayers.length >= 3) {
          if (callback) {
            callback({ ok: false, error: 'Room sudah penuh (maksimal 3 player manusia).' });
          }
          return;
        }
        joinedPlayers.push({
          name: cleanName,
          isHost: false,
          ready: false,
        });
        room.joinedPlayers = joinedPlayers;
        nextRevision = record.revision + 1;
        await saveRoomToStore(normalizedCode, room, record.session, nextRevision);
      }

      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, { room, session: record.session, revision: nextRevision });

      if (callback) {
        callback({ ok: true, room, session: record.session, revision: nextRevision });
      }
    } catch (err: any) {
      if (callback) callback({ ok: false, error: err?.message || 'Gagal bergabung.' });
    }
  });

  socket.on('toggleReady', async ({ code, playerName }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const cleanName = String(playerName).trim().toLowerCase();
      const record = await getRoomFromStore(normalizedCode);
      if (!record) {
        if (callback) callback({ ok: false });
        return;
      }

      const room = { ...record.room };
      room.joinedPlayers = (room.joinedPlayers || []).map((p: any) =>
        p.name.toLowerCase() === cleanName ? { ...p, ready: !p.ready } : p
      );
      const nextRevision = record.revision + 1;
      await saveRoomToStore(normalizedCode, room, record.session, nextRevision);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, { room, session: record.session, revision: nextRevision });
      if (callback) callback({ ok: true, room, revision: nextRevision });
    } catch {
      if (callback) callback({ ok: false });
    }
  });

  socket.on('dispatchAction', async ({ code, intent }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const record = await getRoomFromStore(normalizedCode);
      if (!record || !record.session) {
        if (callback) callback({ ok: false, error: 'Sesi tidak ditemukan.' });
        return;
      }
      const scenario = getScenarioById(record.room.scenarioId);
      const result = executeSingleAction(record.session as any, scenario, intent);
      if (!result.ok) {
        if (callback) callback({ ok: false, error: result.error });
        return;
      }

      const nextRev = record.revision + 1;
      await saveRoomToStore(normalizedCode, record.room, result.session, nextRev);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, {
        room: record.room,
        session: result.session,
        revision: nextRev,
      });
      if (callback) callback({ ok: true, session: result.session, revision: nextRev });
    } catch (err: any) {
      if (callback) callback({ ok: false, error: err?.message || 'Gagal memproses aksi.' });
    }
  });

  socket.on('markPhaseReady', async ({ code, slotNumber }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const record = await getRoomFromStore(normalizedCode);
      if (!record || !record.session) {
        if (callback) callback({ ok: false });
        return;
      }

      const scenario = getScenarioById(record.room.scenarioId);
      let nextRoom = { ...record.room };
      let nextSession: any = { ...record.session };
      const readySlots: number[] = Array.isArray(nextSession.readySlots)
        ? [...nextSession.readySlots]
        : [];
      if (!readySlots.includes(slotNumber)) {
        readySlots.push(slotNumber);
      }
      nextSession.readySlots = readySlots;

      const activeHumans = (nextSession.participants || []).filter(
        (p: any) => p.type === 'human' && !p.isEliminated
      );
      const allHumans = (nextSession.participants || []).filter(
        (p: any) => p.type === 'human'
      );
      const effectiveSlots = (activeHumans.length > 0 ? activeHumans : allHumans).map(
        (p: any) => p.slotNumber
      );

      const allReady =
        effectiveSlots.length > 0 &&
        effectiveSlots.every((s: number) => readySlots.includes(s));

      if (allReady) {
        if (scenario.modeType === 'slice_of_life_kos') {
          const daySec =
            Number(nextRoom.roundDurationSeconds) || scenario.socialDurationSeconds;
          if (
            nextSession.currentPhase === 'kos_morning' ||
            nextSession.currentPhase === 'kos_afternoon' ||
            nextSession.currentPhase === 'kos_evening'
          ) {
            nextSession = advanceKosPhase(nextSession, scenario, daySec);
          } else if (nextSession.currentPhase === 'kos_day_result') {
            const outcome = evaluateScenarioOutcome(nextSession, scenario);
            if (outcome?.finished) {
              nextRoom = { ...nextRoom, status: 'deduction' };
              nextSession = {
                ...nextSession,
                scenarioOutcome: outcome,
                readySlots: [],
              };
            } else {
              nextSession = prepareNextKosDay(nextSession, scenario, daySec);
            }
          }
        } else if (nextSession.currentPhase === 'round_intro') {
          const durationSec =
            Number(nextRoom.roundDurationSeconds) || scenario.socialDurationSeconds;
          nextSession = {
            ...nextSession,
            currentPhase: 'social_turn',
            socialDeadlineAt: Date.now() + durationSec * 1000,
            readySlots: [],
          };
        } else if (nextSession.currentPhase === 'social_turn') {
          nextSession = transitionSocialToBooth(nextSession, scenario);
        } else if (nextSession.currentPhase === 'round_result') {
          const outcome = evaluateScenarioOutcome(nextSession, scenario);
          if (outcome?.finished) {
            nextRoom = { ...nextRoom, status: 'deduction' };
            nextSession = {
              ...nextSession,
              scenarioOutcome: outcome,
              readySlots: [],
            };
          } else {
            const nextRound = nextSession.currentRound + 1;
            const nextParticipants = prepareNextRoundParticipants(
              nextSession.participants,
              scenario
            );
            nextSession = {
              ...nextSession,
              currentRound: nextRound,
              currentPhase: 'round_intro',
              participants: nextParticipants,
              pendingInteractions: [],
              boothGuesses: {},
              boothSubmittedSlots: [],
              boothDeadlineAt: null,
              socialDeadlineAt: null,
              readySlots: [],
              lastBoothResults: [],
              latestCardFlashBySlot: {},
              chatMessages: [
                ...nextSession.chatMessages,
                {
                  id: `msg-r${nextRound}-start-${Date.now()}`,
                  round: nextRound,
                  senderSlot: 0,
                  senderLabel: 'Moderator',
                  content: `Ronde ${nextRound} dimulai. Simbol punggung diacak ulang dan 3 Token Ketik/Skill telah diisi.`,
                  timestamp: Date.now(),
                },
              ],
            };
          }
        }
      }

      const nextRev = record.revision + 1;
      await saveRoomToStore(normalizedCode, nextRoom, nextSession, nextRev);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, { room: nextRoom, session: nextSession, revision: nextRev });
      if (callback) callback({ ok: true, room: nextRoom, session: nextSession, revision: nextRev });
    } catch {
      if (callback) callback({ ok: false });
    }
  });

  socket.on('submitBoothGuess', async ({ code, slotNumber, suit }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const record = await getRoomFromStore(normalizedCode);
      if (!record || !record.session) {
        if (callback) callback({ ok: false });
        return;
      }

      let nextSession: any = { ...record.session };
      if (nextSession.currentPhase !== 'solitary_booth') {
        if (callback) callback({ ok: false });
        return;
      }

      const submitted: number[] = Array.isArray(nextSession.boothSubmittedSlots)
        ? [...nextSession.boothSubmittedSlots]
        : [];
      if (!submitted.includes(slotNumber)) {
        submitted.push(slotNumber);
      }

      nextSession.boothGuesses = {
        ...(nextSession.boothGuesses || {}),
        [slotNumber]: suit,
      };
      nextSession.boothSubmittedSlots = submitted;

      const activeHumans = (nextSession.participants || []).filter(
        (p: any) => p.type === 'human' && !p.isEliminated
      );
      const allBoothSubmitted =
        activeHumans.length === 0 ||
        activeHumans.every((p: any) => submitted.includes(p.slotNumber));

      if (allBoothSubmitted) {
        nextSession = transitionBoothToResult(nextSession);
      }

      const nextRev = record.revision + 1;
      await saveRoomToStore(normalizedCode, record.room, nextSession, nextRev);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, {
        room: record.room,
        session: nextSession,
        revision: nextRev,
      });
      if (callback) callback({ ok: true, session: nextSession, revision: nextRev });
    } catch {
      if (callback) callback({ ok: false });
    }
  });

  socket.on('submitFinalDeduction', async ({ code, slotNumber, guessedHumanSlots }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const record = await getRoomFromStore(normalizedCode);
      if (!record || !record.session) {
        if (callback) callback({ ok: false });
        return;
      }

      let nextRoom = { ...record.room };
      let nextSession: any = { ...record.session };
      const submitted: number[] = Array.isArray(nextSession.submittedDeductions)
        ? [...nextSession.submittedDeductions]
        : [];

      if (!submitted.includes(slotNumber)) {
        submitted.push(slotNumber);
      }

      nextSession.humanIdentityGuesses = {
        ...(nextSession.humanIdentityGuesses || {}),
        [slotNumber]: guessedHumanSlots,
      };
      nextSession.submittedDeductions = submitted;

      const totalHumans = (nextSession.participants || []).filter(
        (p: any) => p.type === 'human'
      ).length;

      if (submitted.length >= totalHumans) {
        nextSession.scores = calculateFinalScores(nextSession);
        nextRoom = { ...nextRoom, status: 'finished' };

        if (nextRoom.lastScoredSessionId !== nextSession.id) {
          const updatedRoomScores: Record<string, number> = {
            ...(nextRoom.roomScores || {}),
          };
          for (const sc of nextSession.scores) {
            if (sc.type === 'human' && sc.realName) {
              const prev = Number(updatedRoomScores[sc.realName]) || 0;
              updatedRoomScores[sc.realName] = prev + Number(sc.totalPoints || 0);
            }
          }
          nextRoom.roomScores = updatedRoomScores;
          nextRoom.lastScoredSessionId = nextSession.id;
        }
      }

      const nextRev = record.revision + 1;
      await saveRoomToStore(normalizedCode, nextRoom, nextSession, nextRev);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, { room: nextRoom, session: nextSession, revision: nextRev });
      if (callback) callback({ ok: true, room: nextRoom, session: nextSession, revision: nextRev });
    } catch {
      if (callback) callback({ ok: false });
    }
  });

  socket.on('returnToRoom', async ({ code }, callback) => {
    try {
      const normalizedCode = String(code).toUpperCase().trim();
      const record = await getRoomFromStore(normalizedCode);
      if (!record) {
        if (callback) callback({ ok: false });
        return;
      }

      const nextRoom = {
        ...record.room,
        status: 'briefing',
        joinedPlayers: (record.room.joinedPlayers || []).map((p: any) => ({
          ...p,
          ready: Boolean(p.isHost),
        })),
      };
      const nextRev = record.revision + 1;
      await saveRoomToStore(normalizedCode, nextRoom, null, nextRev);
      socket.join(normalizedCode);
      broadcastRoomUpdate(normalizedCode, { room: nextRoom, session: null, revision: nextRev });
      if (callback) callback({ ok: true, room: nextRoom, session: null, revision: nextRev });
    } catch {
      if (callback) callback({ ok: false });
    }
  });

  socket.on('syncState', async ({ code, room, session }, callback) => {
    const normalizedCode = String(code).toUpperCase().trim();
    const current = await getRoomFromStore(normalizedCode);
    const merged = mergeSafeState(current, room, session);
    if (!merged) {
      if (callback) callback({ ok: false });
      return;
    }

    await saveRoomToStore(normalizedCode, merged.room, merged.session, merged.revision);
    socket.join(normalizedCode);
    broadcastRoomUpdate(normalizedCode, merged);
    if (callback) callback({ ok: true, revision: merged.revision });
  });

  socket.on('reconnectRoom', async ({ code }, callback) => {
    const normalizedCode = String(code).toUpperCase().trim();
    const record = await getRoomFromStore(normalizedCode);
    if (!record) {
      if (callback) callback({ ok: false });
      return;
    }
    socket.join(normalizedCode);
    if (callback) {
      callback({
        ok: true,
        room: record.room,
        session: record.session,
        revision: record.revision,
      });
    }
  });
});

const distPath = path.resolve(__dirname, '../dist');
app.use(express.static(distPath));

const PORT = Number(process.env.PORT) || 3001;

initDatabase().then((ok) => {
  dbAvailable = ok;
  server.listen(PORT, () => {
    console.log(`[Server] Running on http://localhost:${PORT} (DB: ${dbAvailable ? 'PostgreSQL' : 'Memory'})`);
  });
});
