import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon';
import { AccountMenuComponent } from '../components/account-menu';
import { DifficultyPickerComponent, FeelingPickerComponent } from '../components/feeling';
import { PlannerService } from '../services/planner.service';
import { TimerService } from '../services/timer.service';
import { fmtClock, fmtTime, hhmmFromDate, todayStr } from '../services/date-utils';
import { Entry, TimerMode } from '../services/planner.models';

const RING = 2 * Math.PI * 108;

@Component({
  selector: 'app-focus',
  standalone: true,
  imports: [RouterLink, IconComponent, AccountMenuComponent, FeelingPickerComponent, DifficultyPickerComponent],
  template: `
    <div class="screen focus">
      <header class="screen-head"><h1>Timer</h1><app-account-menu /></header>

      @if (timer.state(); as s) {
        <section class="pad now-card" aria-labelledby="cur">
          <span class="muted small">{{ s.taskId ? 'From your plan' : 'Other task' }}</span>
          <strong id="cur">{{ s.title }}</strong>
          <span class="muted small">Started {{ startedAt() }}</span>
        </section>

        <div class="ring-wrap">
          <svg viewBox="0 0 240 240" width="240" height="240" aria-hidden="true">
            <circle cx="120" cy="120" r="108" fill="none" stroke="var(--done-tint)" stroke-width="12" />
            <circle cx="120" cy="120" r="108" fill="none" [attr.stroke]="timer.timesUp() ? 'var(--warn)' : 'var(--done)'" stroke-width="12"
              stroke-linecap="round" [attr.stroke-dasharray]="ring" [attr.stroke-dashoffset]="ringOffset()" transform="rotate(-90 120 120)" />
          </svg>
          <div class="ring-text" role="timer" [attr.aria-label]="timeAria()">
            <span class="mode">{{ s.mode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch' }}{{ timer.paused() ? ' · paused' : '' }}</span>
            <span class="time">{{ timeText() }}</span>
            <span class="muted small">{{ timeSub() }}</span>
          </div>
        </div>
        @if (timer.timesUp()) {
          <p class="pad up" role="status">Time's up. Keep going, or stop to save it.</p>
        }

        <div class="pad controls">
          <button type="button" class="btn" (click)="timer.paused() ? timer.resume() : timer.pause()">
            <app-icon [name]="timer.paused() ? 'play' : 'pause'" [size]="16" [fill]="timer.paused()" />{{ timer.paused() ? 'Resume' : 'Pause' }}
          </button>
          <button type="button" class="btn done" (click)="stop()"><app-icon name="stop" [size]="14" [fill]="true" />Stop &amp; save</button>
        </div>
        <p class="pad muted small center">Stop saves a start – stop entry in Done. Nothing else is ticked off for you.</p>
        <p class="center"><button type="button" class="link-btn danger" (click)="timer.discard()">Discard without saving</button></p>
      } @else {
        @if (saved(); as e) {
          <section class="pad stack" aria-labelledby="saved-h">
            <div class="saved" role="status">
              <strong id="saved-h">Saved to Done</strong>
              <span>{{ e.title }} · {{ fmtTime(e.start) }} – {{ fmtTime(e.stop) }}</span>
            </div>
            @if (e.taskId && !answered()) {
              <div class="card">
                <h2 id="fin-h">Did you finish “{{ e.title }}”?</h2>
                <div class="two" role="group" aria-labelledby="fin-h">
                  <button type="button" class="btn done" (click)="finish(e, true)">Finished</button>
                  <button type="button" class="btn" (click)="finish(e, false)">Not yet</button>
                </div>
              </div>
            } @else if (answered()) {
              <p class="muted small">{{ answered() === 'did' ? 'Marked done in your plan.' : 'Marked partly done. It stays in your plan.' }}</p>
            }
            <div class="card">
              <h2>How did it go?</h2>
              <app-feeling-picker [value]="e.feeling" (valueChange)="rate(e, 'feeling', $event)" />
              <p class="muted small diff-l">Difficulty</p>
              <app-difficulty-picker [value]="e.difficulty" (valueChange)="rate(e, 'difficulty', $event)" />
            </div>
            <h2 class="next-h">Start the next task?</h2>
          </section>
        }

        <section class="pad stack" aria-labelledby="pick-h">
          @if (!saved()) { <h2 id="pick-h" class="pick-h">What are you working on?</h2> } @else { <span id="pick-h" class="visually-hidden">Next task</span> }
          <div class="seg" role="group" aria-label="Task comes from">
            <button type="button" [attr.aria-pressed]="source() === 'plan'" (click)="source.set('plan')">From my plan</button>
            <button type="button" [attr.aria-pressed]="source() === 'other'" (click)="source.set('other')">Other</button>
          </div>

          @if (source() === 'plan') {
            @if (planItems().length) {
              <div class="group flush" role="radiogroup" aria-label="Planned tasks today">
                @for (t of planItems(); track t.id) {
                  <button type="button" class="row link" role="radio" [attr.aria-checked]="pick() === t.id" (click)="pick.set(t.id)">
                    <span class="radio" [class.on]="pick() === t.id" aria-hidden="true"></span>
                    <span class="grow label">{{ t.title }}</span>
                    <span class="value small">{{ t.time ? fmtTime(t.time) : 'Any time' }}</span>
                  </button>
                }
              </div>
            } @else {
              <p class="muted small">Nothing left in today's plan. <a [routerLink]="['/task/new']" [queryParams]="{ date: today }">Plan a task</a> or pick Other.</p>
            }
          } @else {
            <label class="field-label" for="other">Name it (required)
              <input id="other" class="text-input" placeholder="e.g. Fix the leaking tap" [value]="other()" (input)="other.set(val($event))" (keydown.enter)="start()" />
            </label>
          }

          <div class="seg" role="group" aria-label="Timer type">
            <button type="button" [attr.aria-pressed]="mode() === 'pomodoro'" (click)="mode.set('pomodoro')">Pomodoro</button>
            <button type="button" [attr.aria-pressed]="mode() === 'stopwatch'" (click)="mode.set('stopwatch')">Stopwatch</button>
          </div>
          @if (mode() === 'pomodoro') {
            <div class="chips" role="group" aria-label="Pomodoro length">
              @for (m of lengths; track m) {
                <button type="button" class="chip" [attr.aria-pressed]="minutes() === m" (click)="minutes.set(m)">{{ m }} min</button>
              }
            </div>
          }
          <button type="button" class="btn done block" (click)="start()" [disabled]="!canStart()"><app-icon name="play" [size]="14" [fill]="true" />Start</button>
          @if (!canStart()) { <p class="muted small center">{{ source() === 'plan' ? 'Pick a planned task to start.' : 'Give it a name to start.' }}</p> }
        </section>
      }
    </div>
  `,
  styles: [`
    .focus { background: #f0fdf4; min-height: 100vh; }
    .now-card { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; margin-top: 8px; }
    .now-card strong { font-size: 20px; color: var(--ink); }
    .ring-wrap { position: relative; width: 240px; height: 240px; margin: 20px auto 8px; }
    .ring-text { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .mode { font-size: 13px; font-weight: 600; color: var(--done); }
    .time { font-size: 48px; font-weight: 600; color: var(--done-ink); font-variant-numeric: tabular-nums; }
    .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px; }
    .center { text-align: center; }
    .up { text-align: center; font-weight: 600; color: var(--warn); }
    .saved { background: var(--done-tint); color: var(--done-ink); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .diff-l { margin: 12px 0 6px; }
    .next-h, .pick-h { font-size: 18px; margin: 16px 0 0; }
    .group.flush { margin: 0; }
    .radio { width: 20px; height: 20px; border-radius: 50%; border: 2px solid #9ca3af; flex: none; }
    .radio.on { border: 6px solid var(--done); }
    .field-label { display: block; font-weight: 600; color: var(--ink); font-size: 14px; }
    .text-input { display: block; width: 100%; margin-top: 6px; border: 1px solid var(--line); border-radius: 12px; padding: 12px; font-size: 16px; background: #fff; }
  `],
})
export class FocusComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly timer = inject(TimerService);
  readonly fmtTime = fmtTime;
  readonly ring = RING;
  readonly today = todayStr();
  readonly lengths = [15, 25, 45, 50];

  readonly source = signal<'plan' | 'other'>('plan');
  readonly pick = signal<string | null>(null);
  readonly other = signal('');
  readonly mode = signal<TimerMode>('pomodoro');
  readonly minutes = signal(25);
  private readonly savedId = signal<string | null>(null);
  readonly answered = signal<'did' | 'part' | null>(null);

  readonly saved = computed(() => (this.savedId() ? this.planner.entry(this.savedId()!) ?? null : null));
  readonly planItems = computed(() =>
    this.planner.tasksOn(this.today).filter((t) => !this.planner.statusOf(t.id, this.today) && !this.planner.isPaused(t, this.today)),
  );
  readonly canStart = computed(() => (this.source() === 'plan' ? !!this.planner.task(this.pick()) : !!this.other().trim()));
  readonly startedAt = computed(() => fmtTime(hhmmFromDate(new Date(this.timer.state()?.startedAt ?? Date.now()))));
  readonly ringOffset = computed(() => {
    const s = this.timer.state();
    if (!s) return RING;
    if (s.mode === 'stopwatch') return RING * (1 - ((this.timer.elapsedMs() / 60_000) % 60) / 60);
    return RING * this.timer.progress();
  });
  readonly timeText = computed(() => {
    const s = this.timer.state();
    if (!s) return '';
    if (s.mode === 'stopwatch') return fmtClock(this.timer.elapsedMs());
    return this.timer.timesUp() ? '+' + fmtClock(-this.timer.remainingMs()) : fmtClock(this.timer.remainingMs());
  });
  readonly timeSub = computed(() => {
    const s = this.timer.state();
    if (!s) return '';
    if (s.mode === 'stopwatch') return 'elapsed';
    return this.timer.timesUp() ? 'over time' : `left of ${s.minutes}`;
  });
  /** Announced only when read, not every second. */
  readonly timeAria = computed(() => {
    const s = this.timer.state();
    if (!s) return '';
    const mins = Math.floor((s.mode === 'stopwatch' ? this.timer.elapsedMs() : Math.abs(this.timer.remainingMs())) / 60_000);
    if (s.mode === 'stopwatch') return `${mins} minutes elapsed`;
    return this.timer.timesUp() ? `Time's up, ${mins} minutes over` : `${mins} minutes left`;
  });

  constructor() {
    const q = this.route.snapshot.queryParamMap;
    this.savedId.set(q.get('saved'));
    const task = q.get('task');
    if (task) { this.source.set('plan'); this.pick.set(task); }
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  async start(): Promise<void> {
    if (!this.canStart() || this.timer.running()) return;
    const task = this.source() === 'plan' ? this.planner.task(this.pick()) : undefined;
    const title = task ? task.title : this.other().trim();
    await this.timer.start(title, task?.id ?? null, this.mode(), this.minutes());
    this.savedId.set(null);
    this.answered.set(null);
    this.router.navigate(['/focus'], { replaceUrl: true });
  }

  async stop(): Promise<void> {
    const entry = await this.timer.stop();
    if (!entry) return;
    this.savedId.set(entry.id);
    this.answered.set(null);
    this.pick.set(null);
    this.other.set('');
    this.router.navigate(['/focus'], { queryParams: { saved: entry.id }, replaceUrl: true });
  }

  async finish(e: Entry, done: boolean): Promise<void> {
    if (!e.taskId) return;
    const status = done ? 'did' : 'part';
    await this.planner.setStatus(e.taskId, e.date, status);
    this.answered.set(status);
  }

  async rate(e: Entry, field: 'feeling' | 'difficulty', value: number | null): Promise<void> {
    const current = this.planner.entry(e.id);
    if (current) await this.planner.saveEntry({ ...current, [field]: value });
  }
}
