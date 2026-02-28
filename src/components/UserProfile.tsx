import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, Mail, Shield, Save, Loader2, CheckCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';

export const UserProfile = () => {
  const [profile, setProfile] = useState<any>({
    name: '',
    email: '',
    bio: '',
    risk_tolerance: 'medium',
    comm_style: 'direct',
    decision_pattern: 'analytical',
    primary_goal: '',
    knowledge_gaps: '',
    emotional_baseline: 'stable'
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiFetch('/api/profile')
      .then(res => res.json())
      .then(data => {
        const p: any = {};
        data.forEach((item: any) => p[item.key] = item.value);
        setProfile(prev => ({ ...prev, ...p }));
      });
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      for (const [key, value] of Object.entries(profile)) {
        await apiFetch('/api/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, value })
        });
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="h-full p-6 max-w-4xl mx-auto space-y-8 overflow-y-auto custom-scrollbar">
      <header>
        <h2 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <User className="text-aura-accent" />
          Your Profile
        </h2>
        <p className="text-slate-400 text-sm">Help AURA understand how you work — this shapes every response</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="glass-panel p-6 space-y-4">
          <h3 className="text-xs font-code text-aura-accent uppercase tracking-widest mb-4 border-b border-aura-border pb-2">Identity & Context</h3>
          <div>
            <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Full Name</label>
            <input 
              type="text" 
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Email</label>
            <input 
              type="email" 
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Professional Bio</label>
            <textarea 
              rows={3}
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm resize-none"
            />
          </div>
        </div>

        <div className="glass-panel p-6 space-y-4">
          <h3 className="text-xs font-code text-aura-accent2 uppercase tracking-widest mb-4 border-b border-aura-border pb-2">Behavioral Patterns</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Comm. Style</label>
              <select 
                value={profile.comm_style}
                onChange={(e) => setProfile({ ...profile, comm_style: e.target.value })}
                className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-3 py-2 text-slate-200 focus:border-aura-accent outline-none text-xs appearance-none"
              >
                <option value="direct">Direct / Concise</option>
                <option value="elaborate">Elaborate / Detailed</option>
                <option value="academic">Academic / Formal</option>
                <option value="casual">Casual / Friendly</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Decision Pattern</label>
              <select 
                value={profile.decision_pattern}
                onChange={(e) => setProfile({ ...profile, decision_pattern: e.target.value })}
                className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-3 py-2 text-slate-200 focus:border-aura-accent outline-none text-xs appearance-none"
              >
                <option value="analytical">Analytical</option>
                <option value="intuitive">Intuitive</option>
                <option value="collaborative">Collaborative</option>
                <option value="decisive">Fast / Decisive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Risk Tolerance</label>
            <select 
              value={profile.risk_tolerance}
              onChange={(e) => setProfile({ ...profile, risk_tolerance: e.target.value })}
              className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm appearance-none"
            >
              <option value="low">Low (Conservative)</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Aggressive)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Emotional Baseline</label>
            <select 
              value={profile.emotional_baseline}
              onChange={(e) => setProfile({ ...profile, emotional_baseline: e.target.value })}
              className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm appearance-none"
            >
              <option value="stable">Stable / Calm</option>
              <option value="energetic">High Energy</option>
              <option value="reflective">Reflective / Quiet</option>
              <option value="dynamic">Dynamic / Variable</option>
            </select>
          </div>
        </div>

        <div className="glass-panel p-6 space-y-4 md:col-span-2">
          <h3 className="text-xs font-code text-aura-accent3 uppercase tracking-widest mb-4 border-b border-aura-border pb-2">Goals & Growth</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Primary Goals</label>
              <textarea 
                rows={3}
                value={profile.primary_goal}
                onChange={(e) => setProfile({ ...profile, primary_goal: e.target.value })}
                placeholder="What are you currently striving for?"
                className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm resize-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest mb-1">Knowledge Gaps</label>
              <textarea 
                rows={3}
                value={profile.knowledge_gaps}
                onChange={(e) => setProfile({ ...profile, knowledge_gaps: e.target.value })}
                placeholder="What topics do you want AURA to help you learn?"
                className="w-full bg-aura-surface2 border border-aura-border rounded-lg px-4 py-2 text-slate-200 focus:border-aura-accent outline-none text-sm resize-none"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-4">
        <button 
          onClick={handleSave}
          disabled={isSaving}
          className="flex items-center gap-2 px-10 py-3 bg-aura-accent text-aura-bg font-bold rounded-lg hover:bg-aura-accent/90 transition-all shadow-[0_0_15px_rgba(0,212,255,0.2)] disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : saved ? <CheckCircle className="w-5 h-5" /> : <Save className="w-5 h-5" />}
          {saved ? 'Saved!' : 'Save Profile'}
        </button>
      </div>

      <div className="bg-aura-accent/5 border border-aura-accent/20 rounded-xl p-6 flex gap-4">
        <Shield className="w-6 h-6 text-aura-accent shrink-0" />
        <div>
          <h4 className="text-sm font-bold text-white mb-1">Privacy & Sovereignty</h4>
          <p className="text-xs text-slate-400 leading-relaxed">
            Your profile is stored locally on your device. AURA injects it into every conversation to give you more relevant, personalized responses — nothing is sent to any third party.
          </p>
        </div>
      </div>
    </div>
  );
};
