import { io, Socket } from 'socket.io-client';
import {
  ActionIntent,
  CardSuit,
  GameSession,
  LeaderboardEntry,
  Room,
} from '../types/game';

let socketInstance: Socket | null = null;

const SERVER_URL = (import.meta.env.VITE_SERVER_URL || '').trim().replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${SERVER_URL}${path}`;
}

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(SERVER_URL || undefined, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      timeout: 5000,
    });
  }
  return socketInstance;
}

export async function createRoomOnServer(
  room: Room,
  session: GameSession | null
): Promise<{ ok: boolean; room?: Room; revision?: number; error?: string }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, error: 'SERVER_UNREACHABLE' });
    }, 3000);

    socket.emit('createRoom', { room, session }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false, error: 'Tidak ada respons server.' });
    });
  });
}

export async function joinRoomOnServer(
  code: string,
  playerName: string
): Promise<{
  ok: boolean;
  room?: Room;
  session?: GameSession | null;
  revision?: number;
  error?: string;
}> {
  const socket = getSocket();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, error: 'Server multiplayer tidak merespons. Pastikan server aktif.' });
    }, 4000);

    socket.emit('joinRoom', { code, playerName }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false, error: 'Gagal terhubung ke room.' });
    });
  });
}

export async function reconnectRoomOnServer(code: string): Promise<{
  ok: boolean;
  room?: Room;
  session?: GameSession | null;
  revision?: number;
}> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit('reconnectRoom', { code }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false });
    });
  });
}

export async function toggleReadyOnServer(
  code: string,
  playerName: string
): Promise<{ ok: boolean; room?: Room; revision?: number }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit('toggleReady', { code, playerName }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false });
    });
  });
}

export async function dispatchActionOnServer(
  code: string,
  intent: ActionIntent
): Promise<{ ok: boolean; session?: GameSession; revision?: number; error?: string }> {
  const socket = getSocket();
  if (socket.connected) {
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        const rest = await dispatchActionViaRest(code, intent);
        resolve(rest);
      }, 2500);

      socket.emit('dispatchAction', { code, intent }, (res: any) => {
        clearTimeout(timer);
        resolve(res || { ok: false, error: 'Gagal mengirim aksi.' });
      });
    });
  }
  return dispatchActionViaRest(code, intent);
}

async function dispatchActionViaRest(
  code: string,
  intent: ActionIntent
): Promise<{ ok: boolean; session?: GameSession; revision?: number; error?: string }> {
  try {
    const res = await fetch(
      apiUrl(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/action`),
      {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Gagal terhubung ke server.' };
  }
}

export async function markPhaseReadyOnServer(
  code: string,
  slotNumber: number
): Promise<{ ok: boolean; room?: Room; session?: GameSession; revision?: number }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit('markPhaseReady', { code, slotNumber }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false });
    });
  });
}

export async function submitBoothGuessOnServer(
  code: string,
  slotNumber: number,
  suit: CardSuit | null
): Promise<{ ok: boolean; session?: GameSession; revision?: number }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit('submitBoothGuess', { code, slotNumber, suit }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false });
    });
  });
}

export async function submitFinalDeductionOnServer(
  code: string,
  slotNumber: number,
  guessedHumanSlots: number[]
): Promise<{ ok: boolean; room?: Room; session?: GameSession; revision?: number }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit(
      'submitFinalDeduction',
      { code, slotNumber, guessedHumanSlots },
      (res: any) => {
        clearTimeout(timer);
        resolve(res || { ok: false });
      }
    );
  });
}

export async function returnToRoomOnServer(
  code: string
): Promise<{ ok: boolean; room?: Room; session?: null; revision?: number }> {
  const socket = getSocket();
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false }), 2500);
    socket.emit('returnToRoom', { code }, (res: any) => {
      clearTimeout(timer);
      resolve(res || { ok: false });
    });
  });
}

export async function fetchRoomState(code: string): Promise<{
  ok: boolean;
  room?: Room;
  session?: GameSession | null;
  revision?: number;
}> {
  try {
    const res = await fetch(
      apiUrl(`/api/rooms/${encodeURIComponent(code.toUpperCase())}`)
    );
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function syncStateToServer(
  code: string,
  room: Room | undefined,
  session: GameSession | null | undefined
): Promise<{ ok: boolean; revision?: number }> {
  const socket = getSocket();
  if (socket.connected) {
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        const rest = await syncStateViaRest(code, room, session);
        resolve(rest);
      }, 2500);

      socket.emit('syncState', { code, room, session }, (res: any) => {
        clearTimeout(timer);
        resolve(res || { ok: true });
      });
    });
  }

  return syncStateViaRest(code, room, session);
}

async function syncStateViaRest(
  code: string,
  room: Room | undefined,
  session: GameSession | null | undefined
): Promise<{ ok: boolean; revision?: number }> {
  try {
    const res = await fetch(
      apiUrl(`/api/rooms/${encodeURIComponent(code.toUpperCase())}/sync`),
      {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, session }),
    });
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const res = await fetch(apiUrl('/api/leaderboard'));
    if (!res.ok) return getLocalLeaderboard();
    const data = await res.json();
    return Array.isArray(data) ? data : getLocalLeaderboard();
  } catch {
    return getLocalLeaderboard();
  }
}

export async function submitLeaderboardEntries(
  entries: {
    playerName: string;
    won: boolean;
    totalPoints: number;
    correctHumanGuesses: number;
    timesExposed: number;
  }[]
) {
  saveLocalLeaderboard(entries);
  try {
    await fetch(apiUrl('/api/leaderboard/record'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries }),
    });
  } catch {
    // Local fallback already persisted
  }
}

const LOCAL_LB_KEY = 'witp_local_leaderboard';

function getLocalLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LB_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalLeaderboard(
  entries: {
    playerName: string;
    won: boolean;
    totalPoints: number;
    correctHumanGuesses: number;
    timesExposed: number;
  }[]
) {
  try {
    const existing = getLocalLeaderboard();
    const map = new Map<string, LeaderboardEntry>(
      existing.map((e) => [e.playerName.toLowerCase(), e])
    );

    for (const item of entries) {
      const key = item.playerName.toLowerCase();
      const prev = map.get(key) || {
        playerName: item.playerName,
        gamesPlayed: 0,
        wins: 0,
        totalPoints: 0,
        correctHumanGuesses: 0,
        timesExposed: 0,
        updatedAt: new Date().toISOString(),
      };
      map.set(key, {
        playerName: item.playerName,
        gamesPlayed: prev.gamesPlayed + 1,
        wins: prev.wins + (item.won ? 1 : 0),
        totalPoints: prev.totalPoints + item.totalPoints,
        correctHumanGuesses: prev.correctHumanGuesses + item.correctHumanGuesses,
        timesExposed: prev.timesExposed + item.timesExposed,
        updatedAt: new Date().toISOString(),
      });
    }

    const sorted = Array.from(map.values()).sort((a, b) => b.totalPoints - a.totalPoints);
    localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}
