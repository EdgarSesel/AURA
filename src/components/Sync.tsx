import React, { useState, useEffect, useRef } from 'react';
import {
  Download, Upload, Cloud, CloudOff, RefreshCw,
  CheckCircle, AlertCircle, Loader2, Lock, Eye, EyeOff,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface SyncStats {
  nodes: number;
  conversations: number;
  habits: number;
  lastExport: string | null;
  lastPush: string | null;
  lastPull: string | null;
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// ── EncryptedBackupPanel ──────────────────────────────────────────────────────

function EncryptedBackupPanel({ onStatsRefresh }: { onStatsRefresh: () => void }) {
  const [passphrase, setPassphrase]   = useState('');
  const [showPass, setShowPass]       = useState(false);
  const [exporting, setExporting]     = useState(false);
  const [importing, setImporting]     = useState(false);
  const [importMsg, setImportMsg]     = useState('');
  const [importError, setImportError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const qs  = passphrase ? `?passphrase=${encodeURIComponent(passphrase)}` : '';
      const res = await apiFetch(`/api/sync/export${qs}`);
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `aura-backup-${new Date().toISOString().slice(0, 10)}.enc`;
      a.click();
      URL.revokeObjectURL(url);
      onStatsRefresh();
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportMsg('');
    setImportError('');
    try {
      const arrayBuffer = await file.arrayBuffer();
      const b64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      const res = await apiFetch('/api/sync/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encrypted: b64, passphrase: passphrase || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setImportMsg(`Merged ${data.rows} rows across ${data.tables} tables.`);
      onStatsRefresh();
    } catch (err: any) {
      setImportError(err.message ?? 'Import failed');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs text-slate-400 block mb-1.5 flex items-center gap-1.5">
          <Lock className="w-3 h-3" />
          Encryption passphrase <span className="text-slate-600">(leave blank to use account ID)</span>
        </label>
        <div className="relative">
          <input
            type={showPass ? 'text' : 'password'}
            value={passphrase}
            onChange={e => setPassphrase(e.target.value)}
            placeholder="Enter a strong passphrase…"
            className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-aura-accent pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPass(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
          >
            {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        <p className="text-[10px] text-slate-600 mt-1">
          Remember your passphrase — you'll need it to import the backup.
        </p>
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleExport}
          disabled={exporting}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-aura-surface2 border border-aura-border rounded-lg text-sm text-slate-300 hover:text-white hover:border-aura-accent transition-all disabled:opacity-50"
        >
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Export encrypted
        </button>

        <input ref={fileRef} type="file" accept=".enc,.bin" className="hidden" onChange={handleImportFile} />
        <button
          onClick={() => fileRef.current?.click()}
          disabled={importing}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-aura-surface2 border border-aura-border rounded-lg text-sm text-slate-300 hover:text-white hover:border-aura-accent transition-all disabled:opacity-50"
        >
          {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          Import backup
        </button>
      </div>

      {importMsg && (
        <div className="flex items-center gap-2 text-sm text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          {importMsg}
        </div>
      )}
      {importError && (
        <div className="flex items-center gap-2 text-sm text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {importError}
        </div>
      )}
    </div>
  );
}

// ── SupabasePanel ─────────────────────────────────────────────────────────────

function SupabasePanel({ onStatsRefresh }: { onStatsRefresh: () => void }) {
  const [url, setUrl]           = useState('');
  const [anonKey, setAnonKey]   = useState('');
  const [configured, setConfigured] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [pushing, setPushing]   = useState(false);
  const [pulling, setPulling]   = useState(false);
  const [status, setStatus]     = useState('');
  const [error, setError]       = useState('');

  useEffect(() => {
    apiFetch('/api/sync/supabase-config')
      .then(r => r.json())
      .then((d: { configured: boolean; url: string | null }) => {
        setConfigured(d.configured);
        if (d.url) setUrl(d.url);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    if (!url.trim() || !anonKey.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/sync/supabase-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), anon_key: anonKey.trim() }),
      });
      setConfigured(true);
      setAnonKey('');
      setStatus('Supabase configuration saved.');
      setTimeout(() => setStatus(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handlePush = async () => {
    setPushing(true);
    setError('');
    setStatus('');
    try {
      const res  = await apiFetch('/api/sync/push', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStatus(`Pushed to cloud at ${fmtDate(data.syncedAt)}.`);
      onStatsRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPushing(false);
    }
  };

  const handlePull = async () => {
    setPulling(true);
    setError('');
    setStatus('');
    try {
      const res  = await apiFetch('/api/sync/pull', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStatus(`Pulled ${data.rows} rows from cloud backup (${fmtDate(data.pulledAt)}).`);
      onStatsRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPulling(false);
    }
  };

  return (
    <div className="space-y-4 pt-4 border-t border-aura-border">
      <div className="flex items-center gap-2">
        {configured ? (
          <Cloud className="w-4 h-4 text-aura-accent" />
        ) : (
          <CloudOff className="w-4 h-4 text-slate-500" />
        )}
        <span className="text-sm font-medium text-slate-200">Supabase Cloud Sync</span>
        {configured && (
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/25">Configured</span>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Optional — sync your brain across devices via a free Supabase project.
        {!configured && ' Create a table called '}
        {!configured && <code className="font-code text-slate-400">aura_backups</code>}
        {!configured && ' with columns: user_id TEXT, backup_data TEXT, updated_at TEXT.'}
      </p>

      <div className="space-y-2">
        <input
          type="text"
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="https://xxxxxxxxxxxx.supabase.co"
          className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-aura-accent"
        />
        <input
          type="password"
          value={anonKey}
          onChange={e => setAnonKey(e.target.value)}
          placeholder="anon / public key"
          className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-aura-accent"
        />
        <button
          onClick={handleSave}
          disabled={saving || !url.trim() || !anonKey.trim()}
          className="px-4 py-2 bg-aura-accent/10 text-aura-accent border border-aura-accent/20 rounded-lg text-xs font-medium hover:bg-aura-accent/20 transition-all disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> : null}
          Save configuration
        </button>
      </div>

      {configured && (
        <div className="flex gap-3">
          <button
            onClick={handlePush}
            disabled={pushing}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-aura-surface2 border border-aura-border rounded-lg text-sm text-slate-300 hover:text-white hover:border-aura-accent transition-all disabled:opacity-50"
          >
            {pushing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Push to cloud
          </button>
          <button
            onClick={handlePull}
            disabled={pulling}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-aura-surface2 border border-aura-border rounded-lg text-sm text-slate-300 hover:text-white hover:border-aura-accent transition-all disabled:opacity-50"
          >
            {pulling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Pull from cloud
          </button>
        </div>
      )}

      {status && (
        <div className="flex items-center gap-2 text-sm text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          {status}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 text-sm text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}

// ── Main SyncPanel ────────────────────────────────────────────────────────────

export const SyncPanel = () => {
  const [stats, setStats] = useState<SyncStats | null>(null);

  const loadStats = () => {
    apiFetch('/api/sync/stats')
      .then(r => r.json())
      .then((d: SyncStats) => setStats(d))
      .catch(() => {});
  };

  useEffect(() => { loadStats(); }, []);

  return (
    <div className="space-y-5">
      {/* Brain snapshot */}
      {stats && (
        <div className="flex flex-wrap gap-4 text-sm">
          <div className="flex flex-col">
            <span className="text-2xl font-bold text-white">{stats.nodes}</span>
            <span className="text-xs text-slate-500">memory nodes</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-bold text-white">{stats.conversations}</span>
            <span className="text-xs text-slate-500">messages</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-bold text-white">{stats.habits}</span>
            <span className="text-xs text-slate-500">habits</span>
          </div>
          <div className="ml-auto text-right text-xs text-slate-600 space-y-0.5">
            <div>Last export: {fmtDate(stats.lastExport)}</div>
            {stats.lastPush && <div>Last push: {fmtDate(stats.lastPush)}</div>}
            {stats.lastPull && <div>Last pull: {fmtDate(stats.lastPull)}</div>}
          </div>
        </div>
      )}

      <EncryptedBackupPanel onStatsRefresh={loadStats} />
      <SupabasePanel onStatsRefresh={loadStats} />
    </div>
  );
};
