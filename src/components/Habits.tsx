import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flame, Plus, Trash2, Check, Clock, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface Habit {
  id: string;
  name: string;
  icon: string;
  frequency: string;
  reminder_time: string | null;
  streak: number;
  completedToday: boolean;
  completedDays: string[]; // ISO date strings, last 14 days
}

const ICON_OPTIONS = ['✅', '🏃', '💪', '📚', '🧘', '💧', '🥗', '😴', '✍️', '🎯', '🎸', '🌿'];

// Build an array of the last 14 date strings (oldest → newest)
function last14Days(): string[] {
  const days: string[] = [];
  for (let i = 13; i >= 0; i--) {
    days.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
  }
  return days;
}

// ── AddHabitForm ──────────────────────────────────────────────────────────────

function AddHabitForm({ onAdd, onClose }: { onAdd: (h: Habit) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('✅');
  const [frequency, setFrequency] = useState('daily');
  const [reminderTime, setReminderTime] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), icon, frequency, reminder_time: reminderTime || null }),
      });
      const habit = await res.json();
      onAdd(habit);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="bg-aura-surface border border-aura-border rounded-xl p-5 mb-6"
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-white">New Habit</h3>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-300">
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={submit} className="space-y-4">
        {/* Icon picker */}
        <div>
          <label className="text-xs text-slate-400 block mb-2">Icon</label>
          <div className="flex flex-wrap gap-2">
            {ICON_OPTIONS.map(em => (
              <button
                key={em}
                type="button"
                onClick={() => setIcon(em)}
                className={`text-xl p-1.5 rounded-lg border transition-all ${
                  icon === em ? 'border-aura-accent bg-aura-accent/10' : 'border-aura-border hover:border-slate-500'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        {/* Name */}
        <div>
          <label className="text-xs text-slate-400 block mb-1">Habit name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Morning run, Read 20 pages…"
            className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-aura-accent"
          />
        </div>

        <div className="flex gap-3">
          {/* Frequency */}
          <div className="flex-1">
            <label className="text-xs text-slate-400 block mb-1">Frequency</label>
            <select
              value={frequency}
              onChange={e => setFrequency(e.target.value)}
              className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-aura-accent"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>

          {/* Reminder time */}
          <div className="flex-1">
            <label className="text-xs text-slate-400 block mb-1">Reminder (optional)</label>
            <input
              type="time"
              value={reminderTime}
              onChange={e => setReminderTime(e.target.value)}
              className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-aura-accent"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="w-full py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold disabled:opacity-50 hover:bg-aura-accent/90 transition-colors"
        >
          {saving ? 'Adding…' : 'Add habit'}
        </button>
      </form>
    </motion.div>
  );
}

// ── CompletionDots ─────────────────────────────────────────────────────────────

function CompletionDots({ completedDays }: { completedDays: string[] }) {
  const days = last14Days();
  const set = new Set(completedDays);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex gap-1 mt-3">
      {days.map(d => {
        const done    = set.has(d);
        const isToday = d === today;
        return (
          <div
            key={d}
            title={d}
            className={`w-4 h-4 rounded-sm transition-colors ${
              done
                ? 'bg-aura-accent'
                : isToday
                ? 'bg-aura-accent/20 border border-aura-accent/40'
                : 'bg-white/5'
            }`}
          />
        );
      })}
    </div>
  );
}

// ── HabitCard ─────────────────────────────────────────────────────────────────

function HabitCard({
  habit,
  onToggle,
  onDelete,
}: {
  habit: Habit;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [toggling, setToggling] = useState(false);

  const handleToggle = async () => {
    setToggling(true);
    try { await onToggle(habit.id); } finally { setToggling(false); }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-aura-surface border border-aura-border rounded-xl p-5 flex flex-col gap-3 group"
    >
      {/* Header row */}
      <div className="flex items-start gap-3">
        <span className="text-2xl leading-none mt-0.5">{habit.icon}</span>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-white truncate">{habit.name}</p>
          <p className="text-xs text-slate-500 capitalize mt-0.5">{habit.frequency}</p>
        </div>

        {/* Delete — appears on hover */}
        <button
          onClick={() => onDelete(habit.id)}
          className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-rose-400 transition-all p-1"
          title="Delete habit"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Streak counter */}
      <div className="flex items-center gap-2">
        {habit.streak > 0 ? (
          <>
            <Flame className="w-4 h-4 text-orange-400" />
            <span className="text-sm font-bold text-orange-400">{habit.streak} day{habit.streak !== 1 ? 's' : ''}</span>
          </>
        ) : (
          <>
            <Flame className="w-4 h-4 text-slate-600" />
            <span className="text-sm text-slate-500">No streak yet</span>
          </>
        )}
        {habit.reminder_time && (
          <span className="ml-auto text-xs text-slate-600 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {habit.reminder_time}
          </span>
        )}
      </div>

      {/* 14-day completion dots */}
      <CompletionDots completedDays={habit.completedDays} />

      {/* Mark-done button */}
      <button
        onClick={handleToggle}
        disabled={toggling}
        className={`mt-1 w-full py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
          habit.completedToday
            ? 'bg-aura-accent/20 text-aura-accent border border-aura-accent/30 hover:bg-aura-accent/10'
            : 'bg-aura-accent text-aura-bg hover:bg-aura-accent/90'
        }`}
      >
        {habit.completedToday ? (
          <>
            <Check className="w-4 h-4" />
            Done today
          </>
        ) : (
          'Mark done'
        )}
      </button>
    </motion.div>
  );
}

// ── Habits page ───────────────────────────────────────────────────────────────

export const Habits = () => {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch('/api/habits');
      const data = await res.json();
      if (Array.isArray(data)) setHabits(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = (habit: Habit) => {
    setHabits(prev => [...prev, habit]);
    setShowForm(false);
  };

  const handleToggle = async (id: string) => {
    const res = await apiFetch(`/api/habits/${id}/complete`, { method: 'POST' });
    const data = await res.json();
    setHabits(prev =>
      prev.map(h => {
        if (h.id !== id) return h;
        const today = new Date().toISOString().slice(0, 10);
        const completedDays = data.completedToday
          ? [today, ...h.completedDays.filter(d => d !== today)]
          : h.completedDays.filter(d => d !== today);
        return { ...h, completedToday: data.completedToday, streak: data.streak, completedDays };
      })
    );
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/habits/${id}`, { method: 'DELETE' });
    setHabits(prev => prev.filter(h => h.id !== id));
  };

  const completedCount = habits.filter(h => h.completedToday).length;
  const totalStreakDays = habits.reduce((sum, h) => sum + h.streak, 0);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
              <Flame className="w-6 h-6 text-orange-400" />
              Habits
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {loading ? '…' : `${completedCount}/${habits.length} done today · ${totalStreakDays} total streak days`}
            </p>
          </div>
          <button
            onClick={() => setShowForm(v => !v)}
            className="flex items-center gap-2 px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold hover:bg-aura-accent/90 transition-colors"
          >
            <Plus className="w-4 h-4" />
            New habit
          </button>
        </div>

        {/* Add form */}
        <AnimatePresence>
          {showForm && (
            <AddHabitForm onAdd={handleAdd} onClose={() => setShowForm(false)} />
          )}
        </AnimatePresence>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-aura-surface border border-aura-border rounded-xl p-5 h-48 animate-pulse" />
            ))}
          </div>
        ) : habits.length === 0 ? (
          <div className="text-center py-20">
            <Flame className="w-12 h-12 text-slate-700 mx-auto mb-4" />
            <p className="text-slate-400 font-medium">No habits yet</p>
            <p className="text-slate-600 text-sm mt-1">Add your first habit to start building streaks.</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-4 px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold hover:bg-aura-accent/90 transition-colors"
            >
              Add habit
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <AnimatePresence>
              {habits.map(habit => (
                <HabitCard
                  key={habit.id}
                  habit={habit}
                  onToggle={handleToggle}
                  onDelete={handleDelete}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};
