import { Injectable, computed, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import {
  DocumentData, Firestore, Query, QuerySnapshot, Unsubscribe, collection, deleteDoc, disableNetwork, doc, documentId,
  enableNetwork, getDoc, onSnapshot, query, setDoc, updateDoc, waitForPendingWrites, where,
} from '@angular/fire/firestore';
import {
  addDays, addMonths, dayOfMonth, monthTitle, daysBetween, hhmmFromDate, minutesOf, monthKeyOf, newId, todayStr, weekdayOf,
} from './date-utils';
import { ProfileService } from './profile.service';
import {
  Away, DayDoc, Entry, EventItem, Goal, MetaState, PlanTask, Status, Vision,
} from './planner.models';

const EMPTY_DAY: DayDoc = { status: {}, items: {}, feeling: null };

/** Firestore rejects `undefined`; drop it everywhere. */
function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Waits for Firestore to confirm a write, but not forever: offline (or on a slow link) the
 * write is already in the local cache and will be sent when the connection is back, so the
 * UI moves on after a short wait. Resolves false only if the server refused it.
 */
export function commit(op: Promise<void>, onError: (err: unknown) => void): Promise<boolean> {
  let settled = false, counted = false;
  const confirmed = op.then(() => true, (err) => { onError(err); return false; })
    .finally(() => { settled = true; if (counted) pendingWrites.update((n) => n - 1); });
  const queued = new Promise<boolean>((r) => setTimeout(() => {
    // Not confirmed yet: it's saved on this device and waiting to go to the server.
    if (!settled) { counted = true; pendingWrites.update((n) => n + 1); }
    r(true);
  }, navigator.onLine ? 4000 : 0));
  return Promise.race([confirmed, queued]);
}

/** Changes saved on this device that the server hasn't confirmed yet (this session). */
export const pendingWrites = signal(0);

/**
 * All of one user's planner data, kept live with Firestore listeners: changes from other devices
 * (or made while offline and synced later) show up on their own. Writes go to the local cache
 * at once and to the server as soon as it can be reached.
 */
@Injectable({ providedIn: 'root' })
export class PlannerService {
  private fs = inject(Firestore);
  private auth = inject(Auth);
  private profiles = inject(ProfileService);

  readonly ready = signal(false);
  /** Month loads in flight, for the progress bar. */
  readonly loading = signal(0);
  /** Last failed save, shown as a toast. */
  readonly saveError = signal<string | null>(null);
  /** Connection state, for the offline / syncing pill. */
  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly syncing = signal(false);
  /** Changes waiting to reach the server: this session's, plus any left from before a reload. */
  readonly pending = pendingWrites;
  readonly queuedFromBefore = signal(false);

  readonly tasks = signal<PlanTask[]>([]);
  readonly goals = signal<Goal[]>([]);
  readonly events = signal<EventItem[]>([]);
  readonly away = signal<Away[]>([]);
  readonly visions = signal<Record<string, Vision>>({});
  readonly meta = signal<MetaState>({ lastSeen: null, seeded: false });
  private readonly days = signal<Record<string, DayDoc>>({});
  private readonly entryMap = signal<Record<string, Entry>>({});
  private readonly loadedMonths = signal<Set<string>>(new Set());
  private readonly failedMonths = signal<Set<string>>(new Set());
  /** Bumped on every reset, so loads started for a previous user are dropped. */
  private generation = 0;
  private monthLoads = new Map<string, Promise<void>>();
  private initPromise: Promise<void> | null = null;
  private initUid: string | null = null;
  private initFailed = false;
  /** Live listeners: the always-on ones, and one per loaded month. */
  private unsubs: Unsubscribe[] = [];
  private monthUnsubs = new Map<string, Unsubscribe[]>();
  private hiddenAt = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('offline', () => this.online.set(false));
    window.addEventListener('online', () => { this.online.set(true); void this.resync(); });
    // Phones freeze background tabs; after a while away, reconnect at once instead of waiting.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.hiddenAt = Date.now();
      else if (this.hiddenAt && Date.now() - this.hiddenAt > 60_000) void this.resync();
    });
  }

  /**
   * Back online (or back in the app): restart Firestore's connection so listeners catch up
   * straight away, retry anything that failed to load, and wait for queued writes to go out.
   */
  async resync(): Promise<void> {
    if (!this.auth.currentUser) return;
    this.syncing.set(true);
    try {
      await disableNetwork(this.fs);
      await enableNetwork(this.fs);
      if (this.initFailed) { this.initPromise = null; await this.init(); }
      for (const m of [...this.failedMonths()]) void this.ensureMonth(m);
      if (this.saveError()?.includes('offline')) this.saveError.set(null);
      await Promise.race([waitForPendingWrites(this.fs).then(() => this.queuedFromBefore.set(false)), new Promise((r) => setTimeout(r, 15_000))]);
    } catch (err) {
      console.warn('Resync failed', err);
    } finally {
      this.syncing.set(false);
    }
  }

  /** Listens to a query or doc; resolves on the first snapshot, rejects if that first one fails. */
  private listen(
    target: Query<DocumentData>, apply: (snap: QuerySnapshot<DocumentData>) => void, bucket: Unsubscribe[],
  ): Promise<void> {
    const gen = this.generation;
    return new Promise<void>((resolve, reject) => {
      let first = true;
      const unsub = onSnapshot(target, (snap) => {
        if (gen !== this.generation) return;
        apply(snap);
        if (first) { first = false; resolve(); }
      }, (err) => {
        if (first) { first = false; reject(err); return; }
        console.error('Live update stopped', err);
        this.saveError.set(problem('Live updates stopped', err));
      });
      bucket.push(unsub);
    });
  }

  readonly entries = computed(() => Object.values(this.entryMap()));

  private get uid(): string {
    const u = this.auth.currentUser;
    if (!u) throw new Error('Not signed in');
    return u.uid;
  }

  private path(...parts: string[]): string {
    return ['users', this.uid, ...parts].join('/');
  }

  // ---------------------------------------------------------------------------
  // Loading
  // ---------------------------------------------------------------------------

  /** Loads everything that isn't per-month. Safe to call many times. */
  init(): Promise<void> {
    const uid = this.auth.currentUser?.uid ?? null;
    if (this.initPromise && this.initUid === uid) return this.initPromise;
    this.initUid = uid;
    this.reset();
    this.initFailed = false;
    this.initPromise = this.loadAll().catch((err) => {
      this.initFailed = true;
      console.error('Could not load the planner', err);
      this.saveError.set(problem("Couldn't load your planner", err));
      this.ready.set(true);
    });
    return this.initPromise;
  }

  /** On sign-out: drop the cached data so the next sign-in, even as the same person, loads fresh. */
  clear(): void {
    this.initPromise = null;
    this.initUid = null;
    this.reset();
  }

  private reset(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.monthUnsubs.forEach((list) => list.forEach((u) => u()));
    this.monthUnsubs.clear();
    this.ready.set(false);
    this.tasks.set([]); this.goals.set([]); this.events.set([]); this.away.set([]);
    this.visions.set({}); this.days.set({}); this.entryMap.set({});
    this.loadedMonths.set(new Set()); this.failedMonths.set(new Set()); this.monthLoads.clear();
    this.generation++;
  }

  private async loadAll(): Promise<void> {
    const col = (name: string) => collection(this.fs, this.path(name));
    const rows = <T>(snap: QuerySnapshot<DocumentData>) => snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T);
    await Promise.all([
      this.listen(col('tasks'), (s) => this.tasks.set(rows<PlanTask>(s)
        .map((t) => ({ ...t, items: t.items ?? [], until: t.until ?? null, deadline: t.deadline ?? null }))), this.unsubs),
      this.listen(col('goals'), (s) => this.goals.set(rows<Goal>(s)), this.unsubs),
      this.listen(col('events'), (s) => this.events.set(rows<EventItem>(s)), this.unsubs),
      this.listen(col('away'), (s) => this.away.set(rows<Away>(s)), this.unsubs),
      this.listen(col('vision'), (s) => {
        const visions: Record<string, Vision> = {};
        s.docs.forEach((d) => (visions[d.id] = d.data() as Vision));
        this.visions.set(visions);
      }, this.unsubs),
    ]);
    // meta/state is a single doc; read it once (it only holds lastSeen and the seeded flag).
    const metaSnap = await getDoc(doc(this.fs, this.path('meta', 'state')));
    const meta = metaSnap.exists() ? (metaSnap.data() as MetaState) : { lastSeen: null, seeded: false };
    this.meta.set({ lastSeen: meta.lastSeen ?? null, seeded: !!meta.seeded, theme: meta.theme });
    await this.ensureProfileAndSeed();
    const today = todayStr();
    await this.ensureRange(addDays(today, -7), addDays(today, 7));
    this.ready.set(true);
    this.watchQueuedFromBefore();
  }

  /**
   * Changes made offline last time are kept on the device and sent once the server can be
   * reached. If some are still waiting after a moment, say so until they're through.
   */
  private watchQueuedFromBefore(): void {
    let done = false;
    void waitForPendingWrites(this.fs).then(() => { done = true; this.queuedFromBefore.set(false); }, () => undefined);
    setTimeout(() => { if (!done) this.queuedFromBefore.set(true); }, 800);
  }

  /** Makes sure the public profile exists (friends search) and turns old daily habits into repeating tasks once. */
  private async ensureProfileAndSeed(): Promise<void> {
    const profileRef = doc(this.fs, `users/${this.uid}`);
    const snap = await getDoc(profileRef);
    const user = this.auth.currentUser;
    if (!snap.exists()) {
      // First sign-in: this is where a new account gets its public profile and a unique username.
      const username = await this.profiles.reserveFirstUsername(user?.email ?? null);
      await setDoc(profileRef, {
        username,
        displayName: user?.displayName || 'Planner',
        startDate: todayStr(), tasksConfig: [], logs: {}, onboarded: true,
      });
    } else if (!this.meta().seeded && this.tasks().length === 0) {
      const habits = ((snap.data() as { tasksConfig?: { id: string; name: string }[] }).tasksConfig ?? []);
      const today = todayStr();
      for (const [i, h] of habits.entries()) {
        await this.saveTask({
          id: newId(), title: h.name, description: '', date: today, time: null, repeat: 'daily', until: null,
          deadline: null, items: [], goalId: null, habitId: h.id, createdAt: Date.now() + i,
        });
      }
    }
    if (!this.meta().seeded) await this.saveMeta({ seeded: true });
  }

  isMonthLoaded(monthKey: string): boolean {
    return this.loadedMonths().has(monthKey);
  }

  isMonthFailed(monthKey: string): boolean {
    return this.failedMonths().has(monthKey);
  }

  /** Loads one month's day ticks and Done entries. */
  ensureMonth(monthKey: string): Promise<void> {
    // Signed out (e.g. a page still on screen while logging out): nothing to load.
    if (!this.auth.currentUser) return Promise.resolve();
    const existing = this.monthLoads.get(monthKey);
    if (existing) return existing;
    const gen = this.generation;
    this.failedMonths.update((s) => { const n = new Set(s); n.delete(monthKey); return n; });
    const bucket: Unsubscribe[] = [];
    this.monthUnsubs.get(monthKey)?.forEach((u) => u());
    this.monthUnsubs.set(monthKey, bucket);
    const inMonth = (date: string) => date.startsWith(monthKey + '-');
    const from = `${monthKey}-01`;
    const to = `${monthKey}-31`;
    this.loading.update((n) => n + 1);
    const load = (async () => {
      // Each listener replaces this month's slice whenever anything in it changes.
      await Promise.all([
        this.listen(query(collection(this.fs, this.path('days')), where(documentId(), '>=', from), where(documentId(), '<=', to)), (snap) => {
          const days = Object.fromEntries(Object.entries(this.days()).filter(([d]) => !inMonth(d)));
          snap.docs.forEach((d) => {
            const data = d.data() as Partial<DayDoc>;
            days[d.id] = { status: data.status ?? {}, items: data.items ?? {}, feeling: data.feeling ?? null };
          });
          this.days.set(days);
        }, bucket),
        this.listen(query(collection(this.fs, this.path('entries')), where(documentId(), '>=', from), where(documentId(), '<=', to + '~\uf8ff')), (snap) => {
          const entries = Object.fromEntries(Object.entries(this.entryMap()).filter(([, e]) => !inMonth(e.date)));
          snap.docs.forEach((d) => {
            const e = d.data() as Entry;
            entries[e.id ?? d.id] = { ...e, id: e.id ?? d.id, items: e.items ?? [] };
          });
          this.entryMap.set(entries);
        }, bucket),
      ]);
      if (gen !== this.generation) return; // Another user signed in meanwhile.
      this.loadedMonths.update((s) => new Set(s).add(monthKey));
    })().catch((err) => {
      if (gen !== this.generation) return;
      bucket.forEach((u) => u());
      this.monthLoads.delete(monthKey); // So the next visit (or coming back online) tries again.
      this.failedMonths.update((s) => new Set(s).add(monthKey));
      console.error('Could not load', monthKey, err);
      this.saveError.set(problem(`Couldn't load ${monthTitle(monthKey)}`, err));
    }).finally(() => this.loading.update((n) => n - 1));
    this.monthLoads.set(monthKey, load);
    return load;
  }

  async ensureRange(from: string, to: string): Promise<void> {
    const months: string[] = [];
    for (let m = monthKeyOf(from); m <= monthKeyOf(to); m = addMonths(m, 1)) months.push(m);
    await Promise.all(months.map((m) => this.ensureMonth(m)));
  }

  // ---------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------

  task(id: string | null | undefined): PlanTask | undefined {
    return id ? this.tasks().find((t) => t.id === id) : undefined;
  }

  entry(id: string): Entry | undefined {
    return this.entryMap()[id];
  }

  /** Does a Plan task happen on this day? */
  occurs(t: PlanTask, date: string): boolean {
    if (!t.date || date < t.date) return false;
    if (t.until && date > t.until) return false;
    switch (t.repeat) {
      case 'once': return date === t.date;
      case 'daily': return true;
      case 'weekdays': { const w = weekdayOf(date); return w >= 1 && w <= 5; }
      case 'weekly': return weekdayOf(date) === weekdayOf(t.date);
      case 'monthly': return dayOfMonth(date) === dayOfMonth(t.date);
    }
  }

  /** Plan tasks on a day: timed ones by start time, then the rest. */
  tasksOn(date: string): PlanTask[] {
    return this.tasks()
      .filter((t) => this.occurs(t, date))
      .sort((a, b) => (a.time ?? '99') < (b.time ?? '99') ? -1 : (a.time ?? '99') > (b.time ?? '99') ? 1 : a.createdAt - b.createdAt);
  }

  someday(): PlanTask[] {
    return this.tasks().filter((t) => !t.date).sort((a, b) => a.createdAt - b.createdAt);
  }

  /** Tasks whose deadline falls on this day. */
  dueOn(date: string): PlanTask[] {
    return this.tasks().filter((t) => t.deadline?.date === date);
  }

  entriesOn(date: string): Entry[] {
    return this.entries()
      .filter((e) => e.date === date)
      .sort((a, b) => (a.start ?? '99') < (b.start ?? '99') ? -1 : (a.start ?? '99') > (b.start ?? '99') ? 1 : a.createdAt - b.createdAt);
  }

  entriesForTask(taskId: string, date?: string): Entry[] {
    return this.entries().filter((e) => e.taskId === taskId && (!date || e.date === date))
      .sort((a, b) => (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? '')));
  }

  day(date: string): DayDoc {
    return this.days()[date] ?? EMPTY_DAY;
  }

  statusOf(taskId: string, date: string): Status | null {
    return this.day(date).status[taskId] ?? null;
  }

  awayOn(date: string): Away | undefined {
    return this.away().find((a) => a.from <= date && date <= a.to);
  }

  /** Repeating tasks pause while away, so those days don't count as missed. */
  isPaused(t: PlanTask, date: string): boolean {
    return t.repeat !== 'once' && !!this.away().find((a) => a.pause && a.from <= date && date <= a.to);
  }

  /** Minutes of tracked time on a day. */
  trackedMinutes(date: string): number {
    return this.entriesOn(date).reduce((sum, e) => sum + (e.start && e.stop ? Math.max(0, minutesOf(e.stop) - minutesOf(e.start)) : 0), 0);
  }

  /** Anything logged for that day? */
  hasActivity(date: string): boolean {
    const d = this.days()[date];
    return this.entriesOn(date).length > 0 || !!d && (Object.keys(d.status).length > 0 || d.feeling !== null);
  }

  /** Days in the goal's month where a task linked to it was marked done. */
  goalProgress(g: Goal): number {
    const linked = this.tasks().filter((t) => t.goalId === g.id).map((t) => t.id);
    if (!linked.length) return 0;
    return Object.entries(this.days())
      .filter(([date, d]) => date.startsWith(g.period) && linked.some((id) => d.status[id] === 'did'))
      .length;
  }

  /** A yearly goal's month goals, and how many are met. */
  yearProgress(g: Goal): { done: number; total: number } {
    const kids = this.goals().filter((m) => m.scope === 'month' && m.parentId === g.id);
    const met = kids.filter((m) => m.done || (!!m.target && this.goalProgress(m) >= m.target)).length;
    return { done: met, total: kids.length };
  }

  goalsFor(scope: 'month' | 'year', period: string): Goal[] {
    return this.goals().filter((g) => g.scope === scope && g.period === period).sort((a, b) => a.createdAt - b.createdAt);
  }

  vision(year: string): Vision {
    return this.visions()[year] ?? { statement: '', tiles: [] };
  }

  /**
   * Empty days just before today, if there are 2 or more, since the app was last opened.
   * Returns [from, to] or null.
   */
  async findGap(today = todayStr()): Promise<[string, string] | null> {
    const last = this.meta().lastSeen;
    if (!last || daysBetween(last, today) < 3) return null;
    const from = addDays(last, 1);
    const to = addDays(today, -1);
    await this.ensureRange(from, to);
    let start = to;
    while (start >= from && !this.hasActivity(start)) start = addDays(start, -1);
    start = addDays(start, 1);
    return daysBetween(start, to) >= 1 ? [start, to] : null;
  }

  // ---------------------------------------------------------------------------
  // Writing (local first, then Firestore)
  // ---------------------------------------------------------------------------

  private write(path: string, data: object | null, merge = false): Promise<boolean> {
    try {
      const op = data === null
        ? deleteDoc(doc(this.fs, path))
        : setDoc(doc(this.fs, path), clean(data), merge ? { merge: true } : {});
      return commit(op, (err) => {
        console.error('Save failed', path, err);
        this.saveError.set(problem("Couldn't save", err));
      });
    } catch (err) {
      console.error('Save failed', path, err);
      this.saveError.set(problem("Couldn't save", err));
      return Promise.resolve(false);
    }
  }

  async saveMeta(patch: Partial<MetaState>): Promise<void> {
    this.meta.update((m) => ({ ...m, ...patch }));
    await this.write(this.path('meta', 'state'), patch, true);
  }

  async saveTask(t: PlanTask): Promise<boolean> {
    this.tasks.update((list) => [...list.filter((x) => x.id !== t.id), t]);
    const { id, ...data } = t;
    return this.write(this.path('tasks', id), data);
  }

  async deleteTask(id: string): Promise<void> {
    this.tasks.update((list) => list.filter((t) => t.id !== id));
    await this.write(this.path('tasks', id), null);
  }

  private async saveDay(date: string, day: DayDoc): Promise<void> {
    this.days.update((d) => ({ ...d, [date]: day }));
    await this.write(this.path('days', date), day);
  }

  async setStatus(taskId: string, date: string, status: Status | null): Promise<void> {
    const day = this.day(date);
    const next = { ...day.status };
    if (status) next[taskId] = status; else delete next[taskId];
    await this.saveDay(date, { ...day, status: next });
    const habitId = this.task(taskId)?.habitId;
    if (habitId) {
      try {
        await updateDoc(doc(this.fs, `users/${this.uid}`), { [`logs.${date}.${habitId}`]: status === 'did' });
      } catch (err) {
        console.warn('Could not mirror the habit for friends', err);
      }
    }
  }

  async toggleItem(taskId: string, date: string, itemId: string): Promise<void> {
    const day = this.day(date);
    const ticked = new Set(day.items[taskId] ?? []);
    if (ticked.has(itemId)) ticked.delete(itemId); else ticked.add(itemId);
    await this.saveDay(date, { ...day, items: { ...day.items, [taskId]: [...ticked] } });
  }

  async setDayFeeling(date: string, feeling: number | null): Promise<void> {
    await this.saveDay(date, { ...this.day(date), feeling });
  }

  async saveEntry(e: Entry): Promise<boolean> {
    this.entryMap.update((m) => ({ ...m, [e.id]: e }));
    return this.write(this.path('entries', `${e.date}~${e.id}`), e);
  }

  async deleteEntry(id: string): Promise<void> {
    const e = this.entry(id);
    if (!e) return;
    this.entryMap.update((m) => { const next = { ...m }; delete next[id]; return next; });
    await this.write(this.path('entries', `${e.date}~${e.id}`), null);
  }

  async saveGoal(g: Goal): Promise<void> {
    this.goals.update((list) => [...list.filter((x) => x.id !== g.id), g]);
    const { id, ...data } = g;
    await this.write(this.path('goals', id), data);
  }

  async deleteGoal(id: string): Promise<void> {
    this.goals.update((list) => list.filter((g) => g.id !== id));
    await this.write(this.path('goals', id), null);
  }

  async saveEvent(ev: EventItem): Promise<void> {
    this.events.update((list) => [...list.filter((x) => x.id !== ev.id), ev]);
    const { id, ...data } = ev;
    await this.write(this.path('events', id), data);
  }

  async deleteEvent(id: string): Promise<void> {
    this.events.update((list) => list.filter((e) => e.id !== id));
    await this.write(this.path('events', id), null);
  }

  async saveAway(a: Away): Promise<void> {
    this.away.update((list) => [...list.filter((x) => x.id !== a.id), a]);
    const { id, ...data } = a;
    await this.write(this.path('away', id), data);
  }

  async deleteAway(id: string): Promise<void> {
    this.away.update((list) => list.filter((a) => a.id !== id));
    await this.write(this.path('away', id), null);
  }

  async saveVision(year: string, v: Vision): Promise<void> {
    this.visions.update((m) => ({ ...m, [year]: v }));
    await this.write(this.path('vision', year), v);
  }

  /** A blank Done entry for today, now. */
  blankEntry(date: string, title = ''): Entry {
    return {
      id: newId(), date, title, description: '', taskId: null, start: null, stop: null, kind: null,
      feeling: null, difficulty: null, items: [], loggedLate: date < todayStr(), mode: null, createdAt: Date.now(),
    };
  }

  blankTask(date: string | null): PlanTask {
    return {
      id: newId(), title: '', description: '', date, time: null, repeat: 'once', until: null,
      deadline: null, items: [], goalId: null, createdAt: Date.now(),
    };
  }

  nowHHMM(): string {
    return hhmmFromDate(new Date());
  }
}

/** A user-facing error line that names the cause, so a rules problem isn't mistaken for a bad connection. */
function problem(what: string, err: unknown): string {
  const code = String((err as { code?: string })?.code ?? '');
  if (code === 'permission-denied') return `${what}: access was refused (permission-denied). Sign out and in again; if it keeps happening, the database rules need updating.`;
  if (code === 'unavailable') return `${what}: you seem to be offline. Check your connection and try again.`;
  if (code === 'unauthenticated' || (err as Error)?.message === 'Not signed in') return `${what}: you're signed out. Sign in again.`;
  return `${what}${code ? ` (${code})` : ''}. Check your connection and try again.`;
}
