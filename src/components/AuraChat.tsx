import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Bot, User, Sparkles, Loader2, ChevronRight, Paperclip, Plus, MessageSquare, Trash2, Brain, Briefcase, Lightbulb, CheckSquare, Calendar, FileText, Wrench, GitBranch, Link, Mic, MicOff, Volume2, VolumeX, ImageIcon, X as XIcon } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useHotkeys } from 'react-hotkeys-hook';
import { useLocation } from 'react-router-dom';
import { SYSTEM_INSTRUCTION } from '../constants';
import { apiFetch } from '../lib/api';
import { Message, UsedNode } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { ImageViewer } from './ImageViewer';

interface Session {
  id: string;
  name: string;
  focus: string;
  system_instruction: string;
  created_at: string;
}

const FOCUS_MODES_CLIENT = [
  { key: 'general',   label: 'General',    emoji: '⚡' },
  { key: 'research',  label: 'Research',   emoji: '🔬' },
  { key: 'planning',  label: 'Planning',   emoji: '📋' },
  { key: 'brainstorm',label: 'Brainstorm', emoji: '💡' },
  { key: 'review',    label: 'Review',     emoji: '🔍' },
];

const NODE_TYPE_COLOR: Record<string, string> = {
  person:   'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  project:  'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  idea:     'bg-amber-500/15 text-amber-300 border-amber-500/30',
  task:     'bg-red-500/15 text-red-300 border-red-500/30',
  event:    'bg-violet-500/15 text-violet-300 border-violet-500/30',
  file:     'bg-sky-500/15 text-sky-300 border-sky-500/30',
};
const NODE_TYPE_ICON: Record<string, React.ReactNode> = {
  person:   <User className="w-2.5 h-2.5" />,
  project:  <Briefcase className="w-2.5 h-2.5" />,
  idea:     <Lightbulb className="w-2.5 h-2.5" />,
  task:     <CheckSquare className="w-2.5 h-2.5" />,
  event:    <Calendar className="w-2.5 h-2.5" />,
  file:     <FileText className="w-2.5 h-2.5" />,
};

