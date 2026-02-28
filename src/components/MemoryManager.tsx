import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Database, Search, Filter, Trash2, Edit3, Plus, User, Briefcase, Lightbulb, CheckSquare, Calendar } from 'lucide-react';
import { MemoryNode } from '../types';

import { CustomSelect } from './CustomSelect';
import { apiFetch } from '../lib/api';
import { ConfirmDialog } from './ConfirmDialog';

export const MemoryManager = () => {
  const [nodes, setNodes] = useState<MemoryNode[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [editingNode, setEditingNode] = useState<MemoryNode | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newNode, setNewNode] = useState({ id: '', type: 'idea', content: '' });
  const [newErrors, setNewErrors] = useState({ id: false, content: false });
  const [isCreating, setIsCreating] = useState(false);
  const [deleteNodeId, setDeleteNodeId] = useState<string | null>(null);

  const typeOptions = [
    { value: 'all', label: 'All Types' },
    { value: 'person', label: 'People', color: '#6366f1' },
    { value: 'project', label: 'Projects', color: '#10b981' },
    { value: 'idea', label: 'Ideas', color: '#f59e0b' },
    { value: 'task', label: 'Tasks', color: '#ef4444' },
    { value: 'event', label: 'Events', color: '#8b5cf6' },
    { value: 'file', label: 'Files', color: '#0ea5e9' },
    { value: 'schedule', label: 'Schedules', color: '#f43f5e' }
  ];

  const editTypeOptions = typeOptions.filter(opt => opt.value !== 'all');

  const fetchNodes = useCallback(() => {
    apiFetch('/api/memory/nodes')
      .then(res => res.json())
      .then(data => setNodes(data.nodes ?? data));
  }, []);

  useEffect(() => {
    fetchNodes();
  }, [fetchNodes]);

  const handleCreate = async () => {
    const errors = { id: !newNode.id.trim(), content: !newNode.content.trim() };
    setNewErrors(errors);
    if (errors.id || errors.content) return;
    setIsCreating(true);
    try {
      await apiFetch('/api/memory/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: newNode.id.trim(), type: newNode.type, content: newNode.content.trim(), metadata: {} })
      });
      setShowAdd(false);
      setNewNode({ id: '', type: 'idea', content: '' });
      setNewErrors({ id: false, content: false });
      fetchNodes();
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteNodeId) return;
    await apiFetch(`/api/memory/nodes/${deleteNodeId}`, { method: 'DELETE' });
    setDeleteNodeId(null);
    fetchNodes();
  };

  const handleSaveEdit = async () => {
    if (!editingNode) return;
    await apiFetch('/api/memory/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingNode)
    });
    setEditingNode(null);
    fetchNodes();
  };

  const filteredNodes = nodes.filter(node => {
    const matchesSearch = node.id.toLowerCase().includes(search.toLowerCase()) || 
                          node.content.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = filter === 'all' || node.type === filter;
    return matchesSearch && matchesFilter;
  });

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'person': return <User className="w-4 h-4 text-aura-accent" />;
      case 'project': return <Briefcase className="w-4 h-4 text-aura-accent2" />;
      case 'idea': return <Lightbulb className="w-4 h-4 text-aura-accent3" />;
      case 'task': return <CheckSquare className="w-4 h-4 text-amber-500" />;
      case 'event': return <Calendar className="w-4 h-4 text-rose-500" />;
      default: return <Database className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="h-full p-6 flex flex-col space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Database className="text-aura-accent" />
            Memory Management
          </h2>
          <p className="text-slate-400 text-sm">Review and edit your personal knowledge base</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 px-4 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Entry
        </button>
      </header>

      <div className="flex gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search memory..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-aura-surface2 border border-aura-border rounded-lg pl-10 pr-4 py-2 focus:outline-none focus:border-aura-accent transition-colors text-slate-200"
          />
        </div>
        <div className="relative">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="bg-aura-surface2 border border-aura-border rounded-lg pl-10 pr-8 py-2 focus:outline-none focus:border-aura-accent transition-colors text-slate-200 appearance-none"
          >
            <option value="all">All Types</option>
            <option value="person">People</option>
            <option value="project">Projects</option>
            <option value="idea">Ideas</option>
            <option value="task">Tasks</option>
            <option value="event">Events</option>
          </select>
        </div>
      </div>

      <div className="flex-1 glass-panel overflow-hidden flex flex-col">
        <div className="overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-aura-surface z-10 border-b border-aura-border">
              <tr>
                <th className="px-6 py-4 text-[10px] uppercase tracking-widest text-slate-500 font-code">Type</th>
                <th className="px-6 py-4 text-[10px] uppercase tracking-widest text-slate-500 font-code">Identifier</th>
                <th className="px-6 py-4 text-[10px] uppercase tracking-widest text-slate-500 font-code">Content Preview</th>
                <th className="px-6 py-4 text-[10px] uppercase tracking-widest text-slate-500 font-code text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-aura-border">
              {filteredNodes.map((node) => (
                <motion.tr 
                  key={node.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="hover:bg-white/5 transition-colors group"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      {getTypeIcon(node.type)}
                      <span className="text-xs text-slate-400 capitalize">{node.type}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm font-bold text-slate-200">{node.id}</span>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-xs text-slate-500 line-clamp-1 max-w-md">
                      {node.content}
                    </p>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={() => setEditingNode(node)}
                        className="p-2 hover:bg-aura-accent/10 hover:text-aura-accent rounded-lg transition-colors text-slate-500"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => setDeleteNodeId(node.id)}
                        className="p-2 hover:bg-rose-500/10 hover:text-rose-500 rounded-lg transition-colors text-slate-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {filteredNodes.length === 0 && (
            <div className="p-12 text-center">
              <Database className="w-12 h-12 text-slate-700 mx-auto mb-4" />
              <p className="text-slate-500">No memory nodes found matching your criteria.</p>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {editingNode && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="glass-panel w-full max-w-lg p-8 space-y-6"
            >
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <Edit3 className="text-aura-accent" />
                Edit Memory Node
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">Identifier</label>
                  <input 
                    type="text" 
                    value={editingNode.id}
                    disabled
                    className="w-full bg-aura-surface2/50 border border-aura-border rounded-lg px-4 py-2 text-slate-500 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">Type</label>
                  <CustomSelect
                    value={editingNode.type}
                    onChange={(val: string) => setEditingNode({ ...editingNode, type: val as MemoryNode['type'] })}
                    options={editTypeOptions}
                  />
                </div>
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">Content</label>
                  <textarea 
                    rows={5}
                    value={editingNode.content}
                    onChange={(e) => setEditingNode({ ...editingNode, content: e.target.value })}
                    className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none resize-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button 
                  onClick={() => setEditingNode(null)}
                  className="px-6 py-2 text-slate-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSaveEdit}
                  className="px-8 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors"
                >
                  Save Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="glass-panel w-full max-w-lg p-8 space-y-6"
            >
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <Plus className="text-aura-accent" />
                New Memory Entry
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">
                    Name / Identifier <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newNode.id}
                    onChange={e => { setNewNode(n => ({ ...n, id: e.target.value })); setNewErrors(v => ({ ...v, id: false })); }}
                    placeholder="e.g. Project Alpha, John Smith"
                    className={`w-full bg-aura-surface2 border rounded-lg px-4 py-2 text-slate-200 focus:outline-none transition-colors text-sm ${newErrors.id ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'}`}
                  />
                  {newErrors.id && <p className="text-xs text-rose-400 mt-1">Name is required</p>}
                </div>
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">Type</label>
                  <select
                    value={newNode.type}
                    onChange={e => setNewNode(n => ({ ...n, type: e.target.value }))}
                    className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:outline-none focus:border-aura-accent transition-colors text-sm"
                  >
                    {['person','project','idea','task','event','file','schedule'].map(t => (
                      <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-code text-slate-500 uppercase tracking-widest mb-2">
                    Content <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={newNode.content}
                    onChange={e => { setNewNode(n => ({ ...n, content: e.target.value })); setNewErrors(v => ({ ...v, content: false })); }}
                    placeholder="Describe this memory..."
                    className={`w-full bg-aura-surface2 border rounded-lg px-4 py-2 text-slate-200 focus:outline-none transition-colors resize-none text-sm ${newErrors.content ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'}`}
                  />
                  {newErrors.content && <p className="text-xs text-rose-400 mt-1">Content is required</p>}
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => { setShowAdd(false); setNewErrors({ id: false, content: false }); }}
                  className="px-6 py-2 text-slate-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreate}
                  disabled={isCreating}
                  className="px-8 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
                >
                  {isCreating ? 'Saving…' : 'Save Entry'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={!!deleteNodeId}
        title="Delete Memory Node"
        message={`Are you sure you want to delete "${deleteNodeId}"? This will also remove all associated relationships.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteNodeId(null)}
      />
    </div>
  );
};
