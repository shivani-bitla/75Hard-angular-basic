import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { IconComponent } from '../components/icon';
import { AccountMenuComponent } from '../components/account-menu';
import { GoalSheetComponent } from '../components/goal-sheet';
import { FocusOnInitDirective } from '../components/focus-on-init';
import { PlannerService } from '../services/planner.service';
import { monthKeyOf, newId, todayStr } from '../services/date-utils';
import { Goal, VisionTile } from '../services/planner.models';

/** Vision board art: drawn in SVG, so a tile is a few bytes instead of a photo. */
export const TILE_ART: Record<string, { name: string; bg: string; ink: string; d: string }> = {
  fit: { name: 'Fitness', bg: '#dcfce7', ink: '#166534', d: 'M6 9v6M18 9v6M3 11v2M21 11v2M6 12h12' },
  book: { name: 'Reading', bg: '#dbeafe', ink: '#1e3a8a', d: 'M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z' },
  travel: { name: 'Travel', bg: '#e0f2fe', ink: '#075985', d: 'M10 14 3 11l1-2 8 1 4-6a2 2 0 0 1 3 2l-3 6 1 8-2 1-3-7' },
  home: { name: 'Home', bg: '#fef3c7', ink: '#78350f', d: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5' },
  heart: { name: 'Love', bg: '#ffe4e6', ink: '#9f1239', d: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z' },
  money: { name: 'Money', bg: '#ecfccb', ink: '#3f6212', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.5 9a2.5 2 0 0 0-2.5-1.5c-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2A2.5 2 0 0 1 9.5 15M12 6v1.5M12 16.5V18' },
  career: { name: 'Career', bg: '#ede9fe', ink: '#4c1d95', d: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16' },
  calm: { name: 'Calm', bg: '#d1fae5', ink: '#065f46', d: 'M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7' },
  music: { name: 'Music', bg: '#fae8ff', ink: '#701a75', d: 'M9 18V6l10-2v12M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0z' },
  art: { name: 'Create', bg: '#ffedd5', ink: '#7c2d12', d: 'M12 3a9 9 0 0 0 0 18c1 0 1.5-.8 1.5-1.5 0-1.5-1.5-1.5-1.5-3 0-1 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-3.6-8-8-8zM7.5 11h.01M10 7.5h.01M15 7.5h.01' },
  food: { name: 'Cooking', bg: '#fee2e2', ink: '#7f1d1d', d: 'M6 3v8a2 2 0 0 0 4 0V3M8 11v10M16 21V3c2 1 3 4 3 7h-3' },
  family: { name: 'Family', bg: '#f3e8ff', ink: '#581c87', d: 'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2 20a6 6 0 0 1 12 0M14 20a4 4 0 0 1 8 0' },
};

@Component({
  selector: 'app-year',
  standalone: true,
  imports: [RouterLink, IconComponent, AccountMenuComponent, GoalSheetComponent, FocusOnInitDirective],
  template: `
    <div class="screen">
      <header class="screen-head">
        <div class="title-nav">
          <button type="button" class="round sm" (click)="go(-1)" aria-label="Previous year"><app-icon name="back" [size]="18" /></button>
          <h1>{{ year() }}</h1>
          <button type="button" class="round sm" (click)="go(1)" aria-label="Next year"><app-icon name="next" [size]="18" /></button>
        </div>
        <app-account-menu />
      </header>

      <div class="pad stack">
        <section class="vision">
          <h2 id="vision-h">My vision for {{ year() }}</h2>
          <textarea id="vision-text" aria-labelledby="vision-h" rows="3" placeholder="What would make this year one you're proud of?"
            [value]="vision().statement" (change)="saveStatement($event)"></textarea>
          @if (saved()) { <span class="tiny" role="status">Saved</span> }
        </section>

        <section aria-labelledby="board-h">
          <div class="card-row"><h2 id="board-h">Vision board</h2><button type="button" class="link-btn" (click)="addingTile.set(true)">+ Tile</button></div>
          <ul class="board">
            @for (t of vision().tiles; track t.id) {
              <li class="tile" [style.background]="art(t).bg" [style.color]="art(t).ink">
                <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="art(t).d" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                <span>{{ t.label }}</span>
                <button type="button" class="tile-x" (click)="removeTile(t)" [attr.aria-label]="'Remove tile ' + t.label"><app-icon name="close" [size]="14" /></button>
              </li>
            }
            <li class="tile locked">
              <svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3v12H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
              <span>Photos</span><span class="plus">PLUS</span>
            </li>
          </ul>
          @if (!vision().tiles.length) { <p class="muted small">Pick pictures for what you want more of this year.</p> }
        </section>

        <section class="card" aria-labelledby="yg-h">
          <div class="card-row">
            <h2 id="yg-h">Yearly goals</h2>
            <span class="row-links"><a [routerLink]="['/month', monthNow()]" class="small">Month goals ›</a><button type="button" class="link-btn" (click)="edit.set('new')">+ Add</button></span>
          </div>
          @for (g of goals(); track g.id) {
            <div class="goal">
              <label class="goal-check"><input type="checkbox" [checked]="g.done" (change)="toggle(g)" [attr.aria-label]="'Met: ' + g.text" /></label>
              <button type="button" class="goal-body" (click)="edit.set(g)" [attr.aria-label]="'Edit goal ' + g.text">
                <span class="goal-top"><strong [class.met]="g.done">{{ g.text }}</strong><span class="muted small">{{ progressText(g) }}</span></span>
                @if (prog(g).total) { <span class="bar-track" aria-hidden="true"><span [style.width.%]="(prog(g).done / prog(g).total) * 100"></span></span> }
                <span class="muted tiny">{{ prog(g).total ? 'Counts the month goals linked to it' : 'Link month goals to this to track it' }}</span>
              </button>
            </div>
          } @empty {
            <p class="muted small">No yearly goals yet.</p>
          }
        </section>
      </div>
    </div>

    @if (edit(); as e) {
      <app-goal-sheet [goal]="e === 'new' ? null : e" scope="year" [period]="year()" (closed)="edit.set(null)" />
    }

    @if (addingTile()) {
      <div class="sheet-backdrop" (click)="addingTile.set(false)">
        <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="tile-t" (click)="$event.stopPropagation()"
          (keydown.escape)="addingTile.set(false)" (submit)="addTile($event)">
          <div class="grab" aria-hidden="true"></div>
          <h2 id="tile-t">New tile</h2>
          <div class="pad">
            <div class="art-grid" role="radiogroup" aria-label="Picture">
              @for (a of artList; track a[0]) {
                <button type="button" role="radio" class="art" [attr.aria-checked]="tileIcon() === a[0]" [attr.aria-label]="a[1].name"
                  [style.background]="a[1].bg" [style.color]="a[1].ink" (click)="pickArt(a[0])">
                  <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="a[1].d" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
              }
            </div>
          </div>
          <div class="group" style="margin-top: 12px">
            <label class="visually-hidden" for="tile-label">Words on the tile</label>
            <input id="tile-label" class="field" placeholder="Words on the tile" appFocusOnInit [value]="tileLabel()" (input)="tileLabel.set(val($event))" />
          </div>
          <div class="pad sheet-actions">
            <button type="button" class="btn" (click)="addingTile.set(false)">Cancel</button>
            <button type="submit" class="btn primary" [disabled]="!tileLabel().trim()">Add tile</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [`
    .title-nav { display: flex; align-items: center; gap: 6px; }
    .round.sm { width: 36px; height: 36px; background: #f3f4f6; }
    .card-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .card-row h2 { margin: 0; font-size: 16px; }
    .row-links { display: flex; gap: 12px; align-items: center; }
    .vision { background: linear-gradient(135deg, var(--plan-ink), var(--plan)); color: #fff; border-radius: 16px; padding: 16px; }
    .vision h2 { margin: 0 0 8px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: color-mix(in srgb, var(--plan-tint) 85%, #fff); }
    .vision textarea { width: 100%; border: 0; border-radius: 10px; background: rgba(255,255,255,.12); color: #fff; padding: 10px; font-size: 17px; line-height: 1.4; resize: vertical; }
    .vision textarea::placeholder { color: #bfdbfe; }
    .board { list-style: none; padding: 0; margin: 10px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 10px; }
    .tile { position: relative; aspect-ratio: 1; border-radius: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 8px; text-align: center; font-size: 13px; font-weight: 600; }
    .tile-x { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; border-radius: 50%; border: 0; background: rgba(255,255,255,.7); color: inherit; display: grid; place-items: center; }
    .tile.locked { background: #f3f4f6; color: #6b7280; border: 1.5px dashed #d1d5db; }
    .plus { font-size: 10px; letter-spacing: .1em; background: #111827; color: #fff; padding: 2px 6px; border-radius: 6px; }
    .art-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
    .art { aspect-ratio: 1; border-radius: 12px; border: 3px solid transparent; display: grid; place-items: center; }
    .art[aria-checked='true'] { border-color: var(--ink); }
    .sheet-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 16px; }
  `],
})
export class YearComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly artList = Object.entries(TILE_ART);

  readonly year = toSignal(this.route.paramMap.pipe(map((p) => p.get('year') || todayStr().slice(0, 4))), {
    initialValue: todayStr().slice(0, 4),
  });
  readonly vision = computed(() => this.planner.vision(this.year()));
  readonly goals = computed(() => this.planner.goalsFor('year', this.year()));
  readonly monthNow = computed(() => (todayStr().startsWith(this.year()) ? monthKeyOf(todayStr()) : `${this.year()}-01`));
  readonly edit = signal<Goal | 'new' | null>(null);
  readonly saved = signal(false);
  readonly addingTile = signal(false);
  readonly tileIcon = signal('fit');
  readonly tileLabel = signal('');

  go(step: number): void {
    this.router.navigate(['/year', String(Number(this.year()) + step)]);
  }

  art(t: VisionTile) {
    return TILE_ART[t.icon] ?? TILE_ART['calm'];
  }

  val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  prog(g: Goal) {
    return this.planner.yearProgress(g);
  }

  progressText(g: Goal): string {
    const p = this.prog(g);
    return p.total ? `${p.done} of ${p.total} month goals met` : g.done ? 'Met' : '';
  }

  toggle(g: Goal): void {
    void this.planner.saveGoal({ ...g, done: !g.done });
  }

  async saveStatement(e: Event): Promise<void> {
    await this.planner.saveVision(this.year(), { ...this.vision(), statement: (e.target as HTMLTextAreaElement).value.trim() });
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 2000);
  }

  pickArt(key: string): void {
    const prevDefault = TILE_ART[this.tileIcon()]?.name;
    this.tileIcon.set(key);
    if (!this.tileLabel().trim() || this.tileLabel() === prevDefault) this.tileLabel.set(TILE_ART[key].name);
  }

  async addTile(e: Event): Promise<void> {
    e.preventDefault();
    const label = this.tileLabel().trim();
    if (!label) return;
    const v = this.vision();
    await this.planner.saveVision(this.year(), { ...v, tiles: [...v.tiles, { id: newId(), icon: this.tileIcon(), label }] });
    this.addingTile.set(false);
    this.tileLabel.set('');
  }

  async removeTile(t: VisionTile): Promise<void> {
    const v = this.vision();
    await this.planner.saveVision(this.year(), { ...v, tiles: v.tiles.filter((x) => x.id !== t.id) });
  }
}
