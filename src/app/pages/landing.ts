import { Component, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { Auth, GoogleAuthProvider, getRedirectResult, signInWithPopup, signInWithRedirect, user } from '@angular/fire/auth';
import { take } from 'rxjs';
import { IconComponent } from '../components/icon';
import { PhoneShotComponent } from '../components/phone-shot';
import { Spotlight, SpotlightComponent } from '../components/spotlight';

/** The big feature blocks: text on one side, a real screenshot of the app on the other. */
const SPOTLIGHTS: Spotlight[] = [
  {
    tag: 'Focus timer',
    title: 'Start a timer, and the log writes itself.',
    text: 'Pick a task and run a 25-minute countdown or a stopwatch. When you stop, the time lands in Done with when you started and stopped. Nothing else is ticked off for you.',
    img: 'focus',
    alt: 'The focus timer counting down 14:28 of a 25-minute session for "Write the proposal", with Pause and Stop & save buttons.',
  },
  {
    tag: 'Month',
    title: 'A few goals a month, counted for you.',
    text: 'Link a goal to a repeating task, and each time you do the task the goal moves. The calendar shows which days you got things done.',
    img: 'month',
    alt: 'The Month view: the goals "Send the proposal" and "Walk 20 days" at 4 of 20, above a December calendar with done days in green.',
  },
  {
    tag: 'Year',
    title: 'A year you can picture.',
    text: 'Write one line about what this year is for, pin the big things to a vision board, and let month goals add up to the yearly ones.',
    img: 'year',
    alt: 'The Year view: a vision statement, vision board tiles such as Run a 10K, 24 books and See Japan, and two yearly goals.',
  },
  {
    tag: 'Coming back',
    title: 'Missed a few days? Pick up where you are.',
    text: 'After a trip or a rough week, AllayDay asks how to fill the gap: tick off what you did day by day, call it time away, or leave it blank. No broken streak is waiting for you.',
    img: 'welcome',
    alt: 'The Welcome back sheet: nothing was logged from December 5 to 9, with the choices Day by day, As one stretch of time away, and Leave it blank.',
  },
];

const EXTRAS = [
  { icon: 'week', title: 'The week ahead', text: 'Events and deadlines for the coming days, in one list sorted by date.' },
  { icon: 'repeat', title: 'Repeats that fit', text: 'Daily, on weekdays, weekly or monthly, with an end date when you need one.' },
  { icon: 'list', title: 'Checklists', text: 'Break a task into steps and tick them off as you go.' },
  { icon: 'sun', title: 'How it felt', text: 'Note how a task felt and how hard it was, so the hard days make sense later.' },
  { icon: 'plane', title: 'Time away', text: 'Plan a trip or a break ahead. Repeating tasks pause until you are back.' },
  { icon: 'people', title: 'Friends', text: 'Share your daily habits with friends and keep each other going.' },
];

const STEPS = [
  { title: 'Plan', text: 'The night before or with your coffee, put a few things on the day. Leave the rest for any time.' },
  { title: 'Do', text: "Tick tasks off, run the timer, and log what came up that you didn't plan." },
  { title: 'Look back', text: 'Week, Month and Year show where the time went and how your goals are moving.' },
];

/** Remembers across the Google redirect that a sign-in is in progress. */
function storage(op: 'get' | 'set' | 'clear'): boolean {
  try {
    if (op === 'set') sessionStorage.setItem('signingIn', '1');
    if (op === 'clear') sessionStorage.removeItem('signingIn');
    return sessionStorage.getItem('signingIn') === '1';
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [NgTemplateOutlet, IconComponent, PhoneShotComponent, SpotlightComponent],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
})
export class LandingComponent {
  private auth = inject(Auth);
  private router = inject(Router);
  /** Signing in: buttons are disabled and a blocker covers the page so repeat taps can't start a second sign-in. */
  readonly busy = signal(false);
  /** Until Firebase says whether someone is already signed in, sign-in buttons stay disabled. */
  readonly checking = signal(true);
  readonly error = signal('');
  readonly spotlights = SPOTLIGHTS;
  readonly extras = EXTRAS;
  readonly steps = STEPS;
  readonly year = new Date().getFullYear();

  constructor() {
    // Signed-in people came for their planner, not the pitch.
    user(this.auth).pipe(take(1)).subscribe((u) => {
      this.checking.set(false);
      if (u) { this.busy.set(true); void this.router.navigate(['/day']); }
    });
    if (new URLSearchParams(location.search).get('deleted') === '1') {
      this.error.set('Your account and all its data were deleted.');
      history.replaceState(null, '', '/');
    }
    // Back from a Google redirect: show we're working on it, then finish signing in.
    if (storage('get')) this.busy.set(true);
    getRedirectResult(this.auth)
      .then((result) => { if (result?.user) this.router.navigate(['/day']); })
      .catch((e) => this.fail(e))
      .finally(() => { storage('clear'); if (!this.auth.currentUser) this.busy.set(false); });
  }

  async login() {
    if (this.busy() || this.checking()) return; // Ignore repeat taps while a sign-in is under way.
    this.busy.set(true);
    this.error.set('');
    const provider = new GoogleAuthProvider();
    let leaving = false;
    try {
      // Where the sign-in handler is on our own domain, a full-page redirect is the
      // most reliable flow (popups fail in in-app browsers such as the one in Claude
      // or Instagram). Elsewhere (previews, localhost) the handler is on another
      // domain, where Safari blocks redirect sign-in, so use a popup there.
      if (this.auth.config.authDomain === location.hostname) {
        storage('set');
        leaving = true; // Keep the page blocked until the browser has left for Google.
        await signInWithRedirect(this.auth, provider);
        return;
      }
      const result = await signInWithPopup(this.auth, provider);
      if (result.user) { leaving = true; void this.router.navigate(['/day']); }
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(code)) {
        storage('set');
        leaving = true;
        await signInWithRedirect(this.auth, provider).catch((err) => { leaving = false; this.fail(err); });
        return;
      }
      leaving = false;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') this.fail(e);
    } finally {
      if (!leaving) this.busy.set(false);
    }
  }

  private fail(e: unknown) {
    const code = (e as { code?: string }).code;
    console.error('Sign-in failed', e);
    this.error.set(`Couldn't sign in${code ? ` (${code})` : ''}. Please try again.`);
  }
}
