import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Auth, User } from '@angular/fire/auth';
import { TaskService, UserData, TaskConfig } from '../services/task.service';
import { TaskEditComponent } from './task-edit';
import { OnboardingComponent } from './onboarding';

interface ChallengeDay {
  dayNum: number;
  dateStr: string;
  completedCount: number;
  totalTasks: number;
  statusClass: 'future' | 'today' | 'success-green' | 'warning-yellow' | 'missed-red';
}

interface CalendarCell {
  dateStr: string;
  dayOfMonth: number;
  day?: ChallengeDay;
  ariaLabel: string;
}

interface CalendarMonth {
  key: string;
  label: string;
  weeks: (CalendarCell | null)[][];
}

@Component({
  selector: 'app-challenge-dashboard',
  standalone: true,
  imports: [CommonModule, TaskEditComponent, OnboardingComponent],
  template: `
    <!-- Onboarding Modal if not yet onboarded -->
    @if (userData() && userData()?.onboarded === false) {
      <app-onboarding 
        [initialStartDate]="userData()?.startDate || todayStr"
        [initialTasks]="userData()?.tasksConfig || []"
        (onboardingCompleted)="handleOnboardingComplete($event)"
      />
    }

    <div class="dashboard-container">
      @if (userData()) {
        <!-- Controls: Start Date & Progress Summary -->
        <section class="card controls-section">
          <div class="control-group">
            <label for="startDateInput">Challenge Start Date: </label>
            <input 
              id="startDateInput"
              type="date" 
              [value]="userData()?.startDate" 
              (change)="onStartDateChange($event)"
            />
          </div>
          <div class="stats">
            <span class="badge">Completed Days: <strong>{{ completedDaysCount() }}/75</strong></span>
          </div>
        </section>

        <!-- Daily Task Logger & Customization Editor -->
        <div class="grid-layout-2col">
          <section class="card daily-section">
            <h2>Today's Tasks <small class="date-badge">{{ todayStr }}</small></h2>
            <div class="task-list">
              @for (task of userData()?.tasksConfig || []; track task.id) {
                <label class="task-item">
                  <input 
                    type="checkbox" 
                    [checked]="isTaskCompletedToday(task.id)"
                    (change)="toggleTaskToday(task.id, $event)"
                  />
                  <span>{{ task.name }}</span>
                </label>
              }
            </div>
            <button class="toggle-edit-btn" (click)="toggleEditor()">
              {{ showTaskEditor() ? 'Close Task Editor' : '⚙️ Customize Tasks' }}
            </button>
          </section>

          @if (showTaskEditor()) {
            <section class="card editor-wrapper">
              <app-task-edit 
                [tasks]="userData()?.tasksConfig || []" 
                (tasksUpdated)="handleTasksUpdated($event)"
              />
            </section>
          }
        </div>

        <!-- 75-Day Progress Calendar View -->
        <section class="card grid-section" aria-labelledby="journeyHeading">
          <h2 id="journeyHeading">75-Day Journey Calendar</h2>
          <ul class="legend" aria-label="Calendar color key">
            <li class="legend-item"><span class="dot green" aria-hidden="true"></span> All tasks done</li>
            <li class="legend-item"><span class="dot yellow" aria-hidden="true"></span> Partial (3 or more done)</li>
            <li class="legend-item"><span class="dot red" aria-hidden="true"></span> Missed (2 or fewer done)</li>
            <li class="legend-item"><span class="dot today" aria-hidden="true"></span> Today</li>
          </ul>

          <div class="calendar">
            @for (month of calendarMonths(); track month.key) {
              <table class="month">
                <caption>{{ month.label }}</caption>
                <thead>
                  <tr>
                    @for (wd of weekdays; track wd.long) {
                      <th scope="col">
                        <span aria-hidden="true">{{ wd.short }}</span>
                        <span class="visually-hidden">{{ wd.long }}</span>
                      </th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (week of month.weeks; track $index) {
                    <tr>
                      @for (cell of week; track $index) {
                        @if (cell) {
                          <td
                            class="day-cell"
                            [ngClass]="cell.day?.statusClass ?? 'outside'"
                            [attr.aria-current]="cell.day?.statusClass === 'today' ? 'date' : null"
                          >
                            <span class="cal-date" aria-hidden="true">{{ cell.dayOfMonth }}</span>
                            @if (cell.day) {
                              <span class="day-num" aria-hidden="true">Day {{ cell.day.dayNum }}</span>
                              @if (cell.day.statusClass !== 'future') {
                                <span class="day-count" aria-hidden="true">{{ cell.day.completedCount }}/{{ cell.day.totalTasks }}</span>
                              }
                            }
                            <span class="visually-hidden">{{ cell.ariaLabel }}</span>
                          </td>
                        } @else {
                          <td class="pad" aria-hidden="true"></td>
                        }
                      }
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </section>
      } @else {
        <div class="loading-state">Loading your challenge data...</div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      background: #f8fafc;
      min-height: 100vh;
      font-family: 'Inter', system-ui, sans-serif;
      color: #1e293b;
    }
    .dashboard-container { max-width: 1000px; margin: 0 auto; }
    .card { background: white; padding: 20px; border-radius: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); margin-bottom: 20px; }
    .controls-section { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px; }
    .controls-section input[type="date"] { padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; }
    .badge { background: #e0f2fe; color: #0369a1; padding: 6px 12px; border-radius: 20px; font-weight: 500; }
    .date-badge { font-size: 0.85rem; color: #64748b; font-weight: normal; margin-left: 10px; }
    .grid-layout-2col { display: flex; flex-direction: column; gap: 20px; }
    .task-list { display: flex; flex-direction: column; gap: 12px; margin: 15px 0; }
    .task-item { display: flex; gap: 12px; align-items: center; font-size: 1rem; cursor: pointer; }
    .task-item input[type="checkbox"] { width: 18px; height: 18px; accent-color: #0284c7; cursor: pointer; }
    .toggle-edit-btn { background: #f1f5f9; border: 1px solid #cbd5e1; color: #334155; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 500; }
    .toggle-edit-btn:hover { background: #e2e8f0; }
    .loading-state { text-align: center; padding: 50px; color: #64748b; font-weight: 500; }
    
    .visually-hidden {
      position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
    }

    /* Legend & Calendar Styles */
    .legend { display: flex; gap: 15px; font-size: 0.85rem; margin: 0 0 15px; padding: 0; list-style: none; flex-wrap: wrap; align-items: center; color: #64748b; }
    .legend-item { display: flex; align-items: center; gap: 5px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
    .dot.green { background: #22c55e; }
    .dot.yellow { background: #eab308; }
    .dot.red { background: #ef4444; }
    .dot.today { background: #0ea5e9; }

    .calendar { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); gap: 24px; }
    .month { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 4px; }
    .month caption { text-align: left; font-weight: 600; font-size: 1rem; color: #334155; padding: 0 4px 6px; }
    .month th { font-size: 0.75rem; font-weight: 600; color: #64748b; padding-bottom: 2px; }

    .day-cell {
      position: relative; height: 62px; padding: 4px; vertical-align: top; text-align: center;
      border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; font-size: 0.75rem; color: #334155;
    }
    .cal-date { display: block; font-weight: 600; font-size: 0.85rem; }
    .day-num { display: block; font-size: 0.65rem; color: #64748b; white-space: nowrap; overflow: hidden; }
    .day-count { display: block; margin-top: 2px; font-weight: 600; }
    .day-cell.outside { background: transparent; border-color: transparent; color: #94a3b8; }
    .day-cell.outside .cal-date { font-weight: 400; }
    .pad { border: 0; }

    .day-cell.success-green { background: #dcfce7; border-color: #86efac; }
    .day-cell.success-green, .day-cell.success-green .day-num { color: #166534; }

    .day-cell.warning-yellow { background: #fef9c3; border-color: #fde047; }
    .day-cell.warning-yellow, .day-cell.warning-yellow .day-num { color: #854d0e; }

    .day-cell.missed-red { background: #fee2e2; border-color: #fca5a5; }
    .day-cell.missed-red, .day-cell.missed-red .day-num { color: #991b1b; }

    .day-cell.today { border: 2px solid #0284c7; background: #f0f9ff; color: #075985; }

    @media (max-width: 480px) {
      .card.grid-section { padding: 12px; }
      .month { border-spacing: 2px; }
      .day-cell { height: 52px; padding: 3px 1px; }
      .day-num { display: none; }
    }
  `]
})
export class ChallengeDashboardComponent implements OnInit {
  private auth = inject(Auth);
  private taskService = inject(TaskService);

