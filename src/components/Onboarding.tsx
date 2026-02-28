import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, ArrowRight, Check, Brain } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface Props {
  onComplete: () => void;
}

const SLIDE = {
  initial: { opacity: 0, x: 40 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -40 },
};

export const Onboarding = ({ onComplete }: Props) => {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [focus, setFocus] = useState('');
  const [nameError, setNameError] = useState(false);
  const [focusError, setFocusError] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleStep1 = () => {
    if (!name.trim()) { setNameError(true); return; }
    setNameError(false);
    setStep(2);
  };

  const handleStep2 = async () => {
    if (!focus.trim()) { setFocusError(true); return; }
    setFocusError(false);
    setLoading(true);
    try {
      // Save name to profile
      await apiFetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'name', value: name.trim() }),
      });
      // Create first memory node
      await apiFetch('/api/memory/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: focus.trim().slice(0, 60),
          type: 'project',
          content: focus.trim(),
          metadata: { source: 'onboarding' },
        }),
      });
      setStep(3);
    } catch (err) {
      console.error('Onboarding step 2 error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = async () => {
    setLoading(true);
    try {
      await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'onboarding_complete', value: 'true' }),
      });
    } catch {}
    setLoading(false);
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-[200] bg-aura-bg/95 backdrop-blur-md flex items-center justify-center p-4">
      {/* Step indicator */}
      <div className="absolute top-8 left-1/2 -translate-x-1/2 flex items-center gap-2">
        {[1, 2, 3].map(s => (
          <div
            key={s}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              s === step ? 'w-8 bg-aura-accent' : s < step ? 'w-4 bg-aura-accent/50' : 'w-4 bg-aura-border'
            }`}
          />
        ))}
      </div>

      <div className="w-full max-w-md">
        <AnimatePresence mode="wait">

          {/* Step 1 — Name */}
          {step === 1 && (
            <motion.div key="step1" {...SLIDE} className="space-y-8">
              <div className="text-center space-y-3">
                <div className="w-16 h-16 mx-auto bg-aura-accent/10 rounded-2xl flex items-center justify-center border border-aura-accent/30">
                  <Brain className="w-8 h-8 text-aura-accent" />
                </div>
                <h1 className="text-3xl font-display font-bold text-white">Welcome to AURA</h1>
                <p className="text-slate-400">Your personal intelligence layer. Let's get you set up in 60 seconds.</p>
              </div>

              <div className="space-y-3">
                <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest">
                  What should I call you?
                </label>
                <input
                  autoFocus
                  type="text"
                  value={name}
                  onChange={e => { setName(e.target.value); setNameError(false); }}
                  onKeyDown={e => e.key === 'Enter' && handleStep1()}
                  placeholder="Your name"
                  className={`w-full bg-aura-surface2 border rounded-xl px-5 py-4 text-lg text-slate-200 focus:outline-none transition-colors ${
                    nameError ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'
                  }`}
                />
                {nameError && <p className="text-xs text-rose-400">Please enter your name</p>}
              </div>

              <button
                onClick={handleStep1}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-aura-accent text-aura-bg font-bold text-base rounded-xl hover:bg-aura-accent/90 transition-all"
              >
                Continue
                <ArrowRight className="w-5 h-5" />
              </button>
            </motion.div>
          )}

          {/* Step 2 — First node */}
          {step === 2 && (
            <motion.div key="step2" {...SLIDE} className="space-y-8">
              <div className="text-center space-y-3">
                <div className="w-16 h-16 mx-auto bg-aura-accent/10 rounded-2xl flex items-center justify-center border border-aura-accent/30">
                  <Sparkles className="w-8 h-8 text-aura-accent" />
                </div>
                <h1 className="text-3xl font-display font-bold text-white">Hi, {name}!</h1>
                <p className="text-slate-400">What's the main thing you're working on right now?</p>
              </div>

              <div className="space-y-3">
                <label className="block text-[10px] font-code text-slate-500 uppercase tracking-widest">
                  Describe your current focus
                </label>
                <textarea
                  autoFocus
                  rows={4}
                  value={focus}
                  onChange={e => { setFocus(e.target.value); setFocusError(false); }}
                  placeholder="e.g. Building a SaaS product for freelancers, Writing my first novel, Learning machine learning..."
                  className={`w-full bg-aura-surface2 border rounded-xl px-5 py-4 text-base text-slate-200 focus:outline-none transition-colors resize-none ${
                    focusError ? 'border-rose-500' : 'border-aura-border focus:border-aura-accent'
                  }`}
                />
                {focusError && <p className="text-xs text-rose-400">Please describe what you're working on</p>}
                <p className="text-xs text-slate-600">This becomes your first memory node — AURA will use it as context in every conversation.</p>
              </div>

              <button
                onClick={handleStep2}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-aura-accent text-aura-bg font-bold text-base rounded-xl hover:bg-aura-accent/90 transition-all disabled:opacity-60"
              >
                {loading ? 'Setting up…' : 'Continue'}
                {!loading && <ArrowRight className="w-5 h-5" />}
              </button>
            </motion.div>
          )}

          {/* Step 3 — Done */}
          {step === 3 && (
            <motion.div key="step3" {...SLIDE} className="space-y-8 text-center">
              <div className="space-y-3">
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  className="w-20 h-20 mx-auto bg-aura-accent/15 rounded-2xl flex items-center justify-center border border-aura-accent/40"
                >
                  <Check className="w-10 h-10 text-aura-accent" />
                </motion.div>
                <h1 className="text-3xl font-display font-bold text-white">AURA is ready</h1>
                <p className="text-slate-400 max-w-sm mx-auto">
                  Your first memory node has been created. Start a conversation and AURA will use it as context automatically.
                </p>
              </div>

              <div className="glass-panel p-4 text-left space-y-3">
                <p className="text-[10px] font-code text-slate-500 uppercase tracking-widest">What was just created</p>
                <div className="flex items-start gap-3">
                  <span className="text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 mt-0.5">
                    project
                  </span>
                  <p className="text-sm text-slate-300 leading-relaxed">{focus.slice(0, 120)}{focus.length > 120 ? '…' : ''}</p>
                </div>
              </div>

              <button
                onClick={handleFinish}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-aura-accent text-aura-bg font-bold text-base rounded-xl hover:bg-aura-accent/90 transition-all disabled:opacity-60"
              >
                {loading ? 'Loading…' : "Let's go"}
                {!loading && <ArrowRight className="w-5 h-5" />}
              </button>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
};
