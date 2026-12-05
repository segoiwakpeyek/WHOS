import React, { useState } from 'react';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<Props> = ({ open, onClose }) => {
  const [tab, setTab] = useState<'core' | 'cards' | 'survival' | 'kos' | 'scoring'>('core');

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="section-label">Panduan Permainan</span>
            <h2 className="serif-title" style={{ fontSize: '1.85rem' }}>
              Petunjuk Cara Bermain
            </h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Tutup">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${tab === 'core' ? 'active' : ''}`}
            onClick={() => setTab('core')}
          >
            Alur & Tujuan
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'cards' ? 'active' : ''}`}
            onClick={() => setTab('cards')}
          >
            Kartu & Bilik
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'survival' ? 'active' : ''}`}
            onClick={() => setTab('survival')}
          >
            Lapar & Skill Jack
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'kos' ? 'active' : ''}`}
            onClick={() => setTab('kos')}
          >
            Wisma Melati (Kos)
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'scoring' ? 'active' : ''}`}
            onClick={() => setTab('scoring')}
          >
            Tebak Player & Skor
          </button>
        </div>

        {tab === 'core' && (
          <div className="flex flex-col gap-3 text-sm text-muted">
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>1. Identitas Anonim & Peran Rahasia</strong>
              <p className="mt-1">
                Semua peserta (campuran 1–3 manusia asli + bot AI) diacak menjadi <strong>Player 1 hingga Player N</strong>. Satu peserta diam-diam menjadi <strong>Jack of Hearts</strong>.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>2. Mini-Map Real-Time Blok C</strong>
              <p className="mt-1">
                Peta Blok C di pojok kanan berjalan secara <strong>real-time</strong>: menunjukkan peserta di ruanganmu, pergerakan keramaian di ruangan lain, serta bisa diklik langsung untuk berpindah ruangan.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>3. Fase Sosial Real-Time + 3 Token Kritis</strong>
              <p className="mt-1">
                Fase sosial berjalan 90 detik tanpa menunggu pemain lain. Selama pemain/bot belum memilih aksi, mereka diam di tempat dan bisa diajak berinteraksi (muncul notifikasi tanggapan langsung di layar). Mengetik pesan bebas atau skill Jack memakai <strong>3 Token per ronde</strong>.
              </p>
            </div>
          </div>
        )}

        {tab === 'cards' && (
          <div className="flex flex-col gap-3 text-sm text-muted">
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Simbol Punggung Acak Tiap Ronde</strong>
              <p className="mt-1">
                Di awal setiap ronde, simbol di kerah punggungmu (<strong>Spade, Heart, Diamond, Clover</strong>) diacak ulang. Kamu tidak pernah bisa melihat punggung sendiri.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Animasi Kartu Sementara & 4 Pilihan Simbol</strong>
              <p className="mt-1">
                Saat kamu memilih <strong>Lihat Punggung</strong> atau <strong>Beritahu Simbol</strong> ke seseorang di ruangan yang sama, simbol kartu akan muncul sebentar di layar lalu menghilang. Tidak ada tombol jujur/palsu: kamu sendiri yang memilih salah satu dari 4 tombol simbol untuk diucapkan. Manfaatkan tombol samping <strong>Catatan</strong> agar tidak lupa!
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Bilik Soliter (Timer 60 Detik)</strong>
              <p className="mt-1">
                Di akhir ronde, seluruh pemain masuk bilik isolasi selama <strong>60 detik</strong> untuk memilih simbolnya sendiri. Salah tebak atau habis waktu membuat kerah meledak.
              </p>
            </div>
          </div>
        )}

        {tab === 'survival' && (
          <div className="flex flex-col gap-3 text-sm text-muted">
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Hunger & Stok Kafetaria Terbatas</strong>
              <p className="mt-1">
                Bar kelaparan turun setiap ronde; jika habis, HP berkurang drastis. <strong>Jack of Hearts</strong> lebih cepat lapar sehingga lebih sering mampir ke Kafetaria—perhatikan log di Papan Monitor!
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Skill Jack 1: Drunk (Distorsi Visual)</strong>
              <p className="mt-1">
                Jack dapat membuat penglihatan 1 target terdistorsi selama 1 ronde tanpa disadari target tersebut. Target yang jujur bisa tanpa sengaja menyebut simbol palsu.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Skill Jack 2: Poison & Susu Penawar</strong>
              <p className="mt-1">
                Jack dapat meracuni stok makanan di Kafetaria. Korban merasakan rasa pahit dan kehilangan HP/Hunger lebih cepat. Cari <strong>Susu</strong> di Gudang untuk menetralkannya.
              </p>
            </div>
          </div>
        )}

        {tab === 'kos' && (
          <div className="flex flex-col gap-3 text-sm text-muted">
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>
                Slice of Life 5 Hari: Pagi, Siang-Sore, Malam
              </strong>
              <p className="mt-1">
                Tidak ada pembunuh atau pengkhianat. Kalian berjuang melunasi uang sewa harian di Teras sebelum jam malam serta patungan uang dan material renovasi kos. Yang nunggak tidur di Pos Ronda.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>
                Dialog Bebas Tanpa Batas (0 Token) & Narator Aktif
              </strong>
              <p className="mt-1">
                Semua pemain manusia maupun bot AI bisa bebas berdialog kapan saja tanpa memakai token. <strong>3 Token Harian</strong> khusus hanya dipakai untuk Option Khusus berisiko/berdampak besar seperti <strong>Steal Makanan Kulkas</strong>, <strong>Steal Receh Kamar</strong>, <strong>Buka Jasa Catering</strong>, atau <strong>Lembur Ekspres</strong>.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>
                Event Harian Ibu Kos & Hujan Jemuran
              </strong>
              <p className="mt-1">
                Waspadai Event acak Ibu Kos (Air Mati butuh timba air, Listrik Jepret butuh token listrik, Razia Kamar Rapi, Bonus Lembur 2x, Promo Warung 50%) dan selamatkan jemuran di Teras saat hujan turun!
              </p>
            </div>
          </div>
        )}

        {tab === 'scoring' && (
          <div className="flex flex-col gap-3 text-sm text-muted">
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Kondisi Menang Skenario</strong>
              <p className="mt-1">
                Non-Jack menang (<strong>Game Clear</strong>) jika Jack of Hearts gugur. Jack menang jika seluruh Non-Jack tereliminasi.
              </p>
            </div>
            <div className="subpanel">
              <strong style={{ color: 'var(--text-primary)' }}>Tujuan Universal: Who is the Player?</strong>
              <p className="mt-1">
                Setelah skenario berakhir, semua pemain manusia menebak siapa saja slot lain yang dikendalikan manusia asli (bukan bot AI):
              </p>
              <ul style={{ paddingLeft: '1.2rem', margin: '0.5rem 0 0' }}>
                <li>Menang di skenario: <strong>+3 poin</strong></li>
                <li>Berhasil menebak 1 player manusia lain: <strong>+5 poin</strong></li>
                <li>Identitas manusiamu ditebak player lain: <strong>-2 poin</strong></li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
