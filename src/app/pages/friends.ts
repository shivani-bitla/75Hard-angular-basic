import { Component, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { AccountMenuComponent } from '../components/account-menu';
import { FocusOnInitDirective } from '../components/focus-on-init';
import {
  Access, FriendView, FriendsService, Person, SHARE_DAYS, SHARE_PARTS,
} from '../services/friends.service';
import { addDays, fmtDuration, fmtTime, shortDate, todayStr } from '../services/date-utils';

interface FriendCard extends Person { view: FriendView | null }

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [AccountMenuComponent, FocusOnInitDirective],
  template: `
    <div class="screen grey">
      <header class="screen-head">
        <h1>Friends</h1>
        <app-account-menu />
      </header>

      <h2 class="group-label" id="add-h">Add a friend</h2>
      <div class="group" role="group" aria-labelledby="add-h">
        <form class="row" (submit)="find($event)">
          <label class="visually-hidden" for="fr-q">Their username</label>
          <input id="fr-q" class="grow inp" placeholder="Their username" autocomplete="off" autocapitalize="none"
            [value]="q()" (input)="q.set(val($event))" />
          <button type="submit" class="link-btn" [disabled]="!q().trim() || busy()">Find</button>
        </form>
        @if (found(); as f) {
          <div class="row">
            <span class="grow"><span class="label">{{ f.displayName }}</span><span class="sub">&#64;{{ f.username }}</span></span>
            @if (f.uid === myUid) { <span class="muted small">That's you</span> }
            @else if (isFriend(f.uid)) { <span class="muted small">Already friends</span> }
            @else if (sent().includes(f.uid)) { <span class="muted small">Request sent</span> }
            @else { <button type="button" class="btn primary sm" (click)="send(f)">Send request</button> }
          </div>
        } @else if (notFound()) {
          <p class="row muted small">No one has the username “{{ notFound() }}”.</p>
        }
      </div>
      <p class="group-note">Your username is &#64;{{ username() || '…' }}. Friends find you with it.</p>

      @if (requests().length) {
        <h2 class="group-label" id="req-h">Requests</h2>
        <div class="group" role="group" aria-labelledby="req-h">
          @for (r of requests(); track r.uid) {
            <div class="row">
              <span class="grow label">{{ r.displayName }}</span>
              <button type="button" class="btn sm" (click)="decline(r)">Decline</button>
              <button type="button" class="btn primary sm" (click)="accept(r)">Accept</button>
            </div>
          }
        </div>
        <p class="group-note">Accepting lets them see your daily activity. You can change that per friend.</p>
      }

      <h2 class="group-label">Your friends</h2>
      @if (loading()) {
        <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading friends…</div>
      } @else if (!friends().length) {
        <p class="empty">No friends yet. Find someone by their username above.</p>
      }
      @for (f of friends(); track f.uid) {
        <section class="group card-f" [attr.aria-label]="f.displayName">
          <div class="row">
            <span class="avatar" aria-hidden="true">{{ f.displayName.charAt(0).toUpperCase() }}</span>
            <span class="grow label strong">{{ f.displayName }}</span>
            <button type="button" class="link-btn" (click)="openAccess(f)">What they see</button>
          </div>
          @if (!f.view) {
            <p class="row muted small">Loading…</p>
          } @else if (!f.view.access) {
            <p class="row muted small">{{ f.displayName }} isn't sharing anything with you yet.</p>
          } @else {
            @if (f.view.activity; as a) {
              <div class="row col">
                <span class="sub">Last 4 weeks · active {{ activeDays(a) }} of {{ shareDays }} days · {{ fmtDuration(totalMin(a)) }} tracked</span>
                <div class="heat" role="img" [attr.aria-label]="'Active on ' + activeDays(a) + ' of the last ' + shareDays + ' days'">
                  @for (d of dates; track d) { <span [class]="'lv' + level(a.days[d]?.n)" [title]="shortDate(d)"></span> }
                </div>
              </div>
            }
            @if (f.view.done; as dn) {
              <div class="row col">
                <span class="sub">Recently done</span>
                @for (d of recent(dn); track d.date) {
                  <div class="done-day"><strong>{{ shortDate(d.date) }}</strong>
                    @for (it of d.items; track $index) { <span>{{ it.t }}{{ it.s ? ' · ' + fmtTime(it.s) : '' }}</span> }
                  </div>
                } @empty { <span class="muted small">Nothing done in the last week.</span> }
              </div>
            }
            @if (f.view.habits; as h) {
              <div class="row col">
                <span class="sub">Habits · last 2 weeks</span>
                @for (hb of h.habits; track hb.title) {
                  <div class="habit"><span class="grow">{{ hb.title }}</span>
                    <span class="dots" aria-hidden="true">@for (d of last14; track d) { <i [class.on]="hb.done.includes(d)"></i> }</span>
                    <span class="muted small">{{ count14(hb.done) }}/14</span>
                  </div>
                } @empty { <span class="muted small">No repeating tasks.</span> }
              </div>
            }
            @if (f.view.goals; as g) {
              <div class="row col">
                <span class="sub">Goals this month</span>
                @for (gl of g.goals; track $index) {
                  <div class="habit"><span class="grow" [class.struck]="gl.done">{{ gl.text }}</span>
                    <span class="muted small">{{ gl.done ? 'Done' : gl.target ? gl.progress + ' of ' + gl.target : '' }}</span></div>
                } @empty { <span class="muted small">No goals this month.</span> }
              </div>
            }
          }
        </section>
      }
    </div>

    @if (editing(); as e) {
      <div class="sheet-backdrop" (click)="editing.set(null)">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="acc-t" (click)="$event.stopPropagation()" (keydown.escape)="editing.set(null)">
          <div class="grab" aria-hidden="true"></div>
          <h2 id="acc-t">What {{ e.friend.displayName }} can see</h2>
          <p>Your plans, notes and feelings always stay private.</p>
          <div class="group">
            @for (p of parts; track p.key) {
              <div class="row">
                <label class="grow" [for]="'acc-' + p.key"><span class="label">{{ p.label }}</span><span class="sub">{{ p.sub }}</span></label>
                <span class="switch"><input [id]="'acc-' + p.key" type="checkbox" role="switch" class="plan" [checked]="e.access[p.key]"
                  (change)="toggle(p.key, on($event))" [appFocusOnInit]="$first" /></span>
              </div>
            }
          </div>
          <div class="group">
            <button type="button" class="row link strong" (click)="saveAccess()" [disabled]="busy()">
              @if (busy()) { <span class="spinner" aria-hidden="true"></span> }Save
            </button>
            <button type="button" class="row link danger" (click)="remove(e.friend)">Remove {{ e.friend.displayName }} as a friend</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .inp { border: 0; background: var(--page); border-radius: 8px; padding: 10px; font-size: 15px; min-width: 0; }
    .btn.sm { min-height: 34px; padding: 0 12px; font-size: 14px; }
    .card-f { margin-bottom: 14px; }
    .row.col { flex-direction: column; align-items: stretch; gap: 8px; padding: 12px 16px; }
    .strong { font-weight: 600; }
    .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--plan-tint); color: var(--plan-ink); font-weight: 700; flex: none; }
    .heat { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .heat span { aspect-ratio: 1; border-radius: 4px; background: #e5e7eb; }
    .heat .lv1 { background: #bbf7d0; } .heat .lv2 { background: #4ade80; } .heat .lv3 { background: #15803d; }
    .done-day { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 14px; }
    .done-day strong { width: 100%; font-size: 13px; color: var(--muted); font-weight: 600; }
    .habit { display: flex; align-items: center; gap: 10px; font-size: 14px; }
    .dots { display: flex; gap: 3px; }
    .dots i { width: 8px; height: 8px; border-radius: 50%; background: #e5e7eb; }
    .dots i.on { background: var(--done); }
    .struck { text-decoration: line-through; color: var(--muted); }
    .row.danger { color: var(--danger); }
    .row.link.strong { color: var(--plan); justify-content: center; }
  `],
})
export class FriendsComponent {
  private svc = inject(FriendsService);
  readonly myUid = inject(Auth).currentUser?.uid ?? '';

