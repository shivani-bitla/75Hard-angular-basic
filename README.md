# AllayDay

Angular + Firebase day planner (it started as a 75 Hard tracker). Each day is an hourly grid split into two columns:

- **Plan**: tasks with a start time (or "any time"). Tasks can be one-off or repeat (daily, weekdays, weekly, monthly), have a deadline, a checklist of items and a monthly goal.
- **Done**: what you actually did, with start and stop times. Entries come from the focus timer or are logged afterwards, with an optional feeling, difficulty and kind (chore / occasional).

Other views:

- **Week**: important events and deadlines for the next 3 weeks, and a summary of each day.
- **Month**: monthly goals (optionally counted from linked tasks) and a calendar.
- **Year**: a vision statement, a vision board of SVG tiles (photos are marked as a future paid "PLUS" feature) and yearly goals fed by month goals.
- **Focus timer**: Pomodoro (15–50 min) or stopwatch. It only starts on a planned task or a named "Other" task; Stop saves a Done entry and asks whether the task is finished.
- **Catch-up**: after 2+ days with nothing logged, "Welcome back" offers to fill them in day by day (no times needed, saved as "logged later") or as one stretch of time away.
- **Time away**: dates, reason, notes, rough counts for repeating tasks, and deadlines that fall inside. Repeating tasks pause, so those days don't count as missed. It can be set ahead of a trip.
- **Friends**: find people by username, send and accept requests. Each friend sees only what you allow: daily activity (on by default), what you did, habits, or monthly goals. Plans, notes and feelings stay private.

Phones get bottom tabs; screens 900px and wider get a left rail.

## Stack

- Angular 20 (standalone components, signals, lazy-loaded routes, functional guard)
- AngularFire: Firebase Auth + Firestore
- Karma/Jasmine (default setup, no tests written)

## Structure

```
src/app/
  app.ts                shell: tabs / rail, running-timer bar, save-error toast, Welcome back sheet
  components/
    account-menu.ts     header menu: Friends, Plan time away, Sign out
    feeling.ts          feeling faces and difficulty pickers
    focus-on-init.ts    moves focus into dialogs and new forms
    goal-sheet.ts       add / edit a month or year goal
    icon.ts             stroke icons
    month-calendar.ts   accessible month calendar (arrow-key navigation, per-day marks)
    phone-shot.ts       an app screenshot in a phone frame (landing page)
    spotlight.ts        landing-page feature: words beside a screenshot
    timeline.ts         places blocks on the hour grid, side by side when they overlap
  pages/
    landing.ts/.html/.css  /  public landing page; every button signs in with Google
    day.ts              /day/:date  Plan | Done hour grid
    task-form.ts        /task/new, /task/:id/edit, /entry/:id  (Plan / Done form)
    task-detail.ts      /task/:id   items, time tracked, notes, status
    focus.ts            /focus      timer
    week.ts, month.ts, year.ts
    catch-up.ts         /catch-up/:date?to=
    away.ts             /away/new, /away/:id
    friends.ts          find people, requests, friends' shared progress, per-friend access
  services/
    planner.models.ts   data types
    planner.service.ts  all planner data: signal cache, optimistic Firestore writes
    timer.service.ts    the one running timer (saved so a reload picks it up)
    friends.service.ts  friends, access per friend, publishing share summaries
    date-utils.ts       local YYYY-MM-DD / HH:mm helpers
    auth.guard.ts       blocks app pages when signed out
```

The landing page shows real screenshots from `public/landing/*.webp` (390 × 844 at 2×). Retake them
when those screens change.

## Data model

Profile at `users/{uid}` (readable by any signed-in user, for friend search and habit streaks): `username`, `displayName`, `startDate`, `tasksConfig` (old daily habits), `logs[date][habitId]`.

Planner data, owner only, under `users/{uid}/`:

| Path | What |
| --- | --- |
| `tasks/{id}` | Plan task: title, description, date (null = Someday), time, repeat, until, deadline, items, goalId |
| `days/{YYYY-MM-DD}` | That day's status per task (did / part / no), ticked items, day feeling |
| `entries/{YYYY-MM-DD}~{id}` | Done entry. The date prefix lets a month load with one range query |
| `goals/{id}` | Month or year goal, optional target days and parent yearly goal |
| `events/{id}` | Important events for the Week view |
| `away/{id}` | Time away |
| `vision/{YYYY}` | Vision statement and tiles |
| `meta/timer`, `meta/state` | Running timer; last day the app was opened (for catch-up) |

Friends, under `users/{uid}/`:

| Path | What |
| --- | --- |
| `friendRequests/{fromUid}` | Pending request; the sender creates it |
| `friends/{friendUid}` | Accepted friend. The other person can add themselves only when accepting a request |
| `access/{friendUid}` | What that friend may see: `{ activity, done, habits, goals }`. Owner only; the friend can read their own |
| `share/{part}` | Summaries of the last 28 days the owner's app publishes. A friend reads a part only while listed in `friends` and allowed in `access` |

