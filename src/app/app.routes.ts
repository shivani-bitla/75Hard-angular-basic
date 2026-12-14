import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { authGuard } from './services/auth.guard';

const page = (loadComponent: () => Promise<Type<unknown>>) => ({ loadComponent, canActivate: [authGuard] });

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/landing').then((m) => m.LandingComponent) },
  { path: 'day', ...page(() => import('./pages/day').then((m) => m.DayComponent)) },
  { path: 'day/:date', ...page(() => import('./pages/day').then((m) => m.DayComponent)) },
  { path: 'task/new', ...page(() => import('./pages/task-form').then((m) => m.TaskFormComponent)) },
  { path: 'task/:id/edit', ...page(() => import('./pages/task-form').then((m) => m.TaskFormComponent)) },
  { path: 'task/:id', ...page(() => import('./pages/task-detail').then((m) => m.TaskDetailComponent)) },
  { path: 'entry/:id', ...page(() => import('./pages/task-form').then((m) => m.TaskFormComponent)) },
  { path: 'focus', ...page(() => import('./pages/focus').then((m) => m.FocusComponent)) },
  { path: 'week', ...page(() => import('./pages/week').then((m) => m.WeekComponent)) },
  { path: 'month', ...page(() => import('./pages/month').then((m) => m.MonthComponent)) },
  { path: 'month/:month', ...page(() => import('./pages/month').then((m) => m.MonthComponent)) },
  { path: 'year', ...page(() => import('./pages/year').then((m) => m.YearComponent)) },
  { path: 'year/:year', ...page(() => import('./pages/year').then((m) => m.YearComponent)) },
  { path: 'catch-up/:date', ...page(() => import('./pages/catch-up').then((m) => m.CatchUpComponent)) },
  { path: 'away/new', ...page(() => import('./pages/away').then((m) => m.AwayComponent)) },
  { path: 'away/:id', ...page(() => import('./pages/away').then((m) => m.AwayComponent)) },
  { path: 'profile', ...page(() => import('./pages/profile').then((m) => m.ProfileComponent)) },
  { path: 'friends', ...page(() => import('./pages/friends').then((m) => m.FriendsComponent)) },
  // Old links.
  { path: 'journal', redirectTo: 'day' },
  { path: 'dashboard', redirectTo: 'day' },
  { path: '**', redirectTo: '' },
];
