import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  Handle,
  Position,
  Connection,
  addEdge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from '@dagrejs/dagre';
import { useNavigate } from 'react-router-dom';
import { Share2, Plus, Info, X, Link2, MessageSquare, GitBranch, ArrowRight, Zap, Check, XCircle, RotateCcw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { motion, AnimatePresence } from 'framer-motion';

const TYPE_COLORS: Record<string, string> = {
  person:   '#6366f1',
  project:  '#10b981',
  idea:     '#f59e0b',
  task:     '#ef4444',
  event:    '#8b5cf6',
  file:     '#0ea5e9',
  schedule: '#f43f5e',
  note:     '#a78bfa',
};

const TYPE_BORDER: Record<string, string> = {
  person:   'border-indigo-500',
  project:  'border-emerald-500',
  idea:     'border-amber-500',
  task:     'border-red-500',
  event:    'border-violet-500',
  file:     'border-sky-500',
  schedule: 'border-rose-500',
  note:     'border-purple-400',
};

const CustomNode = ({ data }: any) => (
  <div className={`px-4 py-2 shadow-lg rounded-md bg-aura-surface2 border-2 ${TYPE_BORDER[data.type] || 'border-aura-border'} min-w-[120px]`}>
    <Handle type="target" position={Position.Top} className="w-2 h-2 !bg-aura-accent" />
    <div className="flex flex-col">
      <span className="text-[8px] uppercase tracking-widest text-slate-500 font-code">{data.type}</span>
      <span className="text-sm font-bold text-slate-200">{data.label}</span>
    </div>
    <Handle type="source" position={Position.Bottom} className="w-2 h-2 !bg-aura-accent" />
  </div>
);

const nodeTypes = { custom: CustomNode };
const NODE_TYPE_OPTIONS = ['person', 'project', 'idea', 'task', 'event', 'file', 'schedule'];
const RELATION_PRESETS = ['knows', 'works_on', 'relates_to', 'leads', 'uses', 'contains', 'mentions', 'depends_on'];

const NODE_WIDTH = 172;
const NODE_HEIGHT = 56;

function applyDagreLayout(
  nodes: Node[],
  edges: Edge[],
  savedPositions: Record<string, { x: number; y: number }>
): Node[] {
  if (nodes.length === 0) return nodes;

  // If every node has a saved position, use those directly
  if (nodes.every(n => savedPositions[n.id])) {
    return nodes.map(n => ({ ...n, position: savedPositions[n.id] }));
  }

  // Otherwise compute dagre layout for nodes without saved positions
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 80, ranksep: 100 });

  nodes.forEach(n => g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  edges.forEach(e => {
    if (e.source && e.target) g.setEdge(e.source, e.target);
  });
  dagre.layout(g);

  return nodes.map(n => {
    if (savedPositions[n.id]) return { ...n, position: savedPositions[n.id] };
    try {
      const pos = g.node(n.id);
      return { ...n, position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 } };
    } catch {
      return { ...n, position: { x: Math.random() * 600, y: Math.random() * 400 } };
    }
  });
}

