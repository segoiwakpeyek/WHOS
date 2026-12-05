import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Briefcase,
  CloudRain,
  Clock,
  Droplets,
  Home,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';
import { getScenarioById } from '../data/scenarios';
import { useGame } from '../store/GameContext';
import { ActionIntent, KosJobType, PendingInteraction } from '../types/game';
import { MiniMap } from './MiniMap';
import { PersonalNotesDrawer } from './PersonalNotesDrawer';

const JOB_LABELS: { id: KosJobType; name: string; info: string }[] = [
  { id: 'courier', name: 'Kurir Paket', info: 'Rp 22rb | Lapar -24%' },
  { id: 'fishing', name: 'Pemancing', info: 'Rp 15-28rb | Santai' },
  { id: 'market', name: 'Kerja Pasar', info: 'Rp 17rb + 1 Bahan' },
  { id: 'handyman', name: 'Tukang Kos', info: 'Rp 14rb + 1 Material' },
];

export const KosGameBoard: React.FC = () => {
  const {
    room,
    session,
    localPlayerName,
    myParticipant,
    submitHumanAction,
    markPhaseReady,
    leaveRoom,
  } = useGame();

  const [chatText, setChatText] = useState('');
  const [chatRecipient, setChatRecipient] = useState<number>(0); // 0 = Public kos_chat
  const [selectedJob, setSelectedJob] = useState<KosJobType>('courier');
  const [targetSlot, setTargetSlot] = useState<number>(0);
  const [actionError, setActionError] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!session) return;
    const update = () => {
      if (session.socialDeadlineAt) {
        setSecondsLeft(Math.max(0, Math.ceil((session.socialDeadlineAt - Date.now()) / 1000)));
      } else {
        setSecondsLeft(0);
      }
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [session?.currentPhase, session?.socialDeadlineAt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [session?.chatMessages.length]);

  if (!room || !session) return null;
  if (!myParticipant || !myParticipant.kos || !session.kosState) {
    return (
      <div className="panel" style={{ maxWidth: '520px', margin: '2rem auto' }}>
        <span className="section-label">Sinkronisasi Wisma Melati</span>
        <p className="text-sm text-muted mb-4">
          Menghubungkan identitas <strong>{localPlayerName || 'penghuni'}</strong> ke kamar kos...
        </p>
        <button type="button" className="btn btn-secondary text-xs" onClick={leaveRoom}>
          Kembali ke Lobi
        </button>
      </div>
    );
  }

  const scenario = getScenarioById(room.scenarioId);
  const kosState = session.kosState;
  const myKos = myParticipant.kos;
  const mySlot = myParticipant.slotNumber;
  const day = session.currentRound;
  const totalDays = scenario.durationDays || 5;
  const isReady = session.readySlots.includes(mySlot);

  const isActivePhase =
    session.currentPhase === 'kos_morning' ||
    session.currentPhase === 'kos_afternoon' ||
    session.currentPhase === 'kos_evening';

  const currentLocObj = scenario.locations.find(
    (l) => l.id === myParticipant.currentLocation
  );
  const others = session.participants.filter((p) => p.slotNumber !== mySlot);
  const effectiveTarget =
    targetSlot && others.some((p) => p.slotNumber === targetSlot)
      ? targetSlot
      : others[0]?.slotNumber || 0;

  const discount =
    kosState.dailyEvent.id === 'razia-ibu-kos' && myKos.roomTidy ? 10000 : 0;
  const rentDue = Math.max(5000, kosState.dailyRentAmount - discount);
  const hasPaidToday = myKos.paidRentDays.includes(day);

  const incomingForMe = session.pendingInteractions.filter(
    (pi) => !pi.resolved && pi.toSlot === mySlot
  );

  const visibleEvents = session.events
    .filter((e) => e.visibleTo.includes(mySlot))
    .slice()
    .reverse();

  const visibleChats = session.chatMessages.filter((m) => {
    if (m.senderSlot <= 0) return true;
    if (m.recipientSlot !== undefined) {
      return m.senderSlot === mySlot || m.recipientSlot === mySlot;
    }
    return true;
  });

  const phaseMeta: Record<string, { label: string; badge: string }> = {
    kos_morning: { label: 'Pagi — Rebutan Fasilitas', badge: 'Fase Pagi' },
    kos_afternoon: { label: 'Siang-Sore — Kerja & Usaha', badge: 'Fase Siang' },
    kos_evening: { label: 'Malam — Setor Sewa & Kumpul', badge: 'Fase Malam' },
    kos_day_result: { label: 'Rekap Malam Hari ' + day, badge: 'Audit Malam' },
  };
  const currentPhaseInfo = phaseMeta[session.currentPhase] || {
    label: session.currentPhase,
    badge: 'Aktif',
  };

  const runAction = async (intent: ActionIntent) => {
    setActionError('');
    const res = await submitHumanAction(intent);
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  };

  const handleQuickMove = (locId: string) => {
    const dest = scenario.locations.find((l) => l.id === locId);
    if (!dest) return;
    runAction({
      slotNumber: mySlot,
      actionType: 'move',
      actionLabel: `Pindah ke ${dest.shortLabel}`,
      isCriticalToken: false,
      targetLocation: locId,
    });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    setActionError('');
    const res = await submitHumanAction({
      slotNumber: mySlot,
      actionType: chatRecipient > 0 ? 'private_whisper' : 'kos_chat',
      actionLabel: chatRecipient > 0 ? 'Bisikan Pribadi' : 'Dialog Kos',
      isCriticalToken: false,
      targetSlot: chatRecipient > 0 ? chatRecipient : undefined,
      messageText: clean,
    });
    if (res.ok) {
      setChatText('');
    } else if (res.error) {
      setActionError(res.error);
    }
  };

  const renderInteractionCard = (pi: PendingInteraction) => {
    if (pi.type === 'catering_offer') {
      return (
        <div key={pi.id} className="interaction-card">
          <div className="text-sm mb-2">
            <strong>Player {pi.fromSlot}</strong> menawarkan <strong>Jasa Katering</strong>{' '}
            (Rp {(pi.amount || 12000).toLocaleString('id-ID')}, +45% Kenyang).
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-primary text-xs"
              disabled={myKos.money < (pi.amount || 12000)}
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'respond_catering',
                  actionLabel: 'Beli Katering Tunai',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  cateringChoice: 'buy_cash',
                })
              }
            >
              Beli Tunai Rp {(pi.amount || 12000).toLocaleString('id-ID')}
            </button>
            <button
              type="button"
              className="btn btn-secondary text-xs"
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'respond_catering',
                  actionLabel: 'Utang Katering',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  cateringChoice: 'debt_chore',
                })
              }
            >
              Utang + Bantu Pekerjaan
            </button>
            <button
              type="button"
              className="btn btn-ghost text-xs"
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'respond_catering',
                  actionLabel: 'Tolak Katering',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  cateringChoice: 'reject',
                })
              }
            >
              Tolak
            </button>
          </div>
        </div>
      );
    }

    if (pi.type === 'fridge_theft_confrontation') {
      return (
        <div key={pi.id} className="interaction-card" style={{ borderColor: 'var(--danger)' }}>
          <div className="text-sm mb-2">
            <strong style={{ color: 'var(--danger)' }}>Drama Kulkas!</strong>{' '}
            {pi.message || `Player ${pi.fromSlot} mengambil makananmu dari kulkas!`}
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-primary text-xs"
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'resolve_theft',
                  actionLabel: 'Tuntut Ganti Rugi',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  theftResolution: 'fine_cash',
                })
              }
            >
              Tuntut Ganti Rp 15.000
            </button>
            <button
              type="button"
              className="btn btn-secondary text-xs"
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'resolve_theft',
                  actionLabel: 'Suruh Cuci Piring',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  theftResolution: 'wash_dishes',
                })
              }
            >
              Hukum Cuci Piring
            </button>
            <button
              type="button"
              className="btn btn-ghost text-xs"
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'resolve_theft',
                  actionLabel: 'Maafkan',
                  isCriticalToken: false,
                  interactionId: pi.id,
                  theftResolution: 'forgive',
                })
              }
            >
              Maafkan Saja
            </button>
          </div>
        </div>
      );
    }

    return (
      <div key={pi.id} className="interaction-card flex items-center justify-between gap-2">
        <div className="text-sm">
          {pi.type === 'bathroom_knock' ? (
            <>
              <strong>Player {pi.fromSlot}</strong> menggedor pintu Kamar Mandi!
            </>
          ) : (
            <>
              <strong>Bisikan Player {pi.fromSlot}:</strong> &ldquo;{pi.message}&rdquo;
            </>
          )}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-xs"
          onClick={() =>
            runAction({
              slotNumber: mySlot,
              actionType: 'dismiss_interaction',
              actionLabel: 'Tutup',
              isCriticalToken: false,
              interactionId: pi.id,
            })
          }
        >
          Mengerti
        </button>
      </div>
    );
  };

  const renderContextLocationActions = () => {
    const loc = myParticipant.currentLocation;
    const groceryPrice = kosState.dailyEvent.id === 'promo-warung' ? 4000 : 8000;

    return (
      <div className="flex flex-col gap-3">
        {/* Quick Context Location Actions (0 Token) */}
        <div className="subpanel">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
            <span className="section-label" style={{ marginBottom: 0 }}>
              Option Biasa — {currentLocObj?.name} (0 Token)
            </span>
            <span className="text-xs text-muted">Klik lokasi di Peta untuk berpindah</span>
          </div>

          <div className="flex gap-2 flex-wrap">
            {loc === 'kamar' && (
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() =>
                  runAction({
                    slotNumber: mySlot,
                    actionType: 'tidy_room',
                    actionLabel: 'Rapikan Kamar',
                    isCriticalToken: false,
                  })
                }
              >
                <Home size={14} strokeWidth={1.6} />
                {myKos.roomTidy ? 'Kamar Sudah Rapi' : 'Rapikan Kamar (-8% Energi)'}
              </button>
            )}

            {loc === 'kamar-mandi' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'take_bath',
                      actionLabel: 'Mandi Pagi',
                      isCriticalToken: false,
                    })
                  }
                >
                  <Droplets size={14} strokeWidth={1.6} />
                  Mandi Segar ({kosState.bathroomOccupants.length}/{kosState.bathroomCapacity})
                </button>
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'knock_bathroom',
                      actionLabel: 'Gedor Pintu',
                      isCriticalToken: false,
                    })
                  }
                >
                  Gedor Pintu Kamar Mandi
                </button>
              </>
            )}

            {loc === 'dapur' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'cook_meal',
                      actionLabel: 'Masak Makanan',
                      isCriticalToken: false,
                    })
                  }
                >
                  <Utensils size={14} strokeWidth={1.6} />
                  Masak 1 Porsi ({myKos.rawFood} Bahan)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  disabled={myKos.cookedMeals <= 0}
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'store_in_fridge',
                      actionLabel: 'Simpan ke Kulkas',
                      isCriticalToken: false,
                    })
                  }
                >
                  Simpan Bekal ke Kulkas Bersama
                </button>
              </>
            )}

            {loc === 'teras' && (
              <>
                <button
                  type="button"
                  className={`btn text-xs ${hasPaidToday ? 'btn-ghost' : 'btn-primary'}`}
                  disabled={hasPaidToday}
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'pay_rent',
                      actionLabel: 'Bayar Sewa Harian',
                      isCriticalToken: false,
                    })
                  }
                >
                  <Wallet size={14} strokeWidth={1.6} />
                  {hasPaidToday
                    ? `Sewa Hari ${day} Lunas`
                    : `Bayar Sewa Hari ${day} (Rp ${rentDue.toLocaleString('id-ID')})`}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'donate_renovation',
                      actionLabel: 'Patungan Renovasi',
                      isCriticalToken: false,
                    })
                  }
                >
                  <Wrench size={14} strokeWidth={1.6} />
                  Patungan Kas Kos (Rp 10.000)
                </button>
                {kosState.laundryOutside && (
                  <button
                    type="button"
                    className={`btn text-xs ${kosState.isRaining ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() =>
                      runAction({
                        slotNumber: mySlot,
                        actionType: 'lift_laundry',
                        actionLabel: 'Angkat Jemuran',
                        isCriticalToken: false,
                      })
                    }
                  >
                    <CloudRain size={14} strokeWidth={1.6} />
                    {kosState.isRaining ? 'DARURAT: Angkat Jemuran!' : 'Angkat Jemuran'}
                  </button>
                )}
                {kosState.dailyEvent.id === 'listrik-jepret' &&
                  !kosState.dailyEvent.electricityFixed && (
                    <button
                      type="button"
                      className="btn btn-secondary text-xs"
                      onClick={() =>
                        runAction({
                          slotNumber: mySlot,
                          actionType: 'install_token',
                          actionLabel: 'Pasang Token Listrik',
                          isCriticalToken: false,
                        })
                      }
                    >
                      <Zap size={14} strokeWidth={1.6} />
                      Pasang Token Listrik
                    </button>
                  )}
              </>
            )}

            {loc === 'warung' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'buy_groceries',
                      actionLabel: 'Beli Bahan Masakan',
                      isCriticalToken: false,
                    })
                  }
                >
                  Beli Bahan Masakan (Rp {groceryPrice.toLocaleString('id-ID')})
                </button>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'buy_electric_token',
                      actionLabel: 'Beli Token Listrik',
                      isCriticalToken: false,
                    })
                  }
                >
                  <Zap size={14} strokeWidth={1.6} />
                  Beli Token Listrik (Rp 12.000)
                </button>
                {kosState.dailyEvent.id === 'air-mati' &&
                  kosState.dailyEvent.waterFetchedCount < 2 && (
                    <button
                      type="button"
                      className="btn btn-primary text-xs"
                      onClick={() =>
                        runAction({
                          slotNumber: mySlot,
                          actionType: 'fetch_water',
                          actionLabel: 'Timba Air Sumur',
                          isCriticalToken: false,
                        })
                      }
                    >
                      <Droplets size={14} strokeWidth={1.6} />
                      Timba Air Sumur ({kosState.dailyEvent.waterFetchedCount}/2)
                    </button>
                  )}
              </>
            )}

            {loc === 'zona-kerja' && (
              <div className="flex flex-col gap-2 w-full">
                <div className="flex gap-1.5 flex-wrap">
                  {JOB_LABELS.map((job) => (
                    <button
                      key={job.id}
                      type="button"
                      className={`btn text-xs ${
                        selectedJob === job.id ? 'btn-primary' : 'btn-ghost'
                      }`}
                      onClick={() => setSelectedJob(job.id)}
                    >
                      {job.name} ({job.info})
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() =>
                      runAction({
                        slotNumber: mySlot,
                        actionType: 'work_parttime',
                        actionLabel: 'Kerja Part-Time',
                        isCriticalToken: false,
                        jobType: selectedJob,
                      })
                    }
                  >
                    <Briefcase size={14} strokeWidth={1.6} />
                    Mulai Kerja ({JOB_LABELS.find((j) => j.id === selectedJob)?.name})
                  </button>
                  {kosState.dailyEvent.id === 'air-mati' &&
                    kosState.dailyEvent.waterFetchedCount < 2 && (
                      <button
                        type="button"
                        className="btn btn-primary text-xs"
                        onClick={() =>
                          runAction({
                            slotNumber: mySlot,
                            actionType: 'fetch_water',
                            actionLabel: 'Timba Air Sumur',
                            isCriticalToken: false,
                          })
                        }
                      >
                        <Droplets size={14} strokeWidth={1.6} />
                        Timba Air Sumur ({kosState.dailyEvent.waterFetchedCount}/2)
                      </button>
                    )}
                </div>
              </div>
            )}

            {loc === 'pos-ronda' && (
              <span className="text-xs text-muted">
                Kamu sedang berada di Pos Ronda. Klik lokasi di Peta untuk kembali ke dalam kos atau bekerja.
              </span>
            )}

            {myKos.cookedMeals > 0 && (
              <button
                type="button"
                className="btn btn-ghost text-xs"
                onClick={() =>
                  runAction({
                    slotNumber: mySlot,
                    actionType: 'eat_own_meal',
                    actionLabel: 'Makan Bekal',
                    isCriticalToken: false,
                  })
                }
              >
                <Utensils size={14} strokeWidth={1.6} />
                Makan Bekal (+45% Kenyang, +15% Energi) [{myKos.cookedMeals}]
              </button>
            )}
          </div>

          {loc === 'dapur' && (
            <div className="mt-3 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <div className="text-xs text-muted mb-1">
                Isi Kulkas Bersama ({kosState.fridgeItems.length} item):
              </div>
              {kosState.fridgeItems.length === 0 ? (
                <span className="text-xs text-subtle">Kulkas sedang kosong.</span>
              ) : (
                <div className="flex gap-1.5 flex-wrap">
                  {kosState.fridgeItems.map((item) => (
                    <span key={item.id} className="tag text-xs">
                      {item.name} (Milik P{item.ownerSlot})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Interaksi Teman & Option Khusus (Steal / Catering / Lembur) */}
        <div className="subpanel">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
            <span className="section-label" style={{ marginBottom: 0 }}>
              Option Khusus & Solidaritas (Token Khusus Tersisa: {myParticipant.tokensRemaining}/
              {scenario.tokensPerRound})
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Target:</span>
              <select
                className="select text-xs"
                style={{ padding: '0.35rem 0.6rem', width: '130px' }}
                value={effectiveTarget}
                onChange={(e) => setTargetSlot(Number(e.target.value))}
              >
                {others.map((o) => (
                  <option key={o.slotNumber} value={o.slotNumber}>
                    Player {o.slotNumber}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-ghost text-xs"
              disabled={myKos.money < 10000 || !effectiveTarget}
              onClick={() =>
                runAction({
                  slotNumber: mySlot,
                  actionType: 'send_loan',
                  actionLabel: 'Pinjamkan Uang',
                  isCriticalToken: false,
                  targetSlot: effectiveTarget,
                })
              }
            >
              <Wallet size={13} strokeWidth={1.6} />
              Pinjamkan Rp 10.000 ke P{effectiveTarget} (0 Token)
            </button>

            {loc === 'dapur' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  disabled={myParticipant.tokensRemaining <= 0}
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'steal_fridge',
                      actionLabel: 'Steal Makanan Kulkas',
                      isCriticalToken: true,
                    })
                  }
                >
                  <ShieldAlert size={13} strokeWidth={1.6} />
                  Steal Makanan Kulkas [1 Token]
                </button>
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  disabled={
                    myParticipant.tokensRemaining <= 0 ||
                    myKos.cookedMeals <= 0 ||
                    !effectiveTarget
                  }
                  onClick={() =>
                    runAction({
                      slotNumber: mySlot,
                      actionType: 'offer_catering',
                      actionLabel: 'Buka Jasa Catering',
                      isCriticalToken: true,
                      targetSlot: effectiveTarget,
                    })
                  }
                >
                  <Sparkles size={13} strokeWidth={1.6} />
                  Tawarkan Catering ke P{effectiveTarget} (Rp 12rb) [1 Token]
                </button>
              </>
            )}

            {loc === 'kamar' && (
              <button
                type="button"
                className="btn btn-secondary text-xs"
                disabled={myParticipant.tokensRemaining <= 0}
                onClick={() =>
                  runAction({
                    slotNumber: mySlot,
                    actionType: 'steal_room_cash',
                    actionLabel: 'Steal Receh Kamar',
                    isCriticalToken: true,
                  })
                }
              >
                <ShieldAlert size={13} strokeWidth={1.6} />
                Steal Receh Kamar Kosong [1 Token]
              </button>
            )}

            {loc === 'zona-kerja' && (
              <button
                type="button"
                className="btn btn-secondary text-xs"
                disabled={myParticipant.tokensRemaining <= 0}
                onClick={() =>
                  runAction({
                    slotNumber: mySlot,
                    actionType: 'work_overtime',
                    actionLabel: 'Lembur Ekspres',
                    isCriticalToken: true,
                  })
                }
              >
                <Briefcase size={13} strokeWidth={1.6} />
                Kerja Lembur Ekspres (Gaji 2x!) [1 Token]
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renFundPct = Math.min(
    100,
    Math.round((kosState.renovationFund / Math.max(1, kosState.renovationTarget)) * 100)
  );
  const renMatPct = Math.min(
    100,
    Math.round(
      (kosState.renovationMaterials / Math.max(1, kosState.renovationMaterialsTarget)) * 100
    )
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Top Status Strip */}
      <div className="panel" style={{ padding: '1.1rem 1.35rem' }}>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="mono tag tag-accent">
                Hari {day} / {totalDays}
              </span>
              <span className="mono tag">
                {currentPhaseInfo.badge}
                {isActivePhase ? ` (${secondsLeft}d)` : ''}
              </span>
              <span className="mono tag">
                Token Option Khusus: {myParticipant.tokensRemaining}/{scenario.tokensPerRound}
              </span>
            </div>
            <h2 className="serif-title" style={{ fontSize: '1.55rem' }}>
              {scenario.name}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="subpanel" style={{ padding: '0.45rem 0.85rem' }}>
              <div className="text-xs text-muted">Identitas / Lokasi</div>
              <div className="mono" style={{ fontWeight: 600 }}>
                P{mySlot} | {currentLocObj?.shortLabel || myParticipant.currentLocation}
              </div>
            </div>

            <div className="subpanel" style={{ padding: '0.45rem 0.85rem' }}>
              <div className="text-xs text-muted flex items-center gap-1">
                <Wallet size={12} strokeWidth={1.6} /> Saldo
              </div>
              <div
                className="mono"
                style={{
                  fontWeight: 600,
                  color: myKos.money < rentDue ? 'var(--danger)' : 'var(--accent)',
                }}
              >
                Rp {myKos.money.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="subpanel" style={{ padding: '0.45rem 0.85rem', minWidth: '125px' }}>
              <div className="flex items-center justify-between text-xs text-muted mb-1">
                <span className="flex items-center gap-1">
                  <Utensils size={12} strokeWidth={1.6} /> Kenyang
                </span>
                <span className="mono">{myParticipant.hunger}%</span>
              </div>
              <div className="stat-track">
                <div className="stat-fill-hunger" style={{ width: `${myParticipant.hunger}%` }} />
              </div>
            </div>

            <div className="subpanel" style={{ padding: '0.45rem 0.85rem', minWidth: '125px' }}>
              <div className="flex items-center justify-between text-xs text-muted mb-1">
                <span className="flex items-center gap-1">
                  <BatteryCharging size={12} strokeWidth={1.6} /> Energi
                </span>
                <span className="mono">{myKos.energy}%</span>
              </div>
              <div className="stat-track">
                <div className="stat-fill-energy" style={{ width: `${myKos.energy}%` }} />
              </div>
            </div>

            <button type="button" className="btn btn-ghost text-xs" onClick={leaveRoom}>
              Keluar
            </button>
          </div>
        </div>

        {/* Personal Status Badges & Inventory */}
        <div className="flex items-center justify-between flex-wrap gap-2 mt-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`tag ${hasPaidToday ? 'tag-success' : 'tag-danger'}`}>
              {hasPaidToday
                ? `Sewa Hari ${day} Lunas`
                : `Sewa Hari ${day}: Rp ${rentDue.toLocaleString('id-ID')}`}
            </span>
            {myKos.isFresh && <span className="tag tag-accent">Segar (+25% Gaji)</span>}
            {myKos.smellsBad && <span className="tag tag-danger">Bau Apek (-25% Gaji)</span>}
            {myKos.roomTidy && <span className="tag tag-success">Kamar Rapi</span>}
            {myKos.owesChoresToSlot && (
              <span className="tag tag-danger">Hutang Bantu P{myKos.owesChoresToSlot}</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs text-muted">
            <span className="tag">Bahan Masak: {myKos.rawFood}</span>
            <span className="tag">Bekal Matang: {myKos.cookedMeals}</span>
            {myKos.hasElectricToken && <span className="tag tag-accent">Token Listrik: 1</span>}
          </div>
        </div>
      </div>

      {/* Narator & Ibu Kos Chronicle + Renovation Progress */}
      <div className="panel-compact">
        <div className="two-col">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="section-label" style={{ marginBottom: 0 }}>
                Pengumuman Ibu Kos & Kondisi Kosan
              </span>
              <span className="tag tag-accent">{kosState.dailyEvent.title}</span>
            </div>
            <p className="text-xs text-muted">{kosState.dailyEvent.description}</p>

            {kosState.isRaining && kosState.laundryOutside && (
              <div
                className="subpanel text-xs flex items-center gap-2"
                style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
              >
                <CloudRain size={15} strokeWidth={1.8} />
                <span>
                  Hujan deras turun! Segera ke Teras untuk mengangkat jemuran sebelum bau apek!
                </span>
              </div>
            )}

            {kosState.dailyEvent.id === 'air-mati' && kosState.dailyEvent.waterFetchedCount < 2 && (
              <div className="text-xs" style={{ color: 'var(--accent)' }}>
                Keran mampet! Timba air dari Warung / Zona Kerja ({kosState.dailyEvent.waterFetchedCount}/2 ember).
              </div>
            )}

            {kosState.dailyEvent.id === 'listrik-jepret' &&
              !kosState.dailyEvent.electricityFixed && (
                <div className="text-xs" style={{ color: 'var(--accent)' }}>
                  Lampu padam! Beli Token Listrik di Warung lalu pasang di Teras.
                </div>
              )}

            <div className="flex flex-col gap-2 mt-1">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Kas Renovasi Kos</span>
                  <span className="mono">
                    Rp {kosState.renovationFund.toLocaleString('id-ID')} / Rp{' '}
                    {kosState.renovationTarget.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="kos-progress-track">
                  <div className="kos-progress-fill" style={{ width: `${renFundPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Material Tukang</span>
                  <span className="mono">
                    {kosState.renovationMaterials} / {kosState.renovationMaterialsTarget}
                  </span>
                </div>
                <div className="kos-progress-track">
                  <div className="kos-progress-fill" style={{ width: `${renMatPct}%` }} />
                </div>
              </div>
              <div className="text-xs text-subtle">
                Fasilitas: {kosState.bathroomCapacity} Kamar Mandi | {kosState.stoveCount} Kompor{' '}
                {kosState.renovationUpgraded ? '(Sudah Ter-Upgrade!)' : '(Target Renovasi)'}
              </div>
            </div>
          </div>

          <div className="flex flex-col">
            <span className="section-label">Narator & Catatan Harian Ibu Kos</span>
            <div className="kos-narrator-feed">
              {kosState.narratorFeed
                .slice(-5)
                .reverse()
                .map((n) => (
                  <div key={n.id} className="kos-narrator-item">
                    <span className="tag" style={{ fontSize: '0.68rem', padding: '0.1rem 0.4rem' }}>
                      Hari {n.day} — {n.speaker}
                    </span>
                    <span className="text-xs">{n.text}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Column Play Area */}
      <div className="game-grid">
        <div className="flex flex-col gap-3">
          {session.currentPhase === 'kos_day_result' ? (
            <div className="panel">
              <span className="section-label">Jam Malam & Rekap Ibu Kos</span>
              <h2 className="serif-title mb-2" style={{ fontSize: '1.65rem' }}>
                Laporan Akhir Hari ke-{day}
              </h2>
              <div className="flex flex-col gap-2 mb-4">
                {kosState.lastDaySummary.map((line, idx) => (
                  <div key={idx} className="subpanel text-sm">
                    {line}
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isReady}
                onClick={markPhaseReady}
              >
                {isReady
                  ? 'Sudah Siap — Menunggu Penghuni Lain'
                  : day >= totalDays
                  ? 'Selesai Bulan — Menuju Deduksi Akhir'
                  : `Bangun Pagi Hari ${day + 1}`}
              </button>
            </div>
          ) : (
            <>
              {/* Incoming Interactions */}
              {incomingForMe.length > 0 && (
                <div className="panel-compact">
                  <div className="flex items-center gap-2 mb-2">
                    <Bell size={14} color="#CBA258" />
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      Interaksi Masuk ({incomingForMe.length})
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {incomingForMe.map(renderInteractionCard)}
                  </div>
                </div>
              )}

              {/* Free Unlimited Kos Dialogue Board */}
              <div className="panel-compact">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare size={14} color="#CBA258" />
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      Obrolan Penghuni Kos — Bebas Tanpa Batas (0 Token)
                    </span>
                  </div>
                  <span className="text-xs text-muted">{currentPhaseInfo.label}</span>
                </div>

                <div className="kos-chat-feed mb-2">
                  {visibleChats.map((msg) => {
                    const isSystem = msg.senderSlot <= 0;
                    const locLabel = msg.locationId
                      ? scenario.locations.find((l) => l.id === msg.locationId)?.shortLabel
                      : null;
                    return (
                      <div
                        key={msg.id}
                        className={`kos-chat-line ${isSystem ? 'system' : ''} ${
                          msg.senderSlot === mySlot ? 'mine' : ''
                        }`}
                      >
                        <span className="kos-chat-sender">
                          {msg.senderLabel}
                          {locLabel ? ` [${locLabel}]` : ''}
                          {msg.recipientSlot ? ` -> P${msg.recipientSlot} (Bisik)` : ''}:
                        </span>{' '}
                        <span>{msg.content}</span>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                <form onSubmit={handleSendChat} className="flex gap-2 flex-wrap">
                  <select
                    className="select text-xs"
                    style={{ width: '175px' }}
                    value={chatRecipient}
                    onChange={(e) => setChatRecipient(Number(e.target.value))}
                  >
                    <option value={0}>Dialog Terbuka (0 Token)</option>
                    {others.map((o) => (
                      <option key={o.slotNumber} value={o.slotNumber}>
                        Bisik P{o.slotNumber} (0 Token)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="input text-sm"
                    style={{ flex: 1, minWidth: '180px' }}
                    placeholder="Ketik obrolan bebas dengan penghuni kos & bot..."
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary text-xs">
                    Kirim Dialog
                  </button>
                </form>
              </div>

              {/* Action Console */}
              <div className="panel-compact">
                {actionError && (
                  <div
                    className="subpanel text-xs mb-2"
                    style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
                  >
                    {actionError}
                  </div>
                )}

                <div className="flex gap-1.5 flex-wrap mb-3">
                  {scenario.locations.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      className={`btn text-xs ${
                        myParticipant.currentLocation === loc.id ? 'btn-primary' : 'btn-ghost'
                      }`}
                      onClick={() => handleQuickMove(loc.id)}
                    >
                      {loc.shortLabel}
                    </button>
                  ))}
                </div>

                {renderContextLocationActions()}

                <div className="flex justify-end mt-3 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    disabled={isReady}
                    onClick={markPhaseReady}
                  >
                    {isReady ? 'Menunggu Penghuni Lain...' : 'Siap Akhiri Fase Ini'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Side Rail */}
        <div className="flex flex-col gap-3">
          <MiniMap
            scenario={scenario}
            participants={session.participants}
            mySlot={mySlot}
            myLocationId={myParticipant.currentLocation}
            foodStockRemaining={0}
            kosState={kosState}
            canQuickMove={isActivePhase}
            recentVisibleEvents={visibleEvents}
            onQuickMove={handleQuickMove}
          />

          <div className="panel-compact">
            <span className="section-label">Daftar Penghuni Kosan ({session.participants.length})</span>
            <div className="flex flex-col gap-1.5">
              {session.participants.map((p) => {
                const isMe = p.slotNumber === mySlot;
                const loc = scenario.locations.find((l) => l.id === p.currentLocation);
                const paid = p.kos?.paidRentDays.includes(day);
                return (
                  <div
                    key={p.slotNumber}
                    className="subpanel flex items-center justify-between gap-2 text-xs"
                    style={{ padding: '0.5rem 0.65rem' }}
                  >
                    <div>
                      <strong>
                        Player {p.slotNumber}
                        {isMe ? ' (Kamu)' : ''}
                      </strong>
                      <div className="text-muted">
                        Di {loc?.shortLabel || p.currentLocation}
                        {p.kos?.isFresh ? ' | Segar' : ''}
                        {p.kos?.smellsBad ? ' | Bau Apek' : ''}
                      </div>
                    </div>
                    <span className={`tag ${paid ? 'tag-success' : 'tag'}`}>
                      {paid ? `Lunas H${day}` : 'Belum Sewa'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel-compact">
            <span className="section-label">Log Kejadian (POV Kamu)</span>
            {visibleEvents.length === 0 ? (
              <p className="text-xs text-muted">Belum ada catatan aktivitas.</p>
            ) : (
              <div className="flex flex-col gap-1.5" style={{ maxHeight: '210px', overflowY: 'auto' }}>
                {visibleEvents.map((ev) => (
                  <div key={ev.id} className="subpanel text-xs" style={{ padding: '0.45rem 0.65rem' }}>
                    <div className="mono text-subtle">Hari {ev.round}</div>
                    <div>{ev.outcomeText}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <PersonalNotesDrawer
        storageKey={`witp_notes_${room.code}_${localPlayerName || 'player'}`}
        currentRound={day}
      />
    </div>
  );
};
