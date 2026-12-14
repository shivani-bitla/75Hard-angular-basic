import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IconComponent } from '../components/icon';
import { DifficultyPickerComponent, FeelingPickerComponent } from '../components/feeling';
import { FocusOnInitDirective } from '../components/focus-on-init';
import { PlannerService } from '../services/planner.service';
import { TimerService } from '../services/timer.service';
import {
  addDays, fmtTime, hhmmOf, minutesOf, monthKeyOf, monthTitle, newId, shortDate, todayStr,
} from '../services/date-utils';
import { Deadline, Entry, Kind, PlanTask, REPEAT_LABELS, Repeat } from '../services/planner.models';

type Mode = 'plan' | 'done';
interface FormItem { id: string; text: string; done: boolean }

@Component({
  selector: 'app-task-form',
  standalone: true,
  imports: [IconComponent, FeelingPickerComponent, DifficultyPickerComponent, FocusOnInitDirective],
  template: `
    <div class="screen grey">
      <header class="sheet-head">
        <button type="button" class="round" (click)="cancel()" aria-label="Cancel"><app-icon name="close" /></button>
        <h1>{{ heading() }}</h1>
        <button type="button" class="round" [class.primary]="mode() === 'plan'" [class.done]="mode() === 'done'"
          (click)="save()" [disabled]="!valid() || saving()" [attr.aria-label]="saving() ? 'Saving' : saveLabel()" [attr.aria-busy]="saving()">
          @if (saving()) { <span class="spinner" aria-hidden="true"></span> } @else { <app-icon name="check" /> }
        </button>
      </header>

      @if (notFound()) {
        <p class="empty">This {{ kindWord() }} couldn't be found. It may have been deleted.</p>
      } @else {
        @if (isNew()) {
          <div class="pad">
            <div class="seg" role="group" aria-label="Add to">
              <button type="button" [attr.aria-pressed]="mode() === 'plan'" (click)="mode.set('plan')">Plan</button>
              <button type="button" [attr.aria-pressed]="mode() === 'done'" (click)="mode.set('done')">Done</button>
            </div>
          </div>
        }

        <div class="group top">
          <label class="visually-hidden" for="f-title">Title</label>
          <input id="f-title" class="field title" placeholder="Title" autocomplete="off" [appFocusOnInit]="isNew()"
            [value]="title()" (input)="title.set(val($event))" (keydown.enter)="save()" />
          <label class="visually-hidden" for="f-desc">Description</label>
          <textarea id="f-desc" class="field desc" rows="4" placeholder="Description" [value]="description()" (input)="description.set(val($event))"></textarea>
        </div>
        @if (linked(); as t) {
          <p class="group-note">Time on your planned task “{{ t.title }}”.</p>
        }

        <!-- Date & Time -->
        @if (mode() === 'plan') {
          <details class="sec" open>
          <summary class="group-label" id="g-dt"><span>Date &amp; Time</span><span class="sum">{{ dtSummary() }}</span><app-icon class="chev" name="next" [size]="14" /></summary>
          <div class="group" role="group" aria-labelledby="g-dt">
            <div class="row">
              <span class="row-icon" style="background:#ef4444"><app-icon name="calendar" [size]="18" /></span>
              <label class="grow" for="sw-date"><span class="label">Date</span><span class="sub">{{ hasDate() ? shortDate(date()) : 'Someday' }}</span></label>
              <span class="switch"><input id="sw-date" type="checkbox" role="switch" class="plan" [checked]="hasDate()" (change)="hasDate.set(on($event))" /></span>
            </div>
            @if (hasDate()) {
              <div class="row"><label class="grow label" for="f-date">On</label><input id="f-date" type="date" [value]="date()" (change)="date.set(val($event))" /></div>
              <div class="row">
                <span class="row-icon" style="background:var(--plan)"><app-icon name="clock" [size]="18" /></span>
                <label class="grow" for="sw-time"><span class="label">Start time</span><span class="sub">{{ hasTime() ? 'Shows on the hour grid' : 'Any time that day' }}</span></label>
                <span class="switch"><input id="sw-time" type="checkbox" role="switch" class="plan" [checked]="hasTime()" (change)="hasTime.set(on($event))" /></span>
              </div>
              @if (hasTime()) {
                <div class="row"><label class="grow label" for="f-time">Starts at</label><input id="f-time" type="time" [value]="time()" (change)="time.set(val($event))" /></div>
              }
              <div class="row">
                <span class="row-icon" style="background:#6b7280"><app-icon name="repeat" [size]="18" /></span>
                <label class="grow label" for="f-repeat">Repeat</label>
                <select id="f-repeat" [value]="repeat()" (change)="repeat.set($any(val($event)))">
                  @for (r of repeats; track r[0]) { <option [value]="r[0]" [selected]="repeat() === r[0]">{{ r[1] }}</option> }
                </select>
              </div>
              @if (repeat() !== 'once') {
                <div class="row">
                  <label class="grow" for="sw-until"><span class="label">Ends</span><span class="sub">{{ hasUntil() ? 'On a set day' : 'Never' }}</span></label>
                  <span class="switch"><input id="sw-until" type="checkbox" role="switch" class="plan" [checked]="hasUntil()" (change)="hasUntil.set(on($event))" /></span>
                </div>
                @if (hasUntil()) {
                  <div class="row"><label class="grow label" for="f-until">Last day</label><input id="f-until" type="date" [min]="date()" [value]="until()" (change)="until.set(val($event))" /></div>
                }
              }
            }
            <div class="row">
              <span class="row-icon" style="background:var(--warn)"><app-icon name="flag" [size]="18" /></span>
              <label class="grow" for="sw-dl"><span class="label">Deadline</span><span class="sub">{{ hasDeadline() ? 'Due ' + shortDate(dlDate()) : 'Finish by a set day' }}</span></label>
              <span class="switch"><input id="sw-dl" type="checkbox" role="switch" class="plan" [checked]="hasDeadline()" (change)="hasDeadline.set(on($event))" /></span>
            </div>
            @if (hasDeadline()) {
              <div class="row"><label class="grow label" for="f-dl">Due</label><input id="f-dl" type="date" [value]="dlDate()" (change)="dlDate.set(val($event))" /></div>
              <div class="row"><label class="grow label" for="f-dlt">By (optional)</label><input id="f-dlt" type="time" [value]="dlTime()" (change)="dlTime.set(val($event))" /></div>
              <div class="row">
                <span class="row-icon" style="background:#8b5cf6"><app-icon name="bell" [size]="18" /></span>
                <label class="grow label" for="f-remind">Remind me</label>
                <select id="f-remind" [value]="remind()" (change)="remind.set($any(val($event)))">
                  <option value="none" [selected]="remind() === 'none'">Don't remind</option>
                  <option value="1h" [selected]="remind() === '1h'">1 hour before</option>
                  <option value="1d" [selected]="remind() === '1d'">1 day before</option>
                </select>
              </div>
            }
          </div>
          @if (hasDeadline() && remind() !== 'none') {
            <p class="group-note">Reminders show in the app on the day. Phone notifications aren't set up yet.</p>
          }
          </details>
        } @else {
          <details class="sec">
          <summary class="group-label" id="g-dt"><span>Date &amp; Time</span><span class="sum">{{ dtSummary() }}</span><app-icon class="chev" name="next" [size]="14" /></summary>
          <div class="group" role="group" aria-labelledby="g-dt">
            @if (isNew()) {
              <div class="row">
                <div class="seg" role="group" aria-label="When did it happen">
                  <button type="button" [attr.aria-pressed]="when() === 'now'" (click)="when.set('now')">Start now</button>
                  <button type="button" [attr.aria-pressed]="when() === 'past'" (click)="when.set('past')">Already did it</button>
                </div>
              </div>
            }
            @if (when() === 'now' && isNew()) {
              <div class="row">
                <span class="row-icon" style="background:var(--done)"><app-icon name="timer" [size]="18" /></span>
                <label class="grow" for="sw-pomo"><span class="label">Pomodoro</span><span class="sub">{{ pomodoro() ? '25 minutes of focus' : 'Off: a stopwatch counts up' }}</span></label>
                <span class="switch"><input id="sw-pomo" type="checkbox" role="switch" [checked]="pomodoro()" (change)="pomodoro.set(on($event))" /></span>
              </div>
            } @else {
              <div class="row"><label class="grow label" for="f-ddate">Date</label><input id="f-ddate" type="date" [max]="today" [value]="date()" (change)="date.set(val($event))" /></div>
              @if (!noTimes()) {
                <div class="row"><label class="grow label" for="f-start">Started</label><input id="f-start" type="time" [value]="start()" (change)="start.set(val($event))" /></div>
                @if (canContinue()) {
                  <div class="row">
                    <span class="row-icon" style="background:var(--done)"><app-icon name="timer" [size]="18" /></span>
                    <label class="grow" for="sw-going"><span class="label">Still going</span><span class="sub">{{ ongoing() ? 'Keeps timing from ' + fmtTime(start()) + ' until you stop it' : 'Switch on if you haven’t stopped yet' }}</span></label>
                    <span class="switch"><input id="sw-going" type="checkbox" role="switch" [checked]="ongoing()" (change)="ongoing.set(on($event))" /></span>
                  </div>
                }
                @if (!continuing()) {
                  <div class="row"><label class="grow label" for="f-stop">Stopped</label><input id="f-stop" type="time" [value]="stop()" (change)="stop.set(val($event))" /></div>
                }
              }
              <div class="row">
                <label class="grow" for="sw-notimes"><span class="label">Don't remember the times</span><span class="sub">It's logged for the day without times</span></label>
                <span class="switch"><input id="sw-notimes" type="checkbox" role="switch" [checked]="noTimes()" (change)="noTimes.set(on($event))" /></span>
              </div>
            }
            @if (!linked()) {
              <div class="row">
                <span class="row-icon" style="background:#6b7280"><app-icon name="repeat" [size]="18" /></span>
                <label class="grow" for="f-drepeat"><span class="label">Repeat</span><span class="sub">{{ repeat() === 'once' ? 'Just this once' : 'Also adds it to your plan' }}</span></label>
                <select id="f-drepeat" [value]="repeat()" (change)="repeat.set($any(val($event)))">
                  @for (r of repeats; track r[0]) { <option [value]="r[0]" [selected]="repeat() === r[0]">{{ r[1] }}</option> }
                </select>
              </div>
            }
            @if (linked() && !(when() === 'now' && isNew()) && !continuing()) {
              <div class="row">
                <label class="grow" for="sw-fin"><span class="label">Finished it</span><span class="sub">{{ finished() ? 'Marks the planned task done' : 'Marks it partly done' }}</span></label>
                <span class="switch"><input id="sw-fin" type="checkbox" role="switch" [checked]="finished()" (change)="finished.set(on($event))" /></span>
              </div>
            }
          </div>
          </details>
          @if (timesError()) { <p class="group-note err" role="alert">{{ timesError() }}</p> }
          @if (((when() === 'now' && isNew()) || continuing()) && timer.running()) {
            <p class="group-note err" role="alert">A timer is already running for “{{ timer.state()?.title }}”. Stop it first.</p>
          }

          <details class="sec">
          <summary class="group-label" id="g-how"><span>How did it go?</span><span class="sum">{{ howSummary() }}</span><app-icon class="chev" name="next" [size]="14" /></summary>
          <div class="group" role="group" aria-labelledby="g-how">
            @if ((when() === 'now' && isNew()) || continuing()) {
              <p class="row muted small">Asked when you stop the timer.</p>
            } @else {
              <div class="row col"><span class="label">Feeling</span><app-feeling-picker [(value)]="feeling" /></div>
              <div class="row col"><span class="label">Difficulty</span><app-difficulty-picker [(value)]="difficulty" /></div>
            }
          </div>
          <p class="group-note">Optional. Helps you spot what drains you and what gets easier.</p>
          </details>
        }

        <!-- Organisation -->
        <details class="sec" [open]="mode() === 'plan'">
        <summary class="group-label" id="g-org"><span>Checklist &amp; goal</span><span class="sum">{{ orgSummary() }}</span><app-icon class="chev" name="next" [size]="14" /></summary>
        <div class="group" role="group" aria-labelledby="g-org">
          @if (mode() === 'done') {
            <div class="row col">
              <span class="label" id="kind-l">Kind</span>
              <div class="seg" role="group" aria-labelledby="kind-l">
                <button type="button" [attr.aria-pressed]="kind() === 'chore'" (click)="kind.set(kind() === 'chore' ? null : 'chore')">Chore</button>
                <button type="button" [attr.aria-pressed]="kind() === 'occasional'" (click)="kind.set(kind() === 'occasional' ? null : 'occasional')">Occasional</button>
              </div>
            </div>
          }
          <div class="row col">
            <span class="label" id="items-l">Checklist</span>
            <span class="sub">Steps inside this {{ kindWord() }}. {{ mode() === 'done' ? 'Tick the ones you did.' : 'Tick them off on the day.' }}</span>
            <ul class="items" aria-labelledby="items-l">
              @for (it of items(); track it.id) {
                <li>
                  @if (mode() === 'done') {
                    <label class="check" [class.is-done]="it.done"><input type="checkbox" [checked]="it.done" (change)="toggleItem(it.id)" /><span>{{ it.text }}</span></label>
                  } @else {
                    <span class="item-text">{{ it.text }}</span>
                  }
                  <button type="button" class="icon-btn" (click)="removeItem(it.id)" [attr.aria-label]="'Remove ' + it.text"><app-icon name="close" [size]="16" /></button>
                </li>
              }
            </ul>
            <div class="add-item">
              <label class="visually-hidden" for="f-item">New step</label>
              <input id="f-item" placeholder="Add a step" [value]="newItem()" (input)="newItem.set(val($event))" (keydown.enter)="addItem($event)" />
              <button type="button" class="link-btn" (click)="addItem()" [disabled]="!newItem().trim()">Add</button>
            </div>
          </div>
          <div class="row">
            <span class="row-icon" style="background:#0ea5e9"><app-icon name="target" [size]="18" /></span>
            <label class="grow" for="f-goal"><span class="label">Monthly goal</span><span class="sub">{{ goalMonth() }}</span></label>
            <select id="f-goal" [value]="goalId() ?? ''" (change)="goalId.set(val($event) || null)">
              <option value="" [selected]="!goalId()">None</option>
              @for (g of goals(); track g.id) { <option [value]="g.id" [selected]="goalId() === g.id">{{ g.text }}</option> }
            </select>
          </div>
        </div>
        @if (!goals().length) { <p class="group-note">Add goals on the Month page to link tasks to them.</p> }
        </details>

        @if (!isNew()) {
          <div class="group danger-zone">
            <button type="button" class="row link danger" (click)="confirmDelete.set(true)"><app-icon name="trash" [size]="18" />Delete {{ kindWord() }}</button>
          </div>
        }
      }
    </div>

    @if (confirmDelete()) {
      <div class="sheet-backdrop" (click)="confirmDelete.set(false)">
        <div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="del-t" (click)="$event.stopPropagation()" (keydown.escape)="confirmDelete.set(false)">
          <div class="grab" aria-hidden="true"></div>
          <h2 id="del-t">Delete “{{ title() || 'this' }}”?</h2>
          @if (canStopFrom()) {
            <p>It repeats. You can stop it from {{ shortDate(fromDate()!) }} and keep the days before.</p>
          } @else {
            <p>This can't be undone.</p>
          }
          <div class="group">
            @if (canStopFrom()) {
              <button type="button" class="row link" (click)="stopFrom()">Stop repeating from {{ shortDate(fromDate()!) }}</button>
            }
            <button type="button" class="row link danger" (click)="remove()">Delete{{ canStopFrom() ? ' every day' : '' }}</button>
            <button type="button" class="row link" (click)="confirmDelete.set(false)" appFocusOnInit>Cancel</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .top { margin-top: 12px; }
    .desc { min-height: 120px; }
    .sec > summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; padding-right: 16px; }
    .sec > summary::-webkit-details-marker { display: none; }
    .sum { flex: 1; min-width: 0; text-align: right; text-transform: none; letter-spacing: 0; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chev { flex: none; transition: transform .15s; }
    .sec[open] > summary .chev { transform: rotate(90deg); }
    .sec[open] > summary .sum { visibility: hidden; }
    .row.col { flex-direction: column; align-items: stretch; gap: 8px; padding-top: 12px; padding-bottom: 12px; }
    .items { list-style: none; margin: 0; padding: 0; }
    .items li { display: flex; align-items: center; gap: 8px; min-height: 40px; border-bottom: 1px solid var(--line); }
    .items .check, .item-text { flex: 1; }
    .icon-btn { width: 36px; height: 36px; border: 0; background: none; color: var(--muted); border-radius: 50%; display: grid; place-items: center; }
    .add-item { display: flex; gap: 8px; align-items: center; }
    .add-item input { flex: 1; border: 0; background: var(--page); border-radius: 8px; padding: 10px; font-size: 15px; }
    .danger-zone { margin-top: 28px; }
    .row.danger { color: var(--danger); font-weight: 600; }
    .err { color: var(--danger); }
  `],
})
export class TaskFormComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly timer = inject(TimerService);

  readonly shortDate = shortDate;
  readonly today = todayStr();
  readonly repeats = Object.entries(REPEAT_LABELS) as [Repeat, string][];

  private task: PlanTask | null = null;
  private entry: Entry | null = null;
  readonly isNew = signal(true);
  readonly notFound = signal(false);
  readonly saving = signal(false);
  readonly confirmDelete = signal(false);
  /** The day the task was opened from, for "stop repeating from here". */
  readonly fromDate = signal<string | null>(null);

  readonly mode = signal<Mode>('plan');
  readonly title = signal('');
  readonly description = signal('');
  readonly hasDate = signal(true);
  readonly date = signal(this.today);
  readonly hasTime = signal(false);
  readonly time = signal('09:00');
  readonly repeat = signal<Repeat>('once');
  readonly hasUntil = signal(false);
  readonly until = signal('');
  readonly hasDeadline = signal(false);
  readonly dlDate = signal(addDays(this.today, 7));
  readonly dlTime = signal('');
  readonly remind = signal<Deadline['remind']>('none');

  readonly when = signal<'now' | 'past'>('past');
  readonly pomodoro = signal(true);
  readonly start = signal('09:00');
  readonly stop = signal('09:30');
  readonly noTimes = signal(false);
  /** Started but not stopped: save turns it into a running timer from the start time. */
  readonly ongoing = signal(false);
  readonly fmtTime = fmtTime;
  readonly feeling = signal<number | null>(null);
  readonly difficulty = signal<number | null>(null);
  readonly kind = signal<Kind | null>(null);
  readonly items = signal<FormItem[]>([]);
  readonly newItem = signal('');
  readonly goalId = signal<string | null>(null);
  readonly taskId = signal<string | null>(null);
  readonly finished = signal(true);

  readonly linked = computed(() => this.planner.task(this.taskId()));
  readonly kindWord = computed(() => (this.mode() === 'plan' ? 'task' : 'entry'));
  readonly heading = computed(() =>
    this.isNew() ? (this.mode() === 'plan' ? 'New task' : 'Log done') : this.mode() === 'plan' ? 'Edit task' : 'Edit entry',
  );
  readonly saveLabel = computed(() =>
    this.mode() === 'done' && ((this.isNew() && this.when() === 'now') || this.continuing()) ? 'Start timer' : 'Save',
  );
  readonly goalPeriod = computed(() => monthKeyOf(this.hasDate() || this.mode() === 'done' ? this.date() || this.today : this.today));
  readonly goalMonth = computed(() => monthTitle(this.goalPeriod()));
  readonly goals = computed(() => this.planner.goalsFor('month', this.goalPeriod()).filter((g) => !g.done || g.id === this.goalId()));
  readonly canStopFrom = computed(() => {
    const from = this.fromDate();
    return !!this.task && this.task.repeat !== 'once' && !!from && !!this.task.date && from > this.task.date;
  });

  /** "Still going" is offered for today's times; it becomes a running timer on save. */
  readonly canContinue = computed(() =>
    this.mode() === 'done' && !(this.isNew() && this.when() === 'now') && !this.noTimes() && this.date() === this.today,
  );
  readonly continuing = computed(() => this.canContinue() && this.ongoing());

  /** One-line summaries shown on collapsed sections. */
  readonly dtSummary = computed(() => {
    if (this.mode() === 'plan') {
      if (!this.hasDate()) return 'Someday';
      return [shortDate(this.date()), this.hasTime() ? fmtTime(this.time()) : '', this.repeat() !== 'once' ? REPEAT_LABELS[this.repeat()] : '']
        .filter(Boolean).join(' · ');
    }
    if (this.isNew() && this.when() === 'now') return `Start now · ${this.pomodoro() ? 'Pomodoro 25 min' : 'Stopwatch'}`;
    const day = this.date() ? shortDate(this.date()) : 'No date';
    if (this.continuing()) return `${day} · ${fmtTime(this.start())} – still going`;
    return this.noTimes() ? `${day} · No times` : `${day} · ${fmtTime(this.start())}–${fmtTime(this.stop())}`;
  });
  readonly howSummary = computed(() =>
    this.feeling() != null || this.difficulty() != null ? 'Rated' : 'Optional',
  );
  readonly orgSummary = computed(() => {
    const n = this.items().length;
    const goal = this.goals().find((g) => g.id === this.goalId());
    const parts = [n ? `${n} step${n === 1 ? '' : 's'}` : '', goal ? goal.text : ''].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'Optional';
  });

  readonly timesError = computed(() => {
    if (this.mode() !== 'done' || (this.isNew() && this.when() === 'now')) return '';
    if (!this.date()) return 'Pick the day it happened.';
    if (this.date() > this.today) return "Done can't be in the future. Plan it instead.";
    if (this.noTimes()) return '';
    if (this.continuing()) {
      if (!this.start()) return 'Add when you started.';
      return minutesOf(this.start()) > minutesOf(this.planner.nowHHMM()) ? "Started can't be later than now." : '';
    }
    if (!this.start() || !this.stop()) return 'Add both times, or switch on “Don’t remember the times”.';
    if (minutesOf(this.stop()) <= minutesOf(this.start())) return 'Stopped has to be after Started.';
    return '';
  });

  readonly valid = computed(() => {
    if (!this.title().trim() || this.notFound()) return false;
    if (this.mode() === 'plan') {
      if (this.hasDate() && !this.date()) return false;
      if (this.hasDeadline() && !this.dlDate()) return false;
      if (this.repeat() !== 'once' && this.hasUntil() && (!this.until() || this.until() < this.date())) return false;
      return true;
    }
    if ((this.isNew() && this.when() === 'now') || this.continuing()) return !this.timer.running() && !this.timesError();
    return !this.timesError();
  });

  constructor() {
    const params = this.route.snapshot.paramMap;
    const q = this.route.snapshot.queryParamMap;
    const path = this.route.snapshot.routeConfig?.path ?? '';
    const now = this.planner.nowHHMM();

    if (path === 'entry/:id') {
      this.isNew.set(false);
      this.mode.set('done');
      const e = this.planner.entry(params.get('id')!);
      if (!e) { this.notFound.set(true); return; }
      this.loadEntry(e);
    } else if (path === 'task/:id/edit') {
      this.isNew.set(false);
      this.mode.set('plan');
      this.fromDate.set(q.get('date'));
      const t = this.planner.task(params.get('id'));
      if (!t) { this.notFound.set(true); return; }
      this.loadTask(t);
    } else {
      const date = q.get('date') || this.today;
      this.date.set(date);
      if (q.get('time')) { this.hasTime.set(true); this.time.set(q.get('time')!); }
      if (q.get('mode') === 'done') {
        this.mode.set('done');
        const link = this.planner.task(q.get('task'));
        if (link) {
          this.taskId.set(link.id);
          this.title.set(link.title);
          const ticked = this.planner.day(date).items[link.id] ?? [];
          this.items.set(link.items.map((i) => ({ ...i, done: ticked.includes(i.id) })));
          this.goalId.set(link.goalId);
        }
        const start = q.get('start');
        if (start) {
          this.when.set('past');
          this.start.set(start);
          this.stop.set(hhmmOf(minutesOf(start) + 30));
        } else if (date === this.today) {
          this.when.set(link ? 'past' : 'now');
          this.start.set(hhmmOf(minutesOf(now) - 30));
          this.stop.set(now);
        }
      }
    }
  }

  private loadTask(t: PlanTask): void {
    this.task = t;
    this.title.set(t.title);
    this.description.set(t.description);
    this.hasDate.set(!!t.date);
    this.date.set(t.date ?? this.today);
    this.hasTime.set(!!t.time);
    this.time.set(t.time ?? '09:00');
    this.repeat.set(t.repeat);
    this.hasUntil.set(!!t.until);
    this.until.set(t.until ?? '');
    this.hasDeadline.set(!!t.deadline);
    if (t.deadline) {
      this.dlDate.set(t.deadline.date);
      this.dlTime.set(t.deadline.time ?? '');
      this.remind.set(t.deadline.remind);
    }
    this.items.set(t.items.map((i) => ({ ...i, done: false })));
    this.goalId.set(t.goalId);
  }

  private loadEntry(e: Entry): void {
    this.entry = e;
    this.title.set(e.title);
    this.description.set(e.description);
    this.date.set(e.date);
    this.noTimes.set(!e.start || !e.stop);
    if (e.start) this.start.set(e.start);
    if (e.stop) this.stop.set(e.stop);
    this.feeling.set(e.feeling);
    this.difficulty.set(e.difficulty);
    this.kind.set(e.kind);
    this.items.set(e.items.map((i) => ({ ...i })));
    this.taskId.set(e.taskId);
    this.goalId.set(this.planner.task(e.taskId)?.goalId ?? null);
    const status = e.taskId ? this.planner.statusOf(e.taskId, e.date) : null;
    this.finished.set(status !== 'part');
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  on(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  addItem(e?: Event): void {
    e?.preventDefault();
    const text = this.newItem().trim();
    if (!text) return;
    this.items.update((list) => [...list, { id: newId(), text, done: false }]);
    this.newItem.set('');
  }

  removeItem(id: string): void {
    this.items.update((list) => list.filter((i) => i.id !== id));
  }

  toggleItem(id: string): void {
    this.items.update((list) => list.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
  }

  private buildTask(base: PlanTask | null, date: string | null): PlanTask {
    const repeat = this.repeat();
    return {
      ...(base ?? this.planner.blankTask(date)),
      title: this.title().trim(),
      description: this.description().trim(),
      date,
      time: date && this.hasTime() && this.mode() === 'plan' ? this.time() : base?.time ?? null,
      repeat: date ? repeat : 'once',
      until: date && repeat !== 'once' && this.hasUntil() ? this.until() : null,
      deadline: this.mode() === 'plan' && this.hasDeadline()
        ? { date: this.dlDate(), time: this.dlTime() || null, remind: this.remind() }
        : base?.deadline ?? null,
      items: this.items().map(({ id, text }) => ({ id, text })),
      goalId: this.goalId(),
    };
  }

  async save(): Promise<void> {
    if (!this.valid() || this.saving()) return;
    this.saving.set(true);
    try {
      if (this.mode() === 'plan') {
        const t = this.buildTask(this.task, this.hasDate() ? this.date() : null);
        await this.planner.saveTask(t);
        if (this.task) this.leave(['/task', t.id], { date: this.fromDate() ?? t.date ?? undefined });
        else this.leave(['/day', t.date ?? this.today]);
        return;
      }

      let taskId = this.taskId();
      if (!taskId && this.repeat() !== 'once') {
        const t = this.buildTask(null, this.date());
        t.time = this.isNew() && this.when() === 'now' ? this.planner.nowHHMM() : this.noTimes() ? null : this.start();
        await this.planner.saveTask(t);
        taskId = t.id;
      } else if (taskId && this.linked() && this.goalId() !== this.linked()!.goalId) {
        await this.planner.saveTask({ ...this.linked()!, goalId: this.goalId() });
      }

      if (this.isNew() && this.when() === 'now') {
        await this.timer.start(this.title(), taskId, this.pomodoro() ? 'pomodoro' : 'stopwatch', 25, {
          description: this.description().trim(), kind: this.kind(), items: this.items(),
        });
        this.leave(['/focus'], {}, true);
        return;
      }

      if (this.continuing()) {
        const [h, m] = this.start().split(':').map(Number);
        const startedAt = new Date(this.date() + 'T00:00:00');
        startedAt.setHours(h, m, 0, 0);
        if (this.entry) await this.planner.deleteEntry(this.entry.id); // The timer saves a fresh entry when stopped.
        await this.timer.start(this.title(), taskId, 'stopwatch', 25, {
          description: this.description().trim(), kind: this.kind(), items: this.items(),
        }, startedAt.getTime());
        this.leave(['/focus'], {}, true);
        return;
      }

      const date = this.date();
      const entry: Entry = {
        ...(this.entry ?? this.planner.blankEntry(date)),
        date,
        title: this.title().trim(),
        description: this.description().trim(),
        taskId,
        start: this.noTimes() ? null : this.start(),
        stop: this.noTimes() ? null : this.stop(),
        kind: this.kind(),
        feeling: this.feeling(),
        difficulty: this.difficulty(),
        items: this.items(),
      };
      if (!this.entry) entry.loggedLate = date < this.today;
      if (this.entry && this.entry.date !== date) await this.planner.deleteEntry(this.entry.id);
      await this.planner.saveEntry(entry);
      if (taskId) {
        await this.planner.setStatus(taskId, date, this.finished() ? 'did' : 'part');
        const ticked = this.items().filter((i) => i.done).map((i) => i.id);
        const day = this.planner.day(date);
        for (const id of new Set([...(day.items[taskId] ?? []), ...ticked])) {
          if ((day.items[taskId] ?? []).includes(id) !== ticked.includes(id)) await this.planner.toggleItem(taskId, date, id);
        }
      }
      this.leave(['/day', date]);
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    this.confirmDelete.set(false);
    if (this.entry) {
      await this.planner.deleteEntry(this.entry.id);
      this.leave(['/day', this.entry.date], {}, true);
    } else if (this.task) {
      await this.planner.deleteTask(this.task.id);
      this.leave(['/day', this.fromDate() ?? this.task.date ?? this.today], {}, true);
    }
  }

  async stopFrom(): Promise<void> {
    const from = this.fromDate();
    if (!this.task || !from) return;
    this.confirmDelete.set(false);
    await this.planner.saveTask({ ...this.task, until: addDays(from, -1) });
    this.leave(['/day', from], {}, true);
  }

  cancel(): void {
    if (this.entry) this.leave(['/day', this.entry.date]);
    else if (this.task) this.leave(['/task', this.task.id], { date: this.fromDate() ?? undefined });
    else this.leave(['/day', this.date() || this.today]);
  }

  /** Replace this form in history so Back doesn't reopen it. */
  private leave(commands: unknown[], queryParams: Record<string, string | undefined> = {}, replaceUrl = true): void {
    this.router.navigate(commands, { queryParams, replaceUrl });
  }
}
