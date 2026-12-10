# Plan & Done

Angular + Firebase daily journal, inspired by 75 Hard. The journal opens as two facing pages, each with its own calendar:

- **Plan** (left): a to-do list and notes for any day, e.g. tomorrow or next week.
- **Done** (right): tick off what you planned, tick your daily habits, add things you did that weren't planned, and write a reflection.

The Done calendar colors each day by daily habits (green: all, yellow: 3 or more, red: 2 or fewer). Friends can follow each other's daily habits; journal pages are private.

## Stack

- Angular 20 (standalone components, signals, lazy-loaded routes, functional guard)
- AngularFire: Firebase Auth + Firestore
- Karma/Jasmine (default setup, no tests written)

## Structure

```
src/app/
  components/
    month-calendar.ts   accessible month calendar (arrow-key navigation, per-day marks)
    page-styles.ts      styles shared by the Plan and Done pages
  pages/
    landing.ts          sign-in
    onboarding.ts       first run: pick daily habits
    journal.ts          /journal: the two-page spread, habit editor, save status
    plan-page.ts        left page: plan checklist + notes
    done-page.ts        right page: planned items, habits, extras, reflection
    task-edit.ts        edit daily habits
    friends.ts          search users, requests, friends' habit streaks
  services/
    journal.service.ts  journal entries (signal cache + Firestore writes)
    task.service.ts     profile, habits, habit logs, friends
    date-utils.ts       local YYYY-MM-DD helpers
    auth.guard.ts       blocks /journal and /friends when signed out
```

## Data model

Profile at `users/{uid}` (readable by any signed-in user, for friend search and habit streaks):

```ts
interface UserData {
  startDate: string;                              // YYYY-MM-DD; habit days before this aren't marked missed
  tasksConfig: { id: string; name: string }[];    // daily habits
  logs: Record<string, Record<string, boolean>>;  // logs[date][habitId]
  username?: string;
  displayName?: string;
  onboarded?: boolean;
}
```

Journal page at `users/{uid}/journal/{YYYY-MM-DD}` (owner only):

```ts
interface JournalEntry {
  plan: { id: string; text: string; done: boolean }[];
  planNotes: string;
  extras: { id: string; text: string }[];   // done but not planned
  reflection: string;
  updatedAt: string;
}
```

New users get 6 default habits and `onboarded: false`, which opens the onboarding step.

## Run

```bash
npm install
npm start          # http://localhost:4200
```

Firebase config is in `src/app/environments/environment.ts`.

## Known issues

- Rules in `firestore.rules` must be deployed: `firebase deploy --only firestore:rules`. Until they are, journal pages can't be loaded or saved. Signed-in users can read all profiles (needed for friend search), so private data belongs under `journal/`, not on the profile.
- `project_explanation.md` and `code_snippets.ts` describe an older version (DailyLog, ProgressChart, HttpClient backend). Out of date (they predate the journal too).
- No unit tests.