  userData = signal<UserData | null>(null);
  showTaskEditor = signal<boolean>(false);
  todayStr = new Date().toLocaleDateString('en-CA');

  async ngOnInit() {
    // Fallback if auth is already initialized or takes a moment
    const user = this.auth.currentUser;
    if (user) {
      const data = await this.taskService.getUserData(user.uid);
      this.userData.set(data);
    } else {
      this.taskService.user$.subscribe(async (firebaseUser) => {
        if (firebaseUser) {
          const data = await this.taskService.getUserData(firebaseUser.uid);
          this.userData.set(data);
        }
      });
    }
  }

  async handleOnboardingComplete(event: { startDate: string; tasksConfig: TaskConfig[] }) {
    const currentUser = this.auth.currentUser;
    if (!currentUser) return;

    await this.taskService.completeOnboarding(currentUser.uid, event.startDate, event.tasksConfig);
    
    this.userData.update(current => current ? {
      ...current,
      startDate: event.startDate,
      tasksConfig: event.tasksConfig,
      onboarded: true
    } : null);
  }

  isTaskCompletedToday(taskId: string): boolean {
    const data = this.userData();
    if (!data || !data.logs || !data.logs[this.todayStr]) return false;
    return !!data.logs[this.todayStr][taskId];
  }

  async toggleTaskToday(taskId: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const currentUser = this.auth.currentUser;
    const data = this.userData();
    if (!currentUser || !data) return;

    const updatedLogs = await this.taskService.updateTaskLog(
      currentUser.uid, 
      this.todayStr, 
      taskId, 
      checked, 
      data.logs || {}
    );

    this.userData.update(current => current ? { ...current, logs: updatedLogs } : null);
  }

