import { Component, inject, input, signal } from '@angular/core';
import { DiagnosticsService } from '../services/diagnostics.service';
import { FocusOnInitDirective } from './focus-on-init';

/** Redraws what's on screen (minus the report sheet) as a small JPEG data URL. */
async function captureScreen(): Promise<string> {
  const { toCanvas } = await import('html-to-image');
  const full = await toCanvas(document.body, {
    pixelRatio: 1,
    skipFonts: true,
    backgroundColor: '#f2f2f7',
    filter: (node) => !(node instanceof Element && node.classList.contains('report-ui')),
  });
  // Keep just the part of the page in view, at most 600px wide.
  const w = window.innerWidth, h = window.innerHeight;
  const scale = Math.min(1, 600 / w);
  const out = document.createElement('canvas');
  out.width = Math.round(w * scale);
  out.height = Math.round(h * scale);
  out.getContext('2d')!.drawImage(full, 0, window.scrollY, w, h, 0, 0, out.width, out.height);
  for (const q of [0.7, 0.5, 0.35]) {
    const url = out.toDataURL('image/jpeg', q);
    if (url.length < 600_000) return url;
  }
  throw new Error('Screenshot too large');
}

/** The "Report a problem" sheet. Opened from the floating button or the side rail. */
@Component({
  selector: 'app-report',
  standalone: true,
  imports: [FocusOnInitDirective],
  template: `
    @if (diag.reportOpen()) {
      <div class="sheet-backdrop report-ui" (click)="close()">
        <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="rp-t" (click)="$event.stopPropagation()"
          (keydown.escape)="close()" (submit)="send($event)">
          <div class="grab" aria-hidden="true"></div>
          @if (sent()) {
            <h2 id="rp-t">Thanks, it's sent</h2>
            <p>We'll look into it. You can keep using the app.</p>
            <div class="group"><button type="button" class="row link center" (click)="close()" appFocusOnInit>Done</button></div>
          } @else {
            <h2 id="rp-t">Report a problem</h2>
            <div class="group">
              <label class="visually-hidden" for="rp-msg">What went wrong?</label>
              <textarea id="rp-msg" class="field" rows="4" placeholder="What went wrong? What did you expect?" appFocusOnInit
                [value]="message()" (input)="message.set(val($event))"></textarea>
              <div class="row">
                <label class="grow" for="rp-shot"><span class="label">Include a screenshot</span><span class="sub">Of the screen behind this sheet. Check it before sending.</span></label>
                <span class="switch"><input id="rp-shot" type="checkbox" role="switch" class="plan" [checked]="withShot()" (change)="toggleShot(on($event))" /></span>
              </div>
              @if (withShot()) {
                <div class="row shot">
                  @if (shot(); as s) { <img [src]="s" alt="Screenshot that will be sent" /> }
                  @else if (shotError()) { <span class="muted small">{{ shotError() }}</span> }
                  @else { <span class="spinner" aria-hidden="true"></span><span class="muted small">Taking screenshot…</span> }
                </div>
              }
            </div>
            <p class="note">Also sent: the page you're on, your device and browser, recent errors, and the buttons you tapped. Not what you typed in the app.</p>
            @if (error()) { <p class="note err" role="alert">{{ error() }}</p> }
            <div class="group">
              <button type="submit" class="row link center strong" [disabled]="!message().trim() || busy()">
                @if (busy()) { <span class="spinner" aria-hidden="true"></span> }Send report
              </button>
              <button type="button" class="row link center" (click)="close()">Cancel</button>
            </div>
          }
        </form>
      </div>
    }
  `,
  styles: [`
    .center { justify-content: center; }
    .strong { color: var(--plan); font-weight: 600; }
    .note { margin: 8px 16px 12px; font-size: 12px; color: var(--muted); }
    .err { color: var(--danger); }
    .shot { justify-content: center; }
    .shot img { max-width: 100%; max-height: 260px; border-radius: 8px; border: 1px solid var(--line); }
  `],
})
export class ReportComponent {
  readonly diag = inject(DiagnosticsService);
  /** Extra app state to attach, such as whether a timer is running. */
  readonly context = input<Record<string, unknown>>({});

  readonly message = signal('');
  readonly withShot = signal(false);
  readonly shot = signal<string | null>(null);
  readonly shotError = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly sent = signal(false);

  val(e: Event): string { return (e.target as HTMLTextAreaElement).value; }
  on(e: Event): boolean { return (e.target as HTMLInputElement).checked; }

  async toggleShot(on: boolean): Promise<void> {
    this.withShot.set(on);
    if (!on || this.shot()) return;
    this.shotError.set('');
    try {
      this.shot.set(await captureScreen());
    } catch (err) {
      console.warn('Screenshot failed', err);
      this.shotError.set("Couldn't take a screenshot on this device. The report still works without it.");
    }
  }

  async send(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.message().trim() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.diag.send(this.message(), this.withShot() ? this.shot() : null, this.context());
      this.sent.set(true);
    } catch (err) {
      console.error('Report failed', err);
      const code = (err as { code?: string }).code;
      this.error.set(`Couldn't send the report${code ? ` (${code})` : ''}. Try again in a moment.`);
    } finally {
      this.busy.set(false);
    }
  }

  close(): void {
    this.diag.reportOpen.set(false);
    this.message.set('');
    this.withShot.set(false);
    this.shot.set(null);
    this.sent.set(false);
    this.error.set('');
  }
}
