import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { useHotkeys } from 'react-hotkeys-hook';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { Sidebar } from './components/Sidebar';
import { AuraChat } from './components/AuraChat';
import { KnowledgeGraph } from './components/KnowledgeGraph';
import { DailyBriefing } from './components/DailyBriefing';
import { MemoryManager } from './components/MemoryManager';
import { AgentLogs } from './components/AgentLogs';
import { UserProfile } from './components/UserProfile';
import { Settings } from './components/Settings';
import { LoginPage } from './components/LoginPage';
import { RegisterPage } from './components/RegisterPage';
import { Onboarding } from './components/Onboarding';
import { CommandPalette } from './components/CommandPalette';
import { Analytics } from './components/Analytics';
import { MoodTracker } from './components/MoodTracker';
import { Notes } from './components/Notes';
import { Kanban } from './components/Kanban';
import { EmailInbox } from './components/EmailInbox';
import { Habits } from './components/Habits';
import { Automations } from './components/Automations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Loader2 } from 'lucide-react';
import { apiFetch } from './lib/api';

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="h-screen bg-aura-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-aura-accent animate-spin" />
      </div>
    );
  }
  return user ? <>{children}</> : <Navigate to="/login" replace />;
};

const AppLayout = () => {
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    apiFetch('/api/settings')
      .then(r => r.json())
      .then((data: Record<string, string>) => {
        if (!data['onboarding_complete']) setShowOnboarding(true);
      })
      .catch(() => {});
  }, []);

  // Global Ctrl+P / Cmd+P to open command palette
  useHotkeys('ctrl+p, meta+p', (e) => {
    e.preventDefault();
    setPaletteOpen(v => !v);
  }, { enableOnFormTags: false });

  return (
    <>
      <div className="flex h-screen bg-aura-bg aura-grid overflow-hidden">
        <Sidebar onOpenPalette={() => setPaletteOpen(true)} />
        <main className="flex-1 relative overflow-hidden">
          <Routes>
            <Route path="/" element={<AuraChat />} />
            <Route path="/graph" element={<KnowledgeGraph />} />
            <Route path="/briefing" element={<DailyBriefing />} />
            <Route path="/logs" element={<AgentLogs />} />
            <Route path="/memory" element={<MemoryManager />} />
            <Route path="/profile" element={<UserProfile />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/kanban" element={<Kanban />} />
            <Route path="/email" element={<EmailInbox />} />
            <Route path="/habits" element={<Habits />} />
            <Route path="/mood" element={<MoodTracker />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/automations" element={<Automations />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
      </div>

      <AnimatePresence>
        {showOnboarding && (
          <Onboarding onComplete={() => setShowOnboarding(false)} />
        )}
      </AnimatePresence>

      <CommandPalette isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <Router>
        <ThemeProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/*" element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            } />
          </Routes>
        </AuthProvider>
        </ThemeProvider>
      </Router>
    </ErrorBoundary>
  );
}
