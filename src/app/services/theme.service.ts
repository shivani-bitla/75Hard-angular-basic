import { Injectable, effect, inject, signal } from '@angular/core';
import { PlannerService } from './planner.service';

/** The colour tokens a theme sets (see :root in styles.css). */
export type ThemeTokens = Record<
  'plan' | 'plan-tint' | 'plan-ink' | 'done' | 'done-tint' | 'done-ink' | 'other-tint' | 'other-ink'
  | 'warn' | 'danger' | 'muted' | 'page' | 'card', string
>;

export interface Theme { id: string; name: string; note: string; tokens: ThemeTokens }

export const THEMES: Theme[] = [
  {
    id: 'classic', name: 'Classic', note: 'Blue plans, green done',
    tokens: {
      plan: '#1d4ed8', 'plan-tint': '#dbeafe', 'plan-ink': '#1e3a8a',
      done: '#047857', 'done-tint': '#d1fae5', 'done-ink': '#064e3b',
      'other-tint': '#fef3c7', 'other-ink': '#78350f',
      warn: '#b45309', danger: '#b91c1c', muted: '#4b5563', page: '#f2f2f7', card: '#ffffff',
    },
  },
  {
    id: 'rose', name: 'Rose', note: 'Rose plans, plum done',
    tokens: {
      plan: '#a74957', 'plan-tint': '#f3e3e5', 'plan-ink': '#6a2f37',
      done: '#6e3557', 'done-tint': '#e0b6c8', 'done-ink': '#4c243c',
      'other-tint': '#fbebe4', 'other-ink': '#6f2d10',
      warn: '#bb4b1b', danger: '#dc2626', muted: '#4b5563', page: '#f8f4f5', card: '#ffffff',
    },
  },
];

const KEY = 'allayday-theme';

/**
 * Applies the chosen colour theme by setting the CSS tokens on <html>. The choice is kept on
 * this device (so the right colours show before sign-in finishes) and in meta/state, so it
 * follows the person to their other devices.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private planner = inject(PlannerService);
  readonly current = signal<string>(readLocal() ?? 'classic');

  constructor() {
    effect(() => apply(this.current()));
    // A theme picked on another device arrives with the planner's meta.
    effect(() => {
      const remote = this.planner.meta().theme;
      if (remote && remote !== this.current() && THEMES.some((t) => t.id === remote)) this.current.set(remote);
    });
  }

  async choose(id: string): Promise<void> {
    if (!THEMES.some((t) => t.id === id)) return;
    this.current.set(id);
    try { localStorage.setItem(KEY, id); } catch { /* private mode: fine, it's also saved to the account */ }
    await this.planner.saveMeta({ theme: id });
  }
}

function readLocal(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function apply(id: string): void {
  if (typeof document === 'undefined') return;
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.tokens)) root.style.setProperty(`--${k}`, v);
  root.dataset['palette'] = theme.id;
}
