import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Share2,
  Calendar,
  Settings,
  Zap,
  Activity,
  Database,
  BarChart3,
  Heart,
  FileEdit,
  LayoutDashboard,
  Mail,
  Flame,
  LogOut,
  Bell,
  X,
  Search,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  read: number;
  link?: string;
  created_at: string;
}

interface SidebarProps {
  onOpenPalette: () => void;
}

export const Sidebar = ({ onOpenPalette }: SidebarProps) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => n.read === 0).length;

  const fetchNotifications = () => {
    apiFetch('/api/notifications')
      .then(r => r.json())
      .then(data => Array.isArray(data) && setNotifications(data))
      .catch(() => {});
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30_000); // poll every 30s
    return () => clearInterval(interval);
  }, []);

  // Close panel when clicking outside
  useEffect(() => {
    if (!showNotifs) return;
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifs(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotifs]);

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
    setNotifications(prev => prev.map(n => ({ ...n, read: 1 })));
  };

  const clearAll = async () => {
    await apiFetch('/api/notifications', { method: 'DELETE' });
    setNotifications([]);
    setShowNotifs(false);
  };

  const handleNotifClick = async (notif: Notification) => {
    if (notif.read === 0) {
      await apiFetch(`/api/notifications/${notif.id}/read`, { method: 'PATCH' });
      setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, read: 1 } : n));
    }
    if (notif.link) { navigate(notif.link); setShowNotifs(false); }
  };

  const navItems = [
    { icon: MessageSquare, label: 'Chat', path: '/' },
    { icon: Share2, label: 'Knowledge Graph', path: '/graph' },
    { icon: LayoutDashboard, label: 'Kanban', path: '/kanban' },
    { icon: Mail, label: 'Email', path: '/email' },
    { icon: Flame, label: 'Habits', path: '/habits' },
    { icon: Calendar, label: 'Daily Briefing', path: '/briefing' },
    { icon: Activity, label: 'Agent Logs', path: '/logs' },
    { icon: Database, label: 'Memory', path: '/memory' },
    { icon: BarChart3, label: 'Analytics', path: '/analytics' },
    { icon: Heart, label: 'Mood', path: '/mood' },
    { icon: FileEdit, label: 'Notes', path: '/notes' },
    { icon: Zap, label: 'Automations', path: '/automations' },
  ];

  const handleLogout = () => { logout(); navigate('/login'); };
  const initials = user?.username?.slice(0, 2).toUpperCase() ?? '??';

  return (
    <motion.aside
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      className="w-64 border-r border-aura-border bg-aura-surface/50 flex flex-col h-screen sticky top-0"
    >
      <div className="p-6">
        {/* Logo + toolbar */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-8 h-8 bg-aura-accent rounded-lg flex items-center justify-center shrink-0">
            <Zap className="text-aura-bg w-5 h-5" />
          </div>
          <h1 className="font-display font-bold text-xl tracking-tight text-white flex-1">AURA</h1>

          {/* Command palette trigger */}
          <button
            onClick={onOpenPalette}
            title="Command Palette (Ctrl+P)"
            className="text-slate-500 hover:text-aura-accent transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Notification bell */}
          <div ref={notifRef} className="relative">
            <button
              onClick={() => setShowNotifs(v => !v)}
              title="Notifications"
              className="relative text-slate-500 hover:text-aura-accent transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-aura-accent text-aura-bg text-[9px] font-bold rounded-full flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {showNotifs && (
                <motion.div
                  initial={{ opacity: 0, x: -6, scale: 0.97 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -6, scale: 0.97 }}
                  className="absolute left-full top-0 ml-3 w-80 bg-aura-surface border border-aura-border rounded-xl shadow-2xl z-50 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-aura-border">
                    <span className="text-sm font-bold text-white">Notifications</span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} className="text-[10px] text-aura-accent hover:underline">
                          Mark all read
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button onClick={clearAll} className="text-slate-500 hover:text-rose-400 transition-colors">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto custom-scrollbar">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-slate-500">
                        No notifications yet
                      </div>
                    ) : (
                      notifications.map(n => (
                        <button
                          key={n.id}
                          onClick={() => handleNotifClick(n)}
                          className={`w-full text-left px-4 py-3 border-b border-aura-border/50 hover:bg-white/5 transition-colors flex gap-3 items-start ${n.read === 0 ? 'bg-aura-accent/5' : ''}`}
                        >
                          {n.read === 0 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-aura-accent shrink-0 mt-1.5" />
                          )}
                          <div className={n.read === 0 ? '' : 'pl-4'}>
                            <p className="text-sm font-medium text-slate-200">{n.title}</p>
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                            <p className="text-[10px] text-slate-600 mt-1">
                              {new Date(n.created_at).toLocaleString()}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <nav className="space-y-1 overflow-y-auto max-h-[calc(100vh-12rem)] custom-scrollbar pr-1">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `
                flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200
                ${isActive
                  ? 'bg-aura-accent/10 text-aura-accent border border-aura-accent/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'}
              `}
            >
              <item.icon className="w-5 h-5" />
              <span className="font-medium">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-auto p-6 border-t border-aura-border space-y-1">
        <NavLink
          to="/settings"
          className={({ isActive }) => `
            flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200
            ${isActive
              ? 'bg-aura-accent/10 text-aura-accent border border-aura-accent/20'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'}
          `}
        >
          <Settings className="w-5 h-5" />
          <span className="font-medium">Settings</span>
        </NavLink>

        <div className="flex items-center gap-3 px-4 py-3 rounded-lg mt-2">
          <div className="w-8 h-8 rounded-lg bg-aura-accent/20 flex items-center justify-center shrink-0">
            <span className="text-xs font-bold text-aura-accent">{initials}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-200 truncate">{user?.username}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="text-slate-500 hover:text-rose-400 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.aside>
  );
};
