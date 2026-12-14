import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import {
  Firestore, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where,
} from '@angular/fire/firestore';
import { PlannerService } from './planner.service';
import { addDays, monthKeyOf, todayStr } from './date-utils';

/**
 * Friends and what they may see.
 *
 * Planner data stays private. What friends can see is a set of small summaries the
 * owner publishes to users/{uid}/share/{part}. Each friend gets an access doc,
 * users/{uid}/access/{friendUid}, saying which parts they may read; the Firestore
 * rules enforce it, and only for people still on the owner's friends list.
 */

/** The parts a friend can be allowed to see. */
export type SharePart = 'activity' | 'done' | 'habits' | 'goals';
export type Access = Record<SharePart, boolean>;

export const SHARE_PARTS: { key: SharePart; label: string; sub: string }[] = [
  { key: 'activity', label: 'Daily activity', sub: 'How much you got done each day, and time tracked. No titles.' },
  { key: 'done', label: 'What you did', sub: 'Titles and times of things you marked done.' },
  { key: 'habits', label: 'Habits', sub: 'Your repeating tasks by name, and which days you did them.' },
  { key: 'goals', label: 'Monthly goals', sub: "This month's goals and how far along they are." },
];

/** New friends see daily activity only, until you allow more. */
export const DEFAULT_ACCESS: Access = { activity: true, done: false, habits: false, goals: false };

/** How many days back the summaries cover. */
export const SHARE_DAYS = 28;

export interface Person { uid: string; displayName: string; username?: string }

export interface ActivityShare { days: Record<string, { n: number; min: number }> }
export interface DoneShare { days: Record<string, { t: string; s: string | null; e: string | null }[]> }
export interface HabitsShare { habits: { title: string; done: string[] }[] }
export interface GoalsShare { month: string; goals: { text: string; done: boolean; progress: number; target: number | null }[] }

/** A friend's shared view of themselves, as far as they let you see it. */
export interface FriendView {
  access: Access | null;
  activity?: ActivityShare;
  done?: DoneShare;
  habits?: HabitsShare;
  goals?: GoalsShare;
}

@Injectable({ providedIn: 'root' })
export class FriendsService {
  private fs = inject(Firestore);
  private auth = inject(Auth);
  private planner = inject(PlannerService);

  private lastWritten: Partial<Record<SharePart, string>> = {};
  private writeTimer: ReturnType<typeof setTimeout> | null = null;
  private publishing = signal(false);

  private get me() {
    const u = this.auth.currentUser;
    if (!u) throw new Error('Not signed in');
    return u;
  }

  /** The summaries as they stand, recomputed whenever planner data changes. */
  private readonly summaries = computed(() => {
    if (!this.publishing()) return null;
    const p = this.planner;
    const today = todayStr();
    const dates = Array.from({ length: SHARE_DAYS }, (_, i) => addDays(today, i - SHARE_DAYS + 1));
    const activity: ActivityShare = { days: {} };
    const done: DoneShare = { days: {} };
    for (const date of dates) {
      const entries = p.entriesOn(date);
      const withEntry = new Set(entries.map((e) => e.taskId).filter(Boolean));
      const ticked = Object.entries(p.day(date).status)
        .filter(([id, s]) => s === 'did' && !withEntry.has(id))
        .map(([id]) => p.task(id))
        .filter((t) => !!t);
      const n = entries.length + ticked.length;
      if (!n) continue;
      activity.days[date] = { n, min: p.trackedMinutes(date) };
      done.days[date] = [
        ...entries.map((e) => ({ t: e.title, s: e.start, e: e.stop })),
        ...ticked.map((t) => ({ t: t!.title, s: null, e: null })),
      ];
    }
    const habits: HabitsShare = {
      habits: p.tasks()
        .filter((t) => t.repeat !== 'once' && dates.some((d) => p.occurs(t, d)))
        .map((t) => ({ title: t.title, done: dates.filter((d) => p.statusOf(t.id, d) === 'did') })),
    };
    const month = monthKeyOf(today);
    const goals: GoalsShare = {
      month,
      goals: p.goalsFor('month', month).map((g) => ({
        text: g.text, done: g.done, progress: p.goalProgress(g), target: g.target ?? null,
      })),
    };
    return { activity, done, habits, goals } as Record<SharePart, object>;
  });

  constructor() {
    // Publish changed summaries a moment after planner data settles.
    effect(() => {
      const s = this.summaries();
      if (!s) return;
      if (this.writeTimer) clearTimeout(this.writeTimer);
      this.writeTimer = setTimeout(() => void this.publish(s), 1500);
    });
  }

  /** Called once the planner has loaded: loads enough history, then keeps summaries current. */
  async start(): Promise<void> {
    const today = todayStr();
    await this.planner.ensureRange(addDays(today, -SHARE_DAYS + 1), today);
    this.lastWritten = {};
    this.publishing.set(true);
    await this.ensureAccessForFriends().catch((err) => console.error('Could not set up friend access', err));
  }

  stop(): void {
    this.publishing.set(false);
    if (this.writeTimer) clearTimeout(this.writeTimer);
  }

