import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { TaskService, UserData, TaskConfig } from '../services/task.service';
import { JournalService } from '../services/journal.service';
import { TaskEditComponent } from './task-edit';
import { OnboardingComponent } from './onboarding';
import { PlanPageComponent } from './plan-page';
import { DonePageComponent, HabitToggle } from './done-page';

@Component({
  selector: 'app-journal',
  standalone: true,
  imports: [TaskEditComponent, OnboardingComponent, PlanPageComponent, DonePageComponent],
  template: `
    @if (userData()?.onboarded === false) {
      <app-onboarding
        [initialTasks]="userData()?.tasksConfig || []"
        (onboardingCompleted)="handleOnboardingComplete($event)"
      />
    }

    @if (userData() && uid()) {
      <div class="toolbar">
        <p class="intro">Plan your day on one page and log what you got done on the other. Each page has its own calendar.</p>
        <div class="toolbar-actions">
          <span class="save-status" [class.error]="journal.saveState() === 'error'" role="status">{{ saveLabel() }}</span>
          <button type="button" class="habits-btn" (click)="showHabitEditor.set(!showHabitEditor())" [attr.aria-expanded]="showHabitEditor()">
            {{ showHabitEditor() ? 'Close habits' : 'Edit daily habits' }}
          </button>
        </div>
      </div>

      @if (showHabitEditor()) {
        <section class="habit-editor" aria-label="Edit daily habits">
          <app-task-edit [tasks]="userData()?.tasksConfig || []" (tasksUpdated)="handleTasksUpdated($event)" />
        </section>
      }

      <div class="spread">
        <app-plan-page class="leaf plan" [uid]="uid()!" />
        <app-done-page
          class="leaf done"
          [uid]="uid()!"
          [habits]="userData()?.tasksConfig || []"
          [logs]="userData()?.logs || {}"
          [startDate]="userData()?.startDate || ''"
          (habitToggle)="handleHabitToggle($event)"
        />
      </div>
    } @else {
      <p class="loading-state">Opening your journal…</p>
    }
  `,
  styles: [`
    :host { display: block; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .intro { margin: 0; color: #64748b; font-size: 0.95rem; }
    .toolbar-actions { display: flex; align-items: center; gap: 12px; }
    .save-status { font-size: 0.8rem; color: #64748b; }
    .save-status.error { color: #b91c1c; font-weight: 600; }
    .habits-btn {
      background: white; border: 1px solid #cbd5e1; color: #334155; padding: 7px 14px; border-radius: 8px;
      font-weight: 600; cursor: pointer;
    }
    .habits-btn:hover { background: #f1f5f9; }
    .habit-editor { margin-bottom: 16px; }

    /* Two facing pages with a binding down the middle. */
    .spread {
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      background: #fffdf8; border-radius: 14px; border: 1px solid #e7e2d6;
      box-shadow: 0 10px 30px -12px rgba(15, 23, 42, 0.25);
    }
    .leaf.plan {
      --accent: #0369a1; --accent-soft: #e0f2fe; --accent-ink: #075985;
      border-right: 1px solid #e7e2d6;
      background: linear-gradient(to left, rgba(15, 23, 42, 0.05), transparent 18px);
      border-radius: 14px 0 0 14px;
    }
    .leaf.done {
      --accent: #15803d; --accent-soft: #dcfce7; --accent-ink: #166534;
      background: linear-gradient(to right, rgba(15, 23, 42, 0.05), transparent 18px);
      border-radius: 0 14px 14px 0;
    }

    @media (max-width: 860px) {
      .spread { grid-template-columns: minmax(0, 1fr); background: transparent; border: 0; box-shadow: none; gap: 16px; }
      .leaf.plan, .leaf.done {
        background: #fffdf8; border: 1px solid #e7e2d6; border-radius: 14px;
        box-shadow: 0 6px 20px -12px rgba(15, 23, 42, 0.25);
      }
    }

    .loading-state { text-align: center; padding: 50px; color: #64748b; font-weight: 500; }
  `],
})
export class JournalComponent implements OnInit {
  private auth = inject(Auth);
  private taskService = inject(TaskService);
  protected journal = inject(JournalService);

  userData = signal<UserData | null>(null);
  uid = signal<string | null>(null);
  showHabitEditor = signal(false);

  saveLabel = computed(() => {
    switch (this.journal.saveState()) {
      case 'saving': return 'Saving…';
      case 'saved': return 'Saved';
      case 'error': return "Couldn't save";
      default: return '';
    }
  });

  async ngOnInit() {
    const current = this.auth.currentUser;
    if (current) {
      await this.load(current.uid);
    } else {
      this.taskService.user$.subscribe(async firebaseUser => {
        if (firebaseUser) await this.load(firebaseUser.uid);
      });
    }
  }

  private async load(uid: string) {
    this.userData.set(await this.taskService.getUserData(uid));
    this.uid.set(uid);
  }

  async handleOnboardingComplete(event: { tasksConfig: TaskConfig[] }) {
    const uid = this.uid();
    const data = this.userData();
    if (!uid || !data) return;
    await this.taskService.completeOnboarding(uid, data.startDate, event.tasksConfig);
    this.userData.update(d => (d ? { ...d, tasksConfig: event.tasksConfig, onboarded: true } : d));
  }

  async handleHabitToggle({ dateStr, taskId, checked }: HabitToggle) {
    const uid = this.uid();
    const data = this.userData();
    if (!uid || !data) return;
    const logs = await this.taskService.updateTaskLog(uid, dateStr, taskId, checked, data.logs || {});
    this.userData.update(d => (d ? { ...d, logs } : d));
  }

  async handleTasksUpdated(tasks: TaskConfig[]) {
    const uid = this.uid();
    if (!uid) return;
    await this.taskService.updateTaskConfig(uid, tasks);
    this.userData.update(d => (d ? { ...d, tasksConfig: [...tasks] } : d));
    this.showHabitEditor.set(false);
  }
}