export const KnowledgeGraph = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNode, setSelectedNode] = useState<any>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ id: '', type: 'idea', content: '' });
  const [addErrors, setAddErrors] = useState({ id: false, content: false });
  const [isAdding, setIsAdding] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [savedPositions, setSavedPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [pendingConnection, setPendingConnection] = useState<Connection | null>(null);
  const [relation, setRelation] = useState('relates_to');
  const [isCreatingEdge, setIsCreatingEdge] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);

  const legendRef = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();

  const loadPositions = useCallback(async (): Promise<Record<string, { x: number; y: number }>> => {
    try {
      const res = await apiFetch('/api/settings');
      const data: Record<string, string> = await res.json();
      if (data['graph_positions']) return JSON.parse(data['graph_positions']);
    } catch {}
    return {};
  }, []);

  const persistPositions = useCallback((positions: Record<string, { x: number; y: number }>) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'graph_positions', value: JSON.stringify(positions) }),
      }).catch(() => {});
    }, 800);
  }, []);

  const handleResetLayout = useCallback(() => {
    setSavedPositions({});
    persistPositions({});
    setNodes(prev => applyDagreLayout(prev.map(n => ({ ...n, position: { x: 0, y: 0 } })), edges, {}));
  }, [setNodes, edges, persistPositions]);

  const fetchData = useCallback(async () => {
    try {
      const positions = await loadPositions();
      setSavedPositions(positions);

      const [nodesRes, edgesRes, suggestionsRes] = await Promise.all([
        apiFetch('/api/memory/nodes'),
        apiFetch('/api/memory/edges'),
        apiFetch('/api/memory/suggestions'),
      ]);
      const nodesData = await nodesRes.json();
      const dbNodes: any[] = nodesData.nodes ?? nodesData;
      const edgesData = await edgesRes.json();
      const dbEdges: any[] = edgesData.edges ?? edgesData;
      const sugData = await suggestionsRes.json();
      const sugs: any[] = sugData.suggestions ?? [];
      setSuggestions(sugs);

      const flowNodes: Node[] = dbNodes.map(n => ({
        id: n.id,
        type: 'custom',
        position: { x: 0, y: 0 },
        data: { label: n.id, type: n.type, content: n.content, created_at: n.created_at },
      }));

      const flowEdges: Edge[] = dbEdges.map(e => ({
        id: e.id,
        source: e.source_id,
        target: e.target_id,
        label: e.relation,
        animated: true,
        style: { stroke: 'var(--color-aura-accent, #00d4ff)' },
      }));

      // Add dashed edges for pending suggestions
      const nodeIds = new Set(dbNodes.map((n: any) => n.id));
      const suggestionEdges: Edge[] = sugs
        .filter(s => nodeIds.has(s.source_id) && nodeIds.has(s.target_id))
        .map(s => ({
          id: `sug_${s.source_id}_${s.target_id}`,
          source: s.source_id,
          target: s.target_id,
          label: `${Math.round(s.score * 100)}% match`,
          animated: true,
          style: { stroke: '#f59e0b', strokeDasharray: '6 3', opacity: 0.7 },
        }));

      setNodes(applyDagreLayout(flowNodes, [...flowEdges, ...suggestionEdges], positions));
      setEdges([...flowEdges, ...suggestionEdges]);
    } catch (err) {
      console.error('Error fetching graph data:', err);
    }
  }, [setNodes, setEdges, loadPositions]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!showLegend) return;
    const handler = (e: MouseEvent) => {
      if (legendRef.current && !legendRef.current.contains(e.target as HTMLElement)) {
        setShowLegend(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showLegend]);

  const handleNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
  }, []);

  const handleNodeDragStop = useCallback((_event: React.MouseEvent, node: Node) => {
    setSavedPositions(prev => {
      const next = { ...prev, [node.id]: node.position };
      persistPositions(next);
      return next;
    });
  }, [persistPositions]);

  const handleConnect = useCallback((connection: Connection) => {
    setPendingConnection(connection);
    setRelation('relates_to');
  }, []);

  const handleConfirmEdge = async () => {
    if (!pendingConnection) return;
    setIsCreatingEdge(true);
    try {
      const res = await apiFetch('/api/memory/edges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_id: pendingConnection.source,
          target_id: pendingConnection.target,
          relation: relation.trim() || 'relates_to',
        }),
      });
      const newEdge = await res.json();
      const flowEdge: Edge = {
        id: newEdge.id,
        source: pendingConnection.source!,
        target: pendingConnection.target!,
        label: relation.trim() || 'relates_to',
        animated: true,
        style: { stroke: 'var(--color-aura-accent, #00d4ff)' },
      };
      setEdges(eds => addEdge(flowEdge, eds));
      setPendingConnection(null);
    } catch (err) {
      console.error('Failed to create edge:', err);
    } finally {
      setIsCreatingEdge(false);
    }
  };

  const handleAddNode = async () => {
    const errors = { id: !addForm.id.trim(), content: !addForm.content.trim() };
    setAddErrors(errors);
    if (errors.id || errors.content) return;
    setIsAdding(true);
    try {
      await apiFetch('/api/memory/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: addForm.id.trim(), type: addForm.type, content: addForm.content.trim(), metadata: {} }),
      });
      setShowAddModal(false);
      setAddForm({ id: '', type: 'idea', content: '' });
      setAddErrors({ id: false, content: false });
      await fetchData();
    } finally {
      setIsAdding(false);
    }
  };

  const handleOpenInChat = () => {
    if (!selectedNode) return;
    sessionStorage.setItem('aura_chat_context', JSON.stringify({
      nodeId: selectedNode.id,
      content: selectedNode.data?.content || '',
    }));
    navigate('/');
  };

  // Connected nodes derived from current edges state
  const connectedNodes = selectedNode
    ? edges
        .filter(e => e.source === selectedNode.id || e.target === selectedNode.id)
        .map(e => {
          const otherId = e.source === selectedNode.id ? e.target : e.source;
          const otherNode = nodes.find(n => n.id === otherId);
          return {
            id: otherId,
            label: (otherNode?.data?.label as string) || otherId,
            type: (otherNode?.data?.type as string) || 'unknown',
            relation: (e.label as string) || '',
            direction: e.source === selectedNode.id ? 'out' : 'in',
          };
        })
    : [];

  const handleAcceptSuggestion = async (sourceId: string, targetId: string) => {
    await apiFetch('/api/memory/suggestions/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_id: sourceId, target_id: targetId, relation: 'related_to' }),
    });
    setSuggestions(prev => prev.filter(s => !(s.source_id === sourceId && s.target_id === targetId)));
    await fetchData();
  };

  const handleDismissSuggestion = async (sourceId: string, targetId: string) => {
    await apiFetch('/api/memory/suggestions/dismiss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_id: sourceId, target_id: targetId }),
    });
    setSuggestions(prev => prev.filter(s => !(s.source_id === sourceId && s.target_id === targetId)));
    await fetchData();
  };

  return (
    <div className="h-full flex flex-col p-6">
      {/* Suggestions banner */}
      {suggestions.length > 0 && (
        <div className="mb-4 bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-300 text-sm font-medium mb-3">
            <Zap className="w-4 h-4" />
            AURA found {suggestions.length} potential connection{suggestions.length > 1 ? 's' : ''}
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {suggestions.map(s => (
              <div key={`${s.source_id}_${s.target_id}`} className="flex items-center gap-3 text-xs">
                <span className="text-slate-300 font-code truncate max-w-[140px]">{s.source_id}</span>
                <ArrowRight className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="text-slate-300 font-code truncate max-w-[140px]">{s.target_id}</span>
                <span className="text-amber-400/70 ml-auto shrink-0">{Math.round(s.score * 100)}%</span>
                <button onClick={() => handleAcceptSuggestion(s.source_id, s.target_id)} className="p-1 rounded hover:bg-emerald-500/20 text-emerald-400" title="Accept">
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => handleDismissSuggestion(s.source_id, s.target_id)} className="p-1 rounded hover:bg-rose-500/20 text-rose-400" title="Dismiss">
                  <XCircle className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Share2 className="text-aura-accent" />
            Knowledge Graph
          </h2>
          <p className="text-slate-400 text-sm">
            {nodes.length} nodes · {edges.length} connections — drag a handle between nodes to link them
          </p>
        </div>
        <div className="flex gap-3">
          <div ref={legendRef} className="relative">
            <button
              onClick={() => setShowLegend(v => !v)}
              className="flex items-center gap-2 px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-slate-300 hover:text-white transition-colors"
            >
              <Info className="w-4 h-4" />
              Legend
            </button>
            <AnimatePresence>
              {showLegend && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="absolute top-11 right-0 w-44 bg-aura-surface border border-aura-border rounded-xl p-3 z-20 shadow-xl space-y-2"
                >
                  {NODE_TYPE_OPTIONS.map(type => (
                    <div key={type} className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: TYPE_COLORS[type] || '#64748b' }}
                      />
                      <span className="text-xs text-slate-300 capitalize">{type}</span>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            onClick={handleResetLayout}
            title="Reset to auto-layout"
            className="flex items-center gap-2 px-4 py-2 bg-aura-surface2 border border-aura-border rounded-lg text-slate-300 hover:text-white transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Layout
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Node
          </button>
        </div>
      </div>

      {/* Graph canvas */}
      <div className="flex-1 glass-panel overflow-hidden relative">
        {nodes.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center pointer-events-none z-10">
            <Share2 className="w-12 h-12 text-slate-700" />
            <div>
              <p className="text-slate-400 font-medium">Your knowledge graph is empty</p>
              <p className="text-slate-600 text-sm mt-1">Add your first node to start building connections</p>
            </div>
          </div>
        )}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={handleNodeClick}
          onNodeDragStop={handleNodeDragStop}
          onConnect={handleConnect}
          fitView
          colorMode="dark"
        >
          <Background color="#1e2d3d" gap={20} />
          <Controls className="!bg-aura-surface2 !border-aura-border !fill-white" />
        </ReactFlow>

        {/* Node detail panel */}
        <AnimatePresence>
          {selectedNode && (
            <motion.div
              initial={{ x: 20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 20, opacity: 0 }}
              className="absolute right-0 top-0 h-full w-72 bg-aura-surface border-l border-aura-border z-10 flex flex-col p-5 overflow-y-auto custom-scrollbar"
            >
              <button
                onClick={() => setSelectedNode(null)}
                className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mt-1 mb-3">
                <span
                  className="text-[10px] uppercase tracking-widest font-bold px-2 py-1 rounded-full"
                  style={{
                    backgroundColor: `${TYPE_COLORS[selectedNode.data?.type] || '#64748b'}20`,
                    color: TYPE_COLORS[selectedNode.data?.type] || '#94a3b8',
                  }}
                >
                  {selectedNode.data?.type || 'unknown'}
                </span>
              </div>

              <h3 className="text-lg font-bold text-white leading-tight mb-2 pr-6">
                {selectedNode.id}
              </h3>

              {selectedNode.data?.content && (
                <p className="text-sm text-slate-400 leading-relaxed mb-3">
                  {selectedNode.data.content}
                </p>
              )}

              {selectedNode.data?.created_at && (
                <p className="text-[11px] text-slate-600 mb-4">
                  Added {new Date(selectedNode.data.created_at).toLocaleDateString()}
                </p>
              )}

              {/* Connections list */}
              <div className="mb-5 flex-1">
                <div className="flex items-center gap-2 text-[10px] text-slate-500 uppercase tracking-widest mb-3 pb-2 border-b border-aura-border">
                  <Link2 className="w-3.5 h-3.5 text-aura-accent shrink-0" />
                  {connectedNodes.length} Connection{connectedNodes.length !== 1 ? 's' : ''}
                </div>

                {connectedNodes.length === 0 ? (
                  <p className="text-xs text-slate-600 italic">
                    No connections yet — drag a handle to link nodes.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {connectedNodes.map((cn, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 cursor-pointer hover:bg-aura-surface2 rounded-lg p-2 -mx-2 transition-colors group"
                        onClick={() => {
                          const n = nodes.find(x => x.id === cn.id);
                          if (n) setSelectedNode(n);
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: TYPE_COLORS[cn.type] || '#64748b' }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs text-slate-300 truncate group-hover:text-white transition-colors">
                            {cn.label}
                          </div>
                          <div className="text-[10px] text-slate-600 flex items-center gap-1 mt-0.5">
                            {cn.direction === 'out' ? (
                              <>
                                <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{cn.relation}</span>
                              </>
                            ) : (
                              <>
                                <ArrowRight className="w-2.5 h-2.5 shrink-0 rotate-180" />
                                <span className="truncate">{cn.relation}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={handleOpenInChat}
                className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-all text-sm mt-auto shrink-0"
              >
                <MessageSquare className="w-4 h-4" />
                Open in Chat
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Add Node Modal */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel w-full max-w-md p-8 space-y-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <Plus className="text-aura-accent" />
                  Add Memory Node
                </h3>
                <button onClick={() => setShowAddModal(false)} className="text-slate-500 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">
                    Name / Identifier <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={addForm.id}
                    onChange={e => { setAddForm(f => ({ ...f, id: e.target.value })); setAddErrors(v => ({ ...v, id: false })); }}
                    placeholder="e.g. Project Alpha, John Smith"
                    className={`w-full bg-aura-surface2 border rounded-lg px-4 py-2 text-slate-200 focus:outline-none transition-colors text-sm ${addErrors.id ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'}`}
                  />
                  {addErrors.id && <p className="text-xs text-rose-400 mt-1">Name is required</p>}
                </div>

                <div>
                  <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Type</label>
                  <select
                    value={addForm.type}
                    onChange={e => setAddForm(f => ({ ...f, type: e.target.value }))}
                    className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:outline-none focus:border-aura-accent transition-colors text-sm"
                  >
                    {NODE_TYPE_OPTIONS.map(t => (
                      <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">
                    Content <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={addForm.content}
                    onChange={e => { setAddForm(f => ({ ...f, content: e.target.value })); setAddErrors(v => ({ ...v, content: false })); }}
                    placeholder="Describe this node..."
                    className={`w-full bg-aura-surface2 border rounded-lg px-4 py-2 text-slate-200 focus:outline-none transition-colors resize-none text-sm ${addErrors.content ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'}`}
                  />
                  {addErrors.content && <p className="text-xs text-rose-400 mt-1">Content is required</p>}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => { setShowAddModal(false); setAddErrors({ id: false, content: false }); }}
                  className="px-6 py-2 text-slate-400 hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddNode}
                  disabled={isAdding}
                  className="px-8 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors disabled:opacity-50 text-sm"
                >
                  {isAdding ? 'Adding…' : 'Add Node'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edge Creation Modal */}
      <AnimatePresence>
        {pendingConnection && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setPendingConnection(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel w-full max-w-sm p-7 space-y-5"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <GitBranch className="w-5 h-5 text-aura-accent" />
                  Create Connection
                </h3>
                <button onClick={() => setPendingConnection(null)} className="text-slate-500 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 text-sm bg-aura-surface2 rounded-lg px-3 py-2 border border-aura-border">
                <span className="text-slate-300 font-medium truncate max-w-[100px]">{pendingConnection.source}</span>
                <ArrowRight className="w-4 h-4 text-aura-accent shrink-0" />
                <span className="text-slate-300 font-medium truncate max-w-[100px]">{pendingConnection.target}</span>
              </div>

              <div>
                <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-2">
                  Relation Type
                </label>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {RELATION_PRESETS.map(r => (
                    <button
                      key={r}
                      onClick={() => setRelation(r)}
                      className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                        relation === r
                          ? 'bg-aura-accent text-aura-bg font-bold'
                          : 'bg-aura-surface2 text-slate-400 hover:text-white border border-aura-border'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={relation}
                  onChange={e => setRelation(e.target.value)}
                  placeholder="Or type a custom relation…"
                  className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-aura-accent transition-colors text-sm"
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setPendingConnection(null)}
                  className="px-5 py-2 text-slate-400 hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmEdge}
                  disabled={isCreatingEdge}
                  className="px-7 py-2 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-colors disabled:opacity-50 text-sm"
                >
                  {isCreatingEdge ? 'Linking…' : 'Link Nodes'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
