import { Component, Injector, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth, user } from '@angular/fire/auth';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { IconComponent } from './components/icon';
import { FocusOnInitDirective } from './components/focus-on-init';
import { PlannerService } from './services/planner.service';
import { TimerService } from './services/timer.service';
import type { FriendsService } from './services/friends.service';
import { DiagnosticsService } from './services/diagnostics.service';
import { ThemeService } from './services/theme.service';
import { ReportComponent } from './components/report';
import { fmtClock, fmtTime, hhmmFromDate, longDate, todayStr } from './services/date-utils';

const TABS = [
  { path: '/day', label: 'Day', icon: 'day' },
  { path: '/week', label: 'Week', icon: 'week' },
  { path: '/month', label: 'Month', icon: 'month' },
  { path: '/year', label: 'Year', icon: 'year' },
];

/** Screens that take the whole page, like a sheet: no tabs or timer bar. */
const FULL_SCREEN = /^\/(task\/new|task\/[^/]+\/edit|entry\/|catch-up|away|$)/;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, FocusOnInitDirective, ReportComponent],
  template: `
    <a class="skip visually-hidden-focusable" href="#main">Skip to content</a>
    @if (chrome()) {
      <nav class="tabs" aria-label="Views">
        <span class="brand">AllayDay</span>
        @for (t of tabs; track t.path) {
          <a [routerLink]="t.path" routerLinkActive="on" ariaCurrentWhenActive="page">
            <span class="pill"><app-icon [name]="t.icon" /></span>{{ t.label }}
          </a>
        }
        <a class="rail-only" routerLink="/friends" routerLinkActive="on" ariaCurrentWhenActive="page">
          <span class="pill"><app-icon name="people" /></span>Friends
        </a>
        <button type="button" class="rail-only report-link" (click)="diag.reportOpen.set(true)">
          <span class="pill"><app-icon name="report" /></span>Report a problem
        </button>
      </nav>
    }

    @if (planner.loading() > 0 && planner.ready()) { <div class="progress" role="progressbar" aria-label="Loading"></div> }

    <main id="main" [class.with-chrome]="chrome()" [class.with-bar]="chrome() && showBar()">
      @if (authPending() && !isLanding()) {
        <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Signing you in…</div>
      } @else if (signedIn() && !planner.ready() && !isLanding()) {
        <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading your planner…</div>
      } @else {
        <router-outlet />
      }
    </main>

    @if (chrome() && showBar()) {
      <div class="bar" role="region" aria-label="Running timer">
        <a routerLink="/focus" class="bar-main">
          <span class="pulse" [class.paused]="timer.paused()" aria-hidden="true"></span>
          <span class="bar-text">
            <strong>{{ timer.state()!.title }}</strong>
            <span>{{ barSub() }}</span>
          </span>
        </a>
        <button type="button" class="bar-stop" (click)="stop()">
          <app-icon name="stop" [size]="12" [fill]="true" />Stop
        </button>
      </div>
    }

    @if (showReportButton()) {
      <button type="button" class="report-fab report-ui" [class.chrome]="chrome()" [class.lift]="chrome() && showBar()"
        (click)="diag.reportOpen.set(true)" aria-label="Report a problem"><app-icon name="report" [size]="20" /></button>
    }
    <app-report [context]="reportContext()" />

    @if (signedIn() && !planner.online()) {
      <div class="net" role="status">Offline · {{ waitingText() || 'changes' }} kept on this device, sent when you're back</div>
    } @else if (planner.syncing()) {
      <div class="net" role="status"><span class="spinner" aria-hidden="true"></span>Back online · syncing{{ waitingText() ? ' ' + waitingText() : '' }}…</div>
    } @else if (signedIn() && waitingText()) {
      <div class="net" role="status"><span class="spinner" aria-hidden="true"></span>{{ waitingText() }} waiting to sync
        <button type="button" (click)="planner.resync()">Sync now</button></div>
    }

    @if (planner.saveError(); as err) {
      <div class="toast" role="alert">
        <span>{{ err }}</span>
        <button type="button" (click)="planner.saveError.set(null)">Dismiss</button>
      </div>
    }

    @if (gap(); as g) {
      <div class="sheet-backdrop">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="back-title" (keydown.escape)="gap.set(null)">
          <div class="grab" aria-hidden="true"></div>
          <h2 id="back-title">Welcome back</h2>
          <p>Nothing was logged from {{ long(g[0]) }} to {{ long(g[1]) }}. How do you want to fill that in?</p>
          <div class="group">
            <button type="button" class="row link" (click)="catchUp('days', g)" appFocusOnInit>
              <span class="row-icon" style="background: var(--plan)"><app-icon name="list" [size]="18" /></span>
              <span class="grow"><span class="label">Day by day</span><span class="sub">Tick what you did. No times needed.</span></span>
              <app-icon name="next" [size]="16" />
            </button>
            <button type="button" class="row link" (click)="catchUp('away', g)">
              <span class="row-icon" style="background: var(--warn)"><app-icon name="plane" [size]="18" /></span>
              <span class="grow"><span class="label">As one stretch of time away</span><span class="sub">Travel, sick, a break. Rough counts are fine.</span></span>
              <app-icon name="next" [size]="16" />
            </button>
            <button type="button" class="row link" (click)="gap.set(null)">
              <span class="row-icon" style="background: #9ca3af"><app-icon name="close" [size]="18" /></span>
              <span class="grow"><span class="label">Leave it blank</span><span class="sub">You can still catch up from any day later.</span></span>
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: block; min-height: 100vh; }
    .skip:focus { position: fixed; top: 8px; left: 8px; z-index: 100; background: #fff; padding: 8px 12px; border-radius: 8px; }
    .visually-hidden-focusable:not(:focus) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    main.with-chrome { padding-bottom: calc(var(--tabs-h) + 16px); }
    main.with-bar { padding-bottom: calc(var(--tabs-h) + 84px); }
    .tabs {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; height: var(--tabs-h);
      padding-bottom: env(safe-area-inset-bottom); background: #fff; border-top: 1px solid var(--line);
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .tabs a {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
      text-decoration: none; color: var(--muted); font-size: 12px; font-weight: 500;
    }
    .tabs a.on { color: var(--plan); font-weight: 600; }
    .pill { padding: 3px 16px; border-radius: 999px; display: grid; }
    .tabs a.on .pill { background: var(--plan-tint); }
    .brand, .rail-only { display: none !important; }
    .report-fab {
      position: fixed; left: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); z-index: 18; width: 44px; height: 44px;
      border-radius: 50%; border: 1px solid var(--line); background: rgba(255,255,255,.92); color: var(--muted);
      display: grid; place-items: center; box-shadow: 0 3px 10px rgba(0,0,0,.12);
    }
    .report-fab.chrome { bottom: calc(var(--tabs-h) + 16px); }
    .report-fab.lift { bottom: calc(var(--tabs-h) + 82px); }
    .report-link { margin-top: auto; border: 0; background: none; color: var(--muted); }
    .bar {
      position: fixed; left: 12px; right: 12px; bottom: calc(var(--tabs-h) + 10px); z-index: 19; height: 58px;
      border-radius: 16px; background: var(--done-ink); color: #fff; display: flex; align-items: center;
      box-shadow: 0 6px 16px rgba(0,0,0,.18);
    }
    .bar-main { flex: 1; min-width: 0; height: 100%; display: flex; align-items: center; gap: 10px; padding-left: 14px; color: #fff; text-decoration: none; }
    .bar-text { display: flex; flex-direction: column; min-width: 0; }
    .bar-text strong { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bar-text span { font-size: 12px; color: #a7f3d0; }
    .pulse { width: 10px; height: 10px; flex: none; border-radius: 50%; background: #4ade80; box-shadow: 0 0 0 4px rgba(74,222,128,.25); }
    .pulse.paused { background: #fbbf24; box-shadow: 0 0 0 4px rgba(251,191,36,.25); }
    .bar-stop { height: 40px; margin-right: 8px; padding: 0 14px; border: 0; border-radius: 20px; background: #fff; color: var(--done-ink); display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; }
    @media (min-width: 900px) {
      .tabs {
        top: 0; right: auto; width: 220px; height: auto; border-top: 0; border-right: 1px solid var(--line);
        display: flex; flex-direction: column; gap: 4px; padding: 20px 12px;
      }
      .brand { display: block !important; font-weight: 700; font-size: 17px; color: var(--ink); padding: 0 12px 16px; }
      .rail-only { display: flex !important; }
      .report-fab.chrome { display: none; }
      .report-link { align-items: center; gap: 4px; font-size: 15px; padding: 4px; border-radius: 12px; text-align: left; }
      .tabs a { flex-direction: row; justify-content: flex-start; gap: 4px; font-size: 15px; padding: 4px; border-radius: 12px; }
      .tabs a.on { background: var(--plan-tint); }
      .tabs a.on .pill { background: none; }
      .pill { padding: 6px 10px; }
      main.with-chrome, main.with-bar { margin-left: 220px; padding-bottom: 32px; }
      main.with-bar { padding-bottom: 96px; }
      .bar { left: 244px; right: 24px; bottom: 20px; max-width: 640px; }
      .toast { bottom: 96px; }
    }
  `],
})
export class App {
  private auth = inject(Auth);
  private router = inject(Router);
  readonly planner = inject(PlannerService);
  readonly timer = inject(TimerService);
  private injector = inject(Injector);
  /** Loaded after sign-in, so its code isn't in the first download. */
  private friends: FriendsService | null = null;
  /** Created at start so errors and steps are recorded from the first moment. */
  readonly diag = inject(DiagnosticsService);
  /** Applies the saved colour theme from the first frame. */
  private theme = inject(ThemeService);
  readonly tabs = TABS;

