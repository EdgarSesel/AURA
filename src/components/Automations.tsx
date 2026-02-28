import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Zap, Plus, Trash2, Play, ToggleLeft, ToggleRight,
  Loader2, CheckCircle, AlertCircle, ChevronRight, Clock, X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface AutomationSpec {
  trigger: { type: string; cron: string; description: string };
  action:  { type: string; message?: string; description: string };
  plain_english: string;
}

interface Automation {
  id: string;
  name: string;
  description: string;
  spec: AutomationSpec;
  enabled: boolean;
  last_run: string | null;
  run_count: number;
  created_at: string;
}

const ACTION_COLORS: Record<string, string> = {
  notification:   'text-sky-400 bg-sky-500/10 border-sky-500/20',
  briefing:       'text-violet-400 bg-violet-500/10 border-violet-500/20',
  weekly_summary: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  memory_scan:    'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  create_note:    'text-pink-400 bg-pink-500/10 border-pink-500/20',
  web_summary:    'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
};

function fmtDate(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

// ── ParsePreview ──────────────────────────────────────────────────────────────

function ParsePreview({ parsed, onConfirm, onCancel, loading }: {
  parsed: { name: string; spec: AutomationSpec };
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const { spec } = parsed;
  const accentClass = ACTION_COLORS[spec.action.type] ?? 'text-slate-400 bg-slate-500/10 border-slate-500/20';

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      className="bg-aura-surface border border-aura-accent/30 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-aura-accent/10 border border-aura-accent/20 flex items-center justify-center shrink-0 mt-0.5">
          <Zap className="w-4 h-4 text-aura-accent" />
        </div>
        <div className="flex-1">
          <p className="font-semibold text-white">{parsed.name}</p>
          <p className="text-xs text-slate-400 mt-0.5 italic">"{spec.plain_english}"</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="bg-aura-bg rounded-lg p-3 border border-aura-border">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Trigger</p>
          <p className="text-slate-200">{spec.trigger.description}</p>
          <p className="text-[10px] font-code text-slate-600 mt-1">{spec.trigger.cron}</p>
        </div>
        <div className="bg-aura-bg rounded-lg p-3 border border-aura-border">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Action</p>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${accentClass}`}>
            {spec.action.type.replace('_', ' ')}
          </span>
          <p className="text-slate-400 text-xs mt-1.5">{spec.action.description}</p>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={onConfirm}
          disabled={loading}
          className="flex-1 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold flex items-center justify-center gap-2 hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
          Save automation
        </button>
        <button
          onClick={onCancel}
          className="px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-sm text-slate-400 hover:text-white transition-colors"
        >
          Cancel
        </button>
      </div>
    </motion.div>
  );
}

// ── NewAutomationForm ─────────────────────────────────────────────────────────

const EXAMPLES = [
  "Every Monday at 9am, generate my weekly summary",
  "Every evening at 8pm, remind me to review my tasks",
  "Every day at 7am, refresh my daily briefing",
  "Every Sunday, scan for stale tasks",
];

function NewAutomationForm({ onAdd, onClose }: {
  onAdd: (a: Automation) => void;
  onClose: () => void;
}) {
  const [description, setDescription] = useState('');
  const [parsing, setParsing]         = useState(false);
  const [saving, setSaving]           = useState(false);
  const [preview, setPreview]         = useState<{ name: string; spec: AutomationSpec } | null>(null);
  const [error, setError]             = useState('');

  const handleParse = async () => {
    if (!description.trim() || parsing) return;
    setParsing(true);
    setError('');
    setPreview(null);
    try {
      const res  = await apiFetch('/api/automations/parse-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: description.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPreview(data);
    } catch (err: any) {
      setError(err.message ?? 'Failed to parse');
    } finally {
      setParsing(false);
    }
  };

  const handleSave = async () => {
    if (!description.trim() || saving) return;
    setSaving(true);
    try {
      const res  = await apiFetch('/api/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: description.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onAdd(data);
    } catch (err: any) {
      setError(err.message ?? 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="bg-aura-surface border border-aura-border rounded-xl p-5 mb-6 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-white">New Automation</h3>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-300">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div>
        <label className="text-xs text-slate-400 block mb-2">Describe what you want in plain English</label>
        <textarea
          value={description}
          onChange={e => { setDescription(e.target.value); setPreview(null); setError(''); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleParse(); } }}
          placeholder="e.g. Every Monday at 9am, generate my weekly summary…"
          rows={2}
          className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-aura-accent resize-none"
        />
        <div className="flex flex-wrap gap-1.5 mt-2">
          {EXAMPLES.map(ex => (
            <button
              key={ex}
              onClick={() => { setDescription(ex); setPreview(null); }}
              className="text-[10px] text-slate-500 hover:text-aura-accent border border-aura-border/50 rounded-full px-2.5 py-0.5 hover:border-aura-accent/40 transition-colors"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {!preview && (
        <button
          onClick={handleParse}
          disabled={parsing || !description.trim()}
          className="w-full py-2 bg-aura-accent/10 border border-aura-accent/30 text-aura-accent rounded-lg text-sm font-semibold flex items-center justify-center gap-2 hover:bg-aura-accent/20 transition-colors disabled:opacity-50"
        >
          {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
          {parsing ? 'Parsing…' : 'Preview automation'}
        </button>
      )}

      {error && (
        <div className="flex items-center gap-2 text-sm text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      <AnimatePresence>
        {preview && (
          <ParsePreview
            parsed={preview}
            onConfirm={handleSave}
            onCancel={() => setPreview(null)}
            loading={saving}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── AutomationCard ────────────────────────────────────────────────────────────

function AutomationCard({ automation, onToggle, onDelete, onRun }: {
  automation: Automation;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onRun: (id: string) => void;
}) {
  const [running, setRunning] = useState(false);
  const accentClass = ACTION_COLORS[automation.spec.action.type] ?? 'text-slate-400 bg-slate-500/10 border-slate-500/20';

  const handleRun = async () => {
    setRunning(true);
    try { await onRun(automation.id); } finally { setRunning(false); }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`bg-aura-surface border rounded-xl p-5 flex flex-col gap-3 group transition-colors ${
        automation.enabled ? 'border-aura-border' : 'border-aura-border/40 opacity-60'
      }`}
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${accentClass}`}>
          <Zap className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-white truncate">{automation.name}</p>
          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{automation.spec.plain_english}</p>
        </div>
        <button
          onClick={() => onDelete(automation.id)}
          className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-rose-400 transition-all p-1 shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Trigger + action badges */}
      <div className="flex flex-wrap gap-2">
        <span className="text-[10px] bg-aura-bg border border-aura-border rounded-full px-2.5 py-1 text-slate-400 flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {automation.spec.trigger.description}
        </span>
        <span className={`text-[10px] border rounded-full px-2.5 py-1 font-medium ${accentClass}`}>
          {automation.spec.action.type.replace('_', ' ')}
        </span>
      </div>

      {/* Footer: stats + controls */}
      <div className="flex items-center justify-between mt-1">
        <div className="text-[10px] text-slate-600 space-y-0.5">
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Last run: {fmtDate(automation.last_run)}
          </div>
          <div>Ran {automation.run_count} time{automation.run_count !== 1 ? 's' : ''}</div>
        </div>

        <div className="flex items-center gap-2">
          {/* Manual run */}
          <button
            onClick={handleRun}
            disabled={running}
            title="Run now"
            className="p-1.5 text-slate-500 hover:text-aura-accent transition-colors disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          </button>

          {/* Toggle enable/disable */}
          <button
            onClick={() => onToggle(automation.id, !automation.enabled)}
            title={automation.enabled ? 'Disable' : 'Enable'}
            className="text-slate-500 hover:text-aura-accent transition-colors"
          >
            {automation.enabled
              ? <ToggleRight className="w-5 h-5 text-aura-accent" />
              : <ToggleLeft className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ── Automations page ──────────────────────────────────────────────────────────

export const Automations = () => {
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showForm, setShowForm]       = useState(false);
  const [runStatus, setRunStatus]     = useState<Record<string, string>>({});

  useEffect(() => {
    apiFetch('/api/automations')
      .then(r => r.json())
      .then((d: Automation[]) => Array.isArray(d) && setAutomations(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleAdd = (automation: Automation) => {
    setAutomations(prev => [automation, ...prev]);
    setShowForm(false);
  };

  const handleToggle = async (id: string, enabled: boolean) => {
    await apiFetch(`/api/automations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    setAutomations(prev => prev.map(a => a.id === id ? { ...a, enabled } : a));
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/automations/${id}`, { method: 'DELETE' });
    setAutomations(prev => prev.filter(a => a.id !== id));
  };

  const handleRun = async (id: string) => {
    const res  = await apiFetch(`/api/automations/${id}/run`, { method: 'POST' });
    const data = await res.json();
    if (data.ok) {
      setAutomations(prev =>
        prev.map(a => a.id === id ? { ...a, run_count: a.run_count + 1, last_run: data.ranAt } : a)
      );
      setRunStatus(prev => ({ ...prev, [id]: 'Ran successfully!' }));
      setTimeout(() => setRunStatus(prev => { const n = { ...prev }; delete n[id]; return n; }), 3000);
    }
  };

  const enabledCount = automations.filter(a => a.enabled).length;

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
              <Zap className="w-6 h-6 text-aura-accent" />
              Automations
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {loading ? '…' : `${enabledCount} active · ${automations.length} total`}
            </p>
          </div>
          <button
            onClick={() => setShowForm(v => !v)}
            className="flex items-center gap-2 px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold hover:bg-aura-accent/90 transition-colors"
          >
            <Plus className="w-4 h-4" />
            New automation
          </button>
        </div>

        {/* New form */}
        <AnimatePresence>
          {showForm && (
            <NewAutomationForm onAdd={handleAdd} onClose={() => setShowForm(false)} />
          )}
        </AnimatePresence>

        {/* List */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...Array(2)].map((_, i) => (
              <div key={i} className="bg-aura-surface border border-aura-border rounded-xl p-5 h-44 animate-pulse" />
            ))}
          </div>
        ) : automations.length === 0 ? (
          <div className="text-center py-20">
            <Zap className="w-12 h-12 text-slate-700 mx-auto mb-4" />
            <p className="text-slate-400 font-medium">No automations yet</p>
            <p className="text-slate-600 text-sm mt-1">
              Describe what you want in plain English and AURA will set it up.
            </p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-4 px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold hover:bg-aura-accent/90 transition-colors"
            >
              Create automation
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatePresence>
              {automations.map(a => (
                <div key={a.id}>
                  <AutomationCard
                    automation={a}
                    onToggle={handleToggle}
                    onDelete={handleDelete}
                    onRun={handleRun}
                  />
                  {runStatus[a.id] && (
                    <p className="text-xs text-emerald-400 mt-1.5 ml-1 flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" />
                      {runStatus[a.id]}
                    </p>
                  )}
                </div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};
