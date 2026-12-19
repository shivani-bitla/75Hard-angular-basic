import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Firestore, collection, doc, getDocs, writeBatch } from '@angular/fire/firestore';

/** The planner collections a copy holds. Friends, sharing and the profile belong to the account, not the copy. */
const PARTS = ['tasks', 'days', 'entries', 'goals', 'events', 'away', 'vision'] as const;
type Part = (typeof PARTS)[number];

export const PART_LABELS: Record<Part, string> = {
  tasks: 'tasks', days: 'days of ticks', entries: 'Done entries', goals: 'goals',
  events: 'events', away: 'times away', vision: 'vision boards',
};

/** A downloaded copy of someone's planner: plain JSON, one doc per row, keeping each doc's id. */
export interface PlannerCopy {
  app: 'AllayDay';
  version: 1;
  exportedAt: string;
  from: string;
  theme?: string;
  data: Record<Part, { id: string; data: Record<string, unknown> }[]>;
}

/** Downloads a copy of the planner, and brings a copy into the signed-in account. */
@Injectable({ providedIn: 'root' })
export class DataTransferService {
  private fs = inject(Firestore);
  private auth = inject(Auth);

  private get uid(): string {
    const u = this.auth.currentUser;
    if (!u) throw new Error('Not signed in');
    return u.uid;
  }

  async exportCopy(theme?: string): Promise<PlannerCopy> {
    const uid = this.uid;
    const data = {} as PlannerCopy['data'];
    for (const part of PARTS) {
      const snap = await getDocs(collection(this.fs, `users/${uid}/${part}`));
      data[part] = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    }
    const u = this.auth.currentUser;
    return { app: 'AllayDay', version: 1, exportedAt: new Date().toISOString(), from: u?.displayName || u?.email || '', theme, data };
  }

  /** Saves the copy as a .json file (named with today's date). */
  download(copy: PlannerCopy): void {
    const blob = new Blob([JSON.stringify(copy, null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `allayday-${copy.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Reads and checks a file; throws a readable message if it isn't an AllayDay copy. */
  async read(file: File): Promise<PlannerCopy> {
    if (file.size > 20 * 1024 * 1024) throw new Error('That file is too big to be an AllayDay copy.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      throw new Error("That file isn't an AllayDay copy (it isn't JSON).");
    }
    const c = parsed as Partial<PlannerCopy>;
    if (c?.app !== 'AllayDay' || !c.data || typeof c.data !== 'object') throw new Error("That file isn't an AllayDay copy.");
    if (c.version !== 1) throw new Error('That copy is from a newer version of AllayDay. Update the app and try again.');
    for (const part of PARTS) {
      const rows = (c.data as Record<string, unknown>)[part] ?? [];
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string' || !r.id || r.id.includes('/') || typeof r.data !== 'object')) {
        throw new Error(`The ${PART_LABELS[part]} in that file are damaged.`);
      }
    }
    return { ...(c as PlannerCopy), data: Object.fromEntries(PARTS.map((p) => [p, c.data![p] ?? []])) as PlannerCopy['data'] };
  }

  counts(copy: PlannerCopy): { part: Part; label: string; n: number }[] {
    return PARTS.map((part) => ({ part, label: PART_LABELS[part], n: copy.data[part].length })).filter((x) => x.n);
  }

  /**
   * Adds the copy to this account. Items keep their ids, so bringing the same copy in twice
   * doesn't duplicate anything. Days and vision boards merge with what's already there, so
   * ticks made in this account aren't lost.
   */
  async importCopy(copy: PlannerCopy, progress: (done: number, total: number) => void): Promise<void> {
    if (!navigator.onLine) throw new Error('Bringing in data needs a connection. Try again when you are online.');
    const uid = this.uid;
    const rows = PARTS.flatMap((part) => copy.data[part].map((r) => ({ part, ...r })));
    for (let i = 0; i < rows.length; i += 400) {
      const batch = writeBatch(this.fs);
      for (const r of rows.slice(i, i + 400)) {
        const merge = r.part === 'days' || r.part === 'vision';
        batch.set(doc(this.fs, `users/${uid}/${r.part}/${r.id}`), r.data, merge ? { merge: true } : {});
      }
      await batch.commit();
      progress(Math.min(i + 400, rows.length), rows.length);
    }
  }
}
