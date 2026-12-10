import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonthCalendarComponent, DayMark } from '../components/month-calendar';
import { PAGE_STYLES } from '../components/page-styles';
import { JournalService, newId } from '../services/journal.service';
import { TaskConfig, TaskLogs } from '../services/task.service';
import { longDate, monthKeyOf, todayStr } from '../services/date-utils';

export interface HabitToggle {
  dateStr: string;
  taskId: string;
  checked: boolean;
}

@Component({
  selector: 'app-done-page',
  standalone: true,
  imports: [FormsModule, MonthCalendarComponent],
  template: `
    <section class="page" aria-labelledby="done-heading">
      <header class="page-head">
        <h2 id="done-heading">Done</h2>
        <div class="quick">
          <button type="button" (click)="goTo(today)" [attr.aria-pressed]="date() === today">Today</button>
        </div>
      </header>

      <app-month-calendar
        idPrefix="done-cal"
        label="Done calendar"
        [month]="month()"
        [selected]="date()"
        [marks]="marks"
        (select)="goTo($event)"
        (monthChange)="month.set($event)"
      />

      <h3 class="day-heading">{{ heading() }}</h3>

      @if (!ready()) {
        <p class="muted">Loading…</p>
      } @else {
        @if (isFuture()) {
          <p class="muted">This day hasn't happened yet. Come back to log it.</p>
        }

        <fieldset class="group">
          <legend>From your plan</legend>
          <ul class="list">
            @for (item of entry().plan; track item.id) {
              <li class="row" [class.done]="item.done">
                <label>
                  <input type="checkbox" [checked]="item.done" [disabled]="isFuture()" (change)="togglePlanned(item.id, $event)" />
                  <span class="text">{{ item.text }}</span>
                </label>
              </li>
            } @empty {
              <li class="empty">Nothing was planned for this day.</li>
            }
          </ul>
        </fieldset>

        @if (habits().length) {
          <fieldset class="group">
            <legend>Daily habits · {{ habitsDone() }}/{{ habits().length }}</legend>
            <ul class="list">
              @for (habit of habits(); track habit.id) {
                <li class="row">
                  <label>
                    <input type="checkbox" [checked]="isHabitDone(habit.id)" [disabled]="isFuture()" (change)="toggleHabit(habit.id, $event)" />
                    <span class="text">{{ habit.name }}</span>
                  </label>
                </li>
              }
            </ul>
          </fieldset>
        }

        <div class="group">
          <span class="group-title" id="extras-title">Also got done</span>
          <ul class="list" aria-labelledby="extras-title">
            @for (item of entry().extras; track item.id) {
              <li class="row">
                <span class="bullet" aria-hidden="true">✓</span>
                <span class="text">{{ item.text }}</span>
                <button type="button" class="remove" (click)="removeExtra(item.id)" [attr.aria-label]="'Remove “' + item.text + '”'">✕</button>
              </li>
            }
          </ul>
          <form class="add-row" (ngSubmit)="addExtra()">
            <label class="visually-hidden" for="done-new">Add something you got done on {{ heading() }}</label>
            <input id="done-new" name="doneNew" [(ngModel)]="newText" [disabled]="isFuture()" placeholder="Something you didn't plan…" autocomplete="off" />
            <button type="submit" [disabled]="isFuture() || !newText.trim()">Add</button>
          </form>
        </div>

        <label class="field-label" for="done-reflection">Reflection</label>
        <textarea
          id="done-reflection"
          rows="5"
          placeholder="How did the day go? What would you change?"
          [value]="entry().reflection"
          [disabled]="isFuture()"
          (input)="onReflection($event)"
          (blur)="flushReflection()"
        ></textarea>
      }
    </section>
  `,
  styles: [PAGE_STYLES],
})
export class DonePageComponent {
  private journal = inject(JournalService);

  uid = input.required<string>();
  habits = input<TaskConfig[]>([]);
  logs = input<TaskLogs>({});
  /** Days before this aren't marked as missed. */
  startDate = input<string>('');

  habitToggle = output<HabitToggle>();

  readonly today = todayStr();

  date = signal(this.today);
  month = signal(monthKeyOf(this.today));
  newText = '';

  entry = computed(() => this.journal.entry(this.date()));
  ready = computed(() => this.journal.isMonthReady(monthKeyOf(this.date())));
  heading = computed(() => longDate(this.date()));
  isFuture = computed(() => this.date() > this.today);
  habitsDone = computed(() => this.habitCount(this.date()));

  // Habits color the day (same rule as the old 75-day grid); a dot means something was logged.
  marks = (dateStr: string): DayMark | null => {
    const entry = this.journal.entry(dateStr);
    const logged = entry.plan.filter(i => i.done).length + entry.extras.length;
    const wrote = entry.reflection.trim().length > 0;

    const total = this.habits().length;
    const done = this.habitCount(dateStr);
    let tone: DayMark['tone'];
    let habitLabel = '';
    const tracked = total > 0 && dateStr <= this.today && (!this.startDate() || dateStr >= this.startDate());
    if (tracked) {
      if (done === total) { tone = 'green'; habitLabel = `all ${total} habits done`; }
      else if (dateStr === this.today) { habitLabel = `${done} of ${total} habits done so far`; }
      else if (done > 2) { tone = 'yellow'; habitLabel = `${done} of ${total} habits done, partial`; }
      else { tone = 'red'; habitLabel = `${done} of ${total} habits done, missed`; }
    }

    const label = [
      habitLabel,
      logged ? `${logged} ${logged === 1 ? 'thing' : 'things'} done` : '',
      wrote ? 'has a reflection' : '',
    ].filter(Boolean).join(', ');
    return tone || logged || wrote ? { tone, dot: logged > 0 || wrote, label } : null;
  };

  constructor() {
    effect(() => void this.journal.loadMonth(this.uid(), this.month()));
    effect(() => void this.journal.loadMonth(this.uid(), monthKeyOf(this.date())));
  }

  goTo(dateStr: string) {
    this.date.set(dateStr);
    this.month.set(monthKeyOf(dateStr));
  }

  isHabitDone(taskId: string): boolean {
    return !!this.logs()[this.date()]?.[taskId];
  }

  private habitCount(dateStr: string): number {
    const day = this.logs()[dateStr] ?? {};
    return this.habits().filter(h => day[h.id]).length;
  }

  togglePlanned(id: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const plan = this.entry().plan.map(i => (i.id === id ? { ...i, done: checked } : i));
    void this.journal.update(this.uid(), this.date(), { plan });
  }

  toggleHabit(taskId: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    this.habitToggle.emit({ dateStr: this.date(), taskId, checked });
  }

  addExtra() {
    const text = this.newText.trim();
    if (!text) return;
    const extras = [...this.entry().extras, { id: newId(), text }];
    void this.journal.update(this.uid(), this.date(), { extras });
    this.newText = '';
  }

  removeExtra(id: string) {
    const extras = this.entry().extras.filter(i => i.id !== id);
    void this.journal.update(this.uid(), this.date(), { extras });
  }

  onReflection(event: Event) {
    this.journal.updateText(this.uid(), this.date(), 'reflection', (event.target as HTMLTextAreaElement).value);
  }

  flushReflection() {
    this.journal.flushText(this.uid(), this.date(), 'reflection');
  }
}
