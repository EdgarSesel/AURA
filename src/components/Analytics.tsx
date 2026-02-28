import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, Brain, MessageSquare, GitBranch, Layers } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#0ea5e9', '#f43f5e', '#64748b'];

interface AnalyticsData {
  nodes_by_date: { date: string; count: number }[];
  conversations_by_date: { date: string; count: number }[];
  heatmap: { date: string; count: number }[];
  nodes_by_type: { type: string; count: number }[];
  top_connected: { id: string; type: string; content: string; connections: number }[];
  focus_usage: { focus: string; count: number }[];
  stats: { totalMessages: number; totalSessions: number; totalNodes: number; totalEdges: number };
}

export const Analytics = () => {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/analytics')
      .then(r => r.json())
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-slate-400 animate-pulse">Loading analytics...</div>
      </div>
    );
  }

  if (!data) return <div className="p-6 text-slate-400">Failed to load analytics.</div>;

  const { stats } = data;

  // Build heatmap grid (last 90 days)
  const heatmapMap = new Map(data.heatmap.map(h => [h.date, h.count]));
  const heatmapDays: { date: string; count: number }[] = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    heatmapDays.push({ date: key, count: Number(heatmapMap.get(key) ?? 0) });
  }
  const maxHeat = Math.max(1, ...heatmapDays.map(d => d.count));

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div>
        <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <BarChart3 className="text-aura-accent" />
          Analytics
        </h2>
        <p className="text-slate-400 text-sm">Your AURA usage at a glance</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Memory Nodes', value: stats.totalNodes, icon: Brain, color: 'text-indigo-400' },
          { label: 'Connections', value: stats.totalEdges, icon: GitBranch, color: 'text-emerald-400' },
          { label: 'Messages', value: stats.totalMessages, icon: MessageSquare, color: 'text-amber-400' },
          { label: 'Sessions', value: stats.totalSessions, icon: Layers, color: 'text-violet-400' },
        ].map(s => (
          <div key={s.label} className="glass-panel p-4 flex items-center gap-4">
            <s.icon className={`w-8 h-8 ${s.color}`} />
            <div>
              <div className="text-2xl font-bold text-white">{s.value}</div>
              <div className="text-xs text-slate-400">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Memory growth chart */}
        <div className="glass-panel p-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4" />
            Memory Growth (30 days)
          </h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={data.nodes_by_date}>
              <defs>
                <linearGradient id="nodeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} tickFormatter={d => d.slice(5)} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#141b24', border: '1px solid #1e293b', borderRadius: 8, color: '#e2e8f0', fontSize: 12 }} />
              <Area type="monotone" dataKey="count" stroke="#6366f1" fill="url(#nodeGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Knowledge domains pie */}
        <div className="glass-panel p-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 mb-4">
            <Brain className="w-4 h-4" />
            Knowledge Domains
          </h3>
          <div className="flex items-center gap-6">
            <ResponsiveContainer width="50%" height={200}>
              <PieChart>
                <Pie data={data.nodes_by_type} dataKey="count" nameKey="type" cx="50%" cy="50%" outerRadius={80} innerRadius={40}>
                  {data.nodes_by_type.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: '#141b24', border: '1px solid #1e293b', borderRadius: 8, color: '#e2e8f0', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2">
              {data.nodes_by_type.map((t, i) => (
                <div key={t.type} className="flex items-center gap-2 text-xs">
                  <div className="w-3 h-3 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                  <span className="text-slate-300 capitalize">{t.type}</span>
                  <span className="text-slate-500 ml-auto">{t.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Activity heatmap */}
      <div className="glass-panel p-5">
        <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 mb-4">
          <BarChart3 className="w-4 h-4" />
          Activity (last 90 days)
        </h3>
        <div className="flex flex-wrap gap-1">
          {heatmapDays.map(d => {
            const intensity = d.count / maxHeat;
            const bg = d.count === 0
              ? 'bg-slate-800'
              : intensity < 0.33 ? 'bg-aura-accent/20'
              : intensity < 0.66 ? 'bg-aura-accent/50'
              : 'bg-aura-accent';
            return (
              <div
                key={d.date}
                className={`w-3 h-3 rounded-sm ${bg} transition-colors`}
                title={`${d.date}: ${d.count} actions`}
              />
            );
          })}
        </div>
        <div className="flex items-center gap-2 mt-3 text-[10px] text-slate-500">
          <span>Less</span>
          <div className="w-3 h-3 rounded-sm bg-slate-800" />
          <div className="w-3 h-3 rounded-sm bg-aura-accent/20" />
          <div className="w-3 h-3 rounded-sm bg-aura-accent/50" />
          <div className="w-3 h-3 rounded-sm bg-aura-accent" />
          <span>More</span>
        </div>
      </div>

      {/* Top connected nodes */}
      {data.top_connected.length > 0 && (
        <div className="glass-panel p-5">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest flex items-center gap-2 mb-4">
            <GitBranch className="w-4 h-4" />
            Hub Nodes (most connected)
          </h3>
          <div className="space-y-2">
            {data.top_connected.map(n => (
              <div key={n.id} className="flex items-center gap-3 text-sm">
                <span className="font-code text-aura-accent">{n.id}</span>
                <span className="text-slate-500 capitalize text-xs">{n.type}</span>
                <span className="ml-auto text-slate-400 text-xs">{n.connections} connections</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
