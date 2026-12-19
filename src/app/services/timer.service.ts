import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Firestore, Unsubscribe, deleteDoc, doc, onSnapshot, setDoc } from '@angular/fire/firestore';
import { hhmmFromDate, toDateStr } from './date-utils';
import { Entry, TimerMode, TimerState } from './planner.models';
import { PlannerService, commit } from './planner.service';

/**
 * The one focus timer. It never starts on its own: it needs a planned task or a named "other" task.
 * Its state lives in users/{uid}/meta/timer and is watched live, so starting, pausing or
 * stopping it on one device shows on every other one.
 */
@Injectable({ providedIn: 'root' })
export class TimerService {
  private fs = inject(Firestore);
  private auth = inject(Auth);
  private planner = inject(PlannerService);

  readonly state = signal<TimerState | null>(null);
  private readonly now = signal(Date.now());
  private tick: ReturnType<typeof setInterval> | null = null;
  private loadedFor: string | null = null;
  private unsub: Unsubscribe | null = null;

  readonly running = computed(() => !!this.state());
  readonly paused = computed(() => !!this.state()?.pausedAt);

  readonly elapsedMs = computed(() => {
    const s = this.state();
    if (!s) return 0;
    const end = s.pausedAt ?? this.now();
    return Math.max(0, end - s.startedAt - s.pausedMs);
  });

  /** Pomodoro only: time left, negative once it runs over. */
  readonly remainingMs = computed(() => {
    const s = this.state();
    return s && s.mode === 'pomodoro' ? s.minutes * 60_000 - this.elapsedMs() : 0;
  });

  readonly timesUp = computed(() => this.state()?.mode === 'pomodoro' && this.remainingMs() <= 0);

  /** 0…1 of the Pomodoro used, for the ring. */
  readonly progress = computed(() => {
    const s = this.state();
    if (!s || s.mode !== 'pomodoro') return 0;
    return Math.min(1, this.elapsedMs() / (s.minutes * 60_000));
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTicking());
  }

  private ref() {
    const uid = this.auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    return doc(this.fs, `users/${uid}/meta/timer`);
  }

  /** Starts watching the timer doc; resolves once its current state is known. */
  load(): Promise<void> {
    const uid = this.auth.currentUser?.uid ?? null;
    if (!uid || this.loadedFor === uid) return Promise.resolve();
    this.clear();
    this.loadedFor = uid;
    return new Promise<void>((resolve) => {
      let first = true;
      this.unsub = onSnapshot(this.ref(), (snap) => {
        const s = snap.exists() ? (snap.data() as TimerState) : null;
        this.state.set(s && s.startedAt ? s : null);
        if (this.state()) this.startTicking(); else this.stopTicking();
        if (first) { first = false; resolve(); }
      }, (err) => {
        console.warn('Could not watch the timer', err);
        if (first) { first = false; resolve(); }
      });
    });
  }

  /** On sign-out: stop watching and forget the timer. */
  clear(): void {
    this.unsub?.();
    this.unsub = null;
    this.loadedFor = null;
    this.state.set(null);
    this.stopTicking();
  }

  private startTicking(): void {
    this.now.set(Date.now());
    if (this.tick) return;
    this.tick = setInterval(() => this.now.set(Date.now()), 1000);
  }

  private stopTicking(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }

  private async persist(): Promise<void> {
    const s = this.state();
    try {
      await commit(s ? setDoc(this.ref(), s) : deleteDoc(this.ref()), (err) => {
        console.error('Could not save the timer', err);
        this.planner.saveError.set("Couldn't save the timer. It's still running on this device.");
      });
    } catch (err) {
      console.error('Could not save the timer', err);
    }
  }

  /** Starts a timer; `startedAt` can be in the past to pick up something already under way. */
  async start(
    title: string, taskId: string | null, mode: TimerMode, minutes = 25, extra: TimerState['extra'] = null, startedAt = Date.now(),
  ): Promise<void> {
    if (!title.trim()) return;
    this.state.set({ title: title.trim(), taskId, startedAt: Math.min(startedAt, Date.now()), mode, minutes, pausedAt: null, pausedMs: 0, extra });
    this.startTicking();
    await this.persist();
  }

  async pause(): Promise<void> {
    const s = this.state();
    if (!s || s.pausedAt) return;
    this.state.set({ ...s, pausedAt: Date.now() });
    await this.persist();
  }

  async resume(): Promise<void> {
    const s = this.state();
    if (!s || !s.pausedAt) return;
    this.state.set({ ...s, pausedMs: s.pausedMs + (Date.now() - s.pausedAt), pausedAt: null });
    this.now.set(Date.now());
    await this.persist();
  }

  async discard(): Promise<void> {
    this.state.set(null);
    this.stopTicking();
    await this.persist();
  }

  /** Stops the timer and saves the time to Done. Returns the new entry. */
  async stop(): Promise<Entry | null> {
    const s = this.state();
    if (!s) return null;
    const startDate = new Date(s.startedAt);
    const stopDate = new Date(s.startedAt + Math.max(60_000, this.elapsedMs()));
    const date = toDateStr(startDate);
    const sameDay = toDateStr(stopDate) === date;
    const task = this.planner.task(s.taskId);
    const entry: Entry = {
      ...this.planner.blankEntry(date, s.title),
      taskId: s.taskId,
      description: s.extra?.description ?? '',
      kind: s.extra?.kind ?? null,
      start: hhmmFromDate(startDate),
      stop: sameDay ? hhmmFromDate(stopDate) : '23:59',
      mode: s.mode,
      loggedLate: false,
      items: s.extra?.items?.length ? s.extra.items : (task?.items ?? []).map((i) => ({
        id: i.id, text: i.text, done: this.planner.day(date).items[task!.id]?.includes(i.id) ?? false,
      })),
    };
    this.state.set(null);
    this.stopTicking();
    await Promise.all([this.planner.saveEntry(entry), this.persist()]);
    return entry;
  }
}
