import { Component, Injector, computed, inject, signal } from '@angular/core';
import { PlannerService } from '../services/planner.service';
import { TimerService } from '../services/timer.service';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { AccountMenuComponent } from '../components/account-menu';
import { IconComponent } from '../components/icon';
import { ProfileService, USERNAME_RE, signOutEverywhereOnDevice } from '../services/profile.service';
import { THEMES, ThemeService } from '../services/theme.service';

/** Your name, username and colour theme. Accounts are created by signing in with Google. */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [AccountMenuComponent, IconComponent],
  template: `
    <div class="screen grey">
      <header class="screen-head">
        <h1>Profile</h1>
        <app-account-menu />
      </header>

      @if (!profile()) {
        <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading your profile…</div>
      } @else {
        <div class="who">
          @if (profile()!.photoURL) { <img [src]="profile()!.photoURL" alt="" referrerpolicy="no-referrer" /> }
          @else { <span class="avatar" aria-hidden="true">{{ initial() }}</span> }
          <div><strong>{{ profile()!.displayName }}</strong><span>&#64;{{ profile()!.username }}</span><span>{{ profile()!.email }}</span></div>
        </div>

        <h2 class="group-label" id="id-h">Name and username</h2>
        <form class="group" aria-labelledby="id-h" (submit)="save($event)">
          <div class="row">
            <label class="grow label" for="p-name">Name</label>
            <input id="p-name" class="inp" autocomplete="name" maxlength="60" [value]="name()" (input)="name.set(val($event))" />
          </div>
          <div class="row">
            <label class="grow label" for="p-user">Username</label>
            <span class="at">&#64;</span>
            <input id="p-user" class="inp" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="20"
              [value]="username()" (input)="username.set(val($event).toLowerCase())" [attr.aria-invalid]="!!userError()" aria-describedby="p-user-note" />
          </div>
          <button type="submit" class="row link center strong" [disabled]="!dirty() || !!userError() || busy()">
            @if (busy()) { <span class="spinner" aria-hidden="true"></span> }Save
          </button>
        </form>
        <p class="group-note" id="p-user-note" [class.err]="!!userError() || !!error()" role="status">
          {{ error() || userError() || (saved() ? 'Saved.' : 'Friends find you by your username: 3–20 lowercase letters, numbers, dots or underscores.') }}
        </p>

        <h2 class="group-label" id="th-h">Colour theme</h2>
        <div class="group" role="radiogroup" aria-labelledby="th-h">
          @for (t of themes; track t.id) {
            <button type="button" class="row link" role="radio" [attr.aria-checked]="theme.current() === t.id" (click)="theme.choose(t.id)">
              <span class="swatches" aria-hidden="true">
                <i [style.background]="t.tokens.plan"></i><i [style.background]="t.tokens.done"></i><i [style.background]="t.tokens['other-tint']"></i>
              </span>
              <span class="grow"><span class="label">{{ t.name }}</span><span class="sub">{{ t.note }}</span></span>
              @if (theme.current() === t.id) { <app-icon name="check" [size]="18" /> }
            </button>
          }
        </div>
        <p class="group-note">Follows you to your other devices.</p>

        <h2 class="group-label" id="acc-h">Account</h2>
        <div class="group" role="group" aria-labelledby="acc-h">
          <p class="row muted small">Signed in with Google as {{ profile()!.email }}. Your account was created the first time you signed in; there's no separate sign-up.</p>
          <button type="button" class="row link danger" (click)="signOut()"><app-icon name="logout" [size]="18" />Sign out</button>
          <button type="button" class="row link danger" (click)="openDelete()"><app-icon name="trash" [size]="18" />Delete my account and data</button>
        </div>
      }
    </div>

    @if (deleting()) {
      <div class="sheet-backdrop" (click)="closeDelete()">
        <div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="del-t" aria-describedby="del-d"
          (click)="$event.stopPropagation()" (keydown.escape)="closeDelete()">
          <div class="grab" aria-hidden="true"></div>
          @if (progress()) {
            <h2 id="del-t">Deleting your account</h2>
            <div class="loading" role="status" id="del-d"><span class="spinner" aria-hidden="true"></span>{{ progress() }}</div>
          } @else {
            <h2 id="del-t">Delete your account?</h2>
            <div id="del-d">
              <p>This permanently deletes, from every device:</p>
              <ul class="gone">
                <li>your tasks, ticks, Done entries, goals, events, time away and vision board</li>
                <li>the timer and what you share with friends, and you from their friends lists</li>
                <li>your profile and username, and the account itself</li>
              </ul>
              <p class="muted small">Problem reports you sent are kept. This can't be undone.</p>
            </div>
            @if (!profiles.signedInRecently()) {
              <p class="small">For safety, confirm it's you by signing in with Google again first.</p>
              <div class="group">
                <button type="button" class="row link center strong" (click)="confirmIdentity()" [disabled]="busy()">
                  @if (busy()) { <span class="spinner" aria-hidden="true"></span> }Confirm it's me
                </button>
                <button type="button" class="row link center" (click)="closeDelete()">Cancel</button>
              </div>
            } @else {
              <label class="small" for="del-confirm">Type <strong>&#64;{{ profile()?.username }}</strong> to confirm</label>
              <input id="del-confirm" class="inp full" autocomplete="off" autocapitalize="none" spellcheck="false"
                [value]="confirmText()" (input)="confirmText.set(val($event))" />
              <div class="group">
                <button type="button" class="row link center danger" (click)="deleteAll()" [disabled]="!confirmed()">Delete everything</button>
                <button type="button" class="row link center" (click)="closeDelete()">Cancel</button>
              </div>
            }
            @if (deleteError()) { <p class="small err" role="alert">{{ deleteError() }}</p> }
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .who { display: flex; align-items: center; gap: 14px; margin: 8px 16px 4px; }
    .who img, .avatar { width: 56px; height: 56px; border-radius: 50%; flex: none; }
    .avatar { display: grid; place-items: center; background: var(--plan-tint); color: var(--plan-ink); font-weight: 700; font-size: 22px; }
    .who div { display: flex; flex-direction: column; min-width: 0; }
    .who strong { font-size: 18px; color: var(--ink); }
    .who span { font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
    .inp { width: 55%; max-width: 260px; border: 0; background: var(--page); border-radius: 8px; padding: 8px 10px; font-size: 16px; color: var(--ink); text-align: right; }
    .at { color: var(--muted); margin-right: -8px; }
    .center { justify-content: center; }
    .strong { color: var(--plan); font-weight: 600; }
    .err { color: var(--danger); }
    .swatches { display: flex; gap: 3px; }
    .swatches i { width: 18px; height: 30px; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
    .swatches i:first-child { border-radius: 8px 4px 4px 8px; } .swatches i:last-child { border-radius: 4px 8px 8px 4px; }
    .row.danger { color: var(--danger); font-weight: 600; }
    .gone { margin: 0 0 8px; padding-left: 20px; font-size: 14px; display: grid; gap: 4px; }
    .inp.full { width: auto; max-width: none; display: block; margin: 6px 16px 12px; text-align: left; }
    .sheet > p, .sheet label, #del-d > p { margin: 0 16px 8px; }
  `],
})
export class ProfileComponent {
  readonly profiles = inject(ProfileService);
  private injector = inject(Injector);
  private planner = inject(PlannerService);
  private timer = inject(TimerService);
  private auth = inject(Auth);
  private fs = inject(Firestore);
  readonly theme = inject(ThemeService);
  readonly themes = THEMES;

