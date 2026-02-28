import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar,
  Clock,
  CheckCircle2,
  TrendingUp,
  Sparkles,
  Loader2,
  Zap,
  RefreshCw,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../lib/api';

interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  location?: string;
  allDay: boolean;
}

export const DailyBriefing = () => {
  const [briefing, setBriefing] = useState<any>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [calEvents, setCalEvents] = useState<CalendarEvent[]>([]);
  const [calConnected, setCalConnected] = useState(false);

  const fetchBriefing = useCallback(async (forceRefresh = false) => {
    setIsRefreshing(true);
    try {
      const url = forceRefresh ? '/api/briefing?refresh=1' : '/api/briefing';
      const data = await apiFetch(url).then(r => r.json());
      setBriefing(data);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchBriefing();
    apiFetch('/api/calendar/events?days=7')
      .then(r => r.json())
      .then((data: { events: CalendarEvent[]; connected: boolean }) => {
        setCalEvents(data.events ?? []);
        setCalConnected(data.connected ?? false);
      })
      .catch(() => {});
  }, [fetchBriefing]);

  const updateTask = async (id: string, status: string, priority: string) => {
    await apiFetch('/api/memory/nodes/status', {
      method: 'POST',
      body: JSON.stringify({ id, status, priority }),
    });
    fetchBriefing();
  };

  if (!briefing) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Sparkles className="w-10 h-10 text-aura-accent animate-pulse" />
          <p className="text-slate-400 font-code text-sm animate-pulse">Generating your daily briefing...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="p-8 space-y-6">

        {/* Header */}
        <header className="flex items-end justify-between">
          <div>
            <div className="text-aura-accent font-code text-xs tracking-widest uppercase mb-2 flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5" />
              Daily Briefing
            </div>
            <h1 className="text-3xl font-display font-extrabold text-white">
              {format(new Date(briefing.date), 'EEEE, MMMM do')}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-slate-500 text-xs flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {format(new Date(briefing.date), 'hh:mm a')}
            </span>
            <button
              onClick={() => fetchBriefing(true)}
              disabled={isRefreshing}
              className="flex items-center gap-2 px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-slate-300 hover:border-aura-accent hover:text-aura-accent transition-all text-sm font-medium disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </header>

        {/* Summary banner */}
        <div className="glass-panel p-6 border-l-4 border-l-aura-accent relative overflow-hidden">
          <div className="absolute -top-4 -right-4 opacity-5">
            <Sparkles className="w-32 h-32 text-aura-accent" />
          </div>
          <p className="text-slate-200 leading-relaxed relative z-10 text-base italic">
            "{briefing.summary}"
          </p>
        </div>

        {/* Main grid — 3 columns on large screens */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">

          {/* Priority Tasks */}
          <div className="md:col-span-1 glass-panel p-6 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-aura-accent3" />
              Priority Focus
            </h3>
            <div className="space-y-2">
              {briefing.tasks.map((task: any) => (
                <div key={task.id} className="bg-aura-surface2/60 border border-aura-border rounded-xl p-3 flex items-center justify-between group hover:border-aura-accent/30 transition-all">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="text-[10px] font-bold uppercase shrink-0 px-1.5 py-0.5 rounded"
                      style={{
                        color: task.priority === 'high' ? '#ef4444' : task.priority === 'medium' ? '#f59e0b' : '#10b981',
                        background: task.priority === 'high' ? 'rgba(239,68,68,0.1)' : task.priority === 'medium' ? 'rgba(245,158,11,0.1)' : 'rgba(16,185,129,0.1)',
                      }}
                    >
                      {task.priority}
                    </span>
                    <span className={`text-sm text-slate-200 truncate ${task.status === 'completed' ? 'line-through opacity-40' : ''}`}>
                      {task.title}
                    </span>
                  </div>
                  <select
                    value={task.status}
                    onChange={e => updateTask(task.id, e.target.value, task.priority)}
                    className="bg-aura-bg/50 border border-aura-border rounded px-2 py-0.5 text-[10px] text-slate-400 outline-none shrink-0 ml-2"
                  >
                    <option value="pending">Pending</option>
                    <option value="in-progress">Active</option>
                    <option value="completed">Done</option>
                  </select>
                </div>
              ))}
              {briefing.tasks.length === 0 && (
                <p className="text-sm text-slate-500 italic p-3 border border-dashed border-aura-border rounded-xl">
                  No tasks tracked yet. Chat with AURA to add some.
                </p>
              )}
            </div>
          </div>

          {/* Today's Schedule (only shown when Google Calendar is connected) */}
          {calConnected && (
            <div className="glass-panel p-6 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-violet-400" />
                Upcoming Schedule
              </h3>
              {calEvents.length === 0 ? (
                <p className="text-sm text-slate-500 italic p-3 border border-dashed border-aura-border rounded-xl">
                  No events in the next 7 days.
                </p>
              ) : (
                <div className="space-y-2">
                  {calEvents.map((ev, i) => (
                    <motion.div
                      key={ev.id}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="flex items-start gap-3 p-3 bg-aura-surface2/60 border border-aura-border rounded-xl hover:border-violet-500/30 transition-colors"
                    >
                      <div className="shrink-0 w-1.5 h-1.5 rounded-full bg-violet-400 mt-1.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-200 font-medium truncate">{ev.summary}</p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <span className="text-[11px] font-code text-slate-500">{ev.start}</span>
                          {ev.location && (
                            <span className="flex items-center gap-1 text-[11px] text-slate-600 truncate">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              {ev.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AURA Insights */}
          <div className="glass-panel p-6 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-aura-accent2" />
              AURA Insights
            </h3>
            <div className="space-y-3">
              {briefing.insights.map((insight: string, i: number) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className="flex gap-3 p-3 bg-aura-surface2/40 border border-aura-border rounded-xl"
                >
                  <ArrowRight className="w-3.5 h-3.5 text-aura-accent shrink-0 mt-0.5" />
                  <p className="text-sm text-slate-400 leading-relaxed">{insight}</p>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Predictions */}
          <div className="glass-panel p-6 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-aura-accent" />
              Predictive Analysis
            </h3>
            <div className="space-y-3">
              {briefing.predictions?.map((prediction: string, i: number) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 + i * 0.08 }}
                  className="p-3 bg-aura-accent/5 border border-aura-accent/15 rounded-xl text-sm text-slate-300 leading-relaxed"
                >
                  {prediction}
                </motion.div>
              ))}
            </div>
          </div>

        </div>

        {/* Start Day CTA */}
        <div className="flex justify-center pt-2 pb-4">
          <button
            onClick={async () => {
              for (const task of briefing.tasks) {
                if (task.status === 'pending') {
                  await updateTask(task.id, 'in-progress', task.priority);
                }
              }
            }}
            className="flex items-center gap-2 px-10 py-3.5 bg-aura-accent text-aura-bg font-bold rounded-full hover:scale-105 active:scale-95 transition-all shadow-[0_0_24px_rgba(0,212,255,0.25)]"
          >
            <Sparkles className="w-5 h-5" />
            Start My Day
          </button>
        </div>

      </div>
    </div>
  );
};
