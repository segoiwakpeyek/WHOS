import React, { useState } from 'react';
import { Trophy, BookOpen } from 'lucide-react';
import { GameProvider, useGame } from './store/GameContext';
import { Lobby } from './components/Lobby';
import { Briefing } from './components/Briefing';
import { GameBoard } from './components/GameBoard';
import { FinalDeduction } from './components/FinalDeduction';
import { Scoreboard } from './components/Scoreboard';
import { LeaderboardModal } from './components/LeaderboardModal';
import { HowToPlayModal } from './components/HowToPlayModal';

const AppContent: React.FC = () => {
  const { room, session } = useGame();
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);

  const renderView = () => {
    if (!room) return <Lobby />;
    if (room.status === 'briefing' || room.status === 'waiting') return <Briefing />;
    if (room.status === 'playing' && session) return <GameBoard />;
    if (room.status === 'deduction' && session) return <FinalDeduction />;
    if (room.status === 'finished' && session) return <Scoreboard />;
    return <Lobby />;
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">
          <span className="brand-title">Who is the Player</span>
          <span className="brand-sub">Social Deduction</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {room && <span className="mono tag">Room {room.code}</span>}
          <button
            type="button"
            className="btn btn-ghost text-sm"
            onClick={() => setHowToPlayOpen(true)}
          >
            <BookOpen size={15} strokeWidth={1.5} />
            Cara Bermain
          </button>
          <button
            type="button"
            className="btn btn-ghost text-sm"
            onClick={() => setLeaderboardOpen(true)}
          >
            <Trophy size={15} strokeWidth={1.5} />
            Papan Peringkat
          </button>
        </div>
      </header>

      <main className="main-container">{renderView()}</main>

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
      />

      <HowToPlayModal
        open={howToPlayOpen}
        onClose={() => setHowToPlayOpen(false)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <GameProvider>
      <AppContent />
    </GameProvider>
  );
};

export default App;
