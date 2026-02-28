import React, { useState, useEffect } from 'react';
import { Heart, Send, Loader2, TrendingUp } from 'lucide-react';
import { apiFetch } from '../lib/api';

const MOODS = [
  { key: 'energized', emoji: '⚡', label: 'Energized', color: 'bg-amber-500/20 border-amber-500/40 text-amber-300' },
  { key: 'focused',   emoji: '🎯', label: 'Focused',   color: 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300' },
  { key: 'neutral',   emoji: '😌', label: 'Neutral',   color: 'bg-slate-500/20 border-slate-500/40 text-slate-300' },
  { key: 'tired',     emoji: '😴', label: 'Tired',     color: 'bg-sky-500/20 border-sky-500/40 text-sky-300' },
  { key: 'stressed',  emoji: '😤', label: 'Stressed',  color: 'bg-rose-500/20 border-rose-500/40 text-rose-300' },
];

interface MoodEntry {
  id: string;
  mood: string;
  energy: number | null;
  note: string | null;
  created_at: string;
}

export const MoodTracker = () => {
  const [selected, setSelected] = useState('');
  const [energy, setEnergy] = useState(3);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<MoodEntry[]>([]);
  const [latest, setLatest] = useState<MoodEntry | null>(null);

  useEffect(() => {
    apiFetch('/api/mood/latest').then(r => r.json()).then(d => { if (d?.mood) setLatest(d); }).catch(() => {});
    apiFetch('/api/mood?days=14').then(r => r.json()).then(setHistory).catch(() => {});
  }, []);

  const handleSubmit = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await apiFetch('/api/mood', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood: selected, energy, note: note.trim() || null }),
      });
      const res = await apiFetch('/api/mood/latest');
      const data = await res.json();
      if (data?.mood) setLatest(data);
      setHistory(prev => [data, ...prev].slice(0, 30));
      setSelected('');
      setNote('');
      setEnergy(3);
    } finally {
      setSaving(false);
    }
  };

  const moodEmoji = (key: string) => MOODS.find(m => m.key === key)?.emoji ?? '❓';

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div>
        <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <Heart className="text-aura-accent" />
          Mood Tracker
        </h2>
        <p className="text-slate-400 text-sm">How are you feeling? AURA adapts its responses to your mood.</p>
      </div>

      {/* Current mood indicator */}
      {latest && (
        <div className="glass-panel p-4 flex items-center gap-4">
          <span className="text-3xl">{moodEmoji(latest.mood)}</span>
          <div>
            <div className="text-slate-200 font-medium capitalize">{latest.mood}</div>
            <div className="text-xs text-slate-500">
              {latest.energy && `Energy: ${latest.energy}/5 · `}
              {new Date(latest.created_at).toLocaleString()}
            </div>
            {latest.note && <div className="text-xs text-slate-400 mt-1">"{latest.note}"</div>}
          </div>
        </div>
      )}

      {/* Check-in form */}
      <div className="glass-panel p-6 space-y-5">
        <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest">Check In</h3>

        <div className="flex gap-3 flex-wrap">
          {MOODS.map(m => (
            <button
              key={m.key}
              onClick={() => setSelected(m.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${
                selected === m.key ? m.color + ' ring-1 ring-white/20 scale-105' : 'bg-aura-surface2 border-aura-border text-slate-400 hover:text-white hover:border-slate-500'
              }`}
            >
              <span className="text-lg">{m.emoji}</span>
              {m.label}
            </button>
          ))}
        </div>

        {selected && (
          <>
            <div>
              <label className="text-xs text-slate-400 block mb-2">Energy Level: {energy}/5</label>
              <input
                type="range"
                min={1}
                max={5}
                value={energy}
                onChange={e => setEnergy(Number(e.target.value))}
                className="w-full h-2 bg-aura-surface2 rounded-lg appearance-none cursor-pointer accent-aura-accent"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>Low</span><span>High</span>
              </div>
            </div>

            <input
              type="text"
              value={note}
              onChange={e => setNote(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSubmit(); }}
              placeholder="What's on your mind? (optional)"
              className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-3 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-aura-accent"
            />

            <button
              onClick={handleSubmit}
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 bg-aura-accent text-aura-bg rounded-xl font-medium hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Log Mood
            </button>
          </>
        )}
      </div>

      {/* History */}
      {history.length > 0 && (
        <div className="glass-panel p-6 space-y-4">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            Recent History
          </h3>
          <div className="space-y-2">
            {history.map(entry => (
              <div key={entry.id} className="flex items-center gap-3 text-sm py-2 border-b border-aura-border last:border-0">
                <span className="text-xl">{moodEmoji(entry.mood)}</span>
                <span className="text-slate-300 capitalize">{entry.mood}</span>
                {entry.energy && <span className="text-xs text-slate-500">Energy {entry.energy}/5</span>}
                {entry.note && <span className="text-xs text-slate-400 truncate max-w-[200px]">"{entry.note}"</span>}
                <span className="text-xs text-slate-600 ml-auto">{new Date(entry.created_at).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