  /** undefined until Firebase has restored (or ruled out) a session. */
  private readonly currentUser = toSignal(user(this.auth), { initialValue: undefined });
  readonly authPending = computed(() => this.currentUser() === undefined);
  readonly signedIn = computed(() => !!this.currentUser());
  private readonly url = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map((e) => (e as NavigationEnd).urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  readonly isLanding = computed(() => this.url().split('?')[0] === '/');
  readonly chrome = computed(() => this.signedIn() && !FULL_SCREEN.test(this.url().split('?')[0]));
  readonly showReportButton = computed(() =>
    this.signedIn() && !this.isLanding() && !this.url().startsWith('/focus') && !this.diag.reportOpen(),
  );
  readonly reportContext = computed(() => ({
    plannerReady: this.planner.ready(),
    timerRunning: this.timer.running(),
    lastToast: this.planner.saveError(),
  }));
  /** "3 changes" saved on the device but not yet confirmed by the server. */
  readonly waitingText = computed(() => {
    const n = this.planner.pending();
    if (n > 0) return `${n} change${n === 1 ? '' : 's'}`;
    return this.planner.queuedFromBefore() ? 'saved changes' : '';
  });
  readonly showBar = computed(() => this.timer.running() && !this.url().startsWith('/focus'));
  readonly gap = signal<[string, string] | null>(null);

  readonly barSub = computed(() => {
    const s = this.timer.state();
    if (!s) return '';
    const started = `Started ${fmtTime(hhmmFromDate(new Date(s.startedAt)))}`;
    if (this.timer.paused()) return `${started} · Paused`;
    if (s.mode === 'stopwatch') return `${started} · ${fmtClock(this.timer.elapsedMs())}`;
    return this.timer.timesUp()
      ? `Time's up · +${fmtClock(-this.timer.remainingMs())}`
      : `${started} · ${fmtClock(this.timer.remainingMs())} left`;
  });

  constructor() {
    effect(() => {
      if (this.currentUser()) void this.start();
      else if (this.currentUser() === null) {
        this.friends?.stop();
        this.planner.clear();
        this.timer.clear();
      }
    });
  }

  private async start(): Promise<void> {
    await Promise.all([this.planner.init(), this.timer.load()]);
    void import('./services/friends.service').then(({ FriendsService }) => {
      this.friends = this.injector.get(FriendsService);
      return this.friends.start();
    }).catch((err) => console.error('Could not start sharing', err));
    const today = todayStr();
    if (this.planner.meta().lastSeen === today) return;
    const gap = await this.planner.findGap(today);
    if (gap && !this.url().startsWith('/catch-up') && !this.url().startsWith('/away')) this.gap.set(gap);
    await this.planner.saveMeta({ lastSeen: today });
  }

  long(d: string): string {
    return longDate(d).replace(/, \d{4}$/, '');
  }

  catchUp(how: 'days' | 'away', [from, to]: [string, string]): void {
    this.gap.set(null);
    if (how === 'days') this.router.navigate(['/catch-up', from], { queryParams: { to } });
    else this.router.navigate(['/away/new'], { queryParams: { from, to } });
  }

  async stop(): Promise<void> {
    const entry = await this.timer.stop();
    if (entry) this.router.navigate(['/focus'], { queryParams: { saved: entry.id } });
  }
}
