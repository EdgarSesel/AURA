import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Activity, Clock, ChevronRight, ChevronLeft, Sparkles, Bot, User, Trash2 } from 'lucide-react';
import { Message } from '../types';
import { apiFetch } from '../lib/api';
import { ConfirmDialog } from './ConfirmDialog';

export const AgentLogs = () => {
  const [logs, setLogs] = useState<Message[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchLogs = useCallback((p = 1) => {
    apiFetch(`/api/conversations?page=${p}&limit=20`)
      .then(res => res.json())
      .then(data => {
        const rawLogs = data.logs ?? data;
        setLogs(rawLogs.map((m: any) => ({
          ...m,
          thought_log: JSON.parse(m.thought_log || '[]')
        })).reverse()); // Show newest first within page
        setTotalPages(data.pages ?? 1);
        setTotal(data.total ?? rawLogs.length);
      });
  }, []);

  useEffect(() => {
    fetchLogs(page);
  }, [fetchLogs, page]);

  const handleClearLogs = async () => {
    await apiFetch('/api/conversations', { method: 'DELETE' });
    setPage(1);
    fetchLogs(1);
  };

  return (
    <div className="h-full p-6 flex flex-col space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Activity className="text-aura-accent" />
            Agent Thought Logs
          </h2>
          <p className="text-slate-400 text-sm">
            Transparent history of AURA's reasoning and tool usage
            {total > 0 && <span className="ml-2 text-slate-600">— {total} total entries</span>}
          </p>
        </div>
        <button
          onClick={() => setConfirmOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 text-rose-500 border border-rose-500/20 rounded-lg hover:bg-rose-500 hover:text-white transition-all text-sm font-bold"
        >
          <Trash2 className="w-4 h-4" />
          Clear History
        </button>
      </header>

      <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar pr-2">
        {logs.map((log) => (
          <motion.div
            key={log.id}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            className="glass-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-aura-border pb-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${log.role === 'user' ? 'bg-aura-accent2/10 text-aura-accent2' : 'bg-aura-accent/10 text-aura-accent'}`}>
                  {log.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-code text-slate-500 uppercase tracking-widest">{log.role}</div>
                  <div className="text-sm font-medium text-slate-300 line-clamp-1 max-w-xl">{log.content}</div>
                </div>
              </div>
              <div className="text-[10px] font-code text-slate-600 flex items-center gap-2">
                <Clock className="w-3 h-3" />
                {new Date(log.created_at).toLocaleString()}
              </div>
            </div>

            {log.thought_log && log.thought_log.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-aura-accent opacity-70">
                  <Sparkles className="w-3 h-3" />
                  Execution Steps
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {log.thought_log.map((thought, i) => (
                    <div key={i} className="text-xs font-code text-slate-400 flex items-center gap-2 bg-white/5 p-2 rounded-md">
                      <ChevronRight className="w-3 h-3 text-aura-accent shrink-0" />
                      {thought}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs font-code text-slate-600 italic">No detailed thought log for this interaction.</div>
            )}
          </motion.div>
        ))}

        {logs.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-slate-600">
            <Activity className="w-12 h-12 mb-4 opacity-20" />
            <p>No agent logs available yet.</p>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-2 border-t border-aura-border">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            Prev
          </button>
          <span className="text-xs font-code text-slate-500">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Clear History"
        message="Are you sure you want to clear all agent thought logs? This will delete your conversation history."
        confirmLabel="Clear All"
        destructive
        onConfirm={handleClearLogs}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
