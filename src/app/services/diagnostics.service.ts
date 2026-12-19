import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { Firestore, addDoc, collection, serverTimestamp } from '@angular/fire/firestore';
import { filter } from 'rxjs';

export interface LogLine { at: number; level: 'error' | 'warn'; text: string }
export interface Step { at: number; what: string }

const MAX_LOGS = 50;
const MAX_STEPS = 30;

/** Short text for anything passed to console.error, without huge objects. */
function describe(value: unknown): string {
  if (value instanceof Error) {
    const code = (value as { code?: string }).code;
    return `${value.name}${code ? ` (${code})` : ''}: ${value.message}\n${(value.stack ?? '').split('\n').slice(1, 4).join('\n')}`;
  }
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** What a tap was on, by its visible label. Never reads what someone typed. */
function labelOf(target: EventTarget | null): string | null {
  const el = (target as Element | null)?.closest?.('button, a, summary, [role="switch"], input[type="checkbox"], label, select');
  if (!el) return null;
  const aria = el.getAttribute('aria-label');
  const text = aria || (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const kind = el.tagName.toLowerCase();
  if (kind === 'input' || kind === 'select') return `${kind} #${el.id || '?'}`;
  return text ? `${kind} “${text.slice(0, 60)}”` : `${kind}${el.id ? ' #' + el.id : ''}`;
}

/**
 * Keeps the last errors, warnings and steps (page changes and taps) in memory so a
 * problem report can include them. Field values are never recorded.
 */
@Injectable({ providedIn: 'root' })
export class DiagnosticsService {
  private fs = inject(Firestore);
  private auth = inject(Auth);
  private router = inject(Router);

  private logs: LogLine[] = [];
  private steps: Step[] = [];
  readonly reportOpen = signal(false);

  constructor() {
    if (typeof window === 'undefined') return;
    for (const level of ['error', 'warn'] as const) {
      const original = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        this.push(this.logs, { at: Date.now(), level, text: args.map(describe).join(' ').slice(0, 800) }, MAX_LOGS);
        original(...args);
      };
    }
    window.addEventListener('error', (e) => this.log(`Uncaught: ${describe(e.error ?? e.message)}`));
    window.addEventListener('unhandledrejection', (e) => this.log(`Unhandled promise: ${describe(e.reason)}`));
    document.addEventListener('click', (e) => {
      const what = labelOf(e.target);
      if (what) this.step(`tap ${what}`);
    }, true);
    document.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el?.id && el.type !== 'checkbox') this.step(`changed #${el.id}`);
    }, true);
    window.addEventListener('online', () => this.step('went online'));
    window.addEventListener('offline', () => this.step('went offline'));
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.step(`opened ${(e as NavigationEnd).urlAfterRedirects}`));
  }

  private push<T>(list: T[], item: T, max: number): void {
    list.push(item);
    if (list.length > max) list.splice(0, list.length - max);
  }

  log(text: string): void {
    this.push(this.logs, { at: Date.now(), level: 'error', text: text.slice(0, 800) }, MAX_LOGS);
  }

  step(what: string): void {
    this.push(this.steps, { at: Date.now(), what }, MAX_STEPS);
  }

  /** Saves a report to feedback/{id}. Only the developer can read it, in the Firebase console. */
  async send(message: string, screenshot: string | null, context: Record<string, unknown>): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) throw new Error('Not signed in');
    await addDoc(collection(this.fs, 'feedback'), {
      uid: user.uid,
      name: user.displayName ?? null,
      message: message.trim().slice(0, 4000),
      page: this.router.url,
      createdAt: serverTimestamp(),
      device: {
        userAgent: navigator.userAgent,
        viewport: `${window.innerWidth}×${window.innerHeight}`,
        online: navigator.onLine,
        installed: window.matchMedia('(display-mode: standalone)').matches,
        language: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      context,
      logs: this.logs.slice(),
      steps: this.steps.slice(),
      screenshot,
    });
  }
}
