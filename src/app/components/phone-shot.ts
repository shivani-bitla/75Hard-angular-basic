import { Component, computed, input } from '@angular/core';

/** A real screenshot of the app (public/landing/<name>.webp) in a phone frame. */
@Component({
  selector: 'app-phone-shot',
  standalone: true,
  template: `
    @if (eager()) {
      <img fetchpriority="high" width="390" height="844" [src]="src()" [alt]="alt()" />
    } @else {
      <img loading="lazy" width="390" height="844" [src]="src()" [alt]="alt()" />
    }
  `,
  styles: [`
    :host {
      display: block; padding: 9px; border-radius: 46px; background: #111827;
      box-shadow: 0 32px 64px -24px rgba(30, 58, 138, 0.5), 0 10px 24px rgba(17, 24, 39, 0.12);
    }
    img { display: block; width: 100%; height: auto; border-radius: 37px; }
  `],
})
export class PhoneShotComponent {
  name = input.required<string>();
  alt = input.required<string>();
  /** The first screenshot on the page: load it right away. */
  eager = input(false);
  readonly src = computed(() => `/landing/${this.name()}.webp`);
}
