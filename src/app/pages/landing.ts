import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Auth, GoogleAuthProvider, signInWithPopup, user } from '@angular/fire/auth';
import { take } from 'rxjs';

@Component({
  selector: 'app-landing',
  standalone: true,
  template: `
    <div class="wrap">
      <div class="hero">
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
          <rect x="6" y="10" width="60" height="54" rx="14" fill="#dbeafe" />
          <rect x="6" y="10" width="30" height="54" rx="14" fill="#1d4ed8" />
          <rect x="22" y="10" width="14" height="54" fill="#1d4ed8" />
          <path d="m44 37 6 6 11-13" fill="none" stroke="#047857" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M15 27h12M15 36h12M15 45h8" stroke="#fff" stroke-width="4" stroke-linecap="round" />
        </svg>
        <h1>Plan &amp; Done</h1>
        <p>Plan your day hour by hour on one side. Log what you actually did on the other. Monthly goals, a yearly vision, and a focus timer when you need it.</p>
        <button type="button" class="btn primary" (click)="login()" [disabled]="busy()">
          {{ busy() ? 'Signing in…' : 'Sign in with Google' }}
        </button>
        @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
      </div>
    </div>
  `,
  styles: [`
    .wrap { min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--page); }
    .hero { max-width: 420px; text-align: center; background: #fff; border-radius: 20px; padding: 32px 24px; }
    h1 { margin: 12px 0 8px; font-size: 28px; }
    p { color: var(--muted); line-height: 1.55; margin: 0 0 24px; }
    .err { color: var(--danger); margin: 16px 0 0; }
  `],
})
export class LandingComponent {
  private auth = inject(Auth);
  private router = inject(Router);
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    user(this.auth).pipe(take(1)).subscribe((u) => { if (u) this.router.navigate(['/day']); });
  }

  async login() {
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await signInWithPopup(this.auth, new GoogleAuthProvider());
      if (result.user) this.router.navigate(['/day']);
    } catch {
      this.error.set("Couldn't sign in. Please try again.");
    } finally {
      this.busy.set(false);
    }
  }
}
