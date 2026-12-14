import { Injectable, inject, signal } from '@angular/core';
import { Auth, signOut, updateProfile } from '@angular/fire/auth';
import {
  Firestore, clearIndexedDbPersistence, collection, doc, getDoc, getDocs, query, runTransaction, setDoc, terminate,
  updateDoc, waitForPendingWrites, where,
} from '@angular/fire/firestore';

/** 3–20 characters: lowercase letters, digits, dots and underscores. */
export const USERNAME_RE = /^[a-z0-9._]{3,20}$/;

export interface Profile { uid: string; displayName: string; username: string; email: string; photoURL: string | null }

/**
 * The public profile at users/{uid} (name and username, used by friend search) and the
 * username reservations at usernames/{name}, which keep usernames unique.
 *
 * There's no sign-up form: Firebase Auth creates the account on the first Google sign-in,
 * and PlannerService creates this profile (with a reserved username) on the first load.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private fs = inject(Firestore);
  private auth = inject(Auth);
  readonly profile = signal<Profile | null>(null);

  private get me() {
    const u = this.auth.currentUser;
    if (!u) throw new Error('Not signed in');
    return u;
  }

  async load(): Promise<Profile> {
    const u = this.me;
    const snap = await getDoc(doc(this.fs, `users/${u.uid}`));
    const data = snap.data() ?? {};
    const p: Profile = {
      uid: u.uid,
      displayName: (data['displayName'] as string) || u.displayName || 'Planner',
      username: (data['username'] as string) || '',
      email: u.email ?? '',
      photoURL: u.photoURL,
    };
    this.profile.set(p);
    // Profiles from before usernames were reserved: reserve the current one if nobody else has it.
    if (p.username) {
      try {
        const res = await getDoc(doc(this.fs, `usernames/${p.username}`));
        if (!res.exists() && (await this.isAvailable(p.username))) await setDoc(doc(this.fs, `usernames/${p.username}`), { uid: u.uid });
      } catch (err) {
        console.warn('Could not reserve the username', err);
      }
    }
    return p;
  }

  /** Is this username free (or already mine)? Checks reservations and older profiles made before them. */
  async isAvailable(name: string): Promise<boolean> {
    const uid = this.me.uid;
    const res = await getDoc(doc(this.fs, `usernames/${name}`));
    if (res.exists()) return res.data()['uid'] === uid;
    const legacy = await getDocs(query(collection(this.fs, 'users'), where('username', '==', name)));
    return legacy.docs.every((d) => d.id === uid);
  }

  async setDisplayName(name: string): Promise<void> {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    await updateDoc(doc(this.fs, `users/${this.me.uid}`), { displayName: clean });
    await updateProfile(this.me, { displayName: clean }).catch(() => undefined);
    this.profile.update((p) => (p ? { ...p, displayName: clean } : p));
  }

  /** Reserves the new username and releases the old one in one transaction. */
  async setUsername(name: string): Promise<void> {
    const uid = this.me.uid;
    const next = name.trim().replace(/^@/, '').toLowerCase();
    if (!USERNAME_RE.test(next)) throw new Error('invalid');
    const old = this.profile()?.username ?? '';
    if (next === old) return;
    if (!(await this.isAvailable(next))) throw new Error('taken');
    await runTransaction(this.fs, async (tx) => {
      const nextRef = doc(this.fs, `usernames/${next}`);
      const oldRef = old ? doc(this.fs, `usernames/${old}`) : null;
      const [nextSnap, oldSnap] = await Promise.all([tx.get(nextRef), oldRef ? tx.get(oldRef) : Promise.resolve(null)]);
      if (nextSnap.exists() && nextSnap.data()['uid'] !== uid) throw new Error('taken');
      tx.set(nextRef, { uid });
      if (oldRef && oldSnap?.exists() && oldSnap.data()['uid'] === uid) tx.delete(oldRef);
      tx.update(doc(this.fs, `users/${uid}`), { username: next });
    });
    this.profile.update((p) => (p ? { ...p, username: next } : p));
  }

  /** For a brand-new account: the email's first part, or that plus digits if it's taken. */
  async reserveFirstUsername(email: string | null): Promise<string> {
    const uid = this.me.uid;
    const base = ((email ?? '').split('@')[0].toLowerCase().replace(/[^a-z0-9._]/g, '') || 'planner').slice(0, 15).padEnd(3, '0');
    for (const candidate of [base, ...Array.from({ length: 4 }, () => base + Math.floor(1000 + Math.random() * 9000))]) {
      try {
        if (!(await this.isAvailable(candidate))) continue;
        await setDoc(doc(this.fs, `usernames/${candidate}`), { uid });
        return candidate;
      } catch {
        // Someone took it between the check and the write; try the next one.
      }
    }
    return base + uid.slice(0, 4).toLowerCase();
  }
}

/**
 * Sends any changes still waiting (briefly), signs out, then wipes the copy of the data kept
 * on this device so the next person on it can't see it. Reloads to start clean.
 */
export async function signOutEverywhereOnDevice(auth: Auth, fs: Firestore): Promise<void> {
  await Promise.race([waitForPendingWrites(fs), new Promise((r) => setTimeout(r, 3000))]).catch(() => undefined);
  await signOut(auth);
  try {
    await terminate(fs);
    await clearIndexedDbPersistence(fs);
  } catch (err) {
    console.warn('Could not clear offline data', err);
  }
  location.assign('/');
}
