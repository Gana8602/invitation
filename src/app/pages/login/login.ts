import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="flex min-h-dvh items-center justify-center bg-[#f4ede6] px-4 py-12">
      <div class="w-full max-w-md rounded-2xl border border-[#8b6a3e]/25 bg-[#faf7f4] p-8 shadow-xl">
        <div class="mb-6 flex flex-col items-center text-center">
          <img src="assets/logo.webp" alt="Amjad & Noor" class="mb-3 w-16 select-none" />
          <h1 class="font-english-serif gold-gradient-text text-3xl font-bold">
            Amjad &amp; Noor
          </h1>
          <p class="font-english-sans mt-1 text-xs tracking-[0.18em] text-[#8b6a3e] uppercase">
            Wedding Dashboard Sign In
          </p>
        </div>

        <form (ngSubmit)="submit()" class="space-y-4">
          <div>
            <label class="mb-1 block text-xs font-semibold text-[#6d5439]">Email</label>
            <input
              type="email"
              [(ngModel)]="email"
              name="email"
              required
              placeholder="admin@example.com"
              class="w-full rounded-lg border border-[#8b6a3e]/30 bg-white px-3.5 py-2.5 text-sm text-[#6d5439] outline-none focus:border-[#7c5c33]"
            />
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold text-[#6d5439]">Password</label>
            <input
              type="password"
              [(ngModel)]="password"
              name="password"
              required
              placeholder="••••••••"
              class="w-full rounded-lg border border-[#8b6a3e]/30 bg-white px-3.5 py-2.5 text-sm text-[#6d5439] outline-none focus:border-[#7c5c33]"
            />
          </div>

          @if (errorMsg()) {
            <p class="rounded-lg bg-[#9b3b3b]/10 px-3 py-2 text-xs text-[#9b3b3b]">
              {{ errorMsg() }}
            </p>
          }

          <button
            type="submit"
            [disabled]="loading()"
            class="w-full cursor-pointer rounded-full bg-[#7c5c33] py-2.5 text-sm font-semibold text-white transition hover:bg-[#6d5439] disabled:opacity-60"
          >
            {{ loading() ? 'Signing in...' : 'Sign In' }}
          </button>
        </form>

        <div class="mt-6 text-center">
          <a routerLink="/" class="text-xs font-medium text-[#8b6a3e] hover:underline">
            ← Back to Invitation
          </a>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);

  protected email = '';
  protected password = '';
  protected readonly loading = signal(false);
  protected readonly errorMsg = signal('');

  protected async submit(): Promise<void> {
    this.errorMsg.set('');
    this.loading.set(true);
    const { error } = await this.supabase.signIn(this.email.trim(), this.password);
    this.loading.set(false);

    if (error) {
      this.errorMsg.set(error);
      return;
    }

    this.router.navigateByUrl('/dashboard');
  }
}
