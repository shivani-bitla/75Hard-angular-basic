import { Component, ElementRef, computed, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { addDays, addMonths, monthKeyOf, parseLocalDate, toDateStr, todayStr } from '../services/date-utils';

/** How a day looks on a calendar: optional color class, a dot, and words for screen readers. */
export interface DayMark {
  tone?: 'green' | 'yellow' | 'red';
  dot?: boolean;
  label?: string;
}

interface Cell {
  dateStr: string;
  dayOfMonth: number;
  isToday: boolean;
  mark: DayMark | null;
  ariaLabel: string;
}

const WEEKDAYS = [
  { short: 'Su', long: 'Sunday' },
  { short: 'Mo', long: 'Monday' },
  { short: 'Tu', long: 'Tuesday' },
  { short: 'We', long: 'Wednesday' },
  { short: 'Th', long: 'Thursday' },
  { short: 'Fr', long: 'Friday' },
  { short: 'Sa', long: 'Saturday' },
];

@Component({
  selector: 'app-month-calendar',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (hideHead()) {
      <span class="visually-hidden" [id]="idPrefix() + '-title'">{{ monthLabel() }}</span>
    } @else {
      <div class="cal-head">
        <button type="button" class="nav-btn" (click)="shiftMonth(-1)" [attr.aria-label]="'Previous month, ' + label()">‹</button>
        <span class="cal-title" [id]="idPrefix() + '-title'" aria-live="polite">{{ monthLabel() }}</span>
        <button type="button" class="nav-btn" (click)="shiftMonth(1)" [attr.aria-label]="'Next month, ' + label()">›</button>
      </div>
    }

    <table class="cal" [attr.aria-labelledby]="idPrefix() + '-title'" (keydown)="onKeydown($event)">
      <thead>
        <tr>
          @for (wd of weekdays; track wd.long) {
            <th scope="col"><span aria-hidden="true">{{ wd.short }}</span><span class="visually-hidden">{{ wd.long }}</span></th>
          }
        </tr>
      </thead>
      <tbody>
        @for (week of weeks(); track $index) {
          <tr>
            @for (cell of week; track $index) {
              @if (cell) {
                <td>
                  <button
                    type="button"
                    class="day"
                    [ngClass]="cell.mark?.tone ?? ''"
                    [class.selected]="cell.dateStr === selected()"
                    [class.today]="cell.isToday"
                    [attr.data-date]="cell.dateStr"
                    [attr.tabindex]="cell.dateStr === focusDate() ? 0 : -1"
                    [attr.aria-pressed]="cell.dateStr === selected()"
                    [attr.aria-current]="cell.isToday ? 'date' : null"
                    [attr.aria-label]="cell.ariaLabel"
                    (click)="pick(cell.dateStr)"
                  >
                    {{ cell.dayOfMonth }}
                    @if (cell.mark?.dot) { <span class="dot" aria-hidden="true"></span> }
                  </button>
                </td>
              } @else {
                <td aria-hidden="true"></td>
              }
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: [`
    :host { display: block; }
    .visually-hidden {
      position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
    }
    .cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
    .cal-title { font-weight: 600; color: #334155; }
    .nav-btn {
      width: 32px; height: 32px; border-radius: 8px; border: 1px solid #e2e8f0; background: white;
      font-size: 1.1rem; line-height: 1; color: #475569; cursor: pointer;
    }
    .nav-btn:hover { background: #f1f5f9; }

    .cal { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 3px; }
    th { font-size: 0.7rem; font-weight: 600; color: #94a3b8; padding-bottom: 2px; }
    td { padding: 0; }

    .day {
      position: relative; width: 100%; height: 36px; border-radius: 8px; border: 1px solid transparent;
      background: transparent; color: #334155; font: inherit; font-size: 0.85rem; cursor: pointer;
    }
    .day:hover { background: #f1f5f9; }
    .day.green { background: #dcfce7; color: #166534; }
    .day.yellow { background: #fef9c3; color: #854d0e; }
    .day.red { background: #fee2e2; color: #991b1b; }
    .day.today { border-color: var(--accent, #0284c7); font-weight: 700; }
    .day.selected { background: var(--accent, #0284c7); color: white; font-weight: 700; }
    .day:focus-visible { outline: 3px solid var(--accent, #0284c7); outline-offset: 1px; }

    .dot {
      position: absolute; left: 50%; bottom: 4px; width: 5px; height: 5px; margin-left: -2.5px;
      border-radius: 50%; background: var(--accent, #0284c7);
    }
    .day.selected .dot { background: white; }
  `],
})
export class MonthCalendarComponent {
  private host = inject(ElementRef<HTMLElement>);

  /** Month shown, 'YYYY-MM'. */
  month = input.required<string>();
  /** Selected day, 'YYYY-MM-DD'. */
  selected = input.required<string>();
  /** Which calendar this is, for screen readers (e.g. "Plan calendar"). */
  label = input.required<string>();
  /** Unique prefix for element ids. */
  idPrefix = input.required<string>();
  marks = input<(dateStr: string) => DayMark | null>(() => null);
  /** Hide the month name and arrows when the page already has them. */
  hideHead = input(false);

  select = output<string>();
  /** A day was clicked or pressed with Enter/Space (arrow keys only select). */
  activate = output<string>();
  monthChange = output<string>();

  readonly weekdays = WEEKDAYS;

  monthLabel = computed(() =>
    parseLocalDate(`${this.month()}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  );

  // The one day reachable with Tab: the selected day if it's in view, otherwise the 1st.
  focusDate = computed(() =>
    monthKeyOf(this.selected()) === this.month() ? this.selected() : `${this.month()}-01`,
  );

  weeks = computed<(Cell | null)[][]>(() => {
    const first = parseLocalDate(`${this.month()}-01`);
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const today = todayStr();
    const marks = this.marks();

    const cells: (Cell | null)[] = Array(first.getDay()).fill(null);
    for (let dom = 1; dom <= daysInMonth; dom++) {
      const date = new Date(first.getFullYear(), first.getMonth(), dom);
      const dateStr = toDateStr(date);
      const mark = marks(dateStr);
      const spoken = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      const note = mark?.label ? mark.label[0].toUpperCase() + mark.label.slice(1) : '';
      const parts = [dateStr === today ? `Today, ${spoken}` : spoken, note].filter(Boolean);
      cells.push({ dateStr, dayOfMonth: dom, isToday: dateStr === today, mark, ariaLabel: parts.join('. ') });
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks: (Cell | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  });

  shiftMonth(delta: number) {
    this.monthChange.emit(addMonths(this.month(), delta));
  }

  pick(dateStr: string) {
    this.select.emit(dateStr);
    this.activate.emit(dateStr);
  }

  // Arrow keys move a day/week, Home/End jump to the week's start/end, PageUp/PageDown a month.
  onKeydown(event: KeyboardEvent) {
    const from = (event.target as HTMLElement).closest<HTMLElement>('button.day')?.dataset['date'];
    if (!from) return;

    const date = parseLocalDate(from);
    const steps: Record<string, () => string> = {
      ArrowLeft: () => addDays(from, -1),
      ArrowRight: () => addDays(from, 1),
      ArrowUp: () => addDays(from, -7),
      ArrowDown: () => addDays(from, 7),
      Home: () => addDays(from, -date.getDay()),
      End: () => addDays(from, 6 - date.getDay()),
      PageUp: () => toDateStr(new Date(date.getFullYear(), date.getMonth() - 1, Math.min(date.getDate(), 28))),
      PageDown: () => toDateStr(new Date(date.getFullYear(), date.getMonth() + 1, Math.min(date.getDate(), 28))),
    };
    const step = steps[event.key];
    if (!step) return;

    event.preventDefault();
    const target = step();
    if (monthKeyOf(target) !== this.month()) this.monthChange.emit(monthKeyOf(target));
    this.select.emit(target);
    // Same month: the button is already there, so focus now (keeps fast key repeats in step).
    // New month: wait for the re-render.
    const find = () => this.host.nativeElement.querySelector(`button[data-date="${target}"]`) as HTMLElement | null;
    const button = find();
    if (button) button.focus();
    else setTimeout(() => find()?.focus());
  }
}
