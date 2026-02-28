import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  Search, MessageSquare, Share2, Calendar, Activity,
  Database, Settings, User, X, ChevronRight,
  Lightbulb, Briefcase, CheckSquare, FileText,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Result {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  action: () => void;
  category: 'navigate' | 'memory' | 'session' | 'conversation';
}

const NAV_ROUTES = [
  { label: 'Chat',            path: '/',         icon: <MessageSquare className="w-4 h-4" /> },
  { label: 'Knowledge Graph', path: '/graph',    icon: <Share2 className="w-4 h-4" /> },
  { label: 'Daily Briefing',  path: '/briefing', icon: <Calendar className="w-4 h-4" /> },
  { label: 'Agent Logs',      path: '/logs',     icon: <Activity className="w-4 h-4" /> },
  { label: 'Memory',          path: '/memory',   icon: <Database className="w-4 h-4" /> },
  { label: 'Profile',         path: '/profile',  icon: <User className="w-4 h-4" /> },
  { label: 'Settings',        path: '/settings', icon: <Settings className="w-4 h-4" /> },
];

const NODE_ICON: Record<string, React.ReactNode> = {
  person:   <User className="w-4 h-4 text-indigo-400" />,
  project:  <Briefcase className="w-4 h-4 text-emerald-400" />,
  idea:     <Lightbulb className="w-4 h-4 text-amber-400" />,
  task:     <CheckSquare className="w-4 h-4 text-red-400" />,
  file:     <FileText className="w-4 h-4 text-sky-400" />,
};