  toggleEditor() {
    this.showTaskEditor.update(v => !v);
  }

  async handleTasksUpdated(newTasks: TaskConfig[]) {
    const currentUser = this.auth.currentUser;
    const data = this.userData();
    if (!currentUser || !data) return;

    await this.taskService.updateTaskConfig(currentUser.uid, newTasks);
    this.userData.update(current => current ? { ...current, tasksConfig: newTasks } : null);
    this.showTaskEditor.set(false);
  }

  async onStartDateChange(event: Event) {
    const newDate = (event.target as HTMLInputElement).value;
    const currentUser = this.auth.currentUser;
    if (!currentUser) return;

    await this.taskService.updateStartDate(currentUser.uid, newDate);
    this.userData.update(current => current ? { ...current, startDate: newDate } : null);
  }

  readonly weekdays = [
    { short: 'Sun', long: 'Sunday' },
    { short: 'Mon', long: 'Monday' },
    { short: 'Tue', long: 'Tuesday' },
    { short: 'Wed', long: 'Wednesday' },
    { short: 'Thu', long: 'Thursday' },
    { short: 'Fri', long: 'Friday' },
    { short: 'Sat', long: 'Saturday' },
  ];

  // 'YYYY-MM-DD' -> local midnight. new Date('YYYY-MM-DD') parses as UTC,
  // which lands on the previous day for anyone west of UTC.
  private parseLocalDate(dateStr: string): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  private describeDay(day: ChallengeDay): string {
    const progress = `${day.completedCount} of ${day.totalTasks} tasks done`;
    switch (day.statusClass) {
      case 'today': return `Today, day ${day.dayNum} of 75: ${progress} so far`;
      case 'success-green': return `Day ${day.dayNum} of 75: all ${day.totalTasks} tasks done`;
      case 'warning-yellow': return `Day ${day.dayNum} of 75: partial, ${progress}`;
      case 'missed-red': return `Day ${day.dayNum} of 75: missed, ${progress}`;
      default: return `Day ${day.dayNum} of 75: upcoming`;
    }
  }

  calendarMonths = computed<CalendarMonth[]>(() => {
    const days = this.seventyFiveDays();
    if (days.length === 0) return [];

    const byDate = new Map(days.map(d => [d.dateStr, d]));
    const first = this.parseLocalDate(days[0].dateStr);
    const last = this.parseLocalDate(days[days.length - 1].dateStr);
    const months: CalendarMonth[] = [];

    for (
      let cursor = new Date(first.getFullYear(), first.getMonth(), 1);
      cursor <= last;
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    ) {
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();

      const cells: (CalendarCell | null)[] = Array(cursor.getDay()).fill(null);
      for (let dom = 1; dom <= daysInMonth; dom++) {
        const date = new Date(year, month, dom);
        const dateStr = date.toLocaleDateString('en-CA');
        const day = byDate.get(dateStr);
        const spoken = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        cells.push({
          dateStr,
          dayOfMonth: dom,
          day,
          ariaLabel: day ? `${spoken}. ${this.describeDay(day)}` : `${spoken}, outside the challenge`,
        });
      }
      while (cells.length % 7 !== 0) cells.push(null);

      const weeks: (CalendarCell | null)[][] = [];
      for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

      months.push({
        key: `${year}-${month}`,
        label: cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        weeks,
      });
    }
    return months;
  });

  seventyFiveDays = computed<ChallengeDay[]>(() => {
    const data = this.userData();
    if (!data || !data.startDate) return [];

    const days: ChallengeDay[] = [];
    const startDateObj = this.parseLocalDate(data.startDate);
    const totalTasks = data.tasksConfig?.length || 6;
    const logs = data.logs || {};

    for (let i = 0; i < 75; i++) {
      const current = new Date(startDateObj);
      current.setDate(startDateObj.getDate() + i);
      const dateStr = current.toLocaleDateString('en-CA');

      const dayLogs = logs[dateStr] || {};
      const completedCount = Object.values(dayLogs).filter(Boolean).length;
      
      let statusClass: ChallengeDay['statusClass'] = 'future';
      if (dateStr === this.todayStr) {
        statusClass = 'today';
      } else if (dateStr < this.todayStr) {
        if (completedCount === totalTasks) {
          statusClass = 'success-green';
        } else if (completedCount > 2) {
          statusClass = 'warning-yellow';
        } else {
          statusClass = 'missed-red';
        }
      }

      days.push({
        dayNum: i + 1,
        dateStr,
        completedCount,
        totalTasks,
        statusClass
      });
    }
    return days;
  });

  completedDaysCount = computed(() => {
    return this.seventyFiveDays().filter(d => d.statusClass === 'success-green').length;
  });
}