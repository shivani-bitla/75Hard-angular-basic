import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon';
import { AccountMenuComponent } from '../components/account-menu';
import { FocusOnInitDirective } from '../components/focus-on-init';
import { PlannerService } from '../services/planner.service';
import {
  addDays, fmtDuration, fmtTime, newId, parseLocalDate, shortDate, startOfWeek, todayStr,
} from '../services/date-utils';
import { EventItem } from '../services/planner.models';

@Component({
  selector: 'app-week',
  standalone: true,
  imports: [RouterLink, IconComponent, AccountMenuComponent, FocusOnInitDirective],
  template: `
    <div class="screen">
      <header class="screen-head">
        <div class="title-nav">
          <button type="button" class="round sm" (click)="shift(-7)" aria-label="Previous week"><app-icon name="back" [size]="18" /></button>
          <div>
            <span class="muted tiny">{{ start() === thisWeek ? 'This week' : start() < thisWeek ? 'Earlier' : 'Ahead' }}</span>
            <h1>{{ range() }}</h1>
          </div>
          <button type="button" class="round sm" (click)="shift(7)" aria-label="Next week"><app-icon name="next" [size]="18" /></button>
        </div>
        <app-account-menu />
      </header>

      <div class="pad stack">
        <section class="card coming" aria-labelledby="cu-h">
          <div class="card-row"><h2 id="cu-h">★ Coming up · next 3 weeks</h2><button type="button" class="link-btn" (click)="editing.set('new')">+ Event</button></div>
          @for (c of coming(); track c.key) {
            @if (c.event; as ev) {
              <button type="button" class="ev-row" (click)="editing.set(ev)" [attr.aria-label]="'Edit event: ' + ev.title + ', ' + shortDate(ev.date)">
                <span class="cal-chip"><span>{{ dow(ev.date) }}</span><strong>{{ +ev.date.slice(8) }}</strong></span>
                <span class="grow">{{ ev.title }}</span>
                <span class="muted small">{{ ev.time ? fmtTime(ev.time) : 'All day' }}</span>
              </button>
            } @else if (c.task; as t) {
              <a class="ev-row" [routerLink]="['/task', t.id]">
                <span class="cal-chip warn"><span>{{ dow(t.deadline!.date) }}</span><strong>{{ +t.deadline!.date.slice(8) }}</strong></span>
                <span class="grow">⚑ {{ t.title }}</span>
                <span class="muted small">Due{{ t.deadline!.time ? ' ' + fmtTime(t.deadline!.time) : '' }}</span>
              </a>
            }
          } @empty {
            <p class="muted small">Nothing coming up. Add birthdays, trips, exams, launches.</p>
          }
        </section>

        <section aria-label="Days this week" class="days">
          @for (d of days(); track d.date) {
            <a class="day-row" [class.today]="d.date === today" [routerLink]="['/day', d.date]" [attr.aria-label]="d.aria">
              <span class="cal-chip" [class.on]="d.date === today"><span>{{ d.dow }}</span><strong>{{ d.num }}</strong></span>
              <span class="grow">
                @for (e of d.events; track e.id) { <span class="ev-line">★ {{ e.title }}</span> }
                @if (d.away) { <span class="ev-line muted">Away · {{ d.away }}</span> }
                <span class="muted small">{{ d.line }}</span>
              </span>
              <span class="muted small">{{ d.side }}</span>
            </a>
          }
        </section>

        @if (someday().length) {
          <section class="card" aria-labelledby="sd-h">
            <h2 id="sd-h">Someday</h2>
            @for (t of someday(); track t.id) {
              <a class="ev-row" [routerLink]="['/task', t.id]"><span class="grow">{{ t.title }}</span><app-icon name="next" [size]="16" /></a>
            }
          </section>
        }
      </div>
    </div>

    @if (editing(); as e) {
      <div class="sheet-backdrop" (click)="editing.set(null)">
        <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="ev-t" (click)="$event.stopPropagation()"
          (keydown.escape)="editing.set(null)" (submit)="saveEvent($event, e)">
          <div class="grab" aria-hidden="true"></div>
          <h2 id="ev-t">{{ e === 'new' ? 'New event' : 'Edit event' }}</h2>
          <div class="group">
            <label class="visually-hidden" for="ev-title">Event</label>
            <input id="ev-title" class="field title" placeholder="e.g. Team offsite" appFocusOnInit [value]="evTitle()" (input)="evTitle.set(val($event))" />
            <div class="row"><label class="grow label" for="ev-date">Date</label><input id="ev-date" type="date" [value]="evDate()" (change)="evDate.set(val($event))" /></div>
            <div class="row"><label class="grow label" for="ev-time">Time (optional)</label><input id="ev-time" type="time" [value]="evTime()" (change)="evTime.set(val($event))" /></div>
          </div>
          <div class="pad sheet-actions">
            @if (e !== 'new') { <button type="button" class="btn danger" (click)="deleteEvent(e)">Delete</button> }
            <button type="button" class="btn" (click)="editing.set(null)">Cancel</button>
            <button type="submit" class="btn primary" [disabled]="!evTitle().trim() || !evDate()">Save</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [`
    .title-nav { display: flex; align-items: center; gap: 6px; }
    .title-nav > div { display: flex; flex-direction: column; }
    .round.sm { width: 36px; height: 36px; background: #f3f4f6; }
    .card-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .card-row h2 { margin: 0; }
    .coming { background: #fffbeb; border-color: #fde68a; }
    .ev-row, .day-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px; padding: 6px 0; border: 0; border-top: 1px solid rgba(0,0,0,.06); background: none; text-align: left; color: var(--text); text-decoration: none; font-size: 15px; }
    .ev-row:first-of-type { border-top: 0; }
    .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .cal-chip { width: 44px; flex: none; display: flex; flex-direction: column; align-items: center; border-radius: 10px; background: #fff; border: 1px solid var(--line); padding: 2px 0; }
    .cal-chip span { font-size: 10px; font-weight: 700; color: var(--danger); }
    .cal-chip strong { font-size: 17px; color: var(--ink); }
    .cal-chip.warn span { color: var(--warn); }
    .cal-chip.on { background: var(--plan); border-color: var(--plan); }
    .cal-chip.on span, .cal-chip.on strong { color: #fff; }
    .days { border: 1px solid var(--line); border-radius: var(--radius); padding: 0 12px; }
    .day-row.today { font-weight: 600; }
    .ev-line { font-size: 14px; color: var(--other-ink); }
    .sheet-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 16px; }
    .sheet-actions .danger { margin-right: auto; }
  `],
})
export class WeekComponent {
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly today = todayStr();
  readonly thisWeek = startOfWeek(this.today);
  readonly shortDate = shortDate;
  readonly fmtTime = fmtTime;

  readonly start = signal(this.thisWeek);
  readonly editing = signal<EventItem | 'new' | null>(null);
  readonly evTitle = signal('');
  readonly evDate = signal(this.today);
  readonly evTime = signal('');

  readonly range = computed(() => {
    const a = parseLocalDate(this.start());
    const b = parseLocalDate(addDays(this.start(), 6));
    const m = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
    return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} – ${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`;
  });

  readonly upcoming = computed(() => {
    const from = this.start() < this.today ? this.today : this.start();
    const to = addDays(from, 21);
    return this.planner.events().filter((e) => e.date >= from && e.date <= to)
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  });

  readonly deadlines = computed(() => {
    const from = this.start() < this.today ? this.today : this.start();
    const to = addDays(from, 21);
    return this.planner.tasks().filter((t) => t.deadline && t.deadline.date >= from && t.deadline.date <= to)
      .sort((a, b) => a.deadline!.date.localeCompare(b.deadline!.date));
  });

  /** Events and deadlines together, in date order. */
  readonly coming = computed(() =>
    [
      ...this.upcoming().map((e) => ({ key: 'e' + e.id, sort: e.date + (e.time ?? ''), event: e, task: null })),
      ...this.deadlines().map((t) => ({ key: 't' + t.id, sort: t.deadline!.date + (t.deadline!.time ?? '~'), event: null, task: t })),
    ].sort((a, b) => a.sort.localeCompare(b.sort)),
  );

  readonly days = computed(() =>
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(this.start(), i);
      const plan = this.planner.tasksOn(date);
      const did = plan.filter((t) => this.planner.statusOf(t.id, date) === 'did').length;
      const entries = this.planner.entriesOn(date).length;
      const mins = this.planner.trackedMinutes(date);
      const events = this.planner.events().filter((e) => e.date === date);
      const away = this.planner.awayOn(date);
      const line = plan.length || entries
        ? [plan.length ? `${did} of ${plan.length} planned done` : '', entries ? `${entries} logged` : ''].filter(Boolean).join(' · ')
        : 'Nothing noted';
      const spoken = parseLocalDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      return {
        date, dow: this.dow(date), num: Number(date.slice(8)), events, line,
        away: away ? away.reason || 'time away' : '',
        side: mins ? fmtDuration(mins) : '',
        aria: [spoken, date === this.today ? 'today' : '', ...events.map((e) => 'event: ' + e.title), line].filter(Boolean).join(', '),
      };
    }),
  );

  readonly someday = computed(() => this.planner.someday());

  constructor() {
    effect(() => void this.planner.ensureRange(this.start(), addDays(this.start(), 6)));
    effect(() => {
      const e = this.editing();
      if (e === 'new') { this.evTitle.set(''); this.evDate.set(this.start() < this.today ? this.today : this.start()); this.evTime.set(''); }
      else if (e) { this.evTitle.set(e.title); this.evDate.set(e.date); this.evTime.set(e.time ?? ''); }
    });
  }

  dow(date: string): string {
    return parseLocalDate(date).toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  }

  shift(days: number): void {
    this.start.update((s) => addDays(s, days));
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  async saveEvent(ev: Event, e: EventItem | 'new'): Promise<void> {
    ev.preventDefault();
    if (!this.evTitle().trim() || !this.evDate()) return;
    await this.planner.saveEvent({
      id: e === 'new' ? newId() : e.id, title: this.evTitle().trim(), date: this.evDate(), time: this.evTime() || null,
    });
    this.editing.set(null);
  }

  async deleteEvent(e: EventItem): Promise<void> {
    await this.planner.deleteEvent(e.id);
    this.editing.set(null);
  }
}
