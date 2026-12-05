import React, { useState } from 'react';
import { Shuffle, KeyRound, Users, ArrowRight } from 'lucide-react';
import { SCENARIOS } from '../data/scenarios';
import { useGame } from '../store/GameContext';

export const Lobby: React.FC = () => {
  const { createRoom, joinRoom, hostGeminiKey } = useGame();

  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [hostName, setHostName] = useState('');
  const [apiKey, setApiKey] = useState(hostGeminiKey);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    SCENARIOS[0]?.id || ''
  );
  const [participantCount, setParticipantCount] = useState<number>(6);
  const [roundDurationSeconds, setRoundDurationSeconds] = useState<number>(90);
  const [invitedInput, setInvitedInput] = useState('');

  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleRandomScenario = () => {
    if (SCENARIOS.length === 0) return;
    const picked = SCENARIOS[Math.floor(Math.random() * SCENARIOS.length)];
    setSelectedScenarioId(picked.id);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!hostName.trim()) {
      setError('Masukkan nama Anda sebagai host.');
      return;
    }
    if (SCENARIOS.length === 0 || !selectedScenarioId) {
      setError('Belum ada story aktif.');
      return;
    }

    const invitedNames = invitedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 2);

    setSubmitting(true);
    const res = await createRoom({
      hostName: hostName.trim(),
      geminiApiKey: apiKey.trim(),
      scenarioId: selectedScenarioId,
      participantCount,
      roundDurationSeconds,
      invitedNames,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Gagal membuat room.');
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!joinCode.trim() || !joinName.trim()) {
      setError('Kode room dan nama pemain wajib diisi.');
      return;
    }

    setSubmitting(true);
    const res = await joinRoom({
      code: joinCode.trim().toUpperCase(),
      playerName: joinName.trim(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Gagal bergabung ke room.');
    }
  };

  return (
    <div className="lobby-grid">
      {/* Left: Editorial Overview */}
      <div className="flex flex-col gap-6">
        <div>
          <span className="section-label">Eksperimen Deduksi Sosial Berbasis AI</span>
          <h1 className="serif-title" style={{ fontSize: '3rem', marginBottom: '1rem' }}>
            Who is the Player
          </h1>
          <p className="text-muted" style={{ fontSize: '1rem', lineHeight: 1.75 }}>
            Seluruh peserta diberi nomor acak Player 1 hingga Player N. Sebagian adalah manusia asli, sisanya adalah bot AI dengan kepribadian psikologis yang menyamar. Bertahanlah dalam skenario maut sambil mencari tahu siapa saja manusia lainnya tanpa membongkar dirimu sendiri.
          </p>
        </div>

        <div className="panel-compact flex flex-col gap-4">
          <span className="section-label" style={{ marginBottom: 0 }}>
            Pilar Mekanisme Permainan
          </span>

          <div>
            <p style={{ fontWeight: 500, marginBottom: '0.2rem' }}>
              1. Simbol Punggung & Kebohongan
            </p>
            <p className="text-sm text-muted">
              Simbol kartu di punggung hanya bisa dilihat oleh orang lain melalui tampilan kartu sementara. Anda memilih sendiri simbol mana yang ingin diucapkan saat memberitahu rekan.
            </p>
          </div>

          <div>
            <p style={{ fontWeight: 500, marginBottom: '0.2rem' }}>
              2. Opsi Taktis + Kuota 3 Token Ketik per Ronde
            </p>
            <p className="text-sm text-muted">
              Pergerakan dan interaksi cepat memakai Option Biasa via Mini-Map Blok C, sementara pernyataan terbuka, bisikan rahasia, dan skill khusus dijatah 3 Token per ronde.
            </p>
          </div>

          <div>
            <p style={{ fontWeight: 500, marginBottom: '0.2rem' }}>
              3. Deduksi Universal (Manusia vs Bot AI)
            </p>
            <p className="text-sm text-muted">
              Setelah skenario selesai, poin tertinggi (+5) diberikan kepada pemain yang mampu menebak siapa saja peserta lain yang merupakan manusia asli.
            </p>
          </div>
        </div>

        <div className="subpanel flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Users size={18} strokeWidth={1.5} color="var(--accent)" />
            <div className="text-sm">
              <span style={{ fontWeight: 500 }}>1-3 Pemain Manusia</span>
              <span className="text-muted"> — sisa slot otomatis diisi bot AI dengan kepribadian acak.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Create / Join Room Panel */}
      <div className="panel">
        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${mode === 'create' ? 'active' : ''}`}
            onClick={() => {
              setMode('create');
              setError('');
            }}
          >
            Create Room
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'join' ? 'active' : ''}`}
            onClick={() => {
              setMode('join');
              setError('');
            }}
          >
            Join Room
          </button>
        </div>

        {error && <div className="alert alert-error mb-4">{error}</div>}

        {mode === 'create' ? (
          <form onSubmit={handleCreate}>
            <div className="field-group">
              <label className="field-label">Nama Host</label>
              <input
                type="text"
                className="input"
                placeholder="Masukkan nama Anda"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                maxLength={32}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label flex items-center justify-between">
                <span>Gemini API Key (Khusus Browser Host)</span>
                <span className="mono text-xs text-subtle">Client-Side Only</span>
              </label>
              <input
                type="password"
                className="input"
                placeholder="AIza... (kosongkan untuk mode simulasi lokal)"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <p className="text-xs text-subtle flex items-center gap-2 mt-1">
                <KeyRound size={13} strokeWidth={1.5} />
                Disimpan hanya di browser Anda dan tidak pernah dikirim ke server aplikasi.
              </p>
            </div>

            <div className="field-group">
              <div className="flex items-center justify-between mb-1">
                <label className="field-label">Story Aktif</label>
                {SCENARIOS.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    onClick={handleRandomScenario}
                  >
                    <Shuffle size={13} strokeWidth={1.5} />
                    Acak Story
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {SCENARIOS.map((sc) => {
                  const isSelected = sc.id === selectedScenarioId;
                  return (
                    <button
                      type="button"
                      key={sc.id}
                      className={`scenario-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedScenarioId(sc.id)}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span style={{ fontWeight: 500, fontSize: '0.94rem' }}>
                          {sc.name}
                        </span>
                        {sc.secretRole.exists && sc.secretRole.name && (
                          <span className="tag tag-accent">{sc.secretRole.name}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted">{sc.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Total Peserta dalam Sesi (Manusia + Bot AI)</label>
              <div className="flex gap-2">
                {[5, 6, 8].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`preset-chip ${participantCount === count ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', padding: '0.5rem' }}
                    onClick={() => setParticipantCount(count)}
                  >
                    <span className="mono">{count}</span>
                    <span>Peserta</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label flex items-center justify-between">
                <span>Waktu Fase Sosial per Ronde</span>
                <span className="mono text-xs" style={{ color: 'var(--accent)' }}>
                  {roundDurationSeconds} detik
                </span>
              </label>
              <div className="flex gap-2 mb-2">
                {[60, 90, 120, 180].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`preset-chip ${roundDurationSeconds === sec ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', padding: '0.45rem' }}
                    onClick={() => setRoundDurationSeconds(sec)}
                  >
                    <span className="mono">{sec}s</span>
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={30}
                max={300}
                step={15}
                value={roundDurationSeconds}
                onChange={(e) => setRoundDurationSeconds(Number(e.target.value))}
                className="range-slider"
                aria-label="Durasi waktu per ronde dalam detik"
              />
            </div>

            <div className="field-group">
              <label className="field-label">
                Daftar Nama Pemain Lain yang Diundang (Opsional, pisahkan koma)
              </label>
              <input
                type="text"
                className="input"
                placeholder="Contoh: Elestial, Jon (maks. 2 pemain tambahan)"
                value={invitedInput}
                onChange={(e) => setInvitedInput(e.target.value)}
              />
              <p className="text-xs text-subtle">
                Biarkan kosong untuk bermain solo melawan {participantCount - 1} bot AI.
              </p>
            </div>

            <button
              type="submit"
              className="btn btn-primary w-full mt-2"
              disabled={submitting}
            >
              <span>{submitting ? 'Menyiapkan Room...' : 'Buat Room & Masuk Briefing'}</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin}>
            <div className="alert alert-info mb-4 text-sm">
              Pemain yang bergabung tidak perlu mengisi Gemini API key. Seluruh pemrosesan AI dijalankan dari sisi host.
            </div>

            <div className="field-group">
              <label className="field-label">Kode Room</label>
              <input
                type="text"
                className="input mono"
                style={{ textTransform: 'uppercase', letterSpacing: '0.12em' }}
                placeholder="Contoh: K7P4M2"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={10}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label">Nama Anda</label>
              <input
                type="text"
                className="input"
                placeholder="Masukkan nama tampilan Anda"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                maxLength={32}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary w-full mt-2"
              disabled={submitting}
            >
              <span>{submitting ? 'Menghubungkan...' : 'Gabung ke Room'}</span>
              <ArrowRight size={16} strokeWidth={1.5} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
