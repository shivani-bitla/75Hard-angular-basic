import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonthCalendarComponent, DayMark } from '../components/month-calendar';
import { PAGE_STYLES } from '../components/page-styles';
import { JournalService, newId } from '../services/journal.service';
import { addDays, longDate, monthKeyOf, todayStr } from '../services/date-utils';

@Component({
  selector: 'app-plan-page',
  standalone: true,
  imports: [FormsModule, MonthCalendarComponent],
  template: `
    <section class="page" aria-labelledby="plan-heading">
      <header class="page-head">
        <h2 id="plan-heading">Plan</h2>
        <div class="quick">
          <button type="button" (click)="goTo(today)" [attr.aria-pressed]="date() === today">Today</button>
          <button type="button" (click)="goTo(tomorrow)" [attr.aria-pressed]="date() === tomorrow">Tomorrow</button>
        </div>
      </header>

      <app-month-calendar
        idPrefix="plan-cal"
        label="Plan calendar"
        [month]="month()"
        [selected]="date()"
        [marks]="marks"
        (select)="goTo($event)"
        (monthChange)="month.set($event)"
      />

      <h3 class="day-heading" id="plan-day">{{ heading() }}</h3>

      @if (!ready()) {
        <p class="muted">Loading…</p>
      } @else {
        <div class="group">
          <span class="group-title" id="plan-list-title">To do</span>
          <ul class="list" aria-labelledby="plan-list-title">
            @for (item of entry().plan; track item.id) {
              <li class="row" [class.done]="item.done">
                <span class="bullet" aria-hidden="true">{{ item.done ? '✓' : '○' }}</span>
                <span class="text">{{ item.text }}@if (item.done) {<span class="visually-hidden"> (done)</span>}</span>
                <button type="button" class="remove" (click)="remove(item.id)" [attr.aria-label]="'Remove “' + item.text + '” from plan'">✕</button>
              </li>
            } @empty {
              <li class="empty">Nothing planned yet.</li>
            }
          </ul>
          <form class="add-row" (ngSubmit)="add()">
            <label class="visually-hidden" for="plan-new">Add to plan for {{ heading() }}</label>
            <input id="plan-new" name="planNew" [(ngModel)]="newText" placeholder="Add to plan…" autocomplete="off" />
            <button type="submit" [disabled]="!newText.trim()">Add</button>
          </form>
        </div>

        <label class="field-label" for="plan-notes">Notes</label>
        <textarea
          id="plan-notes"
          rows="5"
          placeholder="Intentions, priorities, schedule…"
          [value]="entry().planNotes"
          (input)="onNotes($event)"
          (blur)="flushNotes()"
        ></textarea>
      }
    </section>
  `,
  styles: [PAGE_STYLES],
})
export class PlanPageComponent {
  private journal = inject(JournalService);

  uid = input.required<string>();

  readonly today = todayStr();
  readonly tomorrow = addDays(this.today, 1);

  date = signal(this.today);
  month = signal(monthKeyOf(this.today));
  newText = '';

  entry = computed(() => this.journal.entry(this.date()));
  ready = computed(() => this.journal.isMonthReady(monthKeyOf(this.date())));
  heading = computed(() => longDate(this.date()));

  // Read inside the calendar's computed, so dots update as entries change.
  marks = (dateStr: string): DayMark | null => {
    const count = this.journal.entry(dateStr).plan.length;
    return count ? { dot: true, label: `${count} planned` } : null;
  };

  constructor() {
    effect(() => void this.journal.loadMonth(this.uid(), this.month()));
    effect(() => void this.journal.loadMonth(this.uid(), monthKeyOf(this.date())));
  }

  goTo(dateStr: string) {
    this.date.set(dateStr);
    this.month.set(monthKeyOf(dateStr));
  }

  add() {
    const text = this.newText.trim();
    if (!text) return;
    const plan = [...this.entry().plan, { id: newId(), text, done: false }];
    void this.journal.update(this.uid(), this.date(), { plan });
    this.newText = '';
  }

  remove(id: string) {
    const plan = this.entry().plan.filter(i => i.id !== id);
    void this.journal.update(this.uid(), this.date(), { plan });
  }

  onNotes(event: Event) {
    this.journal.updateText(this.uid(), this.date(), 'planNotes', (event.target as HTMLTextAreaElement).value);
  }

  flushNotes() {
    this.journal.flushText(this.uid(), this.date(), 'planNotes');
  }
}