Problem reports at `feedback/{id}` (top level): message, page, device, the last 50 errors and warnings,
the last 30 steps (pages opened and buttons tapped, by label; never field values), and an optional
screenshot as a small JPEG data URL. Anyone signed in can create one as themselves; nobody can read
them from the app. Read them in the Firebase console under Firestore → `feedback`. To get them in Google Drive as a
sheet (with screenshots in a folder), set up `tools/feedback-to-drive/` (see its README).

All dates are local `YYYY-MM-DD` strings and times local `HH:mm` strings.

## Accounts, profile and themes

There is no sign-up form. Firebase Auth creates the account the first time someone signs in with Google;
on that first load the app creates their public profile at `users/{uid}` and reserves a unique username
(the first part of their email, plus four digits if taken) at `usernames/{name}`. The Profile page
(avatar menu → Profile & theme) changes the name and username (a transaction reserves the new name and
releases the old one), switches the colour theme, and signs out.

**Your data.** Profile → Download my data saves a `.json` copy of the planner (tasks, days, entries,
goals, events, time away, vision boards and the theme; not friends, sharing or the profile). Bring in data
from a file adds such a copy to whichever account is signed in, so people can move to another account or
restore after deleting one. Items keep their ids, so importing the same copy twice doesn't duplicate, and
days and vision boards merge with what's there (`src/app/services/data-transfer.service.ts`).

**Deleting an account.** Profile → Delete my account and data. Firebase only deletes an account shortly
after a sign-in, so if the last one was over 5 minutes ago the person confirms with Google first (a
redirect on our own domain; the sheet reopens on return). They then type their username. The app stops
its listeners and sharing, removes them from friends' lists, deletes every collection under
`users/{uid}/`, releases the username, deletes the profile and then the Firebase Auth user, wipes the
on-device copy and returns to the landing page. Problem reports in `feedback` are kept. Friend requests
they had sent are cleared by the recipient's app the next time it lists requests.

Themes are sets of the colour tokens in `styles.css` (`src/app/services/theme.service.ts`): Classic and
Rose so far. The choice applies from the first frame (kept on the device) and is saved in `meta/state`, so
it follows the person to other devices. To add one, add an entry to `THEMES`; the palette picker artifact
produces the tokens.

## Sync, offline and saving

**Live listeners, not polling.** The planner subscribes to Firestore with `onSnapshot`: tasks, goals,
events, time away, vision, every month that has been opened (days and entries), and the focus timer
(`meta/timer`). Firestore pushes a change to every open device as soon as it's written, usually within
a second. Polling would only add cost (a read per collection per interval, changed or not) and delay
(up to the interval), so there is none. `meta/state` and the profile are read once, because only this
app writes them.

**On-device copy.** Firestore runs with `persistentLocalCache` (IndexedDB, shared across tabs). The app
opens from that copy, works offline, and the listeners correct it from the server once connected.

**Saving.** Every change is written straight away (no Save buttons to forget), first to the on-device
copy and then to the server. `commit()` in `planner.service.ts` waits for the server for at most 4 seconds
online, or not at all offline, so the screen never hangs; a change not yet confirmed counts as waiting.
Firestore keeps waiting changes in IndexedDB and sends them when the connection is back, even after the
app was closed and reopened. Only a refusal from the server (for example `permission-denied`) shows an
error.

**Coming back.** On the browser's `online` event, or on returning to the app after more than a minute
away (phones freeze background tabs), `resync()` restarts Firestore's connection so listeners catch up at
once instead of after its back-off, retries anything that failed to load, and waits for queued changes.
A pill at the top shows the state: offline (with how many changes are kept on the device), back online
and syncing, or changes still waiting with a **Sync now** button.

**Signing out** sends waiting changes (up to 3 seconds), signs out, clears the on-device copy so the next
person on that browser can't read it, and reloads.

**Signing in** disables the sign-in buttons until Firebase has restored any existing session, then covers
the page while a sign-in is under way, so repeat taps can't start a second sign-in or a redirect loop.

## Firestore rules

`firestore.rules` allows the owner to read and write the collections above. Deploy them before using this version, or saves will fail:

```
firebase deploy --only firestore:rules
```

## Not built yet

- Phone notifications for deadline reminders (needs a service worker and push setup). The "Remind me" choice is saved, and deadlines show on the Day and Week views.
- A watchOS app. It needs a native SwiftUI project built in Xcode on a Mac with an Apple Developer account.
- Photo tiles on the vision board (planned as a paid feature).

## Running

```
npm install
npm start        # http://localhost:4200
npm run build
```
