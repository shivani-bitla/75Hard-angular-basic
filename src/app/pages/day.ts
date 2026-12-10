import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { IconComponent } from '../components/icon';
import { AccountMenuComponent } from '../components/account-menu';
import { HOUR_PX, place } from '../components/timeline';
import { PlannerService } from '../services/planner.service';
import { TimerService } from '../services/timer.service';
import {
  addDays, dayTitle, fmtDuration, fmtTime, hhmmFromDate, hhmmOf, minutesOf, monthTitle, parseLocalDate, startOfWeek, todayStr,
} from '../services/date-utils';
import { Entry, PlanTask, Status } from '../services/planner.models';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const STATUS_WORD: Record<Status, string> = { did: 'done', part: 'partly done', no: "didn't happen" };

@Component({
  selector: 'app-day',
  standalone: true,
  imports: [RouterLink, IconComponent, AccountMenuComponent],
  template: `
    <div class="screen day-screen">
      <header class="screen-head">
        <h1>{{ month() }}</h1>
        <div class="head-actions">
          @if (date() !== today()) {
            <a class="chip" [routerLink]="['/day']">Today</a>
          }
          <app-account-menu />
        </div>
      </header>

      <nav class="strip" aria-label="Days this week">
        <button type="button" class="strip-arrow" (click)="go(addDays(date(), -7))" aria-label="Previous week"><app-icon name="back" [size]="18" /></button>
        @for (d of week(); track d.date) {
          <a class="strip-day" [routerLink]="['/day', d.date]" [attr.aria-label]="d.aria" [attr.aria-current]="d.date === date() ? 'date' : null">
            <span class="letter" aria-hidden="true">{{ d.letter }}</span>
            <span class="num" [class.sel]="d.date === date()" [class.today]="d.date === today()" aria-hidden="true">{{ d.num }}</span>
            <span [class]="'mark ' + d.mark" aria-hidden="true"></span>
          </a>
        }
        <button type="button" class="strip-arrow" (click)="go(addDays(date(), 7))" aria-label="Next week"><app-icon name="next" [size]="18" /></button>
      </nav>

      <h2 class="visually-hidden">{{ dayTitle(date()) }}</h2>

      <div class="chips pad day-chips">
        @if (plan().length) {
          <span class="chip done">{{ doneCount() }} of {{ plan().length }} planned done</span>
        }
        @if (tracked()) { <span class="chip soft">{{ fmtDuration(tracked()) }} tracked</span> }
        @for (ev of events(); track ev.id) {
          <a class="chip warn" routerLink="/week">★ {{ ev.title }}{{ ev.time ? ' at ' + fmtTime(ev.time) : '' }}</a>
        }
        @for (t of due(); track t.id) {
          <a class="chip warn" [routerLink]="['/task', t.id]">⚑ Due: {{ t.title }}{{ t.deadline?.time ? ' by ' + fmtTime(t.deadline!.time) : '' }}</a>
        }
      </div>

      @if (away(); as a) {
        <a class="banner away" [routerLink]="['/away', a.id]">
          <app-icon name="plane" [size]="18" />
          <span><strong>Away{{ a.reason ? ' · ' + a.reason : '' }}</strong>{{ a.pause ? ' Repeating tasks are paused, so nothing counts as missed.' : '' }}</span>
        </a>
      } @else if (needsCatchUp()) {
        <div class="banner">
          <span>Nothing was logged for this day.</span>
          <a class="btn" [routerLink]="['/catch-up', date()]">Catch up this day</a>
        </div>
      }

      <div class="cols-head" aria-hidden="true">
        <span></span>
        <span class="plan-h"><b>PLAN</b><small>start times</small></span>
        <span class="done-h"><b>DONE</b><small>start – stop</small></span>
      </div>

      @if (anyPlan().length || anyDone().length) {
        <div class="anytime">
          <span class="hour-label">Any time</span>
          <div>
            @for (t of anyPlan(); track t.id) {
              <a class="ev plan any" [class.paused]="isPaused(t)" [routerLink]="['/task', t.id]" [queryParams]="{ date: date() }" [attr.aria-label]="planAria(t)">
                <strong>{{ mark(t) }}{{ t.title }}</strong>
              </a>
            }
          </div>
          <div class="done-col">
            @for (e of anyDone(); track e.id) {
              <a class="ev any" [class.other]="!e.taskId" [routerLink]="['/entry', e.id]" [attr.aria-label]="doneAria(e)">
                <strong>{{ e.title }}</strong>{{ e.loggedLate ? ' · logged later' : '' }}
              </a>
            }
          </div>
        </div>
      }

      <div class="tl-scroll">
      @if (!plan().length && !entries().length) {
        <p class="empty">Nothing planned yet. Tap <strong>+</strong> to plan a task, or tap an hour.</p>
      }

      <div class="timeline" [style.height.px]="hours().length * HOUR_PX">
        <div class="hours" aria-hidden="true">
          @for (h of hours(); track h) { <span>{{ hourLabel(h) }}</span> }
        </div>
        <div class="tl-col" (click)="tapHour($event, 'plan')">
          <h3 class="visually-hidden">Plan</h3>
          @for (b of timedPlan(); track b.item.id) {
            <a class="ev plan" [class.paused]="isPaused(b.item)" [class.has-play]="canPlay(b.item)"
              [style.top.px]="b.top" [style.height.px]="b.height" [style.left.%]="b.left" [style.width]="'calc(' + b.width + '% - 6px)'"
              [routerLink]="['/task', b.item.id]" [queryParams]="{ date: date() }" [attr.aria-label]="planAria(b.item)">
              <strong>{{ mark(b.item) }}{{ b.item.title }}</strong><br />{{ fmtTime(b.item.time) }}{{ itemsText(b.item) }}
            </a>
            @if (canPlay(b.item)) {
              <a class="play" [routerLink]="['/focus']" [queryParams]="{ task: b.item.id }"
                [style.top.px]="b.top + 8" [style.left]="'calc(' + (b.left + b.width) + '% - 38px)'"
                [attr.aria-label]="'Start timer on ' + b.item.title"><app-icon name="play" [size]="12" [fill]="true" /></a>
            }
          }
        </div>
        <div class="tl-col done-col" (click)="tapHour($event, 'done')">
          <h3 class="visually-hidden">Done</h3>
          @for (b of timedDone(); track b.item.id) {
            <a class="ev" [class.other]="!b.item.taskId" [class.short]="b.height < 34"
              [style.top.px]="b.top" [style.height.px]="b.height" [style.left.%]="b.left" [style.width]="'calc(' + b.width + '% - 6px)'"
              [routerLink]="['/entry', b.item.id]" [attr.aria-label]="doneAria(b.item)">
              <strong>{{ b.item.title }}</strong>@if (b.height < 34) { · } @else { <br /> }{{ fmtTime(b.item.start) }} – {{ fmtTime(b.item.stop) }}
            </a>
          }
          @if (running(); as r) {
            <a class="ev live" routerLink="/focus" [style.top.px]="r.top" [style.height.px]="r.height" aria-label="Timer running, open it">
              {{ r.title }} · {{ fmtTime(r.start) }} – now
            </a>
          }
        </div>
        @if (nowTop() !== null) {
          <div class="now" [style.top.px]="nowTop()" aria-hidden="true"><span></span></div>
        }
      </div>
      </div>

      <a class="fab" [routerLink]="['/task/new']" [queryParams]="{ date: date() }" aria-label="New task" [class.lift]="timer.running()">
        <app-icon name="plus" [size]="26" [stroke]="2.4" />
      </a>
    </div>
  `,
  styles: [`
    .head-actions { display: flex; gap: 8px; align-items: center; }
    .day-chips { padding-top: 10px; padding-bottom: 8px; }
    .banner { margin: 4px 16px 10px; padding: 10px 12px; border-radius: 12px; background: #fff7ed; color: #7c2d12; display: flex; align-items: center; gap: 10px; justify-content: space-between; font-size: 14px; text-decoration: none; }
    .banner.away { justify-content: flex-start; background: #eff6ff; color: var(--plan-ink); }
    .banner .btn { min-height: 36px; font-size: 13px; padding: 0 12px; flex: none; }
  `],
})
export class DayComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  readonly planner = inject(PlannerService);
  readonly timer = inject(TimerService);

  readonly HOUR_PX = HOUR_PX;
  readonly addDays = addDays;
  readonly dayTitle = dayTitle;
  readonly fmtTime = fmtTime;
  readonly fmtDuration = fmtDuration;

  readonly today = signal(todayStr());
  private readonly clock = signal(Date.now());
  readonly date = toSignal(this.route.paramMap.pipe(map((p) => p.get('date') || todayStr())), { initialValue: todayStr() });

  readonly month = computed(() => {
    const d = this.date();
    const title = monthTitle(d.slice(0, 7));
    return d.slice(0, 4) === this.today().slice(0, 4) ? title.replace(/ \d{4}$/, '') : title;
  });

  readonly week = computed(() => {
    const start = startOfWeek(this.date());
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      const isToday = d === this.today();
      const active = this.planner.hasActivity(d);
      const planned = this.planner.tasksOn(d).length > 0;
      const mark = active ? 'm-done' : planned ? 'm-plan' : '';
      const label = parseLocalDate(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      return {
        date: d, letter: LETTERS[i], num: Number(d.slice(8)), mark,
        aria: label + (isToday ? ', today' : '') + (active ? ', has entries' : planned ? ', has plans' : ''),
      };
    });
  });

  readonly plan = computed(() => this.planner.tasksOn(this.date()));
  readonly entries = computed(() => this.planner.entriesOn(this.date()));
  readonly anyPlan = computed(() => this.plan().filter((t) => !t.time));
  readonly anyDone = computed(() => this.entries().filter((e) => !e.start || !e.stop));
  readonly doneCount = computed(() => this.plan().filter((t) => this.planner.statusOf(t.id, this.date()) === 'did').length);
  readonly tracked = computed(() => this.planner.trackedMinutes(this.date()));
  readonly events = computed(() => this.planner.events().filter((e) => e.date === this.date()));
  readonly due = computed(() => this.planner.dueOn(this.date()));
  readonly away = computed(() => this.planner.awayOn(this.date()));
  readonly needsCatchUp = computed(
    () => this.date() < this.today() && this.plan().length > 0 && !this.planner.hasActivity(this.date()),
  );

  /** First hour shown: 6 AM, or earlier if something starts earlier. */
  readonly hours = computed(() => {
    const times = [
      ...this.plan().filter((t) => t.time).map((t) => minutesOf(t.time!)),
      ...this.entries().filter((e) => e.start).map((e) => minutesOf(e.start!)),
    ];
    const first = Math.min(6, ...times.map((m) => Math.floor(m / 60)));
    return Array.from({ length: 24 - first }, (_, i) => first + i);
  });
  private readonly origin = computed(() => this.hours()[0] * 60);

  readonly timedPlan = computed(() =>
    place(this.plan().filter((t) => t.time), (t) => minutesOf(t.time!), (t) => minutesOf(t.time!) + 45, this.origin(), 46),
  );
  readonly timedDone = computed(() =>
    place(this.entries().filter((e) => e.start && e.stop), (e) => minutesOf(e.start!), (e) => minutesOf(e.stop!), this.origin(), 22),
  );

  readonly running = computed(() => {
    const s = this.timer.state();
    if (!s || this.date() !== this.today()) return null;
    const start = hhmmFromDate(new Date(s.startedAt));
    const startMin = minutesOf(start);
    const nowMin = minutesOf(hhmmFromDate(new Date(this.clock())));
    return {
      title: s.title, start,
      top: (startMin - this.origin()) * (HOUR_PX / 60),
      height: Math.max(22, (nowMin - startMin) * (HOUR_PX / 60)),
    };
  });

  readonly nowTop = computed(() => {
    if (this.date() !== this.today()) return null;
    const d = new Date(this.clock());
    return (d.getHours() * 60 + d.getMinutes() - this.origin()) * (HOUR_PX / 60);
  });

  constructor() {
    const tick = setInterval(() => {
      this.clock.set(Date.now());
      this.today.set(todayStr());
    }, 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));

    effect(() => {
      const start = startOfWeek(this.date());
      void this.planner.ensureRange(start, addDays(start, 6));
      setTimeout(() => this.scrollToNow());
    });

    // Scroll so "now" (or the first thing) is in view.
    afterNextRender(() => this.scrollToNow());
  }

  /** Brings "now" (or the first planned thing) near the top of the hour grid. */
  private scrollToNow(): void {
    const top = this.nowTop() ?? this.timedPlan()[0]?.top ?? this.timedDone()[0]?.top ?? 2 * HOUR_PX;
    const box = this.host.nativeElement.querySelector('.tl-scroll') as HTMLElement | null;
    const tl = this.host.nativeElement.querySelector('.timeline') as HTMLElement | null;
    if (box && tl) box.scrollTop = Math.max(0, tl.offsetTop + top - HOUR_PX * 1.6);
  }

  go(date: string): void {
    this.router.navigate(['/day', date]);
  }

  hourLabel(h: number): string {
    return fmtTime(hhmmOf(h * 60)).replace(':00', '');
  }

  isPaused(t: PlanTask): boolean {
    return this.planner.isPaused(t, this.date());
  }

  mark(t: PlanTask): string {
    const s = this.planner.statusOf(t.id, this.date());
    return s === 'did' ? '✓ ' : s === 'part' ? '◐ ' : s === 'no' ? '✕ ' : '';
  }

  itemsText(t: PlanTask): string {
    if (!t.items.length) return '';
    const done = this.planner.day(this.date()).items[t.id]?.length ?? 0;
    return ` · items ${done}/${t.items.length}`;
  }

  canPlay(t: PlanTask): boolean {
    return this.date() === this.today() && !this.timer.running() && !this.planner.statusOf(t.id, this.date());
  }

  planAria(t: PlanTask): string {
    const s = this.planner.statusOf(t.id, this.date());
    return [
      t.title, t.time ? `planned ${fmtTime(t.time)}` : 'planned, any time',
      s ? STATUS_WORD[s] : '', this.isPaused(t) ? 'paused while away' : '', this.itemsText(t).replace(' · ', ''),
    ].filter(Boolean).join(', ');
  }

  doneAria(e: Entry): string {
    return [
      e.title, e.start && e.stop ? `done ${fmtTime(e.start)} to ${fmtTime(e.stop)}` : 'done',
      e.taskId ? '' : 'other task', e.loggedLate ? 'logged later' : '',
    ].filter(Boolean).join(', ');
  }

  /** Tap an empty hour to add something there. */
  tapHour(ev: MouseEvent, side: 'plan' | 'done'): void {
    const col = ev.currentTarget as HTMLElement;
    if (ev.target !== col) return;
    const hour = Math.floor(ev.offsetY / HOUR_PX) + this.hours()[0];
    const time = hhmmOf(Math.min(23, hour) * 60);
    const queryParams = side === 'plan' ? { date: this.date(), time } : { date: this.date(), mode: 'done', start: time };
    this.router.navigate(['/task/new'], { queryParams });
  }
}
