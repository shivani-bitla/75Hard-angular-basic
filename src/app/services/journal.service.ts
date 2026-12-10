import { Injectable, inject, signal } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  documentId,
  getDocs,
  query,
  setDoc,
  where,
} from '@angular/fire/firestore';

export interface PlanItem {
  id: string;
  text: string;
  done: boolean;
}

export interface DoneItem {
  id: string;
  text: string;
}

// One private document per day at users/{uid}/journal/{YYYY-MM-DD}.
export interface JournalEntry {
  plan: PlanItem[];
  planNotes: string;
  extras: DoneItem[];   // things done that weren't planned
  reflection: string;
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const EMPTY_ENTRY: JournalEntry = { plan: [], planNotes: '', extras: [], reflection: '' };
const TEXT_SAVE_DELAY_MS = 800;

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Holds journal entries in a signal so the Plan and Done pages stay in sync
 * when both show the same day, and writes changes to Firestore.
 */
@Injectable({ providedIn: 'root' })
export class JournalService {
  private firestore = inject(Firestore);

  private entries = signal<Record<string, JournalEntry>>({});
  private loadedMonths = new Set<string>();
  private readyMonths = signal<Record<string, boolean>>({});
  private cacheUid: string | null = null;
  private pendingText = new Map<string, ReturnType<typeof setTimeout>>();

  readonly saveState = signal<SaveState>('idle');

  /** Reactive read: call inside a template or computed. */
  entry(dateStr: string): JournalEntry {
    return this.entries()[dateStr] ?? EMPTY_ENTRY;
  }

  /** Reactive: true once a month's entries have been fetched (or the fetch failed). */
  isMonthReady(monthKey: string): boolean {
    return !!this.readyMonths()[monthKey];
  }

  /** Load every entry in a month ('YYYY-MM') once per session. */
  async loadMonth(uid: string, monthKey: string): Promise<void> {
    this.useUser(uid);
    if (this.loadedMonths.has(monthKey)) return;
    this.loadedMonths.add(monthKey);

    try {
      const q = query(
        collection(this.firestore, `users/${uid}/journal`),
        where(documentId(), '>=', `${monthKey}-01`),
        where(documentId(), '<=', `${monthKey}-31`),
      );
      const snap = await getDocs(q);
      const loaded: Record<string, JournalEntry> = {};
      snap.forEach(d => { loaded[d.id] = { ...EMPTY_ENTRY, ...(d.data() as Partial<JournalEntry>) }; });
      // Local edits made while the month was loading win over what came back.
      this.entries.update(current => ({ ...loaded, ...current }));
    } catch (error) {
      this.loadedMonths.delete(monthKey);
      console.error('Error loading journal month:', error);
      this.saveState.set('error');
    }
    this.readyMonths.update(r => ({ ...r, [monthKey]: true }));
  }

  /** Change list fields (or anything else) and save right away. */
  async update(uid: string, dateStr: string, patch: Partial<JournalEntry>): Promise<void> {
    this.patchLocal(uid, dateStr, patch);
    await this.persist(uid, dateStr, patch);
  }

  /** Change a text field locally now and save after typing pauses. */
  updateText(uid: string, dateStr: string, field: 'planNotes' | 'reflection', value: string): void {
    this.patchLocal(uid, dateStr, { [field]: value });
    const key = `${dateStr}|${field}`;
    clearTimeout(this.pendingText.get(key));
    this.pendingText.set(key, setTimeout(() => this.flushText(uid, dateStr, field), TEXT_SAVE_DELAY_MS));
  }

  /** Save a text field now (e.g. when the textarea loses focus). */
  flushText(uid: string, dateStr: string, field: 'planNotes' | 'reflection'): void {
    const key = `${dateStr}|${field}`;
    if (!this.pendingText.has(key)) return;
    clearTimeout(this.pendingText.get(key));
    this.pendingText.delete(key);
    void this.persist(uid, dateStr, { [field]: this.entry(dateStr)[field] });
  }

  private patchLocal(uid: string, dateStr: string, patch: Partial<JournalEntry>): void {
    this.useUser(uid);
    this.entries.update(current => ({
      ...current,
      [dateStr]: { ...(current[dateStr] ?? EMPTY_ENTRY), ...patch },
    }));
  }

  private async persist(uid: string, dateStr: string, patch: Partial<JournalEntry>): Promise<void> {
    this.saveState.set('saving');
    try {
      await setDoc(
        doc(this.firestore, `users/${uid}/journal/${dateStr}`),
        { ...patch, updatedAt: new Date().toISOString() },
        { merge: true },
      );
      this.saveState.set('saved');
    } catch (error) {
      console.error('Error saving journal entry:', error);
      this.saveState.set('error');
    }
  }

  // Drop cached entries if a different account signs in.
  private useUser(uid: string): void {
    if (this.cacheUid === uid) return;
    this.cacheUid = uid;
    this.entries.set({});
    this.loadedMonths.clear();
    this.readyMonths.set({});
    this.pendingText.forEach(t => clearTimeout(t));
    this.pendingText.clear();
  }
}
