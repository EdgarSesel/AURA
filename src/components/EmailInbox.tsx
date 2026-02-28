import React, { useState, useEffect, useCallback } from 'react';
import {
  Mail,
  RefreshCw,
  Settings2,
  X,
  Loader2,
  Flag,
  CheckSquare,
  MessageSquare,
  Copy,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useNavigate } from 'react-router-dom';

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmailItem {
  id: string;
  from: string;
  subject: string;
  date: string;
  priority: 'high' | 'medium' | 'low';
  action_items: string[];
  follow_ups: string[];
  content: string;
}

interface EmailConfig {
  host: string;
  port: number;
  username: string;
  last_sync: string | null;
}

const PRIORITY_STYLES: Record<string, string> = {
  high:   'bg-rose-500/20 text-rose-300 border-rose-500/40',
  medium: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  low:    'bg-sky-500/20  text-sky-300  border-sky-500/40',
};

// ── Setup form ────────────────────────────────────────────────────────────────

function SetupForm({ onSaved }: { onSaved: () => void }) {
  const [host, setHost]         = useState('');
  const [port, setPort]         = useState('993');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  const presets: { label: string; host: string; port: string }[] = [
    { label: 'Gmail',   host: 'imap.gmail.com',    port: '993' },
    { label: 'Outlook', host: 'outlook.office365.com', port: '993' },
    { label: 'Yahoo',   host: 'imap.mail.yahoo.com', port: '993' },
  ];

  const handleSave = async () => {
    if (!host || !username || !password) {
      setError('Host, username, and password are required.');
      return;
    }
    const portNum = Number(port);
    if (!port || isNaN(portNum) || portNum < 1 || portNum > 65535) {
      setError('Port must be a valid number between 1 and 65535.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch('/api/email/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, port: Number(port), username, password }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error ?? 'Connection failed');
      }
      onSaved();
    } catch (e: any) {
      setError(e.message ?? 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full flex items-center justify-center p-8">
      <div className="glass-panel p-8 w-full max-w-md space-y-5">
        <div>
          <h3 className="text-lg font-display font-bold text-white flex items-center gap-2">
            <Mail className="w-5 h-5 text-aura-accent" />
            Connect Your Email
          </h3>
          <p className="text-slate-400 text-sm mt-1">
            AURA will read your inbox, extract action items, and import them into your memory graph. Credentials are AES-256 encrypted at rest.
          </p>
        </div>

        {/* Presets */}
        <div>
          <label className="text-xs text-slate-500 block mb-2">Quick presets</label>
          <div className="flex gap-2">
            {presets.map(p => (
              <button
                key={p.label}
                onClick={() => { setHost(p.host); setPort(p.port); }}
                className={`px-3 py-1.5 rounded-lg text-xs border transition-all ${
                  host === p.host
                    ? 'bg-aura-accent/15 text-aura-accent border-aura-accent/40'
                    : 'bg-aura-surface2 text-slate-400 border-aura-border hover:border-slate-500'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-xs text-slate-500 block mb-1.5">IMAP Host</label>
              <input
                value={host}
                onChange={e => setHost(e.target.value)}
                placeholder="imap.gmail.com"
                className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent"
              />
            </div>
            <div className="w-20">
              <label className="text-xs text-slate-500 block mb-1.5">Port</label>
              <input
                value={port}
                onChange={e => setPort(e.target.value)}
                placeholder="993"
                className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-500 block mb-1.5">Email / Username</label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="you@example.com"
              type="email"
              className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent"
            />
          </div>

          <div>
            <label className="text-xs text-slate-500 block mb-1.5">Password / App Password</label>
            <input
              value={password}
              onChange={e => setPassword(e.target.value)}
              type="password"
              placeholder="••••••••••••"
              className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent"
            />
            <p className="text-[10px] text-slate-600 mt-1">
              For Gmail, use an App Password (not your main password) — see Google Account → Security → App passwords.
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 text-rose-400 text-sm bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-aura-accent text-aura-bg rounded-xl font-medium hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
          {saving ? 'Testing connection…' : 'Connect & Save'}
        </button>
      </div>
    </div>
  );
}

// ── Email card ────────────────────────────────────────────────────────────────

function EmailCard({
  email,
  onChatAbout,
  onDraftReply,
}: {
  email: EmailItem;
  onChatAbout: (id: string) => void;
  onDraftReply: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const hasActions = email.action_items.length > 0 || email.follow_ups.length > 0;

  return (
    <div className={`glass-panel overflow-hidden transition-all ${
      email.priority === 'high' ? 'border-rose-500/30' : ''
    }`}>
      {/* Header row */}
      <div
        className="flex items-start gap-3 p-4 cursor-pointer"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="w-8 h-8 rounded-lg bg-aura-accent/10 flex items-center justify-center shrink-0 mt-0.5">
          <Mail className="w-4 h-4 text-aura-accent" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className={`text-[10px] font-code uppercase tracking-wider px-1.5 py-0.5 rounded border ${PRIORITY_STYLES[email.priority]}`}>
              <Flag className="w-2.5 h-2.5 inline mr-0.5" />
              {email.priority}
            </span>
            {hasActions && (
              <span className="text-[10px] text-amber-400 font-code">
                {email.action_items.length + email.follow_ups.length} action{email.action_items.length + email.follow_ups.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-slate-200 truncate">{email.subject}</p>
          <p className="text-xs text-slate-500 truncate">{email.from}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-slate-600">
            {new Date(email.date).toLocaleDateString()}
          </span>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-aura-border px-4 pb-4 pt-3 space-y-4">
          {/* Action items */}
          {email.action_items.length > 0 && (
            <div>
              <h4 className="text-xs font-code text-aura-accent uppercase tracking-widest mb-2 flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5" />
                Action Items
              </h4>
              <ul className="space-y-1.5">
                {email.action_items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-aura-accent shrink-0 mt-1.5" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Follow-ups */}
          {email.follow_ups.length > 0 && (
            <div>
              <h4 className="text-xs font-code text-slate-500 uppercase tracking-widest mb-2">
                Follow-ups
              </h4>
              <ul className="space-y-1.5">
                {email.follow_ups.map((item, i) => (
                  <li key={i} className="text-sm text-slate-400">• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Content preview */}
          <div>
            <h4 className="text-xs font-code text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              Preview
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed line-clamp-4 font-code bg-aura-bg rounded-lg p-3">
              {email.content.slice(0, 600)}
            </p>
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => onChatAbout(email.id)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs bg-aura-surface2 border border-aura-border text-slate-300 rounded-lg hover:border-aura-accent/40 hover:text-aura-accent transition-all"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat about this
            </button>
            <button
              onClick={() => onDraftReply(email.id)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs bg-aura-accent/10 border border-aura-accent/30 text-aura-accent rounded-lg hover:bg-aura-accent/20 transition-all"
            >
              <Mail className="w-3.5 h-3.5" />
              Draft reply with AURA
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Draft reply modal ─────────────────────────────────────────────────────────

function DraftModal({ draft, onClose }: { draft: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-6">
      <div className="bg-aura-surface border border-aura-border rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-aura-border">
          <span className="font-medium text-white flex items-center gap-2">
            <Mail className="w-4 h-4 text-aura-accent" />
            AURA-Drafted Reply
          </span>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <pre className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed font-code">
            {draft}
          </pre>
        </div>

        <div className="flex gap-3 p-4 border-t border-aura-border">
          <button
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-aura-accent text-aura-bg rounded-xl text-sm font-medium hover:bg-aura-accent/90 transition-colors"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied!' : 'Copy to clipboard'}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 bg-aura-surface2 border border-aura-border text-slate-300 rounded-xl text-sm hover:border-slate-500 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export const EmailInbox = () => {
  const [config, setConfig]       = useState<EmailConfig | null | undefined>(undefined);
  const [emails, setEmails]       = useState<EmailItem[]>([]);
  const [syncing, setSyncing]     = useState(false);
  const [loading, setLoading]     = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncMsg, setSyncMsg]     = useState('');
  const [draftText, setDraftText] = useState('');
  const [drafting, setDrafting]   = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const navigate = useNavigate();

  const fetchConfig = useCallback(async () => {
    try {
      const res = await apiFetch('/api/email/config');
      if (!res.ok) throw new Error('Failed to load config');
      const data = await res.json();
      setConfig(data);
    } catch {
      setConfig(null);
    }
  }, []);

  const fetchEmails = useCallback(async () => {
    try {
      const res = await apiFetch('/api/email/inbox');
      if (!res.ok) throw new Error('Failed to load inbox');
      const data = await res.json();
      setEmails(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setLoadError(e.message ?? 'Could not load emails');
      setEmails([]);
    }
  }, []);

  useEffect(() => {
    Promise.all([fetchConfig(), fetchEmails()]).finally(() => setLoading(false));
  }, [fetchConfig, fetchEmails]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await apiFetch('/api/email/sync', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setSyncMsg(`Fetched ${d.fetched} emails — ${d.created} new imported.`);
      await fetchEmails();
    } catch (e: any) {
      setSyncMsg(`Error: ${e.message}`);
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMsg(''), 4000);
    }
  };

  const handleDraftReply = async (nodeId: string) => {
    setDrafting(nodeId);
    try {
      const res = await apiFetch('/api/email/draft-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setDraftText(d.draft);
    } catch (e: any) {
      alert(`Draft failed: ${e.message}`);
    } finally {
      setDrafting(null);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Disconnect your email account? Your imported emails will remain in memory.')) return;
    await apiFetch('/api/email/config', { method: 'DELETE' });
    setConfig(null);
    setShowSettings(false);
  };

  // Loading
  if (loading || config === undefined) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-aura-accent animate-spin" />
      </div>
    );
  }

  // Load error (API unreachable while config exists)
  if (loadError && config) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertCircle className="w-10 h-10 text-rose-400" />
        <p className="text-slate-300 font-medium">Could not load inbox</p>
        <p className="text-slate-500 text-sm">{loadError}</p>
        <button
          onClick={() => { setLoadError(''); setLoading(true); Promise.all([fetchConfig(), fetchEmails()]).finally(() => setLoading(false)); }}
          className="mt-2 px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-semibold hover:bg-aura-accent/90 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  // Not configured — show setup form
  if (!config) {
    return <SetupForm onSaved={async () => { await fetchConfig(); await fetchEmails(); }} />;
  }

  // Settings panel (reconfigure)
  if (showSettings) {
    return (
      <div className="h-full overflow-y-auto p-6 space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setShowSettings(false)} className="text-slate-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
          <h2 className="text-lg font-display font-bold text-white">Email Settings</h2>
        </div>

        <div className="glass-panel p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-aura-accent/10 flex items-center justify-center">
              <Mail className="w-4 h-4 text-aura-accent" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-200">{config.username}</p>
              <p className="text-xs text-slate-500">{config.host}:{config.port}</p>
            </div>
          </div>
          {config.last_sync && (
            <p className="text-xs text-slate-500">
              Last synced: {new Date(config.last_sync).toLocaleString()}
            </p>
          )}
          <button
            onClick={handleDisconnect}
            className="w-full px-4 py-2.5 text-sm text-rose-400 border border-rose-500/30 bg-rose-500/10 rounded-xl hover:bg-rose-500/20 transition-colors"
          >
            Disconnect email account
          </button>
        </div>
      </div>
    );
  }

  // Main inbox view
  const highPriority = emails.filter(e => e.priority === 'high');
  const rest         = emails.filter(e => e.priority !== 'high');

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-aura-border flex items-center gap-3 shrink-0">
        <Mail className="w-5 h-5 text-aura-accent" />
        <h2 className="text-lg font-display font-bold text-white">Email Inbox</h2>
        <span className="text-xs font-code text-slate-500 ml-auto">
          {emails.length} email{emails.length !== 1 ? 's' : ''} · {config.username}
        </span>

        {syncMsg && (
          <span className="text-xs text-aura-accent">{syncMsg}</span>
        )}

        <button
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-aura-surface2 border border-aura-border text-slate-300 rounded-lg hover:border-aura-accent/40 hover:text-aura-accent transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>

        <button
          onClick={() => setShowSettings(true)}
          className="p-1.5 text-slate-500 hover:text-aura-accent transition-colors rounded-lg hover:bg-aura-surface2"
        >
          <Settings2 className="w-4 h-4" />
        </button>
      </div>

      {/* Email list */}
      <div className="flex-1 overflow-y-auto p-6 space-y-3">
        {emails.length === 0 ? (
          <div className="flex items-center justify-center h-48 text-slate-500">
            <div className="text-center">
              <Mail className="w-12 h-12 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No emails imported yet.</p>
              <p className="text-xs text-slate-600 mt-1">Click "Sync now" to fetch your latest emails.</p>
            </div>
          </div>
        ) : (
          <>
            {highPriority.length > 0 && (
              <div>
                <h3 className="text-xs font-code text-rose-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5" />
                  High Priority ({highPriority.length})
                </h3>
                <div className="space-y-2">
                  {highPriority.map(e => (
                    <EmailCard
                      key={e.id}
                      email={e}
                      onChatAbout={id => navigate('/', { state: { preloadContext: id } })}
                      onDraftReply={handleDraftReply}
                    />
                  ))}
                </div>
              </div>
            )}

            {rest.length > 0 && (
              <div>
                {highPriority.length > 0 && (
                  <h3 className="text-xs font-code text-slate-500 uppercase tracking-widest mb-3 mt-5">
                    Other ({rest.length})
                  </h3>
                )}
                <div className="space-y-2">
                  {rest.map(e => (
                    <EmailCard
                      key={e.id}
                      email={e}
                      onChatAbout={id => navigate('/', { state: { preloadContext: id } })}
                      onDraftReply={handleDraftReply}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Draft modal */}
      {draftText && (
        <DraftModal draft={draftText} onClose={() => setDraftText('')} />
      )}

      {/* Drafting overlay */}
      {drafting && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 flex items-center justify-center">
          <div className="flex items-center gap-3 bg-aura-surface border border-aura-border rounded-2xl px-6 py-4">
            <Loader2 className="w-5 h-5 text-aura-accent animate-spin" />
            <span className="text-sm text-slate-200">AURA is drafting your reply…</span>
          </div>
        </div>
      )}
    </div>
  );
};
