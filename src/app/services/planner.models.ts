// Everything a user writes lives under users/{uid}/…, readable only by them.

export type Repeat = 'once' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
export type Status = 'did' | 'part' | 'no';
export type Kind = 'chore' | 'occasional';
export type TimerMode = 'pomodoro' | 'stopwatch';

export interface Item {
  id: string;
  text: string;
}

export interface Deadline {
  date: string;
  time: string | null;
  /** How long before the deadline to remind. */
  remind: 'none' | '1h' | '1d';
}

/** A Plan task: users/{uid}/tasks/{id}. One-off or repeating. */
export interface PlanTask {
  id: string;
  title: string;
  description: string;
  /** First (or only) day. null = Someday. */
  date: string | null;
  /** Start time 'HH:mm'. null = any time that day. */
  time: string | null;
  repeat: Repeat;
  /** Last day a repeating task happens. null = never ends. */
  until: string | null;
  deadline: Deadline | null;
  items: Item[];
  goalId: string | null;
  /** Set when the task came from an old daily habit; ticks are mirrored to the profile for friends. */
  habitId?: string | null;
  createdAt: number;
}

/** One day's ticks: users/{uid}/days/{YYYY-MM-DD}. */
export interface DayDoc {
  /** How each planned task went that day. */
  status: Record<string, Status>;
  /** Item ids ticked per task that day. */
  items: Record<string, string[]>;
  /** 0 Drained … 4 Great. */
  feeling: number | null;
}

/** Something done: users/{uid}/entries/{date}~{id}. */
export interface Entry {
  id: string;
  date: string;
  title: string;
  description: string;
  /** The Plan task this was time on, or null for an "other" task. */
  taskId: string | null;
  /** 'HH:mm', null when the times aren't known. */
  start: string | null;
  stop: string | null;
  kind: Kind | null;
  feeling: number | null;
  /** 1 easy … 5 hard. */
  difficulty: number | null;
  items: { id: string; text: string; done: boolean }[];
  /** Added afterwards (catch-up, time away), so the record stays honest. */
  loggedLate: boolean;
  mode: TimerMode | null;
  createdAt: number;
}

export interface Goal {
  id: string;
  scope: 'month' | 'year';
  /** 'YYYY-MM' or 'YYYY'. */
  period: string;
  text: string;
  done: boolean;
  /** Month goals: how many days of the linked tasks count as met. null = just tick it. */
  target?: number | null;
  /** Month goals: the yearly goal it feeds. */
  parentId?: string | null;
  createdAt: number;
}

/** An important event for the Week view. */
export interface EventItem {
  id: string;
  date: string;
  time: string | null;
  title: string;
}

/** Time away logged as one stretch. */
export interface Away {
  id: string;
  from: string;
  to: string;
  reason: string;
  note: string;
  /** Roughly how many days each repeating task still happened. */
  counts: Record<string, number>;
  /** Repeating tasks don't count as missed on these days. */
  pause: boolean;
  feeling: number | null;
}

export interface VisionTile {
  id: string;
  icon: string;
  label: string;
}

/** users/{uid}/vision/{YYYY} */
export interface Vision {
  statement: string;
  tiles: VisionTile[];
}

/** users/{uid}/meta/timer: the one running timer, so other devices can see it. */
export interface TimerState {
  title: string;
  taskId: string | null;
  startedAt: number;
  mode: TimerMode;
  minutes: number;
  pausedAt: number | null;
  pausedMs: number;
  /** Details typed before starting, copied onto the Done entry at Stop. */
  extra?: { description: string; kind: Kind | null; items: { id: string; text: string; done: boolean }[] } | null;
}

/** users/{uid}/meta/state */
export interface MetaState {
  lastSeen: string | null;
  seeded: boolean;
  /** Colour theme id (see ThemeService). */
  theme?: string;
}

export const AWAY_REASONS = ['Travel', 'Sick', 'Family', 'Break', 'Work trip', 'Other'];

export const FEELINGS = ['Drained', 'Low', 'Okay', 'Good', 'Great'];

export const REPEAT_LABELS: Record<Repeat, string> = {
  once: 'One-off', daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly',
};