  readonly profile = this.profiles.profile;
  readonly name = signal('');
  readonly username = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly deleting = signal(false);
  readonly confirmText = signal('');
  readonly progress = signal('');
  readonly deleteError = signal('');
  readonly confirmed = computed(() => {
    const u = this.profile()?.username;
    return !!u && this.confirmText().trim().replace(/^@/, '').toLowerCase() === u;
  });

  readonly initial = computed(() => (this.profile()?.displayName || '?').charAt(0).toUpperCase());
  readonly dirty = computed(() => {
    const p = this.profile();
    return !!p && (this.name().trim() !== p.displayName || this.username().trim() !== p.username);
  });
  readonly userError = computed(() => {
    const u = this.username().trim().replace(/^@/, '');
    return !u || USERNAME_RE.test(u) ? '' : 'Use 3–20 lowercase letters, numbers, dots or underscores.';
  });

  constructor() {
    // Back from "Confirm it's me": finish that sign-in and reopen the delete sheet.
    if (this.profiles.resumeDeleteAfterReauth()) {
      this.deleting.set(true);
      void this.profiles.finishReauth().catch((err) => this.deleteError.set(this.reason(err)));
    }
    void this.profiles.load().then((p) => { this.name.set(p.displayName); this.username.set(p.username); })
      .catch((err) => { console.error('Could not load the profile', err); this.error.set("Couldn't load your profile. Check your connection."); });
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }

  async save(e: Event): Promise<void> {
    e.preventDefault();
    const p = this.profile();
    if (!p || !this.dirty() || this.userError() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.saved.set(false);
    try {
      if (this.name().trim() !== p.displayName) await this.profiles.setDisplayName(this.name());
      if (this.username().trim() !== p.username) await this.profiles.setUsername(this.username());
      this.saved.set(true);
    } catch (err) {
      const msg = (err as Error).message;
      this.error.set(msg === 'taken' ? `@${this.username().trim()} is taken. Try another.`
        : msg === 'invalid' ? 'Use 3–20 lowercase letters, numbers, dots or underscores.'
        : "Couldn't save. Changing your username needs a connection.");
    } finally {
      this.busy.set(false);
    }
  }

  openDelete(): void {
    this.confirmText.set('');
    this.deleteError.set('');
    this.deleting.set(true);
  }

  closeDelete(): void {
    if (this.progress()) return; // Can't stop half-way.
    this.deleting.set(false);
  }

  async confirmIdentity(): Promise<void> {
    this.busy.set(true);
    this.deleteError.set('');
    try {
      await this.profiles.confirmIdentity();
    } catch (err) {
      this.deleteError.set(this.reason(err));
    } finally {
      this.busy.set(false);
    }
  }

  async deleteAll(): Promise<void> {
    if (!this.confirmed() || this.progress()) return;
    this.deleteError.set('');
    this.progress.set('Starting…');
    // Stop live listeners and sharing first, so nothing writes data back while it's being removed.
    this.planner.clear();
    this.timer.clear();
    const { FriendsService } = await import('../services/friends.service');
    this.injector.get(FriendsService).stop();
    try {
      await this.profiles.deleteAccount((step) => this.progress.set(step));
    } catch (err) {
      this.progress.set('');
      this.deleteError.set(this.reason(err));
    }
  }

  private reason(err: unknown): string {
    const msg = (err as Error)?.message, code = (err as { code?: string })?.code;
    if (msg === 'offline') return 'Deleting needs a connection. Try again when you are online.';
    if (msg === 'reauth' || code === 'auth/requires-recent-login') return "Please confirm it's you first, then try again.";
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
    return `Something went wrong${code ? ` (${code})` : ''}. Nothing more was deleted; try again.`;
  }

  signOut(): Promise<void> {
    return signOutEverywhereOnDevice(this.auth, this.fs);
  }
}