export const CommandPalette = ({ isOpen, onClose }: CommandPaletteProps) => {
  const [query, setQuery] = useState('');
  const [nodes, setNodes] = useState<any[]>([]);
  const [semanticNodes, setSemanticNodes] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [convResults, setConvResults] = useState<any[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Load base data once on open
  useEffect(() => {
    if (!isOpen) { setQuery(''); setActiveIndex(0); setConvResults([]); setSemanticNodes([]); return; }
    setTimeout(() => inputRef.current?.focus(), 50);

    // Load a small set for instant display when no query
    apiFetch('/api/memory/nodes?limit=20').then(r => r.json())
      .then(d => setNodes(d.nodes ?? d)).catch(() => {});
    apiFetch('/api/sessions?limit=50').then(r => r.json())
      .then(d => setSessions(d.sessions ?? d)).catch(() => {});
  }, [isOpen]);

  // Debounced semantic + conversation search
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = query.trim();
    if (q.length < 2) { setConvResults([]); setSemanticNodes([]); return; }
    searchTimer.current = setTimeout(() => {
      // Semantic memory search
      apiFetch('/api/memory/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, limit: 6 }),
      }).then(r => r.json())
        .then(d => setSemanticNodes(Array.isArray(d) ? d : []))
        .catch(() => {});

      // Conversation full-text search
      apiFetch(`/api/conversations/search?q=${encodeURIComponent(q)}`)
        .then(r => r.json())
        .then(d => setConvResults(Array.isArray(d) ? d : []))
        .catch(() => {});
    }, 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [query]);

  const go = useCallback((path: string) => { navigate(path); onClose(); }, [navigate, onClose]);

  // Build filtered results
  const results: Result[] = [];
  const q = query.toLowerCase().trim();

  // Navigation routes
  const matchedNav = NAV_ROUTES.filter(r => !q || r.label.toLowerCase().includes(q));
  for (const r of matchedNav) {
    results.push({
      id: `nav:${r.path}`,
      label: r.label,
      sublabel: 'Navigate',
      icon: r.icon,
      action: () => go(r.path),
      category: 'navigate',
    });
  }

  // Memory nodes — use semantic results when searching, base nodes when idle
  const matchedNodes = q.length >= 2 ? semanticNodes : nodes.slice(0, 4);
  for (const n of matchedNodes) {
    results.push({
      id: `node:${n.id}`,
      label: n.id,
      sublabel: n.content.slice(0, 60),
      icon: NODE_ICON[n.type] ?? <Database className="w-4 h-4 text-slate-400" />,
      action: () => go('/memory'),
      category: 'memory',
    });
  }

  // Sessions
  const matchedSessions = q
    ? sessions.filter(s => s.name.toLowerCase().includes(q)).slice(0, 4)
    : sessions.slice(0, 3);
  for (const s of matchedSessions) {
    results.push({
      id: `session:${s.id}`,
      label: s.name,
      sublabel: 'Open chat session',
      icon: <MessageSquare className="w-4 h-4 text-aura-accent" />,
      action: () => { sessionStorage.setItem('aura_open_session', s.id); go('/'); },
      category: 'session',
    });
  }

  // Conversation message search (only when query is long enough)
  for (const c of convResults.slice(0, 5)) {
    results.push({
      id: `conv:${c.id}`,
      label: c.session_name,
      sublabel: c.snippet,
      icon: <MessageSquare className="w-4 h-4 text-slate-400" />,
      action: () => { sessionStorage.setItem('aura_open_session', c.session_id); go('/'); },
      category: 'conversation',
    });
  }

  // Clamp active index
  const clampedIndex = Math.min(activeIndex, Math.max(0, results.length - 1));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex(i => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIndex(i => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && results[clampedIndex]) { results[clampedIndex].action(); }
  };

  // Scroll active item into view
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-index="${clampedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [clampedIndex]);

  // Reset active index when query changes
  useEffect(() => { setActiveIndex(0); }, [query]);

  const CATEGORY_LABELS: Record<Result['category'], string> = {
    navigate: 'Navigation',
    memory: 'Memory',
    session: 'Sessions',
    conversation: 'In Conversations',
  };

  let lastCategory: Result['category'] | null = null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4"
          onClick={onClose}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Panel */}
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="relative w-full max-w-xl glass-panel overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Input row */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-aura-border">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search memory, sessions, or navigate…"
                className="flex-1 bg-transparent text-slate-200 placeholder:text-slate-500 text-sm outline-none"
              />
              {query && (
                <button onClick={() => setQuery('')} className="text-slate-500 hover:text-white transition-colors">
                  <X className="w-4 h-4" />
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center text-[10px] font-code text-slate-600 border border-slate-700 rounded px-1.5 py-0.5">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div ref={listRef} className="max-h-80 overflow-y-auto custom-scrollbar py-1">
              {results.length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-slate-500">
                  No results for "{query}"
                </div>
              )}
              {results.map((r, i) => {
                const showHeader = r.category !== lastCategory;
                lastCategory = r.category;
                return (
                  <React.Fragment key={r.id}>
                    {showHeader && (
                      <div className="px-4 pt-3 pb-1 text-[10px] font-code text-slate-600 uppercase tracking-widest">
                        {CATEGORY_LABELS[r.category]}
                      </div>
                    )}
                    <button
                      data-index={i}
                      onClick={r.action}
                      onMouseEnter={() => setActiveIndex(i)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                        i === clampedIndex ? 'bg-aura-accent/10 text-white' : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="shrink-0">{r.icon}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium truncate">{r.label}</span>
                        {r.sublabel && (
                          <span className="block text-xs text-slate-500 truncate">{r.sublabel}</span>
                        )}
                      </span>
                      {i === clampedIndex && <ChevronRight className="w-3.5 h-3.5 text-aura-accent shrink-0" />}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Footer hint */}
            <div className="px-4 py-2 border-t border-aura-border flex items-center gap-4 text-[10px] font-code text-slate-600">
              <span><kbd className="border border-slate-700 rounded px-1">↑↓</kbd> navigate</span>
              <span><kbd className="border border-slate-700 rounded px-1">↵</kbd> select</span>
              <span><kbd className="border border-slate-700 rounded px-1">esc</kbd> close</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
