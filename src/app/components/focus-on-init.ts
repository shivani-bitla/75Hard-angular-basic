import { Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/** Moves keyboard focus to this element when it appears (dialogs, new screens). [appFocusOnInit]="false" turns it off. */
@Directive({ selector: '[appFocusOnInit]', standalone: true })
export class FocusOnInitDirective {
  readonly enabled = input<boolean | ''>('', { alias: 'appFocusOnInit' });

  constructor() {
    const el = inject(ElementRef<HTMLElement>);
    afterNextRender(() => {
      if (this.enabled() !== false) el.nativeElement.focus({ preventScroll: true });
    });
  }
}
