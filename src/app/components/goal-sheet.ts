import { Component, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { FocusOnInitDirective } from './focus-on-init';
import { PlannerService } from '../services/planner.service';
import { monthTitle, newId } from '../services/date-utils';
import { Goal } from '../services/planner.models';

/** Add or edit a month or year goal, as a bottom sheet. */
@Component({
  selector: 'app-goal-sheet',
  standalone: true,
  imports: [FocusOnInitDirective],
  template: `
    <div class="sheet-backdrop" (click)="closed.emit()">
      <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="goal-t" (click)="$event.stopPropagation()"
        (keydown.escape)="closed.emit()" (submit)="save($event)">
        <div class="grab" aria-hidden="true"></div>
        <h2 id="goal-t">{{ goal() ? 'Edit goal' : scope() === 'month' ? 'New goal for ' + periodTitle() : 'New goal for ' + period() }}</h2>
        <div class="group">
          <label class="visually-hidden" for="g-text">Goal</label>
          <input id="g-text" class="field title" placeholder="e.g. Work out 20 days" appFocusOnInit [value]="text()" (input)="text.set(val($event))" />
        </div>
        @if (scope() === 'month') {
          <div class="group">
            <div class="row">
              <label class="grow" for="g-target"><span class="label">Target days</span><span class="sub">Days a linked task is done. Leave empty to tick it yourself.</span></label>
              <input id="g-target" class="num" type="number" min="1" max="31" inputmode="numeric" [value]="target() ?? ''" (input)="setTarget($event)" />
            </div>
            <div class="row">
              <label class="grow label" for="g-parent">Yearly goal</label>
              <select id="g-parent" (change)="parentId.set(val($event) || null)">
                <option value="" [selected]="!parentId()">None</option>
                @for (y of yearGoals(); track y.id) { <option [value]="y.id" [selected]="parentId() === y.id">{{ y.text }}</option> }
              </select>
            </div>
          </div>
          <p class="group-note">Link tasks to this goal from the task form to count progress.</p>
        }
        <div class="pad sheet-actions">
          @if (goal()) { <button type="button" class="btn danger" (click)="remove()">Delete</button> }
          <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="!text().trim()">Save</button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .sheet-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 16px; }
    .sheet-actions .danger { margin-right: auto; }
    .num { width: 72px; border: 0; background: var(--page); border-radius: 8px; padding: 6px 8px; font-size: 15px; text-align: right; }
  `],
})
export class GoalSheetComponent implements OnInit {
  private planner = inject(PlannerService);
  goal = input<Goal | null>(null);
  scope = input.required<'month' | 'year'>();
  period = input.required<string>();
  closed = output<void>();

  readonly text = signal('');
  readonly target = signal<number | null>(null);
  readonly parentId = signal<string | null>(null);
  readonly periodTitle = computed(() => monthTitle(this.period()).replace(/ \d{4}$/, ''));
  readonly yearGoals = computed(() => this.planner.goalsFor('year', this.period().slice(0, 4)));

  ngOnInit(): void {
    const g = this.goal();
    if (g) {
      this.text.set(g.text);
      this.target.set(g.target ?? null);
      this.parentId.set(g.parentId ?? null);
    }
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  setTarget(e: Event): void {
    const n = Number(this.val(e));
    this.target.set(n > 0 ? Math.min(31, Math.round(n)) : null);
  }

  async save(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.text().trim()) return;
    const g = this.goal();
    await this.planner.saveGoal({
      id: g?.id ?? newId(), scope: this.scope(), period: this.period(), text: this.text().trim(), done: g?.done ?? false,
      target: this.scope() === 'month' ? this.target() : null,
      parentId: this.scope() === 'month' ? this.parentId() : null,
      createdAt: g?.createdAt ?? Date.now(),
    });
    this.closed.emit();
  }

  async remove(): Promise<void> {
    const g = this.goal();
    if (g) await this.planner.deleteGoal(g.id);
    this.closed.emit();
  }
}