  private async publish(parts: Record<SharePart, object>): Promise<void> {
    const uid = this.auth.currentUser?.uid;
    if (!uid) return;
    for (const [part, data] of Object.entries(parts) as [SharePart, object][]) {
      const json = JSON.stringify(data);
      if (this.lastWritten[part] === json) continue;
      try {
        await setDoc(doc(this.fs, `users/${uid}/share/${part}`), { ...data, updated: Date.now() });
        this.lastWritten[part] = json;
      } catch (err) {
        console.error('Could not share', part, err);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // People
  // ---------------------------------------------------------------------------

  async myUsername(): Promise<string | null> {
    const snap = await getDoc(doc(this.fs, `users/${this.me.uid}`));
    return (snap.data()?.['username'] as string | undefined) ?? null;
  }

  async findByUsername(username: string): Promise<Person | null> {
    const name = username.trim().replace(/^@/, '').toLowerCase();
    if (!name) return null;
    const snap = await getDocs(query(collection(this.fs, 'users'), where('username', '==', name)));
    const d = snap.docs[0];
    return d ? { uid: d.id, displayName: d.data()['displayName'] || name, username: d.data()['username'] } : null;
  }

  async friends(): Promise<Person[]> {
    const snap = await getDocs(collection(this.fs, `users/${this.me.uid}/friends`));
    return snap.docs.map((d) => ({ uid: d.id, displayName: d.data()['displayName'] || 'Friend' }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  /** Pending requests; ones from accounts that have since been deleted are cleared away. */
  async requests(): Promise<Person[]> {
    const snap = await getDocs(collection(this.fs, `users/${this.me.uid}/friendRequests`));
    const people: Person[] = [];
    for (const d of snap.docs) {
      const exists = (await getDoc(doc(this.fs, `users/${d.id}`))).exists();
      if (exists) people.push({ uid: d.id, displayName: d.data()['displayName'] || 'Someone' });
      else await deleteDoc(d.ref).catch(() => undefined);
    }
    return people;
  }

  async sendRequest(to: Person): Promise<void> {
    const me = this.me;
    await setDoc(doc(this.fs, `users/${to.uid}/friendRequests/${me.uid}`), {
      uid: me.uid, displayName: me.displayName || 'A friend', timestamp: new Date().toISOString(),
    });
  }

  /** Become friends both ways, give them the default access, then clear the request. */
  async accept(from: Person): Promise<void> {
    const me = this.me;
    await setDoc(doc(this.fs, `users/${me.uid}/friends/${from.uid}`), { uid: from.uid, displayName: from.displayName });
    await setDoc(doc(this.fs, `users/${from.uid}/friends/${me.uid}`), { uid: me.uid, displayName: me.displayName || 'A friend' });
    await setDoc(doc(this.fs, `users/${me.uid}/access/${from.uid}`), DEFAULT_ACCESS);
    await deleteDoc(doc(this.fs, `users/${me.uid}/friendRequests/${from.uid}`));
  }

  async decline(from: Person): Promise<void> {
    await deleteDoc(doc(this.fs, `users/${this.me.uid}/friendRequests/${from.uid}`));
  }

  /** Unfriend both ways; they lose access to your summaries at once. */
  async remove(friend: Person): Promise<void> {
    const uid = this.me.uid;
    await deleteDoc(doc(this.fs, `users/${uid}/access/${friend.uid}`));
    await deleteDoc(doc(this.fs, `users/${friend.uid}/friends/${uid}`));
    await deleteDoc(doc(this.fs, `users/${uid}/friends/${friend.uid}`));
  }

  // ---------------------------------------------------------------------------
  // Access
  // ---------------------------------------------------------------------------

  /** What a friend may see of you. */
  async accessFor(friendUid: string): Promise<Access> {
    const snap = await getDoc(doc(this.fs, `users/${this.me.uid}/access/${friendUid}`));
    return { ...DEFAULT_ACCESS, ...(snap.data() as Partial<Access> | undefined) };
  }

  async setAccess(friendUid: string, access: Access): Promise<void> {
    await setDoc(doc(this.fs, `users/${this.me.uid}/access/${friendUid}`), access);
  }

  /** Friends added from the other side (they accepted your request) get the default access. */
  private async ensureAccessForFriends(): Promise<void> {
    const uid = this.me.uid;
    const [friends, access] = await Promise.all([
      this.friends(),
      getDocs(collection(this.fs, `users/${uid}/access`)),
    ]);
    const has = new Set(access.docs.map((d) => d.id));
    for (const f of friends) {
      if (!has.has(f.uid)) await setDoc(doc(this.fs, `users/${uid}/access/${f.uid}`), DEFAULT_ACCESS);
    }
  }

  /** What a friend shares with you: their access doc for you, then each part they allow. */
  async viewOf(friendUid: string): Promise<FriendView> {
    const accessSnap = await getDoc(doc(this.fs, `users/${friendUid}/access/${this.me.uid}`));
    if (!accessSnap.exists()) return { access: null };
    const access = { ...DEFAULT_ACCESS, ...(accessSnap.data() as Partial<Access>) };
    const view: FriendView = { access };
    await Promise.all(SHARE_PARTS.filter((p) => access[p.key]).map(async ({ key }) => {
      try {
        const snap = await getDoc(doc(this.fs, `users/${friendUid}/share/${key}`));
        if (snap.exists()) (view as unknown as Record<string, unknown>)[key] = snap.data();
      } catch (err) {
        console.error('Could not read', key, 'for', friendUid, err);
      }
    }));
    return view;
  }
}
