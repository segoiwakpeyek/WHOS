import React, { useEffect, useState } from 'react';
import { StickyNote, X, Plus } from 'lucide-react';

interface Props {
  storageKey: string;
  currentRound: number;
}

export const PersonalNotesDrawer: React.FC<Props> = ({ storageKey, currentRound }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string>(() => {
    try {
      return localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });
  const [savedLabel, setSavedLabel] = useState('Tersimpan lokal');

  useEffect(() => {
    try {
      setText(localStorage.getItem(storageKey) || '');
    } catch {
      setText('');
    }
  }, [storageKey]);

  const handleChange = (val: string) => {
    setText(val);
    setSavedLabel('Menyimpan...');
    try {
      localStorage.setItem(storageKey, val);
      setSavedLabel('Tersimpan pribadi');
    } catch {
      setSavedLabel('Gagal simpan lokal');
    }
  };

  const insertRoundStamp = () => {
    const prefix = text.trim().length > 0 ? `${text.trimEnd()}\n` : '';
    handleChange(`${prefix}[Ronde ${currentRound}] `);
  };

  return (
    <>
      <button
        type="button"
        className="notes-side-tab"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Buka catatan pribadi"
      >
        <StickyNote size={14} strokeWidth={1.6} />
        <span>Catatan</span>
      </button>

      {open && (
        <aside className="notes-drawer" aria-label="Catatan Pribadi">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="section-label" style={{ marginBottom: 0 }}>
                Memo Pribadi
              </span>
              <div className="text-xs text-subtle">{savedLabel} (hanya di browsermu)</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0.3rem' }}
              onClick={() => setOpen(false)}
              aria-label="Tutup catatan"
            >
              <X size={15} strokeWidth={1.5} />
            </button>
          </div>

          <textarea
            className="textarea notes-textarea"
            placeholder="Catat simbol yang sempat terlihat, siapa sering ke Kafetaria, atau dugaan manusia vs bot..."
            value={text}
            onChange={(e) => handleChange(e.target.value)}
          />

          <div className="flex items-center justify-between mt-2 gap-2">
            <button
              type="button"
              className="btn btn-secondary text-xs"
              style={{ padding: '0.35rem 0.65rem' }}
              onClick={insertRoundStamp}
            >
              <Plus size={12} strokeWidth={1.5} />
              Stempel Ronde {currentRound}
            </button>
            <button
              type="button"
              className="btn btn-ghost text-xs"
              style={{ padding: '0.35rem 0.6rem' }}
              onClick={() => handleChange('')}
            >
              Bersihkan
            </button>
          </div>
        </aside>
      )}
    </>
  );
};
