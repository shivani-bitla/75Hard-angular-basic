import { Component, input } from '@angular/core';
import { PhoneShotComponent } from './phone-shot';

export interface Spotlight {
  tag: string;
  title: string;
  text: string;
  /** Screenshot name in public/landing/. */
  img: string;
  alt: string;
}

/** A landing-page feature: words on one side, a phone screenshot on the other. `flip` swaps the sides. */
@Component({
  selector: 'app-spotlight',
  standalone: true,
  imports: [PhoneShotComponent],
  host: { '[class.flip]': 'flip()' },
  template: `
    <div>
      <p class="tag">{{ spot().tag }}</p>
      <h2>{{ spot().title }}</h2>
      <p>{{ spot().text }}</p>
    </div>
    <app-phone-shot [name]="spot().img" [alt]="spot().alt" />
  `,
  styles: [`
    :host { display: grid; gap: 36px; align-items: center; padding: 32px 0; }
    h2 { font-size: clamp(28px, 4vw, 40px); line-height: 1.12; letter-spacing: -0.02em; margin: 0 0 14px; }
    p { margin: 0; font-size: 18px; line-height: 1.6; color: var(--muted); }
    .tag {
      margin: 0 0 10px; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
      color: var(--plan);
    }
    :host(.flip) .tag { color: var(--done); }
    app-phone-shot { justify-self: center; width: min(280px, 72vw); }
    @media (min-width: 900px) {
      :host { grid-template-columns: 1fr 1fr; gap: 80px; padding: 40px 0; }
      :host(.flip) app-phone-shot { order: -1; }
    }
  `],
})
export class SpotlightComponent {
  spot = input.required<Spotlight>();
  flip = input(false);
}
