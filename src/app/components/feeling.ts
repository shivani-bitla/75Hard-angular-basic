import { Component, computed, input, model } from '@angular/core';
import { FEELINGS } from '../services/planner.models';

const MOUTHS = ['M8 17q4-4 8 0', 'M8.5 16.5q3.5-2 7 0', 'M8.5 15.5h7', 'M8.5 14.5q3.5 2.5 7 0', 'M7.5 14q4.5 5 9 0'];
const COLORS = ['#b91c1c', '#c2410c', '#6b7280', '#15803d', '#047857'];

/** A face for one feeling level, 0 Drained … 4 Great. */
@Component({
  selector: 'app-face',
  standalone: true,
  template: `<svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" [attr.fill]="color()" fill-opacity=".14" [attr.stroke]="color()" stroke-width="1.6" />
    <circle cx="9" cy="10" r="1.2" [attr.fill]="color()" /><circle cx="15" cy="10" r="1.2" [attr.fill]="color()" />
    <path [attr.d]="mouth()" fill="none" [attr.stroke]="color()" stroke-width="1.6" stroke-linecap="round" />
  </svg>`,
  styles: [':host{display:inline-grid;line-height:0}'],
})
export class FaceComponent {
  level = input.required<number>();
  size = input(30);
  color = computed(() => COLORS[this.level()] ?? COLORS[2]);
  mouth = computed(() => MOUTHS[this.level()] ?? MOUTHS[2]);
}

/** Five faces as a radio group. Arrow keys move, picking the same one again clears it. */
@Component({
  selector: 'app-feeling-picker',
  standalone: true,
  imports: [FaceComponent],
  template: `
    <div class="faces" role="radiogroup" [attr.aria-label]="label()" (keydown)="key($event)">
      @for (f of feelings; track $index) {
        <button type="button" class="face" role="radio" [attr.aria-checked]="value() === $index"
          [attr.tabindex]="(value() ?? 2) === $index ? 0 : -1" (click)="pick($index)">
          <app-face [level]="$index" />{{ f }}
        </button>
      }
    </div>
  `,
})
export class FeelingPickerComponent {
  value = model<number | null>(null);
  label = input('How did it feel?');
  readonly feelings = FEELINGS;

  pick(i: number): void {
    this.value.set(this.value() === i ? null : i);
  }

  key(e: KeyboardEvent): void {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(4, (this.value() ?? 2) + step));
    this.value.set(next);
    const group = (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
    queueMicrotask(() => group[next]?.focus());
  }
}

/** Difficulty 1 (easy) … 5 (hard). */
@Component({
  selector: 'app-difficulty-picker',
  standalone: true,
  template: `
    <div class="dots" role="radiogroup" aria-label="Difficulty, 1 easy to 5 hard" (keydown)="key($event)">
      @for (n of [1, 2, 3, 4, 5]; track n) {
        <button type="button" class="dot-btn" role="radio" [class.on]="(value() ?? 0) >= n" [attr.aria-checked]="value() === n"
          [attr.aria-label]="n + (n === 1 ? ', easy' : n === 5 ? ', hard' : '')" [attr.tabindex]="(value() ?? 1) === n ? 0 : -1"
          (click)="value.set(value() === n ? null : n)">{{ n }}</button>
      }
    </div>
  `,
})
export class DifficultyPickerComponent {
  value = model<number | null>(null);

  key(e: KeyboardEvent): void {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.max(1, Math.min(5, (this.value() ?? 1) + step));
    this.value.set(next);
    const group = (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
    queueMicrotask(() => group[next - 1]?.focus());
  }
}
