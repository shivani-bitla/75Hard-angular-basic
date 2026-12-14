import { Component, computed, inject, signal } from '@angular/core';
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
        </div>
      }
    </div>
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
  `],
})
export class ProfileComponent {
  private profiles = inject(ProfileService);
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

  signOut(): Promise<void> {
    return signOutEverywhereOnDevice(this.auth, this.fs);
  }
}