  readonly parts = SHARE_PARTS;
  readonly shareDays = SHARE_DAYS;
  readonly fmtDuration = fmtDuration;
  readonly fmtTime = fmtTime;
  readonly shortDate = shortDate;
  private readonly today = todayStr();
  readonly dates = Array.from({ length: SHARE_DAYS }, (_, i) => addDays(this.today, i - SHARE_DAYS + 1));
  readonly last14 = this.dates.slice(-14);

  readonly username = signal<string | null>(null);
  readonly q = signal('');
  readonly found = signal<Person | null>(null);
  readonly notFound = signal('');
  readonly sent = signal<string[]>([]);
  readonly requests = signal<Person[]>([]);
  readonly friends = signal<FriendCard[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly editing = signal<{ friend: Person; access: Access } | null>(null);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      void this.svc.myUsername().then((u) => this.username.set(u));
      const [reqs, friends] = await Promise.all([this.svc.requests(), this.svc.friends()]);
      this.requests.set(reqs);
      this.friends.set(friends.map((f) => ({ ...f, view: null })));
      this.loading.set(false);
      await Promise.all(friends.map(async (f) => {
        const view = await this.svc.viewOf(f.uid).catch(() => ({ access: null }) as FriendView);
        this.friends.update((list) => list.map((c) => (c.uid === f.uid ? { ...c, view } : c)));
      }));
    } catch (err) {
      console.error('Could not load friends', err);
      this.loading.set(false);
    }
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  on(e: Event): boolean { return (e.target as HTMLInputElement).checked; }
  isFriend(uid: string): boolean { return this.friends().some((f) => f.uid === uid); }

