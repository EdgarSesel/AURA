import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FileEdit, Plus, Trash2, Save, Loader2, MessageSquare, Eye, Edit3 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { apiFetch } from '../lib/api';
import { useNavigate } from 'react-router-dom';

interface NoteNode {
  id: string;
  content: string;
  metadata: string;
  created_at: string;
}

export const Notes = () => {
  const [notes, setNotes] = useState<NoteNode[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();

  const fetchNotes = useCallback(async () => {
    const res = await apiFetch('/api/memory/nodes?limit=500');
    const data = await res.json();
    const all: NoteNode[] = (data.nodes ?? data).filter((n: any) => n.type === 'note');
    setNotes(all);
  }, []);

  useEffect(() => { fetchNotes(); }, [fetchNotes]);

  const loadNote = (note: NoteNode) => {
    setActiveId(note.id);
    setContent(note.content);
    setPreview(false);
  };

  const autoSave = useCallback((text: string, noteId: string) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      setSaving(true);
      try {
        await apiFetch('/api/memory/nodes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: noteId, type: 'note', content: text }),
        });
        setNotes(prev => prev.map(n => n.id === noteId ? { ...n, content: text } : n));
      } finally {
        setSaving(false);
      }
    }, 2000);
  }, []);

  const handleContentChange = (text: string) => {
    setContent(text);
    if (activeId) autoSave(text, activeId);
  };

  const handleCreate = async () => {
    const title = newTitle.trim();
    if (!title) return;
    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || `note_${Date.now()}`;
    setSaving(true);
    try {
      await apiFetch('/api/memory/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, type: 'note', content: `# ${title}\n\n` }),
      });
      await fetchNotes();
      setActiveId(id);
      setContent(`# ${title}\n\n`);
      setNewTitle('');
      setCreating(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    await apiFetch(`/api/memory/nodes/${noteId}`, { method: 'DELETE' });
    if (activeId === noteId) { setActiveId(null); setContent(''); }
    setNotes(prev => prev.filter(n => n.id !== noteId));
  };

  const handleChatAbout = () => {
    if (!activeId) return;
    navigate('/', { state: { preloadContext: activeId } });
  };

  return (
    <div className="h-full flex">
      {/* Notes sidebar */}
      <div className="w-64 border-r border-aura-border bg-aura-bg flex flex-col">
        <div className="p-4 border-b border-aura-border">
          <h2 className="text-lg font-display font-bold text-white flex items-center gap-2">
            <FileEdit className="w-5 h-5 text-aura-accent" />
            Notes
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {notes.map(note => (
            <div
              key={note.id}
              className={`group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition-all ${
                activeId === note.id ? 'bg-aura-accent/15 text-aura-accent border border-aura-accent/30' : 'text-slate-400 hover:text-white hover:bg-aura-surface2 border border-transparent'
              }`}
              onClick={() => loadNote(note)}
            >
              <span className="text-sm truncate font-code">{note.id}</span>
              <button
                onClick={(e) => { e.stopPropagation(); handleDelete(note.id); }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/20 text-rose-400 transition-opacity"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-aura-border">
          {creating ? (
            <div className="flex gap-2">
              <input
                autoFocus
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') setCreating(false); }}
                placeholder="Note title…"
                className="flex-1 bg-aura-surface2 border border-aura-border rounded-lg px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-aura-accent"
              />
              <button onClick={handleCreate} className="p-1.5 bg-aura-accent rounded-lg text-aura-bg">
                <Save className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setCreating(true)}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:text-aura-accent hover:bg-aura-surface2 rounded-lg transition-all"
            >
              <Plus className="w-4 h-4" />
              New Note
            </button>
          )}
        </div>
      </div>

      {/* Editor area */}
      <div className="flex-1 flex flex-col">
        {activeId ? (
          <>
            <div className="flex items-center justify-between px-6 py-3 border-b border-aura-border">
              <div className="flex items-center gap-3">
                <span className="font-code text-aura-accent text-sm">{activeId}</span>
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
                {!saving && <span className="text-[10px] text-slate-600">Auto-saved</span>}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setPreview(p => !p)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    preview ? 'bg-aura-accent/15 text-aura-accent border border-aura-accent/30' : 'text-slate-400 hover:text-white bg-aura-surface2 border border-aura-border'
                  }`}
                >
                  {preview ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {preview ? 'Edit' : 'Preview'}
                </button>
                <button
                  onClick={handleChatAbout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-aura-accent bg-aura-surface2 border border-aura-border transition-all"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat about this
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {preview ? (
                <div className="prose prose-invert prose-sm max-w-none">
                  <ReactMarkdown>{content}</ReactMarkdown>
                </div>
              ) : (
                <textarea
                  value={content}
                  onChange={e => handleContentChange(e.target.value)}
                  className="w-full h-full bg-transparent text-slate-200 font-code text-sm leading-relaxed resize-none focus:outline-none placeholder:text-slate-600"
                  placeholder="Start writing in Markdown…"
                />
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-500">
            <div className="text-center">
              <FileEdit className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Select or create a note to start writing</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
