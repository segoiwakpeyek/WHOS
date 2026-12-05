import React, { useEffect, useState } from 'react';
import {
  Heart,
  Utensils,
  Eye,
  MessageSquare,
  Clock,
  FlaskConical,
  Bell,
} from 'lucide-react';
import { getScenarioById } from '../data/scenarios';
import {
  CARD_SUITS,
  containsForbiddenOath,
  SUIT_FULL_LABELS,
  SUIT_LABELS,
} from '../engine/cards';
import { useGame } from '../store/GameContext';
import { ActionIntent, ActionType, CardSuit, PendingInteraction } from '../types/game';
import { CardRevealOverlay } from './CardRevealOverlay';
import { KosGameBoard } from './KosGameBoard';
import { MiniMap } from './MiniMap';
import { PersonalNotesDrawer } from './PersonalNotesDrawer';
import { SuitSymbol } from './SuitSymbol';

export const GameBoard: React.FC = () => {
  const { room, session } = useGame();
  if (room && session && getScenarioById(room.scenarioId).modeType === 'slice_of_life_kos') {
    return <KosGameBoard />;
  }
  return <JackOfHeartsGameBoard />;
};

const JackOfHeartsGameBoard: React.FC = () => {
  const {
    room,
    session,
    localPlayerName,
    aiBusyMsg,
    myParticipant,
    activeCardFlash,
    clearActiveCardFlash,
    triggerTellSymbolPreview,
    submitHumanAction,
    submitBoothGuess,
    markPhaseReady,
    leaveRoom,
  } = useGame();

  const [selectedAction, setSelectedAction] = useState<ActionType>('inspect_back');
  const [targetSlot, setTargetSlot] = useState<number>(0);
  const [messageText, setMessageText] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');
  const [tellTargetChosen, setTellTargetChosen] = useState<number>(0);
  const [replyingTellId, setReplyingTellId] = useState<string | null>(null);
  const [socialSecondsLeft, setSocialSecondsLeft] = useState<number>(90);
  const [boothSecondsLeft, setBoothSecondsLeft] = useState<number>(60);

  // Live real-time countdown for Social Phase & Solitary Booth
  useEffect(() => {
    if (!session) return;

    const updateTimers = () => {
      const now = Date.now();
      if (session.currentPhase === 'social_turn' && session.socialDeadlineAt) {
        setSocialSecondsLeft(Math.max(0, Math.ceil((session.socialDeadlineAt - now) / 1000)));
      }
      if (session.currentPhase === 'solitary_booth' && session.boothDeadlineAt) {
        setBoothSecondsLeft(Math.max(0, Math.ceil((session.boothDeadlineAt - now) / 1000)));
      }
    };

    updateTimers();
    const timer = setInterval(updateTimers, 250);
    return () => clearInterval(timer);
  }, [session?.currentPhase, session?.socialDeadlineAt, session?.boothDeadlineAt]);

  if (!room || !session) return null;
  if (!myParticipant) {
    return (
      <div className="panel" style={{ maxWidth: '520px', margin: '2rem auto' }}>
        <span className="section-label">Sinkronisasi Peserta</span>
        <p className="text-sm text-muted mb-4">
          Menghubungkan identitas <strong>{localPlayerName || 'pemain'}</strong> ke dalam sesi permainan...
        </p>
        <button type="button" className="btn btn-secondary text-xs" onClick={leaveRoom}>
          Kembali ke Lobi
        </button>
      </div>
    );
  }

  const scenario = getScenarioById(room.scenarioId);
  const mySlot = myParticipant.slotNumber;
  const isJack = session.secretRoleHolders.includes(mySlot);
  const isReady = session.readySlots.includes(mySlot);
  const hasSubmittedBooth = session.boothSubmittedSlots.includes(mySlot);

  const currentLocObj = scenario.locations.find(
    (l) => l.id === myParticipant.currentLocation
  );

  const sameLocOthers = session.participants.filter(
    (p) =>
      !p.isEliminated &&
      p.slotNumber !== mySlot &&
      p.currentLocation === myParticipant.currentLocation
  );

  const allActiveOthers = session.participants.filter(
    (p) => !p.isEliminated && p.slotNumber !== mySlot
  );

  const visibleEvents = session.events
    .filter((e) => e.visibleTo.includes(mySlot))
    .slice()
    .reverse();

  const visibleChats = session.chatMessages.filter((m) => {
    if (m.round !== session.currentRound) return false;
    if (m.senderSlot === 0) return true;
    if (m.recipientSlot) {
      return m.recipientSlot === mySlot || m.senderSlot === mySlot;
    }
    return !m.locationId || m.locationId === myParticipant.currentLocation || m.senderSlot === mySlot;
  });

  // Incoming real-time interactions targeting this human
  const incomingInteractions = session.pendingInteractions.filter(
    (pi) => !pi.resolved && pi.round === session.currentRound && pi.toSlot === mySlot
  );

  const roundClaims = myParticipant.receivedClaims.filter(
    (c) => c.round === session.currentRound
  );

  const oathViolation =
    (selectedAction === 'public_statement' || selectedAction === 'private_whisper') &&
    containsForbiddenOath(messageText);

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSelectTellTarget = (slot: number) => {
    setTellTargetChosen(slot);
    setTargetSlot(slot);
    if (slot > 0) {
      triggerTellSymbolPreview(slot);
    }
  };

  const dispatchAction = async (overrideIntent?: Partial<ActionIntent>) => {
    setActionError('');
    const type = overrideIntent?.actionType || selectedAction;
    const isCritical =
      type === 'public_statement' ||
      type === 'private_whisper' ||
      type === 'jack_drunk' ||
      type === 'jack_poison';

    const labelMap: Partial<Record<ActionType, string>> = {
      move: 'Pindah Ruangan',
      inspect_back: 'Lihat Punggung',
      tell_symbol: 'Beritahu Simbol',
      ask_symbol: 'Tanya Simbol Sendiri',
      eat_food: 'Makan Jatah Kafetaria',
      search_milk: 'Cari Susu Penawar',
      drink_milk: 'Minum Susu Penawar',
      check_monitor: 'Periksa Monitor Status',
      public_statement: 'Pernyataan Terbuka',
      private_whisper: 'Bisikan Rahasia',
      jack_drunk: 'Aktifkan Drunk',
      jack_poison: 'Oleskan Racun',
      dismiss_interaction: 'Tutup Interaksi',
      wait: 'Amati Sekitar',
    };

    const effectiveTarget =
      overrideIntent?.targetSlot ??
      (targetSlot || sameLocOthers[0]?.slotNumber || allActiveOthers[0]?.slotNumber);

    const intent: ActionIntent = {
      slotNumber: mySlot,
      actionType: type,
      actionLabel: labelMap[type] || type,
      isCriticalToken: isCritical,
      targetLocation: overrideIntent?.targetLocation,
      targetSlot:
        type === 'inspect_back' ||
        type === 'tell_symbol' ||
        type === 'ask_symbol' ||
        type === 'private_whisper' ||
        type === 'jack_drunk'
          ? effectiveTarget
          : undefined,
      spokenSuit: overrideIntent?.spokenSuit,
      interactionId: overrideIntent?.interactionId,
      messageText:
        overrideIntent?.messageText ??
        (type === 'public_statement' || type === 'private_whisper'
          ? messageText.trim()
          : undefined),
    };

    const res = await submitHumanAction(intent);
    if (!res.ok) {
      setActionError(res.error || 'Gagal menjalankan aksi.');
    } else {
      setMessageText('');
      setTellTargetChosen(0);
      setReplyingTellId(null);
    }
  };

  const renderIncomingInteractionCard = (pi: PendingInteraction) => {
    const senderInSameRoom = sameLocOthers.some((p) => p.slotNumber === pi.fromSlot);

    return (
      <div
        key={pi.id}
        className="subpanel flex flex-col gap-3"
        style={{
          borderColor: 'rgba(197, 160, 89, 0.55)',
          backgroundColor: 'rgba(197, 160, 89, 0.08)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="mono text-xs flex items-center gap-2" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            <Bell size={13} strokeWidth={1.7} />
            INTERAKSI MASUK — PLAYER {pi.fromSlot}
          </span>
          <button
            type="button"
            className="btn btn-ghost text-xs"
            style={{ padding: '0.2rem 0.5rem' }}
            onClick={() =>
              dispatchAction({
                actionType: 'dismiss_interaction',
                interactionId: pi.id,
              })
            }
          >
            Abaikan
          </button>
        </div>

        {pi.type === 'ask_symbol' && (
          <>
            <p className="text-sm">
              <strong>Player {pi.fromSlot}</strong> bertanya apa simbol di punggungnya saat ini.
            </p>
            {!senderInSameRoom ? (
              <p className="text-xs text-muted">
                Player {pi.fromSlot} sudah berpindah ke ruangan lain.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => triggerTellSymbolPreview(pi.fromSlot)}
                  >
                    Lihat Sekilas Punggung Player {pi.fromSlot}
                  </button>
                </div>
                <div className="suit-grid">
                  {CARD_SUITS.map((suit) => (
                    <button
                      key={suit}
                      type="button"
                      className="suit-btn"
                      onClick={() =>
                        dispatchAction({
                          actionType: 'tell_symbol',
                          targetSlot: pi.fromSlot,
                          spokenSuit: suit,
                          interactionId: pi.id,
                        })
                      }
                    >
                      <SuitSymbol suit={suit} size={20} />
                      <span className="text-xs">{SUIT_LABELS[suit]}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {pi.type === 'tell_symbol' && (
          <>
            <p className="text-sm">
              <strong>Player {pi.fromSlot}</strong> memberitahumu bahwa simbol punggungmu adalah{' '}
              <strong style={{ color: 'var(--accent)' }}>
                {pi.claimedSuit ? SUIT_FULL_LABELS[pi.claimedSuit] : '-'}
              </strong>.
            </p>
            {senderInSameRoom && (
              <div className="flex flex-col gap-2">
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => {
                      setReplyingTellId(pi.id);
                      triggerTellSymbolPreview(pi.fromSlot);
                    }}
                  >
                    Balas Beritahu Simbolnya
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() =>
                      dispatchAction({
                        actionType: 'ask_symbol',
                        targetSlot: pi.fromSlot,
                        interactionId: pi.id,
                      })
                    }
                  >
                    Tanya Ulang
                  </button>
                </div>

                {replyingTellId === pi.id && (
                  <div className="suit-grid mt-1">
                    {CARD_SUITS.map((suit) => (
                      <button
                        key={suit}
                        type="button"
                        className="suit-btn"
                        onClick={() =>
                          dispatchAction({
                            actionType: 'tell_symbol',
                            targetSlot: pi.fromSlot,
                            spokenSuit: suit,
                            interactionId: pi.id,
                          })
                        }
                      >
                        <SuitSymbol suit={suit} size={20} />
                        <span className="text-xs">{SUIT_LABELS[suit]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {pi.type === 'private_whisper' && (
          <>
            <p className="text-sm">
              <strong>Player {pi.fromSlot}</strong> berbisik kepadamu: "{pi.message}"
            </p>
            {senderInSameRoom && (
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => {
                    setSelectedAction('private_whisper');
                    setTargetSlot(pi.fromSlot);
                    dispatchAction({
                      actionType: 'dismiss_interaction',
                      interactionId: pi.id,
                    });
                  }}
                >
                  Balas Bisikan (1 Token)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => {
                    setReplyingTellId(pi.id);
                    triggerTellSymbolPreview(pi.fromSlot);
                  }}
                >
                  Beritahu Simbolnya
                </button>
              </div>
            )}
            {replyingTellId === pi.id && senderInSameRoom && (
              <div className="suit-grid mt-1">
                {CARD_SUITS.map((suit) => (
                  <button
                    key={suit}
                    type="button"
                    className="suit-btn"
                    onClick={() =>
                      dispatchAction({
                        actionType: 'tell_symbol',
                        targetSlot: pi.fromSlot,
                        spokenSuit: suit,
                        interactionId: pi.id,
                      })
                    }
                  >
                    <SuitSymbol suit={suit} size={20} />
                    <span className="text-xs">{SUIT_LABELS[suit]}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <CardRevealOverlay flash={activeCardFlash} onDone={clearActiveCardFlash} />

      <PersonalNotesDrawer
        storageKey={`witp_notes_${room.code}_${localPlayerName}`}
        currentRound={session.currentRound}
      />

      {/* Top Status Strip */}
      <div className="panel" style={{ padding: '1.15rem 1.4rem' }}>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="mono tag tag-accent">Ronde {session.currentRound}</span>
              <span className="mono tag">
                {session.currentPhase === 'round_intro' && 'Pembukaan Ronde'}
                {session.currentPhase === 'social_turn' &&
                  `Fase Sosial Real-Time (${formatSeconds(socialSecondsLeft)})`}
                {session.currentPhase === 'solitary_booth' &&
                  `Bilik Soliter (${boothSecondsLeft}s)`}
                {session.currentPhase === 'round_result' && 'Hasil Monitor Status'}
              </span>
              <span className="mono tag">
                Token Ketik/Skill: {myParticipant.tokensRemaining}/{scenario.tokensPerRound}
              </span>
            </div>
            <h2 className="serif-title" style={{ fontSize: '1.65rem' }}>
              {scenario.name}
            </h2>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="subpanel" style={{ padding: '0.45rem 0.85rem' }}>
              <div className="text-xs text-muted">Identitasmu</div>
              <div className="mono" style={{ fontWeight: 600 }}>
                Player {mySlot}
                {myParticipant.isEliminated && (
                  <span style={{ color: 'var(--danger)', marginLeft: '0.4rem' }}>
                    (Gugur)
                  </span>
                )}
              </div>
            </div>

            <div className="subpanel" style={{ padding: '0.45rem 0.85rem', minWidth: '135px' }}>
              <div className="flex items-center justify-between text-xs text-muted mb-1">
                <span className="flex items-center gap-1">
                  <Heart size={12} strokeWidth={1.6} color="#c65f5f" /> HP
                </span>
                <span className="mono">{myParticipant.hp}%</span>
              </div>
              <div className="stat-track">
                <div className="stat-fill-hp" style={{ width: `${myParticipant.hp}%` }} />
              </div>
            </div>

            <div className="subpanel" style={{ padding: '0.45rem 0.85rem', minWidth: '135px' }}>
              <div className="flex items-center justify-between text-xs text-muted mb-1">
                <span className="flex items-center gap-1">
                  <Utensils size={12} strokeWidth={1.6} color="#d19d52" /> Lapar
                </span>
                <span className="mono">{myParticipant.hunger}%</span>
              </div>
              <div className="stat-track">
                <div className="stat-fill-hunger" style={{ width: `${myParticipant.hunger}%` }} />
              </div>
            </div>

            {isJack && (
              <div
                className="subpanel"
                style={{
                  padding: '0.45rem 0.85rem',
                  borderColor: 'rgba(198, 95, 95, 0.45)',
                  backgroundColor: 'var(--danger-subtle)',
                }}
              >
                <div className="text-xs" style={{ color: '#eab0b0' }}>
                  Peran Rahasia
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                  Jack of Hearts
                </div>
              </div>
            )}

            <button type="button" className="btn btn-ghost text-xs" onClick={leaveRoom}>
              Keluar
            </button>
          </div>
        </div>

        {(myParticipant.isPoisoned || myParticipant.hasMilk) && (
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            {myParticipant.isPoisoned && (
              <span className="tag tag-danger">
                <FlaskConical size={12} strokeWidth={1.5} />
                Terkena Racun — segera cari & minum Susu di Gudang
              </span>
            )}
            {myParticipant.hasMilk && (
              <span className="tag tag-success">Membawa 1 Botol Susu Penawar</span>
            )}
          </div>
        )}
      </div>

      {aiBusyMsg && <div className="alert alert-info">{aiBusyMsg}</div>}

      <div className="game-grid">
        {/* LEFT: Primary Feed, Incoming Interactions, & Real-Time Console */}
        <div className="flex flex-col gap-5">
          {/* ROUND INTRO */}
          {session.currentPhase === 'round_intro' && (
            <div className="panel flex flex-col gap-4">
              <span className="section-label">Pembukaan Ronde {session.currentRound}</span>
              <div className="narrative-box">
                <p>
                  Kerah besi berbunyi menandai dimulainya <strong>Ronde {session.currentRound}</strong>. Simbol kartu di punggung seluruh peserta yang bertahan telah diacak ulang. Kamu berada di <strong>{currentLocObj?.name}</strong> dengan sisa <strong>{myParticipant.tokensRemaining} Token Ketik/Skill</strong>.
                </p>
                {isJack && (
                  <p className="mt-2 text-sm" style={{ color: '#eab0b0' }}>
                    Sebagai <strong>Jack of Hearts</strong>, metabolismemu membuat bar lapar turun lebih cepat tiap ronde.
                  </p>
                )}
              </div>

              {isReady ? (
                <p className="text-sm text-muted">Menunggu pemain manusia lain siap...</p>
              ) : (
                <button type="button" className="btn btn-primary" onClick={markPhaseReady}>
                  Mulai Fase Sosial Real-Time (
                  {room.roundDurationSeconds || scenario.socialDurationSeconds}s)
                </button>
              )}
            </div>
          )}

          {/* REAL-TIME SOCIAL PHASE */}
          {session.currentPhase === 'social_turn' && (
            <>
              {/* Incoming Interaction Prompts */}
              {!myParticipant.isEliminated &&
                incomingInteractions.map((pi) => renderIncomingInteractionCard(pi))}

              {/* Room Chat & Live POV */}
              <div className="panel flex flex-col gap-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="section-label flex items-center gap-2" style={{ marginBottom: 0 }}>
                    <Eye size={13} strokeWidth={1.5} />
                    Ruang Interaksi: {currentLocObj?.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className="mono tag"
                      style={{
                        color: socialSecondsLeft <= 15 ? '#e49b9b' : 'var(--accent)',
                        borderColor:
                          socialSecondsLeft <= 15
                            ? 'rgba(198, 95, 95, 0.5)'
                            : 'rgba(197, 160, 89, 0.35)',
                      }}
                    >
                      Sisa Waktu: {formatSeconds(socialSecondsLeft)}
                    </span>
                    {!myParticipant.isEliminated && (
                      <button
                        type="button"
                        className={`btn text-xs ${isReady ? 'btn-secondary' : 'btn-ghost'}`}
                        style={{ padding: '0.3rem 0.65rem' }}
                        onClick={markPhaseReady}
                        disabled={isReady}
                      >
                        {isReady ? 'Siap Masuk Bilik' : 'Masuk Bilik Sekarang'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="chat-feed" style={{ height: '210px' }}>
                  {visibleChats.length === 0 ? (
                    <p className="text-xs text-subtle">
                      Suasana hening di ruangan ini. Pilih opsi di bawah atau klik ruangan di Peta Blok C untuk bergerak.
                    </p>
                  ) : (
                    visibleChats.map((msg) => {
                      const isMod = msg.senderSlot === 0;
                      const isSelf = msg.senderSlot === mySlot;
                      const isWhisper = Boolean(msg.recipientSlot);
                      return (
                        <div
                          key={msg.id}
                          className={`chat-item ${isMod ? 'moderator' : ''} ${
                            isSelf ? 'self' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span
                              className="mono text-xs"
                              style={{
                                fontWeight: 600,
                                color: isMod ? 'var(--accent)' : 'var(--text-primary)',
                              }}
                            >
                              {msg.senderLabel}
                              {isSelf ? ' (Kamu)' : ''}
                              {isWhisper
                                ? msg.senderSlot === mySlot
                                  ? ` -> Ke Player ${msg.recipientSlot}`
                                  : ' (Khusus Untukmu)'
                                : ''}
                            </span>
                          </div>
                          <p className="text-sm">{msg.content}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Real-Time Action Console */}
              <div className="panel flex flex-col gap-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    Aksi Langsung (Real-Time — Tanpa Menunggu Pemain Lain)
                  </span>
                  <span className="mono text-xs text-muted">
                    Token: {myParticipant.tokensRemaining}/{scenario.tokensPerRound}
                  </span>
                </div>

                {myParticipant.isEliminated ? (
                  <div className="subpanel text-sm text-muted">
                    Kamu telah gugur ({myParticipant.eliminatedReason}). Kamu mengamati jalannya ronde hingga sesi deduksi akhir.
                  </div>
                ) : (
                  <>
                    {actionError && <div className="alert alert-error">{actionError}</div>}

                    {/* Group 1: Ordinary Options (0 Token, Immediate) */}
                    <div>
                      <div className="text-xs text-muted mb-2">
                        Option Biasa (0 Token — Klik langsung aktif; atau klik ruangan di Peta untuk pindah)
                      </div>
                      <div className="action-grid">
                        <button
                          type="button"
                          className={`action-option ${selectedAction === 'inspect_back' ? 'selected' : ''}`}
                          disabled={sameLocOthers.length === 0}
                          onClick={() => setSelectedAction('inspect_back')}
                        >
                          <div style={{ fontWeight: 500 }}>Lihat Punggung</div>
                          <div className="text-xs text-muted">
                            Tampilkan kartu punggung rekan sekilas
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`action-option ${selectedAction === 'tell_symbol' ? 'selected' : ''}`}
                          disabled={sameLocOthers.length === 0}
                          onClick={() => {
                            setSelectedAction('tell_symbol');
                            setTellTargetChosen(0);
                          }}
                        >
                          <div style={{ fontWeight: 500 }}>Beritahu Simbol</div>
                          <div className="text-xs text-muted">
                            Lihat sekilas lalu pilih 1 dari 4 simbol
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`action-option ${selectedAction === 'ask_symbol' ? 'selected' : ''}`}
                          disabled={sameLocOthers.length === 0}
                          onClick={() => setSelectedAction('ask_symbol')}
                        >
                          <div style={{ fontWeight: 500 }}>Tanya Simbolku</div>
                          <div className="text-xs text-muted">
                            Minta rekan di ruangan menjawab simbolmu
                          </div>
                        </button>

                        {myParticipant.currentLocation === 'kafetaria' && (
                          <button
                            type="button"
                            className="action-option"
                            onClick={() => dispatchAction({ actionType: 'eat_food' })}
                          >
                            <div style={{ fontWeight: 500 }}>
                              Makan Sekarang ({session.foodStockRemaining} sisa)
                            </div>
                            <div className="text-xs text-muted">Langsung isi lapar (+45%)</div>
                          </button>
                        )}

                        {(myParticipant.currentLocation === 'gudang' ||
                          myParticipant.currentLocation === 'kafetaria') &&
                          !myParticipant.hasMilk && (
                            <button
                              type="button"
                              className="action-option"
                              onClick={() => dispatchAction({ actionType: 'search_milk' })}
                            >
                              <div style={{ fontWeight: 500 }}>Cari Susu Penawar</div>
                              <div className="text-xs text-muted">Geledah ruangan sekarang</div>
                            </button>
                          )}

                        {myParticipant.hasMilk && (
                          <button
                            type="button"
                            className="action-option"
                            onClick={() => dispatchAction({ actionType: 'drink_milk' })}
                          >
                            <div style={{ fontWeight: 500, color: '#8fd0a8' }}>
                              Minum Susu Penawar
                            </div>
                            <div className="text-xs text-muted">Netralkan racun sekarang</div>
                          </button>
                        )}

                        {myParticipant.currentLocation === 'monitor' && (
                          <button
                            type="button"
                            className="action-option"
                            onClick={() => dispatchAction({ actionType: 'check_monitor' })}
                          >
                            <div style={{ fontWeight: 500 }}>Periksa Monitor</div>
                            <div className="text-xs text-muted">Cek lalu lintas Kafetaria</div>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Group 2: Critical Token Actions */}
                    <div>
                      <div className="text-xs text-muted mb-2 flex items-center gap-2">
                        <MessageSquare size={12} strokeWidth={1.6} />
                        <span>
                          Momen Ketik & Aksi Kritis (1 Token — Sisa {myParticipant.tokensRemaining})
                        </span>
                      </div>
                      <div className="action-grid">
                        <button
                          type="button"
                          className={`action-option ${selectedAction === 'public_statement' ? 'selected' : ''}`}
                          disabled={myParticipant.tokensRemaining <= 0}
                          onClick={() => setSelectedAction('public_statement')}
                        >
                          <div style={{ fontWeight: 500 }}>Pernyataan Terbuka (Ketik)</div>
                          <div className="text-xs text-muted">Bicara ke ruangan ini</div>
                        </button>

                        <button
                          type="button"
                          className={`action-option ${selectedAction === 'private_whisper' ? 'selected' : ''}`}
                          disabled={myParticipant.tokensRemaining <= 0 || sameLocOthers.length === 0}
                          onClick={() => setSelectedAction('private_whisper')}
                        >
                          <div style={{ fontWeight: 500 }}>Bisikan Rahasia (Ketik)</div>
                          <div className="text-xs text-muted">Pesan tertutup ke 1 target</div>
                        </button>

                        {isJack && (
                          <>
                            <button
                              type="button"
                              className={`action-option ${selectedAction === 'jack_drunk' ? 'selected' : ''}`}
                              disabled={
                                myParticipant.tokensRemaining <= 0 ||
                                myParticipant.drunkCooldown > 0
                              }
                              onClick={() => setSelectedAction('jack_drunk')}
                            >
                              <div style={{ fontWeight: 500, color: '#eab0b0' }}>
                                Skill Jack: Drunk{' '}
                                {myParticipant.drunkCooldown > 0
                                  ? `(CD ${myParticipant.drunkCooldown})`
                                  : ''}
                              </div>
                              <div className="text-xs text-muted">Distorsi visual 1 target</div>
                            </button>

                            <button
                              type="button"
                              className="action-option"
                              disabled={
                                myParticipant.tokensRemaining <= 0 ||
                                myParticipant.currentLocation !== 'kafetaria' ||
                                session.foodStockRemaining <= 0
                              }
                              onClick={() => dispatchAction({ actionType: 'jack_poison' })}
                            >
                              <div style={{ fontWeight: 500, color: '#eab0b0' }}>
                                Skill Jack: Poison Makanan
                              </div>
                              <div className="text-xs text-muted">
                                Racuni porsi di Kafetaria sekarang
                              </div>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Immediate Target Pickers for Inspect / Ask */}
                    {(selectedAction === 'inspect_back' || selectedAction === 'ask_symbol') &&
                      sameLocOthers.length > 0 && (
                        <div className="subpanel flex flex-col gap-2">
                          <label className="field-label">
                            {selectedAction === 'inspect_back'
                              ? `Klik target untuk langsung lihat punggungnya di ${currentLocObj?.name}:`
                              : `Klik target untuk langsung menanyakan simbolmu di ${currentLocObj?.name}:`}
                          </label>
                          <div className="flex gap-2 flex-wrap">
                            {sameLocOthers.map((p) => (
                              <button
                                key={p.slotNumber}
                                type="button"
                                className="btn btn-primary text-xs"
                                onClick={() =>
                                  dispatchAction({
                                    actionType: selectedAction,
                                    targetSlot: p.slotNumber,
                                  })
                                }
                              >
                                Player {p.slotNumber}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Tell Symbol -> Brief Flash + 4 Symbol Choices */}
                    {selectedAction === 'tell_symbol' && sameLocOthers.length > 0 && (
                      <div className="subpanel flex flex-col gap-3">
                        <label className="field-label">
                          1. Pilih Peserta di {currentLocObj?.name} (kartu tampil sekilas)
                        </label>
                        <div className="flex gap-2 flex-wrap">
                          {sameLocOthers.map((p) => (
                            <button
                              key={p.slotNumber}
                              type="button"
                              className={`preset-chip ${
                                (tellTargetChosen || sameLocOthers[0]?.slotNumber) === p.slotNumber
                                  ? 'active'
                                  : ''
                              }`}
                              style={{ padding: '0.45rem 0.75rem' }}
                              onClick={() => handleSelectTellTarget(p.slotNumber)}
                            >
                              Player {p.slotNumber}
                            </button>
                          ))}
                          <button
                            type="button"
                            className="btn btn-secondary text-xs"
                            onClick={() =>
                              handleSelectTellTarget(
                                tellTargetChosen || sameLocOthers[0]?.slotNumber || 0
                              )
                            }
                          >
                            Lihat Simbolnya Sekilas
                          </button>
                        </div>

                        <label className="field-label mt-1">
                          2. Pilih Simbol yang Ingin Diucapkan ke Player{' '}
                          {tellTargetChosen || sameLocOthers[0]?.slotNumber}
                        </label>
                        <div className="suit-grid">
                          {CARD_SUITS.map((suit) => (
                            <button
                              key={suit}
                              type="button"
                              className="suit-btn"
                              onClick={() =>
                                dispatchAction({
                                  actionType: 'tell_symbol',
                                  targetSlot:
                                    tellTargetChosen || sameLocOthers[0]?.slotNumber,
                                  spokenSuit: suit,
                                })
                              }
                            >
                              <SuitSymbol suit={suit} size={22} />
                              <span>{SUIT_LABELS[suit]}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Whisper / Public Statement */}
                    {(selectedAction === 'public_statement' ||
                      selectedAction === 'private_whisper') && (
                      <div className="subpanel flex flex-col gap-3">
                        {selectedAction === 'private_whisper' && sameLocOthers.length > 0 && (
                          <div>
                            <label className="field-label">Target Bisikan</label>
                            <select
                              className="select mt-1"
                              value={targetSlot || sameLocOthers[0]?.slotNumber || 0}
                              onChange={(e) => setTargetSlot(Number(e.target.value))}
                            >
                              {sameLocOthers.map((p) => (
                                <option key={p.slotNumber} value={p.slotNumber}>
                                  Player {p.slotNumber}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="field-label">
                            Tulis Pesan (Tanpa Emoji & Dilarang Sumpah Agama)
                          </label>
                          <textarea
                            className="textarea mt-1"
                            rows={2}
                            maxLength={220}
                            placeholder={
                              selectedAction === 'private_whisper'
                                ? 'Tulis bisikan rahasia...'
                                : 'Tulis pernyataan argumen atau tuduhan...'
                            }
                            value={messageText}
                            onChange={(e) => setMessageText(e.target.value)}
                          />
                        </div>
                        {oathViolation && (
                          <div className="alert alert-error text-xs">
                            Terdeteksi sumpah atas nama agama/Tuhan. Hapus sumpah tersebut agar bisa mengirim.
                          </div>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={oathViolation || !messageText.trim()}
                          onClick={() => dispatchAction()}
                        >
                          Kirim Sekarang (1 Token)
                        </button>
                      </div>
                    )}

                    {/* Jack Drunk target picker */}
                    {selectedAction === 'jack_drunk' && isJack && (
                      <div className="subpanel flex flex-col gap-2">
                        <label className="field-label">
                          Pilih target untuk langsung terkena efek Drunk (1 Token):
                        </label>
                        <div className="flex gap-2 flex-wrap">
                          {allActiveOthers.map((p) => (
                            <button
                              key={p.slotNumber}
                              type="button"
                              className="btn btn-danger text-xs"
                              onClick={() =>
                                dispatchAction({
                                  actionType: 'jack_drunk',
                                  targetSlot: p.slotNumber,
                                })
                              }
                            >
                              Player {p.slotNumber}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {/* SOLITARY BOOTH (60s TIMER) */}
          {session.currentPhase === 'solitary_booth' && (
            <div className="panel flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <span className="section-label">Fase Akhir Ronde {session.currentRound}</span>
                  <h2 className="serif-title" style={{ fontSize: '2rem' }}>
                    Bilik Soliter — Input Simbolmu
                  </h2>
                </div>
                <div
                  className="subpanel flex items-center gap-2"
                  style={{
                    padding: '0.55rem 0.95rem',
                    borderColor:
                      boothSecondsLeft <= 15 ? 'rgba(198, 95, 95, 0.6)' : 'rgba(197, 160, 89, 0.4)',
                  }}
                >
                  <Clock
                    size={16}
                    strokeWidth={1.6}
                    color={boothSecondsLeft <= 15 ? '#e49b9b' : 'var(--accent)'}
                  />
                  <span
                    className="mono"
                    style={{
                      fontSize: '1.15rem',
                      fontWeight: 600,
                      color: boothSecondsLeft <= 15 ? '#e49b9b' : 'var(--accent)',
                    }}
                  >
                    {boothSecondsLeft}s
                  </span>
                </div>
              </div>

              <p className="text-sm text-muted">
                Pilih <strong>1 simbol kartu</strong> yang tertera di punggungmu pada ronde ini sebelum timer 60 detik berakhir.
              </p>

              <div className="subpanel flex flex-col gap-2">
                <span className="section-label" style={{ marginBottom: 0 }}>
                  Informasi Simbol yang Masuk ke Telingamu Ronde Ini
                </span>
                {roundClaims.length === 0 ? (
                  <p className="text-xs text-muted">
                    Tidak ada peserta yang memberitahukan simbolmu di ronde ini.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1 text-sm">
                    {roundClaims.map((c) => (
                      <div key={c.id} className="flex items-center justify-between">
                        <span>
                          <strong>Player {c.fromSlot}</strong> menyebut simbolmu:
                        </span>
                        <span className="tag tag-accent">{SUIT_FULL_LABELS[c.claimedSuit]}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {myParticipant.isEliminated ? (
                <div className="subpanel text-sm text-muted">
                  Kamu sudah gugur dan tidak lagi menginput tebakan di Bilik Soliter.
                </div>
              ) : hasSubmittedBooth ? (
                <div className="alert alert-info">
                  Jawaban simbolmu telah dikunci di terminal dinding. Menunggu hasil akhir ronde...
                </div>
              ) : (
                <div className="suit-grid">
                  {CARD_SUITS.map((suit) => (
                    <button
                      key={suit}
                      type="button"
                      className="suit-btn suit-btn-large"
                      onClick={() => submitBoothGuess(suit)}
                    >
                      <SuitSymbol suit={suit} size={36} />
                      <span className="serif-title" style={{ fontSize: '1.25rem' }}>
                        {SUIT_LABELS[suit]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ROUND RESULT */}
          {session.currentPhase === 'round_result' && (
            <div className="panel flex flex-col gap-5">
              <div>
                <span className="section-label">Papan Monitor Status — Ronde {session.currentRound}</span>
                <h2 className="serif-title" style={{ fontSize: '1.9rem' }}>
                  Hasil Eksekusi Kerah Besi
                </h2>
              </div>

              <div className="flex flex-col gap-2">
                {session.lastBoothResults.map((res) => (
                  <div
                    key={res.slotNumber}
                    className="subpanel flex items-center justify-between flex-wrap gap-2"
                    style={{
                      borderColor: res.survived
                        ? 'rgba(92, 154, 116, 0.35)'
                        : 'rgba(198, 95, 95, 0.45)',
                    }}
                  >
                    <div>
                      <span
                        className="mono"
                        style={{
                          fontWeight: 600,
                          textDecoration: res.survived ? 'none' : 'line-through',
                          color: res.survived ? 'var(--text-primary)' : '#e49b9b',
                        }}
                      >
                        Player {res.slotNumber}
                        {res.slotNumber === mySlot ? ' (Kamu)' : ''}
                      </span>
                      <p className="text-xs text-muted mt-1">
                        {res.survived
                          ? 'Berhasil keluar dari bilik dengan selamat.'
                          : res.reason}
                      </p>
                    </div>
                    <span className={`tag ${res.survived ? 'tag-success' : 'tag-danger'}`}>
                      {res.survived ? 'Bertahan' : 'Gugur'}
                    </span>
                  </div>
                ))}
              </div>

              {isReady ? (
                <p className="text-sm text-muted">Menunggu pemain lain melanjutkan...</p>
              ) : (
                <button type="button" className="btn btn-primary" onClick={markPhaseReady}>
                  Lanjut ke Tahap Berikutnya
                </button>
              )}
            </div>
          )}
        </div>

        {/* RIGHT SIDEBAR: Real-Time Mini-Map, Roster, & Personal POV Log */}
        <div className="flex flex-col gap-4">
          <MiniMap
            scenario={scenario}
            participants={session.participants}
            mySlot={mySlot}
            myLocationId={myParticipant.currentLocation}
            foodStockRemaining={session.foodStockRemaining}
            canQuickMove={
              session.currentPhase === 'social_turn' && !myParticipant.isEliminated
            }
            recentVisibleEvents={visibleEvents}
            onQuickMove={(locId) =>
              dispatchAction({
                actionType: 'move',
                targetLocation: locId,
              })
            }
          />

          <div className="panel-compact">
            <span className="section-label">Papan Monitor Peserta</span>
            <div className="flex flex-col gap-2">
              {session.participants
                .slice()
                .sort((a, b) => a.slotNumber - b.slotNumber)
                .map((p) => {
                  const isMe = p.slotNumber === mySlot;
                  return (
                    <div
                      key={p.slotNumber}
                      className="subpanel flex items-center justify-between"
                      style={{
                        padding: '0.55rem 0.8rem',
                        borderColor: isMe ? 'rgba(197, 160, 89, 0.4)' : undefined,
                      }}
                    >
                      <span
                        className="mono text-sm"
                        style={{
                          fontWeight: 500,
                          textDecoration: p.isEliminated ? 'line-through' : 'none',
                          color: p.isEliminated ? 'var(--text-muted)' : 'var(--text-primary)',
                        }}
                      >
                        Player {p.slotNumber}
                        {isMe ? ' (Kamu)' : ''}
                      </span>
                      <span className={`tag ${p.isEliminated ? 'tag-danger' : 'tag-success'}`}>
                        {p.isEliminated ? 'Gugur' : 'Hidup'}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="panel-compact">
            <span className="section-label">Log Kejadian (Hanya POV Kamu)</span>
            {visibleEvents.length === 0 ? (
              <p className="text-xs text-muted">Belum ada catatan interaksi langsung.</p>
            ) : (
              <div
                className="flex flex-col gap-2"
                style={{ maxHeight: '220px', overflowY: 'auto' }}
              >
                {visibleEvents.map((ev) => (
                  <div key={ev.id} className="subpanel text-xs" style={{ padding: '0.55rem 0.75rem' }}>
                    <div className="mono text-subtle mb-1">Ronde {ev.round}</div>
                    <div>{ev.outcomeText}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
