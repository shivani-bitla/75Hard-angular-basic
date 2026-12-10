import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FeelingPickerComponent } from '../components/feeling';
import { IconComponent } from '../components/icon';
import { PlannerService } from '../services/planner.service';
import { addDays, dayTitle, daysBetween, fmtTime, todayStr } from '../services/date-utils';
import { REPEAT_LABELS, Status } from '../services/planner.models';

/** Fill in past days quickly: how each planned task went, anything else, and the day's feeling. No times. */
@Component({
  selector: 'app-catch-up',
  standalone: true,
  imports: [RouterLink, FeelingPickerComponent, IconComponent],
  template: `
    <div class="screen grey">
      <header class="sheet-head wide">
        <button type="button" class="link-btn" (click)="finish(false)">Finish later</button>
        <h1>Catch up</h1>
        <span class="muted small step">{{ total() > 1 ? 'Day ' + (index() + 1) + ' of ' + total() : '' }}</span>
      </header>
      @if (total() > 1) {
        <div class="segments" role="progressbar" aria-label="Days caught up" aria-valuemin="0" [attr.aria-valuemax]="total()" [attr.aria-valuenow]="index() + 1">
          @for (s of segs(); track $index) { <span [class.on]="$index <= index()"></span> }
        </div>
      }

      <h2 class="day-h" tabindex="-1" id="cu-day">{{ dayTitle(date()) }}</h2>
      @if (away()) {
        <p class="group-note">You marked this as time away ({{ away()!.reason || 'away' }}). Repeating tasks are paused.</p>
      }

      <h3 class="group-label">What you planned that day</h3>
      <div class="group">
        @for (t of tasks(); track t.id) {
          <div class="row task" role="group" [attr.aria-label]="t.title">
            <span class="grow"><span class="label">{{ t.title }}</span><span class="sub">{{ meta(t) }}</span></span>
            <div class="seg">
              @for (s of options; track s[0]) {
                <button type="button" [attr.aria-pressed]="statuses()[t.id] === s[0]" (click)="set(t.id, s[0])">{{ s[1] }}</button>
              }
            </div>
          </div>
        } @empty {
          <p class="row muted small">Nothing was planned for this day.</p>
        }
      </div>

      <h3 class="group-label">Something else I did</h3>
      <div class="group">
        @for (x of extras(); track $index) {
          <div class="row">
            <span class="grow label">{{ x }}</span>
            <button type="button" class="icon-btn" (click)="removeExtra($index)" [attr.aria-label]="'Remove ' + x"><app-icon name="close" [size]="16" /></button>
          </div>
        }
        <div class="row">
          <label class="visually-hidden" for="extra">Something else I did</label>
          <input id="extra" class="grow plain" placeholder="e.g. Helped a friend move" [value]="draft()" (input)="draft.set(val($event))" (keydown.enter)="addExtra()" />
          <button type="button" class="link-btn" (click)="addExtra()" [disabled]="!draft().trim()">Add</button>
        </div>
      </div>

      <h3 class="group-label" id="feel-l">How was the day?</h3>
      <div class="group"><div class="row"><app-feeling-picker class="grow" label="How was the day?" [(value)]="feeling" /></div></div>
      <p class="group-note">No times needed. These are saved to Done marked “logged later”.</p>
      @if (index() < total() - 1) {
        <p class="group-note"><a [routerLink]="['/away/new']" [queryParams]="{ from: date(), to: to() }">Away for the rest? Log it as one stretch</a></p>
      }

      <div class="pad footer">
        <button type="button" class="btn" (click)="copyPrev()">Same as day before</button>
        @if (index() < total() - 1) {
          <button type="button" class="btn primary" (click)="next()">Next day</button>
        } @else {
          <button type="button" class="btn done" (click)="finish(true)">Finish</button>
        }
      </div>
    </div>
  `,
  styles: [`
    .sheet-head.wide { grid-template-columns: 1fr auto 1fr; }
    .sheet-head .link-btn { justify-self: start; }
    .step { justify-self: end; }
    .segments { display: flex; gap: 4px; padding: 0 16px; }
    .segments span { flex: 1; height: 4px; border-radius: 2px; background: #d1d5db; }
    .segments span.on { background: var(--plan); }
    .day-h { margin: 16px 16px 0 32px; font-size: 22px; }
    .day-h:focus { outline: none; }
    .row.task { flex-wrap: wrap; }
    .row.task .seg { flex-basis: 100%; }
    .plain { border: 0; background: none; font-size: 15px; padding: 8px 0; min-width: 0; }
    .icon-btn { width: 36px; height: 36px; border: 0; background: none; color: var(--muted); display: grid; place-items: center; }
    .footer { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 20px; }
  `],
})
export class CatchUpComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly dayTitle = dayTitle;
  readonly options: [Status, string][] = [['did', 'Did it'], ['part', 'Partly'], ['no', "Didn't"]];

  readonly from = signal(this.route.snapshot.paramMap.get('date') || addDays(todayStr(), -1));
  readonly to = signal(this.route.snapshot.queryParamMap.get('to') || this.from());
  readonly total = computed(() => Math.max(1, Math.min(60, daysBetween(this.from(), this.to()) + 1)));
  readonly segs = computed(() => Array.from({ length: this.total() }));
  readonly index = signal(0);
  readonly date = computed(() => addDays(this.from(), this.index()));
  readonly away = computed(() => this.planner.awayOn(this.date()));
  readonly tasks = computed(() => this.planner.tasksOn(this.date()).filter((t) => !this.planner.isPaused(t, this.date())));

  readonly statuses = signal<Record<string, Status | null>>({});
  readonly extras = signal<string[]>([]);
  readonly draft = signal('');
  readonly feeling = signal<number | null>(null);

  constructor() {
    void this.planner.ensureRange(this.from(), this.to());
    // Load what's already saved whenever the day changes (or its month finishes loading).
    effect(() => {
      const d = this.planner.day(this.date());
      this.statuses.set({ ...d.status });
      this.feeling.set(d.feeling);
    });
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  meta(t: { time: string | null; repeat: keyof typeof REPEAT_LABELS }): string {
    return [t.time ? fmtTime(t.time) : 'Any time', t.repeat !== 'once' ? REPEAT_LABELS[t.repeat] : ''].filter(Boolean).join(' · ');
  }

  set(id: string, s: Status): void {
    this.statuses.update((m) => ({ ...m, [id]: m[id] === s ? null : s }));
  }

  addExtra(): void {
    const text = this.draft().trim();
    if (!text) return;
    this.extras.update((x) => [...x, text]);
    this.draft.set('');
  }

  removeExtra(i: number): void {
    this.extras.update((x) => x.filter((_, j) => j !== i));
  }

  /** Copies the previous day's answers for the tasks that also happen today. */
  copyPrev(): void {
    const prev = this.planner.day(addDays(this.date(), -1));
    const next: Record<string, Status | null> = { ...this.statuses() };
    for (const t of this.tasks()) if (prev.status[t.id]) next[t.id] = prev.status[t.id];
    this.statuses.set(next);
    if (prev.feeling !== null) this.feeling.set(prev.feeling);
  }

  private async saveDay(): Promise<void> {
    const date = this.date();
    const day = this.planner.day(date);
    for (const t of this.tasks()) {
      const s = this.statuses()[t.id] ?? null;
      if ((day.status[t.id] ?? null) !== s) await this.planner.setStatus(t.id, date, s);
    }
    for (const title of this.extras()) {
      await this.planner.saveEntry({ ...this.planner.blankEntry(date, title), loggedLate: true });
    }
    if (this.feeling() !== day.feeling) await this.planner.setDayFeeling(date, this.feeling());
    this.extras.set([]);
    this.draft.set('');
  }

  async next(): Promise<void> {
    await this.saveDay();
    this.index.update((i) => i + 1);
    queueMicrotask(() => document.getElementById('cu-day')?.focus());
    window.scrollTo({ top: 0 });
  }

  /** Saves the day on screen either way; "Finish later" just goes back to today. */
  async finish(done: boolean): Promise<void> {
    await this.saveDay();
    this.router.navigate(['/day', done ? this.date() : todayStr()], { replaceUrl: true });
  }
}
