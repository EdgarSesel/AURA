import React, { useState, useEffect, useCallback } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  DragOverlay,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  LayoutDashboard,
  Plus,
  X,
  GripVertical,
  Flag,
  Clock,
  Link2,
  MessageSquare,
  Loader2,
  CheckCircle2,
  Circle,
  Timer,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useNavigate } from 'react-router-dom';

interface TaskNode {
  id: string;
  content: string;
  metadata: string;
  created_at: string;
}

interface ParsedTask {
  id: string;
  title: string;
  body: string;
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high' | null;
  created_at: string;
  edgeCount: number;
}

const COLUMNS: { id: ParsedTask['status']; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'todo',        label: 'To Do',       icon: <Circle className="w-4 h-4" />,        color: 'text-slate-400' },
  { id: 'in-progress', label: 'In Progress',  icon: <Timer className="w-4 h-4" />,         color: 'text-amber-400' },
  { id: 'done',        label: 'Done',         icon: <CheckCircle2 className="w-4 h-4" />,  color: 'text-emerald-400' },
];

const PRIORITY_COLORS: Record<string, string> = {
  high:   'bg-rose-500/20 text-rose-300 border-rose-500/40',
  medium: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  low:    'bg-sky-500/20 text-sky-300 border-sky-500/40',
};

