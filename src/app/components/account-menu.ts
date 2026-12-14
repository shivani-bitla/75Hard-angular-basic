import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth, signOut } from '@angular/fire/auth';
import { Firestore, clearIndexedDbPersistence, terminate, waitForPendingWrites } from '@angular/fire/firestore';
import { IconComponent } from './icon';

/** The round initial in a screen header: Friends, time away and sign out. */
@Component({
  selector: 'app-account-menu',
  standalone: true,
  imports: [RouterLink, IconComponent],
  host: { '(document:click)': 'outside($event)', '(keydown.escape)': 'close(true)' },
  template: `
    <button type="button" class="me" [attr.aria-expanded]="open()" aria-controls="account-menu"
      [attr.aria-label]="'Account, ' + name()" (click)="open.set(!open())">{{ initial() }}</button>
    @if (open()) {
      <div class="menu" id="account-menu">
        <p class="who">{{ name() }}</p>
        <a routerLink="/friends" (click)="close()"><app-icon name="people" [size]="18" />Friends</a>
        <a routerLink="/away/new" (click)="close()"><app-icon name="plane" [size]="18" />Plan time away</a>
        <button type="button" (click)="logout()"><app-icon name="logout" [size]="18" />Sign out</button>
      </div>
    }
  `,
  styles: [`
    :host { position: relative; display: inline-block; }
    .me { width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--plan-tint); color: var(--plan-ink); font-weight: 700; font-size: 15px; }
    .menu { position: absolute; right: 0; top: 44px; z-index: 30; min-width: 210px; background: #fff; border-radius: 14px; box-shadow: 0 10px 30px rgba(0,0,0,.18); padding: 6px; }
    .who { margin: 6px 10px 8px; font-size: 13px; color: var(--muted); }
    a, button:not(.me) { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 0 10px; border: 0; border-radius: 10px; background: none; color: var(--ink); font-size: 15px; text-decoration: none; text-align: left; }
    a:hover, button:not(.me):hover { background: #f3f4f6; color: var(--ink); }
  `],
})
export class AccountMenuComponent {
  private auth = inject(Auth);
  private fs = inject(Firestore);
  private host = inject(ElementRef<HTMLElement>);
  readonly open = signal(false);
  readonly name = computed(() => this.auth.currentUser?.displayName || this.auth.currentUser?.email || 'You');
  readonly initial = computed(() => this.name().trim().charAt(0).toUpperCase() || '?');

  outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }

  close(refocus = false): void {
    if (!this.open()) return;
    this.open.set(false);
    if (refocus) this.host.nativeElement.querySelector('.me')?.focus();
  }

  /**
   * Sends any changes still waiting (briefly), signs out, then wipes the copy of the data kept
   * on this device so the next person on it can't see it. Reloads to start clean.
   */
  async logout(): Promise<void> {
    this.open.set(false);
    await Promise.race([waitForPendingWrites(this.fs), new Promise((r) => setTimeout(r, 3000))]).catch(() => undefined);
    await signOut(this.auth);
    try {
      await terminate(this.fs);
      await clearIndexedDbPersistence(this.fs);
    } catch (err) {
      console.warn('Could not clear offline data', err);
    }
    location.assign('/');
  }
}
