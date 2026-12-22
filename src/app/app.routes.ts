import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/invitation/invitation').then((m) => m.InvitationComponent),
  },
  {
    path: 'pass/:token',
    loadComponent: () => import('./pages/pass/pass').then((m) => m.PassComponent),
  },
  {
    path: 'guard',
    loadComponent: () => import('./pages/guard/guard').then((m) => m.GuardComponent),
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.LoginComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/dashboard/dashboard').then((m) => m.DashboardComponent),
  },
  { path: '**', redirectTo: '' },
];