function parseTask(node: TaskNode): ParsedTask {
  let meta: Record<string, any> = {};
  try { meta = JSON.parse(node.metadata || '{}'); } catch { /* use empty */ }

  const lines = node.content.trim().split('\n');
  const title = lines[0].replace(/^#+\s*/, '').trim() || node.id;
  const body  = lines.slice(1).join('\n').trim();

  return {
    id:         node.id,
    title,
    body,
    status:     (['todo', 'in-progress', 'done'].includes(meta.status) ? meta.status : 'todo') as ParsedTask['status'],
    priority:   (['low', 'medium', 'high'].includes(meta.priority) ? meta.priority : null) as ParsedTask['priority'],
    created_at: node.created_at,
    edgeCount:  meta.edgeCount ?? 0,
  };
}

// ── Draggable card ────────────────────────────────────────────────────────────

function TaskCard({
  task,
  onSelect,
  onDelete,
  overlay = false,
}: {
  task: ParsedTask;
  onSelect?: () => void;
  onDelete?: () => void;
  overlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging && !overlay ? 0.3 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group bg-aura-surface border border-aura-border rounded-xl p-4 space-y-2 ${overlay ? 'shadow-2xl rotate-1 cursor-grabbing' : 'cursor-grab hover:border-aura-accent/30 transition-colors'}`}
    >
      {/* Drag handle + actions row */}
      <div className="flex items-start gap-2">
        <button
          {...attributes}
          {...listeners}
          className="mt-0.5 text-slate-600 hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
          tabIndex={-1}
        >
          <GripVertical className="w-4 h-4" />
        </button>

        <p className="flex-1 text-sm font-medium text-slate-200 leading-snug line-clamp-2">{task.title}</p>

        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          {onSelect && (
            <button
              onClick={(e) => { e.stopPropagation(); onSelect(); }}
              className="p-1 rounded hover:bg-aura-accent/10 text-slate-500 hover:text-aura-accent"
              title="View details"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="p-1 rounded hover:bg-rose-500/10 text-slate-600 hover:text-rose-400"
              title="Delete task"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body preview */}
      {task.body && (
        <p className="text-xs text-slate-500 line-clamp-2 pl-6">{task.body}</p>
      )}

      {/* Meta row */}
      <div className="flex items-center gap-2 pl-6">
        {task.priority && (
          <span className={`text-[10px] font-code uppercase tracking-wider px-1.5 py-0.5 rounded border ${PRIORITY_COLORS[task.priority]}`}>
            <Flag className="w-2.5 h-2.5 inline mr-0.5" />
            {task.priority}
          </span>
        )}
        {task.edgeCount > 0 && (
          <span className="text-[10px] text-slate-500 flex items-center gap-1">
            <Link2 className="w-2.5 h-2.5" />{task.edgeCount}
          </span>
        )}
        <span className="text-[10px] text-slate-600 ml-auto flex items-center gap-1">
          <Clock className="w-2.5 h-2.5" />
          {new Date(task.created_at).toLocaleDateString()}
        </span>
      </div>
    </div>
  );
}

// ── Column ────────────────────────────────────────────────────────────────────

function KanbanColumn({
  column,
  tasks,
  onSelect,
  onDelete,
  onAddTask,
}: {
  column: (typeof COLUMNS)[number];
  tasks: ParsedTask[];
  onSelect: (task: ParsedTask) => void;
  onDelete: (id: string) => void;
  onAddTask: (title: string, status: ParsedTask['status']) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const handleAdd = () => {
    const title = newTitle.trim();
    if (!title) return;
    onAddTask(title, column.id);
    setNewTitle('');
    setAdding(false);
  };

  return (
    <div className="flex flex-col w-72 shrink-0 bg-aura-surface/40 border border-aura-border rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-aura-border">
        <div className={`flex items-center gap-2 font-medium text-sm ${column.color}`}>
          {column.icon}
          {column.label}
          <span className="text-xs text-slate-600 font-code">{tasks.length}</span>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="p-1 rounded-lg hover:bg-aura-accent/10 text-slate-500 hover:text-aura-accent transition-colors"
          title="Add task"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Task list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[120px]">
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              onSelect={() => onSelect(task)}
              onDelete={() => onDelete(task.id)}
            />
          ))}
        </SortableContext>

        {tasks.length === 0 && !adding && (
          <div className="flex items-center justify-center h-20 text-xs text-slate-600 border border-dashed border-aura-border rounded-xl">
            No tasks yet
          </div>
        )}
      </div>

      {/* Inline add form */}
      {adding && (
        <div className="p-3 border-t border-aura-border flex gap-2">
          <input
            autoFocus
            value={newTitle}
            onChange={e => setNewTitle(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleAdd();
              if (e.key === 'Escape') { setAdding(false); setNewTitle(''); }
            }}
            placeholder="Task title…"
            className="flex-1 bg-aura-bg border border-aura-border rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-aura-accent"
          />
          <button onClick={handleAdd} className="p-2 bg-aura-accent text-aura-bg rounded-lg">
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => { setAdding(false); setNewTitle(''); }} className="p-2 text-slate-500 hover:text-slate-300">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ── Detail panel ──────────────────────────────────────────────────────────────

function DetailPanel({
  task,
  onClose,
  onSave,
  onChatAbout,
}: {
  task: ParsedTask;
  onClose: () => void;
  onSave: (id: string, content: string, priority: ParsedTask['priority']) => void;
  onChatAbout: (id: string) => void;
}) {
  const [content, setContent] = useState(`# ${task.title}\n\n${task.body}`);
  const [priority, setPriority] = useState<ParsedTask['priority']>(task.priority);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(task.id, content, priority);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 w-96 bg-aura-surface border-l border-aura-border shadow-2xl z-40 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-aura-border">
        <span className="font-code text-aura-accent text-sm truncate">{task.id}</span>
        <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {/* Priority */}
        <div>
          <label className="text-xs text-slate-500 block mb-2">Priority</label>
          <div className="flex gap-2">
            {(['high', 'medium', 'low', null] as const).map(p => (
              <button
                key={String(p)}
                onClick={() => setPriority(p)}
                className={`px-3 py-1.5 rounded-lg text-xs border transition-all ${
                  priority === p
                    ? p ? PRIORITY_COLORS[p] + ' border-opacity-100' : 'bg-slate-700 text-slate-200 border-slate-600'
                    : 'bg-aura-bg text-slate-500 border-aura-border hover:border-slate-500'
                }`}
              >
                {p ?? 'None'}
              </button>
            ))}
          </div>
        </div>

        {/* Content editor */}
        <div className="flex-1">
          <label className="text-xs text-slate-500 block mb-2">Content (Markdown)</label>
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            rows={12}
            className="w-full bg-aura-bg border border-aura-border rounded-xl px-4 py-3 text-sm text-slate-200 font-code leading-relaxed resize-none focus:outline-none focus:border-aura-accent"
          />
        </div>

        {/* Created at */}
        <p className="text-xs text-slate-600">
          Created {new Date(task.created_at).toLocaleString()}
        </p>
      </div>

      {/* Actions */}
      <div className="p-4 border-t border-aura-border flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-aura-accent text-aura-bg rounded-xl text-sm font-medium hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Save
        </button>
        <button
          onClick={() => onChatAbout(task.id)}
          className="flex items-center gap-2 px-4 py-2.5 bg-aura-surface2 border border-aura-border text-slate-300 rounded-xl text-sm hover:border-aura-accent/30 hover:text-aura-accent transition-all"
        >
          <MessageSquare className="w-4 h-4" />
          Chat
        </button>
      </div>
    </div>
  );
}

// ── Main Kanban component ─────────────────────────────────────────────────────

export const Kanban = () => {
  const [tasks, setTasks] = useState<ParsedTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTask, setActiveTask] = useState<ParsedTask | null>(null);
  const [selectedTask, setSelectedTask] = useState<ParsedTask | null>(null);
  const navigate = useNavigate();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const fetchTasks = useCallback(async () => {
    try {
      const res = await apiFetch('/api/memory/nodes?limit=500');
      const data = await res.json();
      const nodes: TaskNode[] = (data.nodes ?? data).filter((n: any) => n.type === 'task');

      // Fetch edge counts per node
      let edgeCounts: Record<string, number> = {};
      try {
        const edgeRes = await apiFetch('/api/memory/edges');
        const edgesData = await edgeRes.json();
        const edges: { source_id: string; target_id: string }[] = edgesData.edges ?? edgesData;
        for (const e of edges) {
          edgeCounts[e.source_id] = (edgeCounts[e.source_id] ?? 0) + 1;
          edgeCounts[e.target_id] = (edgeCounts[e.target_id] ?? 0) + 1;
        }
      } catch { /* no edges */ }

      setTasks(
        nodes.map(n => {
          const parsed = parseTask(n);
          parsed.edgeCount = edgeCounts[n.id] ?? 0;
          return parsed;
        })
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  const tasksForColumn = (status: ParsedTask['status']) =>
    tasks.filter(t => t.status === status);

  // ── DnD handlers ─────────────────────────────────────────────────────────────

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasks.find(t => t.id === event.active.id);
    setActiveTask(task ?? null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId   = String(over.id);
    if (activeId === overId) return;

    const activeTask = tasks.find(t => t.id === activeId);
    if (!activeTask) return;

    // Is overId a column id?
    const overColumn = COLUMNS.find(c => c.id === overId);
    if (overColumn && activeTask.status !== overColumn.id) {
      setTasks(prev => prev.map(t => t.id === activeId ? { ...t, status: overColumn.id } : t));
      return;
    }

    // Is overId a task id in a different column?
    const overTask = tasks.find(t => t.id === overId);
    if (overTask && overTask.status !== activeTask.status) {
      setTasks(prev => prev.map(t => t.id === activeId ? { ...t, status: overTask.status } : t));
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId   = String(over.id);

    const task = tasks.find(t => t.id === activeId);
    if (!task) return;

    // Reorder within same column
    if (activeId !== overId) {
      const overTask = tasks.find(t => t.id === overId);
      if (overTask && overTask.status === task.status) {
        setTasks(prev => {
          const columnTasks = prev.filter(t => t.status === task.status);
          const others      = prev.filter(t => t.status !== task.status);
          const oldIndex    = columnTasks.findIndex(t => t.id === activeId);
          const newIndex    = columnTasks.findIndex(t => t.id === overId);
          if (oldIndex === -1 || newIndex === -1) return prev;
          return [...others, ...arrayMove(columnTasks, oldIndex, newIndex)];
        });
      }
    }

    // Persist status change to backend
    try {
      await apiFetch('/api/memory/nodes/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: activeId, status: task.status, priority: task.priority }),
      });
    } catch { /* silent — local state already updated */ }
  };

  // ── Task actions ──────────────────────────────────────────────────────────────

  const handleAddTask = async (title: string, status: ParsedTask['status']) => {
    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || `task_${Date.now()}`;
    const content = `# ${title}`;
    try {
      await apiFetch('/api/memory/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, type: 'task', content, metadata: { status } }),
      });
      setTasks(prev => [{
        id, title, body: '', status, priority: null,
        created_at: new Date().toISOString(), edgeCount: 0,
      }, ...prev]);
    } catch (err) {
      console.error('[Kanban] Failed to create task:', err);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setTasks(prev => prev.filter(t => t.id !== taskId));
    if (selectedTask?.id === taskId) setSelectedTask(null);
    try {
      await apiFetch(`/api/memory/nodes/${taskId}`, { method: 'DELETE' });
    } catch { /* silent */ }
  };

  const handleSaveTask = async (id: string, content: string, priority: ParsedTask['priority']) => {
    await apiFetch('/api/memory/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, type: 'task', content }),
    });
    await apiFetch('/api/memory/nodes/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: selectedTask?.status, priority }),
    });
    const lines = content.trim().split('\n');
    const title = lines[0].replace(/^#+\s*/, '').trim() || id;
    const body  = lines.slice(1).join('\n').trim();
    setTasks(prev => prev.map(t => t.id === id ? { ...t, title, body, priority } : t));
    setSelectedTask(prev => prev ? { ...prev, title, body, priority } : null);
  };

  const handleChatAbout = (taskId: string) => {
    navigate('/', { state: { preloadContext: taskId } });
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-aura-accent animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-aura-border flex items-center gap-3 shrink-0">
        <LayoutDashboard className="w-5 h-5 text-aura-accent" />
        <h2 className="text-lg font-display font-bold text-white">Kanban Board</h2>
        <span className="text-xs font-code text-slate-500 ml-auto">
          {tasks.length} task{tasks.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Board */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-4 p-6 h-full items-start">
            {COLUMNS.map(col => (
              <KanbanColumn
                key={col.id}
                column={col}
                tasks={tasksForColumn(col.id)}
                onSelect={setSelectedTask}
                onDelete={handleDeleteTask}
                onAddTask={handleAddTask}
              />
            ))}
          </div>

          <DragOverlay>
            {activeTask && (
              <TaskCard task={activeTask} overlay />
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Detail panel */}
      {selectedTask && (
        <DetailPanel
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onSave={handleSaveTask}
          onChatAbout={handleChatAbout}
        />
      )}
    </div>
  );
};