export const AuraChat = () => {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [thoughtLog, setThoughtLog] = useState<string[]>([]);
  const [nodeCount, setNodeCount] = useState(0);
  const [recentNodes, setRecentNodes] = useState<{id: string; type: string; content: string}[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [deleteSessionId, setDeleteSessionId] = useState<string | null>(null);
  const [activeFocus, setActiveFocus] = useState('general');
  const [toolActivity, setToolActivity] = useState<{ name: string; status: 'running' | 'done' | 'failed' } | null>(null);
  const [hoveredMsgId, setHoveredMsgId] = useState<string | null>(null);
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const recognitionRef = useRef<any>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; mimeType: string; name: string } | null>(null);
  const [imageViewer, setImageViewer] = useState<{ nodeId: string; imageUrl: string; extracted: string; filename?: string } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  const location = useLocation();

  // Keyboard shortcuts
  useHotkeys('ctrl+k, meta+k', (e) => { e.preventDefault(); chatInputRef.current?.focus(); }, { enableOnFormTags: false });
  useHotkeys('ctrl+n, meta+n', (e) => { e.preventDefault(); handleCreateSession(); }, { enableOnFormTags: false });

  const fetchSessions = async () => {
    const res = await apiFetch('/api/sessions');
    const data = await res.json();
    const list: Session[] = data.sessions ?? data;
    setSessions(list);
    if (list.length > 0 && !currentSession) {
      setCurrentSession(list[0]);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  // Handle "Chat about this" navigation from other views
  useEffect(() => {
    const nodeId = (location.state as any)?.preloadContext;
    if (!nodeId) return;
    // Pre-populate the input with a contextual question about the node
    apiFetch(`/api/memory/nodes`)
      .then(r => r.json())
      .then(data => {
        const nodes: any[] = data.nodes ?? data;
        const node = nodes.find((n: any) => n.id === nodeId);
        if (node) {
          setInput(`Tell me about "${node.id}" — ${node.content?.slice(0, 80) ?? ''}`.trimEnd());
          chatInputRef.current?.focus();
        }
      })
      .catch(() => {});
    // Clear state so re-renders don't re-trigger
    window.history.replaceState({}, '');
  }, [location.state]);

  useEffect(() => {
    if (currentSession) {
      setActiveFocus(currentSession.focus || 'general');
      apiFetch(`/api/conversations/${currentSession.id}`)
        .then(res => res.json())
        .then(data => {
          setMessages(data.map((m: any) => ({
            ...m,
            thought_log: JSON.parse(m.thought_log || '[]')
          })));
        });
    } else {
      setMessages([]);
    }
  }, [currentSession]);

  const handleFocusModeChange = async (mode: string) => {
    if (!currentSession || mode === activeFocus) return;
    setActiveFocus(mode);
    setCurrentSession(prev => prev ? { ...prev, focus: mode } : prev);
    setSessions(prev => prev.map(s => s.id === currentSession.id ? { ...s, focus: mode } : s));
    await apiFetch(`/api/sessions/${currentSession.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focus: mode }),
    });
  };

  const handleIngestUrl = async () => {
    const raw = urlInput.trim();
    if (!raw || urlLoading) return;
    setUrlLoading(true);
    try {
      const res = await apiFetch('/api/memory/ingest-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to ingest URL');
      const botMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `I've ingested **${data.title}** into your memory graph as node \`${data.nodeId}\`.\n\n> ${data.preview?.slice(0, 180)}${(data.preview?.length ?? 0) > 180 ? '…' : ''}\n\nAsk me anything about it.`,
        thought_log: ['URL fetched', `Source: ${data.source}`, 'Content extracted', 'Memory node created', 'Embedding queued'],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, botMsg]);
      setUrlInput('');
      setUrlInputOpen(false);
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `Failed to ingest URL: ${err.message ?? 'Unknown error'}`,
        thought_log: [],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, errMsg]);
    } finally {
      setUrlLoading(false);
    }
  };

  const handleBranch = async (msgId: string) => {
    if (!currentSession) return;
    const res = await apiFetch(
      `/api/sessions/${currentSession.id}/branch?messageId=${encodeURIComponent(msgId)}`,
      { method: 'POST' }
    );
    if (!res.ok) return;
    const data = await res.json();
    await fetchSessions();
    const newSession = { id: data.sessionId, name: data.name, focus: currentSession.focus ?? '', system_instruction: currentSession.system_instruction ?? '', created_at: new Date().toISOString() };
    setCurrentSession(newSession);
  };

  // ── Voice Mode ──────────────────────────────────────────────────────────────
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const speechSupported = !!SpeechRecognition;

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    if (!SpeechRecognition) return;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setInput(prev => (prev ? prev + ' ' : '') + transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  // ── Image helpers ────────────────────────────────────────────────────────────
  const handleImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    if (file.size > 8 * 1024 * 1024) {
      alert('Image must be under 8 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setPendingImage({ dataUrl, mimeType: file.type, name: file.name });
    };
    reader.readAsDataURL(file);
  };

  const handleIngestImage = async (caption = '') => {
    if (!pendingImage) return;
    setIsLoading(true);
    setThoughtLog(['Reading image…', 'Running vision analysis…', 'Building memory node…']);
    const pending = pendingImage;
    setPendingImage(null);
    try {
      const blob = await fetch(pending.dataUrl).then(r => r.blob());
      const form   = new FormData();
      form.append('image', blob, pending.name);
      if (caption) form.append('caption', caption);
      const res  = await apiFetch('/api/memory/ingest-image', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to ingest image');
      const botMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `I've analysed **${pending.name}** and saved it as memory node \`${data.nodeId}\`.\n\n**Extracted content:**\n${data.extracted?.slice(0, 600) ?? data.preview}${(data.extracted?.length ?? 0) > 600 ? '…' : ''}\n\nAsk me anything about it.`,
        thought_log: ['Vision LLM analysed image', 'Memory node created', 'Embedding queued'],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, botMsg]);
      setImageViewer({ nodeId: data.nodeId, imageUrl: data.imageUrl, extracted: data.extracted ?? '', filename: pending.name });
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `Failed to ingest image: ${err.message ?? 'Unknown error'}`,
        thought_log: [],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
      setThoughtLog([]);
    }
  };

  // Clipboard paste — grab images from clipboard
  useEffect(() => {
    const handler = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find(it => it.type.startsWith('image/'));
      if (!imgItem) return;
      e.preventDefault();
      const file = imgItem.getAsFile();
      if (file) handleImageFile(file);
    };
    document.addEventListener('paste', handler);
    return () => document.removeEventListener('paste', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const speakText = (text: string) => {
    if (!voiceEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const stripped = text.replace(/[#*`_>\[\]()!~]/g, '').replace(/\n+/g, '. ').slice(0, 3000);
    const utterance = new SpeechSynthesisUtterance(stripped);
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thoughtLog, streamingContent]);

  useEffect(() => {
    apiFetch('/api/memory/nodes?limit=5')
      .then(r => r.json())
      .then((data: any) => {
        setNodeCount(data.total ?? (Array.isArray(data) ? data.length : 0));
        const list = data.nodes ?? (Array.isArray(data) ? data : []);
        setRecentNodes(list.slice(0, 3).map((n: any) => ({ id: n.id, type: n.type, content: n.content })));
      })
      .catch(() => {});

    setSuggestionsLoading(true);
    apiFetch('/api/suggestions')
      .then(r => r.json())
      .then(data => {
        setSuggestions(data.suggestions ?? []);
        setSuggestionsLoading(false);
      })
      .catch(() => {
        setSuggestions([]);
        setSuggestionsLoading(false);
      });
  }, []);

  // Pre-fill input when navigated from Knowledge Graph "Open in Chat"
  useEffect(() => {
    const raw = sessionStorage.getItem('aura_chat_context');
    if (!raw) return;
    try {
      const { nodeId } = JSON.parse(raw);
      setInput(`Tell me about "${nodeId}" and how it connects to my other work`);
      sessionStorage.removeItem('aura_chat_context');
    } catch {}
  }, []);

  const handleCreateSession = async () => {
    const id = `s_${Date.now()}`;
    const newSession = {
      id,
      name: 'New Chat',
      focus: 'general',
      system_instruction: SYSTEM_INSTRUCTION
    };

    await apiFetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSession)
    });

    await fetchSessions();
    setCurrentSession({ ...newSession, created_at: new Date().toISOString() });
  };

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteSessionId(id);
  };

  const confirmDeleteSession = async () => {
    if (!deleteSessionId) return;
    await apiFetch(`/api/sessions/${deleteSessionId}`, { method: 'DELETE' });
    await fetchSessions();
    if (currentSession?.id === deleteSessionId) setCurrentSession(null);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    setThoughtLog(['Reading file…', 'Extracting content…', 'Building memory node…']);
    setIsLoading(true);

    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch('/api/upload', { method: 'POST', body: form });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }));
        throw new Error(err.error);
      }

      const { nodeId, preview } = await res.json();
      const botMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `I've ingested **${file.name}** into your memory graph as node \`${nodeId}\`.\n\n> ${preview.slice(0, 180)}${preview.length > 180 ? '…' : ''}\n\nAsk me anything about it.`,
        thought_log: ['Content extracted', 'Memory node created', 'Embedding queued'],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, botMsg]);
    } catch (err: any) {
      const errMsg: Message = {
        id: Date.now().toString(),
        role: 'model',
        content: `Failed to ingest file: ${err.message ?? 'Unknown error'}. Supported types: .txt, .md, .csv, .json, .pdf`,
        thought_log: [],
        created_at: new Date().toISOString(),
      };
      setMessages(prev => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
      setThoughtLog([]);
    }
  };

  const handleSend = async () => {
    if ((!input.trim() && !pendingImage) || isLoading || !currentSession) return;
    if (pendingImage && !input.trim()) { handleIngestImage(); return; }
    if (pendingImage) { await handleIngestImage(input.trim()); setInput(''); return; }

    const isFirstMessage = messages.length === 0;
    const sessionId = currentSession.id;
    const capturedInput = input;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: capturedInput,
      created_at: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setThoughtLog([]);
    setStreamingContent('');

    try {
      await apiFetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...userMessage, session_id: sessionId })
      });

      const response = await apiFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: capturedInput, sessionId, isFirstMessage })
      });

      if (!response.body) throw new Error('No response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalThoughtLog: string[] = [];
      let finalText = '';
      let messageId = '';
      let generatedTitle = '';
      let finalUsedNodes: UsedNode[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          const dataLine = part.split('\n').find(l => l.startsWith('data: '));
          if (!dataLine) continue;
          try {
            const event = JSON.parse(dataLine.slice(6));
            if (event.type === 'thought') {
              setThoughtLog(prev => [...prev, event.content]);
            } else if (event.type === 'tool_call') {
              setToolActivity({ name: event.name, status: 'running' });
            } else if (event.type === 'tool_result') {
              setToolActivity({ name: event.name, status: event.success ? 'done' : 'failed' });
            } else if (event.type === 'chunk') {
              setIsLoading(false);
              finalText += event.content;
              setStreamingContent(finalText);
            } else if (event.type === 'done') {
              finalThoughtLog = event.thoughtLog ?? [];
              finalText = event.fullText || finalText;
              messageId = event.messageId;
              if (event.title) generatedTitle = event.title;
              if (event.usedNodes) finalUsedNodes = event.usedNodes;
              setToolActivity(null);
            } else if (event.type === 'error') {
              throw new Error(event.message);
            }
          } catch { /* ignore malformed events */ }
        }
      }

      const botMessage: Message = {
        id: messageId || `${Date.now() + 1}`,
        role: 'model',
        content: finalText || "I've processed your request.",
        thought_log: finalThoughtLog,
        used_nodes: finalUsedNodes.length > 0 ? finalUsedNodes : undefined,
        created_at: new Date().toISOString()
      };

      setMessages(prev => [...prev, botMessage]);
      setStreamingContent('');
      speakText(botMessage.content);

      if (generatedTitle) {
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, name: generatedTitle } : s));
        setCurrentSession(prev => prev?.id === sessionId ? { ...prev, name: generatedTitle } : prev);
      }

    } catch (error) {
      console.error('Chat error:', error);
    } finally {
      setIsLoading(false);
      setStreamingContent('');
      setThoughtLog([]);
    }
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Sessions Sidebar */}
      <div className="w-64 bg-aura-surface border-r border-aura-border flex flex-col shrink-0">
        <div className="p-4 border-b border-aura-border">
          <button
            onClick={handleCreateSession}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-aura-accent/10 text-aura-accent border border-aura-accent/20 rounded-lg hover:bg-aura-accent/20 transition-all font-bold text-sm"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
          {sessions.map((session) => (
            <button
              key={session.id}
              onClick={() => setCurrentSession(session)}
              className={`w-full flex items-center justify-between group px-3 py-2 rounded-lg text-sm transition-all ${
                currentSession?.id === session.id 
                  ? 'bg-aura-accent/10 text-aura-accent border border-aura-accent/20' 
                  : 'text-slate-400 hover:bg-aura-surface2 hover:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="truncate">{session.name}</span>
              </div>
              <Trash2 
                className="w-3.5 h-3.5 opacity-0 group-hover:opacity-50 hover:opacity-100! hover:text-rose-500 transition-all" 
                onClick={(e) => handleDeleteSession(session.id, e)}
              />
            </button>
          ))}
          {sessions.length === 0 && (
            <div className="text-center py-8 px-4">
              <p className="text-xs text-slate-500 italic">No active chats. Start one to begin reasoning.</p>
            </div>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div
        className={`flex-1 flex flex-col bg-aura-bg relative transition-all ${isDragOver ? 'ring-2 ring-inset ring-aura-accent' : ''}`}
        onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={e => { e.preventDefault(); setIsDragOver(false); const file = Array.from(e.dataTransfer.files).find(f => f.type.startsWith('image/')); if (file) handleImageFile(file); }}
      >
        {isDragOver && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
            <div className="flex flex-col items-center gap-3 bg-aura-surface/90 border-2 border-dashed border-aura-accent rounded-2xl px-12 py-8">
              <ImageIcon className="w-10 h-10 text-aura-accent" />
              <span className="text-sm font-medium text-aura-accent">Drop image to analyse</span>
            </div>
          </div>
        )}
        {!currentSession ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <div className="w-16 h-16 rounded-2xl bg-aura-accent/10 flex items-center justify-center mb-6">
              <Bot className="w-10 h-10 text-aura-accent" />
            </div>
            <h2 className="text-2xl font-display font-bold text-white mb-2">Welcome to AURA</h2>
            <p className="text-slate-400 max-w-md mb-8">Select an existing session or start a new chat to begin your journey with proactive intelligence.</p>
            <button
              onClick={handleCreateSession}
              className="px-8 py-3 bg-aura-accent text-aura-bg font-bold rounded-xl hover:scale-105 transition-all shadow-lg shadow-aura-accent/20"
            >
              Start Your First Chat
            </button>
          </div>
        ) : (
          <>
            {/* Focus mode header */}
            <div className="flex items-center justify-between px-6 py-2 border-b border-aura-border bg-aura-surface/50 shrink-0">
              <span className="text-xs text-slate-500 truncate max-w-45">{currentSession.name}</span>
              <div className="flex items-center gap-0.5">
                {FOCUS_MODES_CLIENT.map(mode => (
                  <button
                    key={mode.key}
                    onClick={() => handleFocusModeChange(mode.key)}
                    title={mode.label}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-all ${
                      activeFocus === mode.key
                        ? 'bg-aura-accent/20 text-aura-accent border border-aura-accent/30'
                        : 'text-slate-600 hover:text-slate-300'
                    }`}
                  >
                    {mode.emoji} {mode.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar" ref={scrollRef}>
              {messages.length === 0 && !isLoading ? (
                <div className="h-full overflow-y-auto custom-scrollbar p-8 flex flex-col gap-6 max-w-2xl mx-auto w-full">
                  {/* Header */}
                  <div className="flex items-center gap-4 pt-4">
                    <div className="w-12 h-12 rounded-xl bg-aura-accent/10 flex items-center justify-center shrink-0">
                      <Brain className="w-7 h-7 text-aura-accent" />
                    </div>
                    <div>
                      <h2 className="text-xl font-display font-bold text-white">AURA Intelligence</h2>
                      <p className="text-sm text-slate-500">
                        <span className="text-aura-accent font-semibold">{nodeCount}</span> memories ·{' '}
                        <span className="text-aura-accent2 font-semibold">{sessions.length}</span> sessions
                      </p>
                    </div>
                  </div>

                  {/* Recent knowledge */}
                  {recentNodes.length > 0 && (
                    <div className="glass-panel p-4 space-y-2">
                      <p className="text-[10px] font-code text-slate-500 uppercase tracking-widest mb-3">Recent Memory</p>
                      {recentNodes.map(n => (
                        <button
                          key={n.id}
                          onClick={() => setInput(`Tell me about "${n.id}" and how it connects to my other work`)}
                          className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-white/5 transition-colors group text-left"
                        >
                          <span className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${NODE_TYPE_COLOR[n.type] ?? 'bg-slate-500/15 text-slate-400 border-slate-500/30'}`}>
                            {n.type}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium text-slate-300 group-hover:text-white truncate">{n.id}</span>
                            <span className="block text-xs text-slate-600 truncate">{n.content}</span>
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-aura-accent shrink-0 transition-colors" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* AI suggestions */}
                  <div className="space-y-2">
                    <p className="text-[10px] font-code text-slate-500 uppercase tracking-widest">Suggested</p>
                    {suggestionsLoading ? (
                      <div className="flex items-center gap-2 text-slate-500 text-sm py-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Generating smart suggestions…
                      </div>
                    ) : suggestions.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => setInput(s)}
                        className="w-full flex items-center gap-3 px-4 py-3 bg-aura-surface2 border border-aura-border rounded-xl text-sm text-slate-300 hover:border-aura-accent hover:text-white transition-all text-left"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-aura-accent shrink-0" />
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
              <div className="space-y-6 p-6 pr-4">
              <AnimatePresence initial={false}>
                {messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex gap-4 group/msg ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    onMouseEnter={() => setHoveredMsgId(msg.id)}
                    onMouseLeave={() => setHoveredMsgId(null)}
                  >
                    {msg.role === 'model' && (
                      <div className="w-8 h-8 rounded-lg bg-aura-accent/20 flex items-center justify-center shrink-0 mt-1">
                        <Bot className="w-5 h-5 text-aura-accent" />
                      </div>
                    )}

                    <div className="flex flex-col gap-1.5 max-w-[80%]">
                      <div className={`rounded-2xl p-4 ${
                        msg.role === 'user'
                          ? 'bg-aura-accent text-aura-bg font-medium'
                          : 'bg-aura-surface2 border border-aura-border text-slate-200'
                      }`}>
                        {msg.thought_log && msg.thought_log.length > 0 && (
                          <div className="mb-3 pb-3 border-b border-white/10">
                            <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-aura-accent opacity-70 mb-2">
                              <Sparkles className="w-3 h-3" />
                              Thought Log
                            </div>
                            <div className="space-y-1">
                              {msg.thought_log.map((thought, i) => (
                                <div key={i} className="text-xs font-code text-slate-400 flex items-center gap-2">
                                  <ChevronRight className="w-3 h-3 text-aura-accent" />
                                  {thought}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="prose prose-invert prose-sm max-w-none">
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        </div>
                      </div>

                      {/* Memory chips — only on model messages that used nodes */}
                      {msg.role === 'model' && msg.used_nodes && msg.used_nodes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 px-1">
                          {msg.used_nodes.map(n => (
                            <span
                              key={n.id}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${NODE_TYPE_COLOR[n.type] ?? 'bg-slate-500/15 text-slate-400 border-slate-500/30'}`}
                            >
                              {NODE_TYPE_ICON[n.type] ?? null}
                              {n.id}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Branch button — visible on hover */}
                      {hoveredMsgId === msg.id && (
                        <button
                          onClick={() => handleBranch(msg.id)}
                          title="Branch conversation from here"
                          className="self-start flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] text-slate-400 hover:text-aura-accent hover:bg-aura-accent/10 border border-transparent hover:border-aura-accent/30 transition-all"
                        >
                          <GitBranch className="w-3 h-3" />
                          Branch
                        </button>
                      )}
                    </div>

                    {msg.role === 'user' && (
                      <div className="w-8 h-8 rounded-lg bg-aura-accent2/20 flex items-center justify-center shrink-0 mt-1">
                        <User className="w-5 h-5 text-aura-accent2" />
                      </div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>

              {streamingContent && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex gap-4"
                >
                  <div className="w-8 h-8 rounded-lg bg-aura-accent/20 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5 text-aura-accent" />
                  </div>
                  <div className="max-w-[80%] bg-aura-surface2 border border-aura-border rounded-2xl p-4 text-slate-200">
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{streamingContent}<span className="inline-block w-0.5 h-[0.9em] bg-aura-accent align-middle ml-0.5 animate-pulse" /></p>
                  </div>
                </motion.div>
              )}

              {isLoading && !streamingContent && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex gap-4"
                >
                  <div className="w-8 h-8 rounded-lg bg-aura-accent/20 flex items-center justify-center animate-pulse">
                    <Bot className="w-5 h-5 text-aura-accent" />
                  </div>
                  <div className="bg-aura-surface2 border border-aura-border rounded-2xl p-4 space-y-3 min-w-75">
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-aura-accent opacity-70">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Thinking...
                    </div>
                    {toolActivity && (
                      <div className={`flex items-center gap-2 text-xs px-2 py-1 rounded-lg ${
                        toolActivity.status === 'running' ? 'bg-aura-accent2/10 text-aura-accent2' :
                        toolActivity.status === 'done'    ? 'bg-emerald-500/10 text-emerald-400' :
                                                            'bg-red-500/10 text-red-400'
                      }`}>
                        <Wrench className={`w-3 h-3 ${toolActivity.status === 'running' ? 'animate-spin' : ''}`} />
                        {toolActivity.status === 'running' ? `Running ${toolActivity.name}…` :
                         toolActivity.status === 'done'    ? `${toolActivity.name} completed` :
                                                             `${toolActivity.name} failed`}
                      </div>
                    )}
                    <div className="space-y-2">
                      {thoughtLog.map((thought, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, x: -5 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.2 }}
                          className="text-xs font-code text-slate-400 flex items-center gap-2"
                        >
                          <ChevronRight className="w-3 h-3 text-aura-accent" />
                          {thought}
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
              </div>
              )}
            </div>

            <div className="p-6 pt-0">
              {/* Pending image preview */}
              {pendingImage && (
                <div className="max-w-4xl mx-auto mb-3 flex items-center gap-3 bg-aura-surface2 border border-aura-accent/30 rounded-xl px-4 py-2.5">
                  <img src={pendingImage.dataUrl} alt={pendingImage.name} className="w-12 h-12 object-cover rounded-lg shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-slate-200 truncate">{pendingImage.name}</p>
                    <p className="text-[10px] text-slate-500">Ready to analyse — type a caption or send now</p>
                  </div>
                  <button onClick={() => setPendingImage(null)} className="text-slate-500 hover:text-white shrink-0">
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div className="flex gap-3 relative max-w-4xl mx-auto">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <input
                  type="file"
                  ref={imgInputRef}
                  accept="image/*"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleImageFile(f); if (imgInputRef.current) imgInputRef.current.value = ''; }}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-12 h-12 bg-aura-surface2 border border-aura-border rounded-xl flex items-center justify-center text-slate-400 hover:text-aura-accent hover:border-aura-accent transition-all shrink-0"
                  title="Attach File"
                >
                  <Paperclip className="w-5 h-5" />
                </button>
                <button
                  onClick={() => imgInputRef.current?.click()}
                  className={`w-12 h-12 border rounded-xl flex items-center justify-center transition-all shrink-0 ${pendingImage ? 'bg-aura-accent/15 border-aura-accent text-aura-accent' : 'bg-aura-surface2 border-aura-border text-slate-400 hover:text-aura-accent hover:border-aura-accent'}`}
                  title="Attach image (or drag & drop / paste)"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>

                {/* URL ingest button + inline popover */}
                <div className="relative shrink-0">
                  <button
                    onClick={() => { setUrlInputOpen(o => !o); setUrlInput(''); }}
                    className={`w-12 h-12 bg-aura-surface2 border rounded-xl flex items-center justify-center transition-all ${urlInputOpen ? 'border-aura-accent text-aura-accent' : 'border-aura-border text-slate-400 hover:text-aura-accent hover:border-aura-accent'}`}
                    title="Ingest URL or YouTube video"
                  >
                    <Link className="w-5 h-5" />
                  </button>
                  {urlInputOpen && (
                    <div className="absolute bottom-14 left-0 w-80 bg-aura-surface2 border border-aura-border rounded-xl p-3 shadow-xl z-20 flex gap-2">
                      <input
                        autoFocus
                        type="url"
                        value={urlInput}
                        onChange={e => setUrlInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleIngestUrl(); if (e.key === 'Escape') setUrlInputOpen(false); }}
                        placeholder="https://… or YouTube URL"
                        className="flex-1 bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-aura-accent"
                      />
                      <button
                        onClick={handleIngestUrl}
                        disabled={urlLoading || !urlInput.trim()}
                        className="px-3 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-medium hover:bg-aura-accent/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        {urlLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ingest'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Voice controls */}
                {speechSupported && (
                  <button
                    onClick={toggleListening}
                    className={`w-12 h-12 border rounded-xl flex items-center justify-center transition-all shrink-0 ${
                      isListening
                        ? 'bg-rose-500/20 border-rose-500 text-rose-400 animate-pulse'
                        : 'bg-aura-surface2 border-aura-border text-slate-400 hover:text-aura-accent hover:border-aura-accent'
                    }`}
                    title={isListening ? 'Stop listening' : 'Voice input'}
                  >
                    {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>
                )}
                <button
                  onClick={() => {
                    setVoiceEnabled(v => !v);
                    if (voiceEnabled) window.speechSynthesis?.cancel();
                  }}
                  className={`w-12 h-12 border rounded-xl flex items-center justify-center transition-all shrink-0 ${
                    voiceEnabled
                      ? 'bg-aura-accent/15 border-aura-accent text-aura-accent'
                      : 'bg-aura-surface2 border-aura-border text-slate-400 hover:text-aura-accent hover:border-aura-accent'
                  }`}
                  title={voiceEnabled ? 'Disable read-aloud' : 'Enable read-aloud'}
                >
                  {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>

                <div className="flex-1 relative">
                  <input
                    ref={chatInputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                    placeholder={`Message ${currentSession.name}… (Ctrl+K to focus)`}
                    maxLength={4000}
                    className="w-full bg-aura-surface2 border border-aura-border rounded-xl px-6 py-4 pr-16 focus:outline-none focus:border-aura-accent transition-colors text-slate-200 placeholder:text-slate-500"
                  />
                  <button
                    onClick={handleSend}
                    disabled={isLoading || (!input.trim() && !pendingImage)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-aura-accent rounded-lg flex items-center justify-center text-aura-bg hover:bg-aura-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!deleteSessionId}
        title="Delete Chat Session"
        message="Are you sure you want to delete this chat session?"
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDeleteSession}
        onCancel={() => setDeleteSessionId(null)}
      />

      {imageViewer && (
        <ImageViewer
          nodeId={imageViewer.nodeId}
          imageUrl={imageViewer.imageUrl}
          extracted={imageViewer.extracted}
          filename={imageViewer.filename}
          onClose={() => setImageViewer(null)}
          onSaveEdit={async (nodeId, content) => {
            await apiFetch('/api/memory/nodes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: nodeId, type: 'file', content }),
            });
          }}
        />
      )}
    </div>
  );
};
