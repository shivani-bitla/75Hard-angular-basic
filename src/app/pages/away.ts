import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FeelingPickerComponent } from '../components/feeling';
import { IconComponent } from '../components/icon';
import { PlannerService } from '../services/planner.service';
import { addDays, daysBetween, newId, shortDate, todayStr } from '../services/date-utils';
import { AWAY_REASONS, Away, PlanTask } from '../services/planner.models';

/** Log (or plan ahead) a stretch of time away as one block. */
@Component({
  selector: 'app-away',
  standalone: true,
  imports: [FeelingPickerComponent, IconComponent],
  template: `
    <div class="screen grey">
      <header class="sheet-head">
        <button type="button" class="round" (click)="cancel()" aria-label="Cancel"><app-icon name="close" /></button>
        <h1>Time away</h1>
        <button type="button" class="round primary" (click)="save()" [disabled]="!valid()" aria-label="Save time away"><app-icon name="check" /></button>
      </header>

      @if (notFound()) {
        <p class="empty">This time away couldn't be found.</p>
      } @else {
        <h2 class="group-label" id="dates-h">Dates · {{ days() }} {{ days() === 1 ? 'day' : 'days' }}</h2>
        <div class="group" role="group" aria-labelledby="dates-h">
          <div class="row"><label class="grow label" for="a-from">From</label><input id="a-from" type="date" [value]="from()" (change)="from.set(val($event))" /></div>
          <div class="row"><label class="grow label" for="a-to">To</label><input id="a-to" type="date" [min]="from()" [value]="to()" (change)="to.set(val($event))" /></div>
        </div>
        @if (from() > today) { <p class="group-note">Planning ahead: these days won't count as missed while you're gone.</p> }
        @if (!valid() && from() && to()) { <p class="group-note err" role="alert">“To” has to be on or after “From”.</p> }

        <h2 class="group-label" id="why-h">Why {{ from() > today ? 'will you be' : 'were you' }} away?</h2>
        <div class="pad">
          <div class="chips" role="group" aria-labelledby="why-h">
            @for (r of reasons; track r) {
              <button type="button" class="chip" [attr.aria-pressed]="reason() === r" (click)="reason.set(reason() === r ? '' : r)">{{ r }}</button>
            }
          </div>
        </div>

        <h2 class="group-label" id="note-h">What happened?</h2>
        <div class="group">
          <textarea class="field" rows="3" aria-labelledby="note-h" placeholder="A few words for future you" [value]="note()" (input)="note.set(val($event))"></textarea>
        </div>

        @if (repeating().length) {
          <h2 class="group-label" id="rep-h">Your repeating tasks</h2>
          <div class="group" role="group" aria-labelledby="rep-h">
            <p class="row muted small">Roughly how many days did they still happen?</p>
            @for (t of repeating(); track t.id) {
              <div class="row">
                <span class="grow label">{{ t.title }}</span>
                <button type="button" class="step" (click)="bump(t.id, -1)" [attr.aria-label]="'Fewer days of ' + t.title" [disabled]="!counts()[t.id]">−</button>
                <span class="count" aria-live="polite">{{ count(t.id) }} of {{ days() }}</span>
                <button type="button" class="step" (click)="bump(t.id, 1)" [attr.aria-label]="'More days of ' + t.title" [disabled]="count(t.id) >= days()">+</button>
              </div>
            }
            <div class="row">
              <label class="grow" for="sw-pause"><span class="label">Don't count other days as missed</span><span class="sub">Repeating tasks pause for these days</span></label>
              <span class="switch"><input id="sw-pause" type="checkbox" role="switch" [checked]="pause()" (change)="pause.set(on($event))" /></span>
            </div>
          </div>
        }

        @if (deadlines().length) {
          <h2 class="group-label" id="due-h">{{ deadlines().length }} {{ deadlines().length === 1 ? 'deadline falls' : 'deadlines fall' }} in this time</h2>
          <div class="group" role="group" aria-labelledby="due-h">
            @for (t of deadlines(); track t.id) {
              <div class="row due">
                <span class="grow"><span class="label">{{ t.title }}</span><span class="sub">{{ dueNote(t) }}</span></span>
                <div class="seg">
                  <button type="button" [attr.aria-pressed]="handled()[t.id] === 'move'" (click)="handle(t.id, 'move')">Move to {{ moveLabel() }}</button>
                  <button type="button" [attr.aria-pressed]="handled()[t.id] === 'did'" (click)="handle(t.id, 'did')">I did it</button>
                </div>
              </div>
            }
          </div>
        }

        <h2 class="group-label">How {{ from() > today ? 'do you hope it goes' : 'was the time away' }}?</h2>
        <div class="group"><div class="row"><app-feeling-picker class="grow" label="How was the time away?" [(value)]="feeling" /></div></div>

        <div class="pad actions">
          <button type="button" class="btn primary block" (click)="save()" [disabled]="!valid()">Save time away</button>
          @if (existing) { <button type="button" class="btn danger block" (click)="remove()">Delete time away</button> }
        </div>
        <p class="group-note">It shows on the Day, Week and Month views. You can still open any of those days and add more.</p>
      }
    </div>
  `,
  styles: [`
    .step { width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: #fff; font-size: 18px; }
    .count { min-width: 64px; text-align: center; font-size: 14px; color: var(--muted); }
    .row.due { flex-wrap: wrap; }
    .row.due .seg { flex-basis: 100%; }
    .actions { display: grid; gap: 10px; margin-top: 24px; }
    .err { color: var(--danger); }
  `],
})
export class AwayComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly reasons = AWAY_REASONS;
  readonly today = todayStr();

  existing: Away | null = null;
  readonly notFound = signal(false);
  readonly from = signal(addDays(this.today, 1));
  readonly to = signal(addDays(this.today, 7));
  readonly reason = signal('');
  readonly note = signal('');
  readonly counts = signal<Record<string, number>>({});
  readonly pause = signal(true);
  readonly feeling = signal<number | null>(null);
  readonly handled = signal<Record<string, 'move' | 'did'>>({});

  readonly days = computed(() => Math.max(0, daysBetween(this.from(), this.to()) + 1));
  readonly valid = computed(() => !!this.from() && !!this.to() && this.to() >= this.from());
  readonly repeating = computed(() =>
    this.planner.tasks().filter((t) => t.repeat !== 'once' && t.date && t.date <= this.to() && (!t.until || t.until >= this.from())),
  );
  readonly deadlines = computed(() =>
    this.planner.tasks().filter((t) => t.deadline && t.deadline.date >= this.from() && t.deadline.date <= this.to()),
  );
  /** Deadlines move to the day after the trip, or tomorrow if it's over. */
  readonly moveTo = computed(() => (addDays(this.to(), 1) > this.today ? addDays(this.to(), 1) : addDays(this.today, 1)));
  readonly moveLabel = computed(() => (this.moveTo() === addDays(this.today, 1) ? 'tomorrow' : shortDate(this.moveTo())));

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    const q = this.route.snapshot.queryParamMap;
    if (id) {
      const a = this.planner.away().find((x) => x.id === id);
      if (!a) { this.notFound.set(true); return; }
      this.existing = a;
      this.from.set(a.from); this.to.set(a.to); this.reason.set(a.reason); this.note.set(a.note);
      this.counts.set({ ...a.counts }); this.pause.set(a.pause); this.feeling.set(a.feeling);
    } else {
      if (q.get('from')) this.from.set(q.get('from')!);
      if (q.get('to')) this.to.set(q.get('to')!);
    }
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  on(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  count(id: string): number {
    return this.counts()[id] ?? 0;
  }

  bump(id: string, step: number): void {
    this.counts.update((c) => ({ ...c, [id]: Math.max(0, Math.min(this.days(), (c[id] ?? 0) + step)) }));
  }

  dueNote(t: PlanTask): string {
    const h = this.handled()[t.id];
    if (h === 'move') return `Will move to ${shortDate(this.moveTo())}`;
    if (h === 'did') return 'Will be marked done';
    return `Due ${shortDate(t.deadline!.date)}`;
  }

  handle(id: string, how: 'move' | 'did'): void {
    this.handled.update((m) => {
      const next = { ...m };
      if (next[id] === how) delete next[id]; else next[id] = how;
      return next;
    });
  }

  async save(): Promise<void> {
    if (!this.valid()) return;
    const counts: Record<string, number> = {};
    for (const t of this.repeating()) if (this.counts()[t.id]) counts[t.id] = this.counts()[t.id];
    const a: Away = {
      id: this.existing?.id ?? newId(), from: this.from(), to: this.to(), reason: this.reason(), note: this.note().trim(),
      counts, pause: this.pause(), feeling: this.feeling(),
    };
    await this.planner.saveAway(a);

    for (const [id, how] of Object.entries(this.handled())) {
      const t = this.planner.task(id);
      if (!t?.deadline) continue;
      if (how === 'move') {
        await this.planner.saveTask({ ...t, deadline: { ...t.deadline, date: this.moveTo() } });
      } else {
        const date = t.deadline.date <= this.today ? t.deadline.date : this.today;
        await this.planner.saveEntry({ ...this.planner.blankEntry(date, t.title), taskId: t.id, loggedLate: true });
        if (t.repeat === 'once' && t.date) await this.planner.setStatus(t.id, t.date, 'did');
      }
    }
    this.router.navigate(['/day', this.from() <= this.today ? this.today : this.from()], { replaceUrl: true });
  }

  async remove(): Promise<void> {
    if (!this.existing) return;
    await this.planner.deleteAway(this.existing.id);
    this.router.navigate(['/day'], { replaceUrl: true });
  }

  cancel(): void {
    this.router.navigate(['/day'], { replaceUrl: true });
  }
}
