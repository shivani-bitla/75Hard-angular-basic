import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { IconComponent } from '../components/icon';
import { PlannerService } from '../services/planner.service';
import { TimerService } from '../services/timer.service';
import { fmtDuration, fmtTime, hhmmFromDate, minutesOf, shortDate, todayStr } from '../services/date-utils';
import { REPEAT_LABELS, Status } from '../services/planner.models';

@Component({
  selector: 'app-task-detail',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="screen">
      <header class="screen-head">
        <a class="chip" [routerLink]="['/day', date()]"><app-icon name="back" [size]="16" />{{ shortDate(date()) }}</a>
        @if (task()) {
          <a class="chip primary" [routerLink]="['/task', task()!.id, 'edit']" [queryParams]="{ date: date() }"><app-icon name="edit" [size]="16" />Edit</a>
        }
      </header>

      @if (task(); as t) {
        <div class="pad stack">
          <div>
            <h1 class="title">{{ t.title }}</h1>
            <div class="chips">
              <span class="chip plan-chip">{{ t.date ? 'Planned' : 'Someday' }}{{ t.time ? ' · ' + fmtTime(t.time) : '' }}</span>
              @if (t.repeat !== 'once') { <span class="chip soft">{{ repeatText() }}</span> }
              @if (t.deadline) { <span class="chip warn">⚑ Due {{ shortDate(t.deadline.date) }}{{ t.deadline.time ? ', ' + fmtTime(t.deadline.time) : '' }}</span> }
              @if (goal(); as g) { <a class="chip soft" [routerLink]="['/month', g.period]">◎ Goal · {{ g.text }}</a> }
              @if (paused()) { <span class="chip soft">Paused while away</span> }
            </div>
          </div>

          @if (t.date) {
            <section class="card" aria-labelledby="st-h">
              <h2 id="st-h">How did it go {{ date() === today ? 'today' : 'on ' + shortDate(date()) }}?</h2>
              <div class="seg" role="group" aria-labelledby="st-h">
                @for (s of statuses; track s[0]) {
                  <button type="button" [attr.aria-pressed]="status() === s[0]" (click)="setStatus(s[0])">{{ s[1] }}</button>
                }
              </div>
            </section>
          }

          @if (t.items.length) {
            <section class="card" aria-labelledby="it-h">
              <div class="card-head"><h2 id="it-h">Items</h2><span class="muted small">{{ ticked().length }} of {{ t.items.length }} done</span></div>
              <div class="bar-track" aria-hidden="true"><div [style.width.%]="(ticked().length / t.items.length) * 100"></div></div>
              @for (it of t.items; track it.id) {
                <label class="check" [class.is-done]="ticked().includes(it.id)">
                  <input type="checkbox" [checked]="ticked().includes(it.id)" (change)="planner.toggleItem(t.id, date(), it.id)" />
                  <span>{{ it.text }}</span>
                </label>
              }
            </section>
          }

          <section class="card" aria-labelledby="tt-h">
            <div class="card-head"><h2 id="tt-h">Time tracked</h2><span class="muted small">{{ fmtDuration(total()) }}{{ isRunning() ? ' so far' : '' }}</span></div>
            @for (e of entries(); track e.id) {
              <a class="time-row" [routerLink]="['/entry', e.id]">
                <span class="dot" aria-hidden="true"></span>
                <span class="grow">{{ e.start ? fmtTime(e.start) + ' – ' + fmtTime(e.stop) : 'Time not noted' }}</span>
                <span class="muted small">{{ e.start && e.stop ? mins(e.start, e.stop) + 'm' : '' }}{{ e.mode ? ' · ' + (e.mode === 'pomodoro' ? 'Pomodoro' : 'Stopwatch') : '' }}{{ e.loggedLate ? ' · logged later' : '' }}</span>
              </a>
            } @empty {
              @if (!isRunning()) { <p class="muted small">No time logged for this day yet.</p> }
            }
            @if (isRunning()) {
              <a class="time-row" routerLink="/focus">
                <span class="dot live" aria-hidden="true"></span>
                <span class="grow">{{ fmtTime(runningStart()) }} – now</span>
                <span class="muted small">running</span>
              </a>
            }
          </section>

          <div>
            <label class="note-label" for="notes">Notes</label>
            <textarea id="notes" class="notes" rows="3" placeholder="Anything to remember about this task"
              [value]="t.description" (change)="saveNotes($event)"></textarea>
            @if (notesSaved()) { <span class="muted tiny" role="status">Saved</span> }
          </div>

          <div class="actions">
            @if (isRunning()) {
              <button type="button" class="btn block" (click)="stopTimer()"><app-icon name="stop" [size]="14" [fill]="true" />Stop timer</button>
            } @else if (date() === today && !timer.running()) {
              <a class="btn block" routerLink="/focus" [queryParams]="{ task: t.id }"><app-icon name="play" [size]="14" [fill]="true" />Start timer</a>
            }
            <a class="btn block" routerLink="/task/new" [queryParams]="{ mode: 'done', task: t.id, date: date() }">Log time I already spent</a>
            @if (t.date && status() !== 'did') {
              <button type="button" class="btn done block" (click)="markDone()"><app-icon name="check" [size]="18" />Mark done</button>
            }
          </div>
        </div>
      } @else {
        <p class="empty">This task couldn't be found. It may have been deleted.</p>
      }
    </div>
  `,
  styles: [`
    .title { margin: 4px 0 10px; font-size: 24px; font-weight: 600; }
    .plan-chip { background: var(--plan-tint); border-color: transparent; color: var(--plan-ink); }
    .card-head { display: flex; justify-content: space-between; align-items: baseline; }
    .time-row { display: flex; align-items: center; gap: 10px; min-height: 40px; color: var(--text); text-decoration: none; border-top: 1px solid var(--line); }
    .time-row:first-of-type { border-top: 0; }
    .time-row .grow { flex: 1; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--done); }
    .dot.live { background: #4ade80; box-shadow: 0 0 0 3px rgba(74,222,128,.3); }
    .note-label { display: block; font-weight: 600; margin-bottom: 6px; color: var(--ink); }
    .notes { width: 100%; border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; font-size: 15px; resize: vertical; }
    .actions { display: grid; gap: 10px; }
  `],
})
export class TaskDetailComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly timer = inject(TimerService);
  readonly shortDate = shortDate;
  readonly fmtTime = fmtTime;
  readonly fmtDuration = fmtDuration;
  readonly today = todayStr();
  readonly statuses: [Status, string][] = [['did', 'Did it'], ['part', 'Partly'], ['no', "Didn't"]];

  private readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id'))), { initialValue: null });
  private readonly qDate = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('date'))), { initialValue: null });
  readonly task = computed(() => this.planner.task(this.id()));
  readonly date = computed(() => this.qDate() || this.task()?.date || this.today);
  readonly status = computed(() => (this.task() ? this.planner.statusOf(this.task()!.id, this.date()) : null));
  readonly ticked = computed(() => this.planner.day(this.date()).items[this.id() ?? ''] ?? []);
  readonly entries = computed(() => this.planner.entriesForTask(this.id() ?? '', this.date()));
  readonly goal = computed(() => this.planner.goals().find((g) => g.id === this.task()?.goalId));
  readonly paused = computed(() => !!this.task() && this.planner.isPaused(this.task()!, this.date()));
  readonly isRunning = computed(() => !!this.task() && this.timer.state()?.taskId === this.task()!.id);
  readonly runningStart = computed(() => hhmmFromDate(new Date(this.timer.state()?.startedAt ?? Date.now())));
  readonly notesSaved = signal(false);

  readonly total = computed(() => {
    const logged = this.entries().reduce((m, e) => m + (e.start && e.stop ? this.mins(e.start, e.stop) : 0), 0);
    return logged + (this.isRunning() ? Math.floor(this.timer.elapsedMs() / 60_000) : 0);
  });

  readonly repeatText = computed(() => {
    const t = this.task();
    if (!t) return '';
    return REPEAT_LABELS[t.repeat] + (t.until ? ` until ${shortDate(t.until)}` : '');
  });

  constructor() {
    void this.planner.ensureRange(this.date(), this.date());
  }

  mins(a: string, b: string): number {
    return Math.max(0, minutesOf(b) - minutesOf(a));
  }

  async setStatus(s: Status): Promise<void> {
    const t = this.task();
    if (t) await this.planner.setStatus(t.id, this.date(), this.status() === s ? null : s);
  }

  async markDone(): Promise<void> {
    const t = this.task();
    if (!t) return;
    await this.planner.setStatus(t.id, this.date(), 'did');
    this.router.navigate(['/day', this.date()]);
  }

  async saveNotes(e: Event): Promise<void> {
    const t = this.task();
    if (!t) return;
    await this.planner.saveTask({ ...t, description: (e.target as HTMLTextAreaElement).value.trim() });
    this.notesSaved.set(true);
    setTimeout(() => this.notesSaved.set(false), 2000);
  }

  async stopTimer(): Promise<void> {
    const entry = await this.timer.stop();
    if (entry) this.router.navigate(['/focus'], { queryParams: { saved: entry.id } });
  }
}
