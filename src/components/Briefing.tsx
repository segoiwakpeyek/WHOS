import React, { useState } from 'react';
import { Copy, Check, Play, LogOut, SlidersHorizontal, Clock } from 'lucide-react';
import { getScenarioById } from '../data/scenarios';
import { useGame } from '../store/GameContext';

const EVIL_CHANCE_PRESETS = [
  { label: '0%', title: 'Semua Baik', value: 0 },
  { label: '35%', title: 'Seimbang', value: 35 },
  { label: '50%', title: '50 / 50', value: 50 },
  { label: '75%', title: 'Tegang', value: 75 },
  { label: '100%', title: 'Semua Jahat', value: 100 },
];

export const Briefing: React.FC = () => {
  const {
    room,
    localPlayerName,
    isHost,
    isOfflineSolo,
    aiBusyMsg,
    toggleBriefingReady,
    updateBotEvilChance,
    updateRoundDuration,
    startGameFromBriefing,
    leaveRoom,
  } = useGame();

  const [copied, setCopied] = useState(false);

  if (!room) return null;
  const scenario = getScenarioById(room.scenarioId);
  const totalSlots = room.participantCount || 6;
  const roundDuration = room.roundDurationSeconds || scenario.socialDurationSeconds;
  const roomScores = room.roomScores || {};
  const hasPreviousScores = Object.values(roomScores).some((val) => val !== 0);
  const myEntry = room.joinedPlayers.find(
    (p) => p.name.toLowerCase() === localPlayerName.toLowerCase()
  );
  const allReady = room.joinedPlayers.every((p) => p.ready);
  const botFillCount = Math.max(0, totalSlots - room.joinedPlayers.length);
  const evilChance = Math.max(0, Math.min(100, room.botEvilChance ?? 35));
  const goodChance = 100 - evilChance;
  const zeroEvilProb = Math.round(Math.pow(goodChance / 100, botFillCount) * 1000) / 10;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(room.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="panel flex items-center justify-between flex-wrap gap-4">
        <div>
          <span className="section-label">Briefing Sebelum Permainan</span>
          <h1 className="serif-title" style={{ fontSize: '2.25rem' }}>
            {scenario.name}
          </h1>
          <p className="text-sm text-muted mt-1">
            Lokasi: {scenario.venue} | Kesulitan: {scenario.difficultyLabel} | Peserta: {totalSlots} Orang
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {!isOfflineSolo && (
            <div className="subpanel flex items-center gap-3" style={{ padding: '0.55rem 0.9rem' }}>
              <div>
                <div className="text-xs text-muted">Kode Room</div>
                <div className="mono" style={{ fontSize: '1.1rem', letterSpacing: '0.12em', color: 'var(--accent)' }}>
                  {room.code}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleCopyCode}
                title="Salin kode room"
              >
                {copied ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}
              </button>
            </div>
          )}

          <button type="button" className="btn btn-secondary" onClick={leaveRoom}>
            <LogOut size={15} strokeWidth={1.5} />
            Keluar
          </button>
        </div>
      </div>

      <div className="game-grid">
        {/* Left: Story, Rules, How to Play */}
        <div className="flex flex-col gap-5">
          <div className="panel">
            <span className="section-label">Latar Cerita</span>
            <div className="narrative-box mb-6">{scenario.openingDescription}</div>

            <span className="section-label">
              {scenario.modeType === 'slice_of_life_kos'
                ? 'Area Dalam Kos & Lingkungan Sekitar'
                : 'Area di Fasilitas Blok C'}
            </span>
            <div className="flex flex-wrap gap-2 mb-6">
              {scenario.locations.map((loc) => (
                <span key={loc.id} className="tag">
                  {loc.name}
                </span>
              ))}
            </div>

            <span className="section-label">
              {scenario.secretRole.exists ? 'Peran Rahasia & Kondisi Menang' : 'Tujuan Bersama & Kondisi Menang'}
            </span>
            <div className="subpanel mb-4 flex flex-col gap-2 text-sm">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span style={{ fontWeight: 600 }}>
                  {scenario.secretRole.exists
                    ? `Peran Rahasia: ${scenario.secretRole.name}`
                    : `Mode Kooperatif & Drama: ${scenario.name}`}
                </span>
                <span className="tag tag-accent">{scenario.secretRole.reward}</span>
              </div>
              {scenario.secretRole.exists && (
                <p className="text-muted">
                  <strong>Goal Pemegang {scenario.secretRole.name}:</strong> {scenario.secretRole.holderGoal}
                </p>
              )}
              <p className="text-muted">
                <strong>{scenario.secretRole.exists ? 'Goal Peserta Lain:' : 'Tujuan Penghuni:'}</strong>{' '}
                {scenario.secretRole.othersGoal}
              </p>
              {!scenario.secretRole.exists && (
                <p className="text-muted">
                  <strong>Syarat Happy Ending:</strong> {scenario.secretRole.othersWinCondition}
                </p>
              )}
            </div>

            <span className="section-label">Petunjuk Cara Bermain & Aturan Kunci</span>
            <ul style={{ paddingLeft: '1.2rem', margin: 0 }} className="flex flex-col gap-2 text-sm text-muted">
              {scenario.additionalRules.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
              <li>
                {scenario.modeType === 'slice_of_life_kos'
                  ? 'Gunakan kolom Obrolan Penghuni (0 Token) untuk negosiasi sewa, antre mandi, dan jemuran, serta simpan memo kecurigaanmu di tab Catatan di sisi kanan layar.'
                  : 'Saat memeriksa punggung pemain lain, animasi kartu hanya tampil sekilas di layar. Gunakan tab Catatan di sisi kanan layar untuk menyimpan memo pribadimu.'}
              </li>
            </ul>
          </div>

          <div className="panel">
            <span className="section-label">Aturan Universal & Sistem Poin</span>
            <p className="text-sm text-muted mb-4">
              Begitu permainan dimulai, seluruh peserta diacak menjadi <strong>Player 1 hingga Player {totalSlots}</strong>. Tujuan utama universal tetap mencari tahu siapa pemain manusia asli sambil menyamarkan identitas Anda sendiri.
            </p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pencapaian</th>
                  <th>Poin</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Menang atau selamat sesuai aturan skenario</td>
                  <td className="mono" style={{ color: 'var(--success)' }}>+3</td>
                </tr>
                <tr>
                  <td>Berhasil menebak identitas player manusia lain di akhir sesi</td>
                  <td className="mono" style={{ color: 'var(--success)' }}>+5</td>
                </tr>
                <tr>
                  <td>Identitas manusia Anda sendiri berhasil ditebak pemain lain</td>
                  <td className="mono" style={{ color: 'var(--danger)' }}>-2</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Waiting Room & Bot Probability Control */}
        <div className="panel flex flex-col gap-4">
          <span className="section-label">Komposisi Peserta (Total {totalSlots})</span>

          <div className="flex flex-col gap-2">
            {room.joinedPlayers.map((player) => {
              const carriedPoints = roomScores[player.name] ?? 0;
              return (
                <div
                  key={player.name}
                  className="subpanel flex items-center justify-between gap-2"
                  style={{ padding: '0.75rem 1rem' }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span style={{ fontWeight: 500 }}>{player.name}</span>
                    {player.isHost && (
                      <span className="tag tag-accent">Host</span>
                    )}
                    {hasPreviousScores && (
                      <span
                        className={`tag ${
                          carriedPoints > 0
                            ? 'tag-success'
                            : carriedPoints < 0
                            ? 'tag-danger'
                            : ''
                        }`}
                      >
                        Poin Room: {carriedPoints > 0 ? `+${carriedPoints}` : carriedPoints}
                      </span>
                    )}
                  </div>
                  <span className={`tag ${player.ready ? 'tag-success' : ''}`}>
                    {player.ready ? 'Siap' : 'Menunggu'}
                  </span>
                </div>
              );
            })}

            {Array.from({ length: botFillCount }).map((_, idx) => (
              <div
                key={`bot-slot-${idx}`}
                className="subpanel flex items-center justify-between"
                style={{ padding: '0.75rem 1rem', opacity: 0.65 }}
              >
                <span className="text-sm text-muted">Slot Pengisi Otomatis (Bot AI)</span>
                <span className="tag">Otomatis</span>
              </div>
            ))}
          </div>

          {/* Bot Alignment Probability Control */}
          <div className="subpanel flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span
                className="section-label flex items-center gap-2"
                style={{ marginBottom: 0 }}
              >
                <SlidersHorizontal size={13} strokeWidth={1.5} />
                Peluang Sifat Bot AI
              </span>
              {!isHost && <span className="text-xs text-subtle">Diatur Host</span>}
            </div>

            <div className="flex items-center justify-between text-xs">
              <div>
                <span className="text-muted">Bot Baik / Netral: </span>
                <span className="mono" style={{ color: '#8fd0a8', fontWeight: 600 }}>
                  {goodChance}%
                </span>
              </div>
              <div>
                <span className="text-muted">Bot Jahat: </span>
                <span className="mono" style={{ color: '#e49b9b', fontWeight: 600 }}>
                  {evilChance}%
                </span>
              </div>
            </div>

            <div className="ratio-bar" aria-hidden="true">
              <div className="ratio-bar-good" style={{ width: `${goodChance}%` }} />
              <div className="ratio-bar-evil" style={{ width: `${evilChance}%` }} />
            </div>

            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={evilChance}
              disabled={!isHost}
              onChange={(e) => updateBotEvilChance(Number(e.target.value))}
              className="range-slider"
              aria-label="Persentase kemungkinan bot bersifat jahat"
            />

            {isHost && (
              <div className="flex flex-wrap gap-2">
                {EVIL_CHANCE_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`preset-chip ${evilChance === preset.value ? 'active' : ''}`}
                    onClick={() => updateBotEvilChance(preset.value)}
                    title={preset.title}
                  >
                    <span className="mono">{preset.label}</span>
                    <span>{preset.title}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="text-xs text-subtle" style={{ lineHeight: 1.55 }}>
              <div>
                <strong>Baik / Netral:</strong> Altruistik, Pragmatis, Analitis Netral, Paranoid.
              </div>
              <div>
                <strong>Jahat / Antagonis:</strong> Manipulatif, Opportunis.
              </div>
              {botFillCount > 0 && (
                <div className="mt-1 text-muted">
                  Estimasi untuk {botFillCount} bot: peluang tanpa bot jahat sama sekali adalah{' '}
                  <span className="mono">{zeroEvilProb}%</span>.
                </div>
              )}
            </div>
          </div>

          {/* Round Duration Setting inside Room */}
          <div className="subpanel flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span
                className="section-label flex items-center gap-2"
                style={{ marginBottom: 0 }}
              >
                <Clock size={13} strokeWidth={1.5} />
                Waktu Sosial per Ronde
              </span>
              <span className="mono text-xs" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                {roundDuration} detik
              </span>
            </div>

            <input
              type="range"
              min={30}
              max={300}
              step={15}
              value={roundDuration}
              disabled={!isHost}
              onChange={(e) => updateRoundDuration(Number(e.target.value))}
              className="range-slider"
              aria-label="Atur durasi waktu sosial per ronde"
            />

            {isHost ? (
              <div className="flex flex-wrap gap-2">
                {[60, 90, 120, 180].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`preset-chip ${roundDuration === sec ? 'active' : ''}`}
                    onClick={() => updateRoundDuration(sec)}
                  >
                    <span className="mono">{sec}s</span>
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs text-subtle">
                Durasi diatur oleh Host ({roundDuration} detik sebelum Bilik Soliter).
              </span>
            )}
          </div>

          {room.invitedNames.length > 0 && !isOfflineSolo && (
            <p className="text-xs text-muted">
              Undangan tercatat: {room.invitedNames.join(', ')}. Bagikan kode{' '}
              <span className="mono">{room.code}</span> agar mereka bergabung sebelum host memulai.
            </p>
          )}

          {isOfflineSolo && (
            <div className="alert alert-info text-xs">
              Berjalan dalam mode solo lokal. Anda bermain melawan {botFillCount} bot AI.
            </div>
          )}

          {aiBusyMsg && <div className="alert alert-info text-sm">{aiBusyMsg}</div>}

          <div className="flex flex-col gap-2 mt-2">
            {!isHost && myEntry && (
              <button
                type="button"
                className={`btn ${myEntry.ready ? 'btn-secondary' : 'btn-primary'} w-full`}
                onClick={toggleBriefingReady}
              >
                {myEntry.ready ? 'Batalkan Status Siap' : 'Siap Main'}
              </button>
            )}

            {isHost ? (
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={Boolean(aiBusyMsg) || (!allReady && room.joinedPlayers.length > 1)}
                onClick={startGameFromBriefing}
              >
                <Play size={16} strokeWidth={1.5} />
                <span>
                  {aiBusyMsg
                    ? 'Menyiapkan Skenario...'
                    : !allReady && room.joinedPlayers.length > 1
                    ? 'Menunggu Pemain Lain Siap...'
                    : 'Mulai Permainan'}
                </span>
              </button>
            ) : (
              <p className="text-xs text-muted" style={{ textAlign: 'center' }}>
                Menunggu Host ({room.hostName}) memulai skenario...
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