  async find(e: Event): Promise<void> {
    e.preventDefault();
    this.busy.set(true);
    this.notFound.set('');
    try {
      const person = await this.svc.findByUsername(this.q());
      this.found.set(person);
      if (!person) this.notFound.set(this.q().trim().replace(/^@/, ''));
    } finally {
      this.busy.set(false);
    }
  }

  async send(p: Person): Promise<void> {
    await this.svc.sendRequest(p);
    this.sent.update((s) => [...s, p.uid]);
  }

  async accept(p: Person): Promise<void> {
    await this.svc.accept(p);
    this.requests.update((r) => r.filter((x) => x.uid !== p.uid));
    this.friends.update((list) => [...list, { ...p, view: null }].sort((a, b) => a.displayName.localeCompare(b.displayName)));
    const view = await this.svc.viewOf(p.uid).catch(() => ({ access: null }) as FriendView);
    this.friends.update((list) => list.map((c) => (c.uid === p.uid ? { ...c, view } : c)));
  }

  async decline(p: Person): Promise<void> {
    await this.svc.decline(p);
    this.requests.update((r) => r.filter((x) => x.uid !== p.uid));
  }

  async openAccess(f: Person): Promise<void> {
    const access = await this.svc.accessFor(f.uid);
    this.editing.set({ friend: { uid: f.uid, displayName: f.displayName }, access });
  }

  toggle(key: keyof Access, value: boolean): void {
    const e = this.editing();
    if (e) this.editing.set({ ...e, access: { ...e.access, [key]: value } });
  }

  async saveAccess(): Promise<void> {
    const e = this.editing();
    if (!e) return;
    this.busy.set(true);
    try {
      await this.svc.setAccess(e.friend.uid, e.access);
      this.editing.set(null);
    } finally {
      this.busy.set(false);
    }
  }

  async remove(f: Person): Promise<void> {
    this.editing.set(null);
    await this.svc.remove(f);
    this.friends.update((list) => list.filter((x) => x.uid !== f.uid));
  }

  activeDays(a: { days: Record<string, unknown> }): number {
    return this.dates.filter((d) => a.days[d]).length;
  }

  totalMin(a: { days: Record<string, { min: number }> }): number {
    return this.dates.reduce((m, d) => m + (a.days[d]?.min ?? 0), 0);
  }

  level(n: number | undefined): number {
    return !n ? 0 : n < 3 ? 1 : n < 6 ? 2 : 3;
  }

  recent(dn: { days: Record<string, { t: string; s: string | null; e: string | null }[]> }) {
    return this.dates.slice(-7).reverse().filter((d) => dn.days[d]?.length).map((d) => ({ date: d, items: dn.days[d] }));
  }

  count14(done: string[]): number {
    return this.last14.filter((d) => done.includes(d)).length;
  }
}
