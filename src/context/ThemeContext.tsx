import React, { createContext, useContext, useEffect, useState } from 'react';

export interface ThemePreset {
  id: string;
  name: string;
  vars: {
    '--color-aura-bg': string;
    '--color-aura-surface': string;
    '--color-aura-surface2': string;
    '--color-aura-border': string;
    '--color-aura-accent': string;
    '--color-aura-accent2': string;
    '--color-aura-accent3': string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'cyber',
    name: 'Cyber',
    vars: {
      '--color-aura-bg': '#080a0f',
      '--color-aura-surface': '#0d1117',
      '--color-aura-surface2': '#141b24',
      '--color-aura-border': '#1e2d3d',
      '--color-aura-accent': '#00d4ff',
      '--color-aura-accent2': '#7c3aed',
      '--color-aura-accent3': '#10b981',
    },
  },
  {
    id: 'violet',
    name: 'Violet',
    vars: {
      '--color-aura-bg': '#09080f',
      '--color-aura-surface': '#110d1a',
      '--color-aura-surface2': '#1a1426',
      '--color-aura-border': '#2a1f3d',
      '--color-aura-accent': '#8b5cf6',
      '--color-aura-accent2': '#ec4899',
      '--color-aura-accent3': '#06b6d4',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald',
    vars: {
      '--color-aura-bg': '#080f0b',
      '--color-aura-surface': '#0d1712',
      '--color-aura-surface2': '#14241a',
      '--color-aura-border': '#1e3d2a',
      '--color-aura-accent': '#10b981',
      '--color-aura-accent2': '#06b6d4',
      '--color-aura-accent3': '#f59e0b',
    },
  },
  {
    id: 'amber',
    name: 'Amber',
    vars: {
      '--color-aura-bg': '#0f0d08',
      '--color-aura-surface': '#17140d',
      '--color-aura-surface2': '#241c14',
      '--color-aura-border': '#3d311e',
      '--color-aura-accent': '#f59e0b',
      '--color-aura-accent2': '#ef4444',
      '--color-aura-accent3': '#10b981',
    },
  },
  {
    id: 'rose',
    name: 'Rose',
    vars: {
      '--color-aura-bg': '#0f080a',
      '--color-aura-surface': '#170d10',
      '--color-aura-surface2': '#241419',
      '--color-aura-border': '#3d1e24',
      '--color-aura-accent': '#f43f5e',
      '--color-aura-accent2': '#a855f7',
      '--color-aura-accent3': '#10b981',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    vars: {
      '--color-aura-bg': '#030712',
      '--color-aura-surface': '#0a1128',
      '--color-aura-surface2': '#111827',
      '--color-aura-border': '#1e3a5f',
      '--color-aura-accent': '#3b82f6',
      '--color-aura-accent2': '#8b5cf6',
      '--color-aura-accent3': '#10b981',
    },
  },
];

const STORAGE_KEY = 'aura_theme';

interface ThemeContextValue {
  themeId: string;
  customAccent: string;
  applyPreset: (preset: ThemePreset) => void;
  applyCustomAccent: (color: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeId: 'cyber',
  customAccent: '#00d4ff',
  applyPreset: () => {},
  applyCustomAccent: () => {},
});

export const useTheme = () => useContext(ThemeContext);

const applyVars = (vars: ThemePreset['vars']) => {
  const root = document.documentElement;
  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
};

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [themeId, setThemeId] = useState('cyber');
  const [customAccent, setCustomAccent] = useState('#00d4ff');

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.vars) {
          applyVars(parsed.vars);
          setThemeId(parsed.id || 'custom');
          setCustomAccent(parsed.vars['--color-aura-accent'] || '#00d4ff');
        }
      } catch { /* ignore corrupt storage */ }
    }
  }, []);

  const applyPreset = (preset: ThemePreset) => {
    applyVars(preset.vars);
    setThemeId(preset.id);
    setCustomAccent(preset.vars['--color-aura-accent']);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preset));
  };

  const applyCustomAccent = (color: string) => {
    document.documentElement.style.setProperty('--color-aura-accent', color);
    setCustomAccent(color);
    setThemeId('custom');
    // Persist: blend custom accent into current saved theme
    const saved = localStorage.getItem(STORAGE_KEY);
    let currentVars = THEME_PRESETS[0].vars as Record<string, string>;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.vars) currentVars = parsed.vars;
      } catch { /* ignore */ }
    }
    const updated = { id: 'custom', vars: { ...currentVars, '--color-aura-accent': color } };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  };

  return (
    <ThemeContext.Provider value={{ themeId, customAccent, applyPreset, applyCustomAccent }}>
      {children}
    </ThemeContext.Provider>
  );
};
