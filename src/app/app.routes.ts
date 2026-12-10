import { Routes } from '@angular/router';
import { authGuard } from './services/auth.guard';

export const routes: Routes = [
  { 
    path: '', 
    loadComponent: () => import('./pages/landing').then(m => m.LandingComponent) 
  },
  { 
    path: 'journal', 
    loadComponent: () => import('./pages/journal').then(m => m.JournalComponent),
    canActivate: [authGuard]   
  },
  // Old link from the 75-day dashboard.
  { path: 'dashboard', redirectTo: 'journal' },
  { 
    path: 'friends', 
    loadComponent: () => import('./pages/friends').then(m => m.FriendsComponent),
    canActivate: [authGuard]
  },
  { 
    path: '**', 
    redirectTo: '' 
  }
];