import { Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/**
 * Moves keyboard focus to this element when it appears (dialogs, new screens). [appFocusOnInit]="false" turns it off.
 * Text fields are skipped on touch screens, where it would open the keyboard and scroll the page.
 */
@Directive({ selector: '[appFocusOnInit]', standalone: true })
export class FocusOnInitDirective {
  readonly enabled = input<boolean | ''>('', { alias: 'appFocusOnInit' });

  constructor() {
    const el = inject(ElementRef<HTMLElement>);
    afterNextRender(() => {
      if (this.enabled() === false) return;
      const node = el.nativeElement;
      // On phones, focusing a text field on arrival pops the keyboard and makes Safari scroll the
      // page (it ignores preventScroll), which slid the Plan | Done switch under the sticky header.
      // There, fields wait for a tap; buttons in dialogs still take focus for screen readers.
      const typing = node.matches('input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]');
      if (typing && matchMedia('(pointer: coarse)').matches) return;
      node.focus({ preventScroll: true });
    });
  }
}
