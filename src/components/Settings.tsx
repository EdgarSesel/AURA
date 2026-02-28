import React, { useState, useEffect, useRef } from 'react';
import { Settings as SettingsIcon, Cpu, Bell, BellOff, Database, Trash2, Save, Loader2, CheckCircle, Palette, Download, Upload, Zap, Link2, Link2Off, Calendar, MapPin, HardDrive, KeyRound, Eye, EyeOff, X } from 'lucide-react';
import { SyncPanel } from './Sync';
import { apiFetch } from '../lib/api';
import { isPushSupported, getPushPermission, subscribeToPush, unsubscribeFromPush, isPushSubscribed } from '../lib/push';
import { ConfirmDialog } from './ConfirmDialog';
import { useTheme, THEME_PRESETS } from '../context/ThemeContext';

const DEFAULT_SETTINGS = {
  model: 'llama-3.3-70b-versatile',
  dynamicRouting: 'true',
  predictiveAnalysis: 'true',
  notifications: 'true',
  autoSave: 'true',
};

export const Settings = () => {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importDone, setImportDone] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [quota, setQuota] = useState<{ provider: string; tokens_used: number }[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<{ configured: boolean; connected: boolean }>({ configured: false, connected: false });
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushPermission, setPushPermission] = useState<ReturnType<typeof getPushPermission>>('default');
  const [locationCity, setLocationCity] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationSaving, setLocationSaving] = useState(false);

  const { themeId, customAccent, applyPreset, applyCustomAccent } = useTheme();

  // ── API Keys state ─────────────────────────────────────────────────────────
  const [apiKeyConfig, setApiKeyConfig] = useState<Record<string, boolean>>({});
  const [apiKeyInputs, setApiKeyInputs] = useState<Record<string, string>>({ groq: '', openrouter: '', gemini: '' });
  const [apiKeyVisible, setApiKeyVisible] = useState<Record<string, boolean>>({});
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [apiKeySaved, setApiKeySaved] = useState(false);

  const fetchApiKeyConfig = () => {
    apiFetch('/api/admin/api-keys')
      .then(r => r.json())
      .then((data: Record<string, boolean>) => setApiKeyConfig(data))
      .catch(() => {});
  };

  const handleSaveApiKeys = async () => {
    setApiKeySaving(true);
    try {
      const payload: Record<string, string> = {};
      for (const [k, v] of Object.entries(apiKeyInputs)) {
        if (v.trim()) payload[k] = v.trim();
      }
      if (Object.keys(payload).length === 0) return;
      await apiFetch('/api/admin/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setApiKeyInputs({ groq: '', openrouter: '', gemini: '' });
      fetchApiKeyConfig();
      setApiKeySaved(true);
      setTimeout(() => setApiKeySaved(false), 2500);
    } finally {
      setApiKeySaving(false);
    }
  };

  const handleDeleteApiKey = async (provider: string) => {
    await apiFetch(`/api/admin/api-keys/${provider}`, { method: 'DELETE' });
    fetchApiKeyConfig();
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const res = await apiFetch('/api/export');
      const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aura-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await apiFetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      setImportDone(true);
      setTimeout(() => setImportDone(false), 3000);
    } catch {
      alert('Import failed — make sure the file is a valid AURA export.');
    } finally {
      setIsImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  useEffect(() => {
    apiFetch('/api/settings')
      .then(r => r.json())
      .then((data: Record<string, string>) => {
        if (Object.keys(data).length > 0) {
          setSettings(prev => ({ ...prev, ...data }));
        }
      })
      .catch(() => {});

    apiFetch('/api/quota')
      .then(r => r.json())
      .then((data: { provider: string; tokens_used: number }[]) => setQuota(data))
      .catch(() => {});

    apiFetch('/api/calendar/status')
      .then(r => r.json())
      .then((data: { configured: boolean; connected: boolean }) => setCalendarStatus(data))
      .catch(() => {});

    // Push notification state
    setPushPermission(getPushPermission());
    isPushSubscribed().then(setPushSubscribed).catch(() => {});

    // Location
    apiFetch('/api/settings').then(r => r.json()).then((d: Record<string, string>) => {
      if (d['location_name']) setLocationName(d['location_name']);
    }).catch(() => {});

    fetchApiKeyConfig();
  }, []);

  const toggle = (key: keyof typeof DEFAULT_SETTINGS) =>
    setSettings(prev => ({ ...prev, [key]: prev[key] === 'true' ? 'false' : 'true' }));

  const handleConnectCalendar = async () => {
    setCalendarLoading(true);
    try {
      const res = await apiFetch('/api/calendar/auth-url');
      const { url, error } = await res.json();
      if (error) { alert(error); return; }
      window.location.href = url;
    } finally {
      setCalendarLoading(false);
    }
  };

  const handleTogglePush = async () => {
    if (!isPushSupported()) return;
    setPushLoading(true);
    try {
      if (pushSubscribed) {
        await unsubscribeFromPush();
        setPushSubscribed(false);
        setPushPermission(getPushPermission());
      } else {
        const ok = await subscribeToPush();
        setPushSubscribed(ok);
        setPushPermission(getPushPermission());
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    setCalendarLoading(true);
    try {
      await apiFetch('/api/calendar/disconnect', { method: 'DELETE' });
      setCalendarStatus(prev => ({ ...prev, connected: false }));
    } finally {
      setCalendarLoading(false);
    }
  };

  const handleSetLocation = async () => {
    if (!locationCity.trim() || locationSaving) return;
    setLocationSaving(true);
    try {
      const res = await apiFetch('/api/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: locationCity.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setLocationName(data.name);
        setLocationCity('');
      }
    } finally {
      setLocationSaving(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        body: JSON.stringify(settings),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    await apiFetch('/api/reset', { method: 'DELETE' });
    window.location.href = '/';
  };

  const Toggle = ({ k }: { k: keyof typeof DEFAULT_SETTINGS }) => (
    <button
      onClick={() => toggle(k)}
      className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${settings[k] === 'true' ? 'bg-aura-accent' : 'bg-slate-700'}`}
    >
      <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${settings[k] === 'true' ? 'left-6' : 'left-1'}`} />
    </button>
  );

  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="p-8 max-w-5xl mx-auto space-y-6">

        <header className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
              <SettingsIcon className="text-aura-accent" />
              Settings
            </h2>
            <p className="text-slate-400 text-sm mt-1">Configure your AURA workspace</p>
          </div>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-2 px-5 py-2.5 bg-aura-accent text-aura-bg font-bold rounded-xl hover:bg-aura-accent/90 transition-all disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saved ? 'Saved!' : 'Save Settings'}
          </button>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* AI Engine */}
          <section className="glass-panel p-6 space-y-5">
            <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
              <Cpu className="w-4 h-4" />
              AI Engine
            </h3>
            <div className="space-y-5">
              <div>
                <div className="text-slate-200 font-medium text-sm mb-1">Primary Model</div>
                <div className="text-xs text-slate-500 mb-2">The reasoning engine used for complex tasks</div>
                <select
                  value={settings.model}
                  onChange={e => setSettings(s => ({ ...s, model: e.target.value }))}
                  className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-3 py-2 text-sm text-slate-200 outline-none focus:border-aura-accent transition-colors"
                >
                  <option value="llama-3.3-70b-versatile">Llama 3.3 70B Versatile — Best (default)</option>
                  <option value="llama-3.1-8b-instant">Llama 3.1 8B Instant — Fast</option>
                </select>
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium text-sm">Dynamic Routing</div>
                  <div className="text-xs text-slate-500">Auto-select model based on task complexity</div>
                </div>
                <Toggle k="dynamicRouting" />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium text-sm">Predictive Analysis</div>
                  <div className="text-xs text-slate-500">Analyze files and schedules for future insights</div>
                </div>
                <Toggle k="predictiveAnalysis" />
              </div>
            </div>

            {quota.length > 0 && (
              <div className="pt-4 border-t border-aura-border space-y-3">
                <div className="flex items-center gap-2 text-[10px] font-code text-slate-500 uppercase tracking-widest">
                  <Zap className="w-3 h-3" />
                  Today's Token Usage
                </div>
                {quota.map(q => {
                  const limit = 100_000;
                  const pct = Math.min(100, Math.round((q.tokens_used / limit) * 100));
                  return (
                    <div key={q.provider} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400 capitalize">{q.provider}</span>
                        <span className="font-code text-slate-500">{q.tokens_used.toLocaleString()} tokens</span>
                      </div>
                      <div className="w-full h-1.5 bg-aura-surface2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${pct >= 80 ? 'bg-rose-500' : pct >= 50 ? 'bg-amber-500' : 'bg-aura-accent'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <p className="text-[10px] text-slate-600">~100k token daily estimate per provider</p>
              </div>
            )}
          </section>

          {/* Preferences */}
          <section className="glass-panel p-6 space-y-5">
            <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
              <Bell className="w-4 h-4" />
              Preferences
            </h3>
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium text-sm">Proactive Notifications</div>
                  <div className="text-xs text-slate-500">Allow AURA to surface insights proactively</div>
                </div>
                <Toggle k="notifications" />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium text-sm">Auto-save Memory</div>
                  <div className="text-xs text-slate-500">Automatically store new insights to your graph</div>
                </div>
                <Toggle k="autoSave" />
              </div>

              {/* Browser push notifications */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-200 font-medium text-sm flex items-center gap-2">
                    Browser Notifications
                    {pushSubscribed && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/25">On</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {pushPermission === 'denied'
                      ? 'Blocked by browser — reset permission in browser settings'
                      : pushSubscribed
                      ? 'Receiving alerts even when AURA is in the background'
                      : 'Get alerts for new memories and stale tasks'}
                  </div>
                </div>
                {pushPermission !== 'denied' && isPushSupported() && (
                  <button
                    onClick={handleTogglePush}
                    disabled={pushLoading}
                    className={`w-10 h-5 rounded-full transition-colors relative shrink-0 disabled:opacity-50 ${pushSubscribed ? 'bg-aura-accent' : 'bg-slate-700'}`}
                  >
                    {pushLoading
                      ? <Loader2 className="w-3 h-3 animate-spin absolute top-1 left-3.5 text-white" />
                      : <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${pushSubscribed ? 'left-6' : 'left-1'}`} />
                    }
                  </button>
                )}
                {(pushPermission === 'denied' || !isPushSupported()) && (
                  <BellOff className="w-4 h-4 text-slate-600 shrink-0" />
                )}
              </div>
            </div>
          </section>
        </div>

        {/* API Keys */}
        <section className="glass-panel p-6 space-y-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
            <KeyRound className="w-4 h-4" />
            API Keys
          </h3>
          <p className="text-xs text-slate-500">
            Enter your own provider keys. They are encrypted (AES-256-GCM) before storage and never exposed in plaintext.
            Leave a field blank to keep the existing key. Falls back to the server's .env if no key is saved.
          </p>

          {(['groq', 'openrouter', 'gemini'] as const).map(provider => {
            const configured = apiKeyConfig[provider];
            const labelMap: Record<string, string> = { groq: 'Groq', openrouter: 'OpenRouter', gemini: 'Google Gemini' };
            const placeholderMap: Record<string, string> = { groq: 'gsk_…', openrouter: 'sk-or-…', gemini: 'AIza…' };
            const isVisible = apiKeyVisible[provider];
            return (
              <div key={provider} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-200 flex items-center gap-2">
                    {labelMap[provider]}
                    {configured && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/25">
                        Configured
                      </span>
                    )}
                  </label>
                  {configured && (
                    <button
                      onClick={() => handleDeleteApiKey(provider)}
                      title="Remove key"
                      className="text-slate-500 hover:text-rose-400 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={isVisible ? 'text' : 'password'}
                      value={apiKeyInputs[provider]}
                      onChange={e => setApiKeyInputs(prev => ({ ...prev, [provider]: e.target.value }))}
                      placeholder={configured ? '••••••••••••  (key already set)' : placeholderMap[provider]}
                      className="w-full bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent transition-colors pr-9 font-code"
                    />
                    <button
                      type="button"
                      onClick={() => setApiKeyVisible(prev => ({ ...prev, [provider]: !prev[provider] }))}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                    >
                      {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex justify-end pt-2">
            <button
              onClick={handleSaveApiKeys}
              disabled={apiKeySaving || Object.values(apiKeyInputs).every(v => !v.trim())}
              className="flex items-center gap-2 px-4 py-2 bg-aura-accent/10 text-aura-accent border border-aura-accent/20 rounded-lg text-sm font-medium hover:bg-aura-accent/20 transition-all disabled:opacity-40"
            >
              {apiKeySaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : apiKeySaved ? <CheckCircle className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {apiKeySaved ? 'Saved!' : 'Save Keys'}
            </button>
          </div>
        </section>

        {/* Integrations */}
        <section className="glass-panel p-6 space-y-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
            <Link2 className="w-4 h-4" />
            Integrations
          </h3>

          {/* Google Calendar */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-aura-surface2 border border-aura-border flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-slate-200 font-medium text-sm flex items-center gap-2">
                  Google Calendar
                  {calendarStatus.connected && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/25">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Connected
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {!calendarStatus.configured
                    ? 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env to enable'
                    : calendarStatus.connected
                    ? 'Your calendar events are injected into chat and briefings'
                    : 'Connect to inject upcoming events into AURA context'}
                </div>
              </div>
            </div>

            {calendarStatus.configured && (
              calendarStatus.connected ? (
                <button
                  onClick={handleDisconnectCalendar}
                  disabled={calendarLoading}
                  className="flex items-center gap-2 px-3 py-1.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-lg hover:bg-rose-500/20 transition-all text-xs font-medium disabled:opacity-50 shrink-0"
                >
                  {calendarLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2Off className="w-3.5 h-3.5" />}
                  Disconnect
                </button>
              ) : (
                <button
                  onClick={handleConnectCalendar}
                  disabled={calendarLoading}
                  className="flex items-center gap-2 px-3 py-1.5 bg-aura-accent/10 text-aura-accent border border-aura-accent/20 rounded-lg hover:bg-aura-accent/20 transition-all text-xs font-medium disabled:opacity-50 shrink-0"
                >
                  {calendarLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                  Connect
                </button>
              )
            )}
          </div>

          {/* Location / Weather */}
          <div className="flex items-center justify-between pt-4 border-t border-aura-border">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-aura-surface2 border border-aura-border flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <div className="text-slate-200 font-medium text-sm flex items-center gap-2">
                  Location
                  {locationName && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/25">{locationName}</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {locationName ? 'Weather context injected into chat and briefings' : 'Set your city for weather-aware briefings'}
                </div>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <input
                type="text"
                value={locationCity}
                onChange={e => setLocationCity(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSetLocation(); }}
                placeholder="City name…"
                className="w-32 bg-aura-bg border border-aura-border rounded-lg px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-aura-accent"
              />
              <button
                onClick={handleSetLocation}
                disabled={locationSaving || !locationCity.trim()}
                className="px-3 py-1.5 bg-aura-accent/10 text-aura-accent border border-aura-accent/20 rounded-lg text-xs font-medium hover:bg-aura-accent/20 transition-all disabled:opacity-50"
              >
                {locationSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Set'}
              </button>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section className="glass-panel p-6 space-y-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
            <Palette className="w-4 h-4" />
            Appearance
          </h3>

          <div>
            <div className="text-slate-200 font-medium text-sm mb-1">Color Theme</div>
            <div className="text-xs text-slate-500 mb-4">Choose a preset or set a custom accent color</div>
            <div className="flex flex-wrap gap-3">
              {THEME_PRESETS.map(preset => {
                const isActive = themeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => applyPreset(preset)}
                    title={preset.name}
                    className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border transition-all text-sm font-medium ${
                      isActive
                        ? 'border-aura-accent bg-aura-accent/10 text-white'
                        : 'border-aura-border bg-aura-surface2 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.vars['--color-aura-accent'] }}
                    />
                    {preset.name}
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-aura-accent ml-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-slate-200 font-medium text-sm mb-1">Custom Accent Color</div>
            <div className="text-xs text-slate-500 mb-3">Override the accent color with any color you like</div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <input
                  type="color"
                  value={customAccent}
                  onChange={e => applyCustomAccent(e.target.value)}
                  className="w-10 h-10 rounded-lg cursor-pointer border border-aura-border bg-transparent p-0.5"
                  title="Pick accent color"
                />
              </div>
              <input
                type="text"
                value={customAccent}
                onChange={e => {
                  const val = e.target.value;
                  if (/^#[0-9a-fA-F]{0,6}$/.test(val)) applyCustomAccent(val);
                }}
                className="w-32 bg-aura-surface2 border border-aura-border rounded-lg px-3 py-2 text-sm text-slate-200 font-code outline-none focus:border-aura-accent transition-colors"
                placeholder="#000000"
              />
              <span className="text-xs text-slate-500">
                {themeId === 'custom' ? 'Custom theme active' : `Based on ${THEME_PRESETS.find(p => p.id === themeId)?.name ?? 'Cyber'}`}
              </span>
            </div>
          </div>
        </section>

        {/* Data */}
        <section className="glass-panel p-6 space-y-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
            <Database className="w-4 h-4" />
            Data
          </h3>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <div className="text-slate-200 font-medium text-sm mb-1">Export</div>
              <div className="text-xs text-slate-500 mb-3">Download all your memory nodes, edges, and conversations as JSON</div>
              <button
                onClick={handleExport}
                disabled={isExporting}
                className="flex items-center gap-2 px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-slate-300 hover:text-white hover:border-aura-accent transition-all text-sm disabled:opacity-50"
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {isExporting ? 'Exporting…' : 'Export Data'}
              </button>
            </div>
            <div className="flex-1">
              <div className="text-slate-200 font-medium text-sm mb-1">Import</div>
              <div className="text-xs text-slate-500 mb-3">Restore from an AURA export file — existing data is preserved</div>
              <input ref={importInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
              <button
                onClick={() => importInputRef.current?.click()}
                disabled={isImporting}
                className="flex items-center gap-2 px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-slate-300 hover:text-white hover:border-aura-accent transition-all text-sm disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : importDone ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <Upload className="w-4 h-4" />}
                {isImporting ? 'Importing…' : importDone ? 'Imported!' : 'Import Data'}
              </button>
            </div>
          </div>
        </section>

        {/* Sync & Backup */}
        <section className="glass-panel p-6 space-y-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 pb-3 border-b border-aura-border">
            <HardDrive className="w-4 h-4" />
            Sync &amp; Backup
          </h3>
          <SyncPanel />
        </section>

        {/* Danger Zone */}
        <section className="glass-panel p-6 border border-rose-500/20">
          <h3 className="text-xs font-code text-rose-500 uppercase tracking-widest flex items-center gap-2 mb-4">
            <Database className="w-4 h-4" />
            Danger Zone
          </h3>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-slate-200 font-medium text-sm">Clear All Memory</div>
              <div className="text-xs text-slate-500">Permanently delete all nodes, edges, and conversation history</div>
            </div>
            <button
              onClick={() => setResetConfirm(true)}
              className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 text-rose-500 border border-rose-500/20 rounded-lg hover:bg-rose-500 hover:text-white transition-all text-sm font-bold"
            >
              <Trash2 className="w-4 h-4" />
              Reset AURA
            </button>
          </div>
        </section>

      </div>

      <ConfirmDialog
        open={resetConfirm}
        title="Reset AURA"
        message="Permanently delete ALL memories, conversations, and sessions? This cannot be undone."
        confirmLabel="Reset Everything"
        destructive
        onConfirm={handleReset}
        onCancel={() => setResetConfirm(false)}
      />
    </div>
  );
};
