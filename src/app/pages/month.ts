import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { IconComponent } from '../components/icon';
import { AccountMenuComponent } from '../components/account-menu';
import { DayMark, MonthCalendarComponent } from '../components/month-calendar';
import { GoalSheetComponent } from '../components/goal-sheet';
import { PlannerService } from '../services/planner.service';
import { addMonths, fmtDuration, monthKeyOf, monthTitle, todayStr } from '../services/date-utils';
import { Goal } from '../services/planner.models';

@Component({
  selector: 'app-month',
  standalone: true,
  imports: [IconComponent, AccountMenuComponent, MonthCalendarComponent, GoalSheetComponent],
  template: `
    <div class="screen">
      <header class="screen-head">
        <div class="title-nav">
          <button type="button" class="round sm" (click)="go(-1)" aria-label="Previous month"><app-icon name="back" [size]="18" /></button>
          <h1>{{ title() }}</h1>
          <button type="button" class="round sm" (click)="go(1)" aria-label="Next month"><app-icon name="next" [size]="18" /></button>
        </div>
        <app-account-menu />
      </header>

      <div class="pad stack">
        <section class="card" aria-labelledby="mg-h">
          <div class="card-row"><h2 id="mg-h">Goals</h2><button type="button" class="link-btn" (click)="edit.set('new')">+ Add</button></div>
          @for (g of goals(); track g.id) {
            <div class="goal">
              <label class="goal-check">
                <input type="checkbox" [checked]="met(g)" (change)="toggle(g)" [attr.aria-label]="'Met: ' + g.text" />
              </label>
              <button type="button" class="goal-body" (click)="edit.set(g)" [attr.aria-label]="'Edit goal ' + g.text">
                <span class="goal-top"><strong [class.met]="met(g)">{{ g.text }}</strong><span class="muted small">{{ progressText(g) }}</span></span>
                @if (g.target) { <span class="bar-track" aria-hidden="true"><span [style.width.%]="pct(g)"></span></span> }
                @if (sub(g); as s) { <span class="muted tiny">{{ s }}</span> }
              </button>
            </div>
          } @empty {
            <p class="muted small">No goals for {{ title() }} yet. What would make this month a good one?</p>
          }
        </section>

        <section aria-labelledby="cal-h">
          <h2 id="cal-h" class="sec-h">Calendar</h2>
          <app-month-calendar [month]="month()" [selected]="sel()" label="Month calendar" idPrefix="mc" [hideHead]="true"
            [marks]="marks" (select)="sel.set($event)" (activate)="openDay($event)" (monthChange)="router.navigate(['/month', $event])" />
          <div class="legend" aria-hidden="true">
            <span><span class="sw done"></span>Done</span>
            <span><span class="sw plan"></span>Planned</span>
            <span><span class="sw away"></span>Away</span>
          </div>
          <p class="muted small">{{ summary() }}</p>
        </section>
      </div>
    </div>

    @if (edit(); as e) {
      <app-goal-sheet [goal]="e === 'new' ? null : e" scope="month" [period]="month()" (closed)="edit.set(null)" />
    }
  `,
  styles: [`
    .title-nav { display: flex; align-items: center; gap: 6px; }
    .round.sm { width: 36px; height: 36px; background: #f3f4f6; }
    .card-row { display: flex; justify-content: space-between; align-items: center; }
    .card-row h2 { margin: 0; }
    .sec-h { font-size: 16px; margin: 8px 0; }
    .legend { display: flex; gap: 16px; font-size: 12px; color: var(--muted); margin: 8px 0; }
    .legend > span { display: flex; align-items: center; gap: 6px; }
    .sw { width: 12px; height: 12px; border-radius: 4px; }
    .sw.done { background: #dcfce7; border: 1px solid #16a34a; }
    .sw.plan { width: 6px; height: 6px; border-radius: 50%; background: var(--plan); }
    .sw.away { background: #fef9c3; border: 1px solid #ca8a04; }
  `],
})
export class MonthComponent {
  private route = inject(ActivatedRoute);
  readonly router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly today = todayStr();

  readonly month = toSignal(this.route.paramMap.pipe(map((p) => p.get('month') || monthKeyOf(todayStr()))), {
    initialValue: monthKeyOf(todayStr()),
  });
  readonly title = computed(() => monthTitle(this.month()));
  readonly goals = computed(() => this.planner.goalsFor('month', this.month()));
  readonly edit = signal<Goal | 'new' | null>(null);
  readonly sel = signal(todayStr());

  readonly summary = computed(() => {
    if (this.planner.isMonthFailed(this.month())) return "Couldn't load this month";
    if (!this.planner.isMonthLoaded(this.month())) return 'Loading…';
    const entries = this.planner.entries().filter((e) => e.date.startsWith(this.month()));
    const minutes = new Set(entries.map((e) => e.date));
    const tracked = [...minutes].reduce((m, d) => m + this.planner.trackedMinutes(d), 0);
    return `${entries.length} things done on ${minutes.size} days · ${fmtDuration(tracked)} tracked`;
  });

  /** Marks for the calendar; recomputed when data changes. */
  readonly marks = (date: string): DayMark | null => {
    const active = this.planner.hasActivity(date);
    const away = this.planner.awayOn(date);
    const planned = this.planner.tasksOn(date).length;
    const parts = [active ? 'has entries' : '', planned ? `${planned} planned` : '', away ? 'away' : ''].filter(Boolean);
    return {
      tone: active ? 'green' : away ? 'yellow' : undefined,
      dot: planned > 0 && date >= this.today,
      label: parts.join(', '),
    };
  };

  constructor() {
    effect(() => void this.planner.ensureMonth(this.month()));
  }

  go(step: number): void {
    this.router.navigate(['/month', addMonths(this.month(), step)]);
  }

  openDay(date: string): void {
    this.router.navigate(['/day', date]);
  }

  met(g: Goal): boolean {
    return g.done || (!!g.target && this.planner.goalProgress(g) >= g.target);
  }

  pct(g: Goal): number {
    return g.target ? Math.min(100, (this.planner.goalProgress(g) / g.target) * 100) : 0;
  }

  progressText(g: Goal): string {
    if (g.target) return `${this.planner.goalProgress(g)}/${g.target}`;
    return g.done ? 'Met' : '';
  }

  sub(g: Goal): string {
    const linked = this.planner.tasks().filter((t) => t.goalId === g.id).map((t) => t.title);
    const parent = this.planner.goals().find((y) => y.id === g.parentId)?.text;
    return [linked.length ? 'From ' + linked.join(', ') : '', parent ? '→ ' + parent : ''].filter(Boolean).join(' · ');
  }

  toggle(g: Goal): void {
    void this.planner.saveGoal({ ...g, done: !g.done });
  }
}
