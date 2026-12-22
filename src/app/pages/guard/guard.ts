import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Html5Qrcode } from 'html5-qrcode';
import {
  GuardConfirmedGuest,
  GuardLookupResult,
  SupabaseService,
} from '../../services/supabase.service';

@Component({
  selector: 'app-guard',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="min-h-dvh bg-[#1c1814] px-4 py-6 text-[#faf7f4]">
      <div class="mx-auto max-w-md">
        <!-- Header -->
        <div class="mb-5 flex items-center justify-between">
          <div>
            <h1 class="text-lg font-bold text-[#e9dfd5]">Security Entry Scanner</h1>
            <p class="text-[11px] text-[#c8a26a]">
              @if (sessionToken()) {
                Signed in as {{ guardName() }}
              } @else {
                Amjad &amp; Noor Wedding · Guard Portal
              }
            </p>
          </div>
          @if (sessionToken()) {
            <button
              type="button"
              (click)="logout()"
              class="cursor-pointer rounded-full border border-[#c8a26a]/40 px-3 py-1 text-[11px] text-[#e9dfd5] hover:bg-white/10"
            >
              Sign Out
            </button>
          }
        </div>

        @if (!sessionToken()) {
          <!-- GUARD NAME + PIN LOGIN -->
          <div class="rounded-2xl border border-[#c8a26a]/30 bg-[#2a241e] p-6 shadow-xl">
            <h2 class="mb-1 text-center text-base font-bold text-[#e9dfd5]">Guard Sign In</h2>
            <p class="mb-4 text-center text-xs text-[#b59c7d]">
              Enter your guard name and PIN created by the host
            </p>

            <form (ngSubmit)="login()" class="space-y-3.5">
              <div>
                <label class="mb-1 block text-xs font-medium text-[#e9dfd5]">Guard Name</label>
                <input
                  type="text"
                  [(ngModel)]="loginName"
                  name="guardName"
                  required
                  placeholder="e.g. Gate 1 - Ahmed"
                  class="w-full rounded-lg border border-[#c8a26a]/30 bg-[#1c1814] px-3 py-2.5 text-sm text-white outline-none focus:border-[#c8a26a]"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-[#e9dfd5]">PIN</label>
                <input
                  type="password"
                  inputmode="numeric"
                  [(ngModel)]="loginPin"
                  name="guardPin"
                  required
                  placeholder="••••"
                  class="w-full rounded-lg border border-[#c8a26a]/30 bg-[#1c1814] px-3 py-2.5 text-sm text-white outline-none focus:border-[#c8a26a]"
                />
              </div>

              @if (loginError()) {
                <p class="rounded-lg bg-red-900/40 px-3 py-2 text-xs text-red-200">
                  {{ loginError() }}
                </p>
              }

              <button
                type="submit"
                [disabled]="loggingIn()"
                class="w-full cursor-pointer rounded-full bg-[#c8a26a] py-2.5 text-sm font-bold text-[#1c1814] transition hover:bg-[#d8b47f] disabled:opacity-60"
              >
                {{ loggingIn() ? 'Signing in...' : 'Start Scanner' }}
              </button>
            </form>
          </div>
        } @else {
          <!-- SCANNER WORKSPACE -->
          <div class="rounded-2xl border border-[#c8a26a]/30 bg-[#2a241e] p-4 shadow-xl">
            <div id="qr-reader" class="overflow-hidden rounded-xl bg-black"></div>

            <div class="mt-3 flex gap-2">
              @if (!scanning()) {
                <button
                  type="button"
                  (click)="startCamera()"
                  class="flex-1 cursor-pointer rounded-full bg-[#c8a26a] py-2 text-xs font-bold text-[#1c1814]"
                >
                  Open Camera Scanner
                </button>
              } @else {
                <button
                  type="button"
                  (click)="stopCamera()"
                  class="flex-1 cursor-pointer rounded-full border border-[#c8a26a]/50 py-2 text-xs font-semibold text-[#e9dfd5]"
                >
                  Pause Camera
                </button>
              }
            </div>

            @if (cameraError()) {
              <p class="mt-2 text-center text-xs text-amber-300">{{ cameraError() }}</p>
            }
          </div>

          <!-- SCAN RESULT PANEL -->
          @if (scanResult(); as res) {
            <div
              class="mt-4 rounded-2xl border p-5 text-center shadow-lg"
              [class.border-emerald-500]="res.status === 'valid'"
              [class.bg-emerald-950/80]="res.status === 'valid'"
              [class.border-red-500]="res.status !== 'valid'"
              [class.bg-red-950/80]="res.status !== 'valid'"
            >
              @if (res.status === 'valid') {
                <p class="text-xs font-bold tracking-widest text-emerald-300 uppercase">
                  Valid QR Pass ✓
                </p>
                <div class="mt-3 space-y-2 rounded-xl bg-black/30 p-3.5 text-left text-xs">
                  <div>
                    <p class="text-[10px] text-emerald-300 uppercase">Primary Guest · الضيف الرئيسي</p>
                    <p class="text-lg font-bold text-white" dir="auto">{{ res.primary_guest_name }}</p>
                    @if (res.phone) {
                      <p class="text-[11px] text-emerald-200">{{ res.phone }}</p>
                    }
                  </div>
                  <div class="border-t border-emerald-500/25 pt-2">
                    <p class="text-[10px] text-emerald-300 uppercase">
                      Number of Accompanying Guests · عدد المرافقين: {{ res.accompanying_guests?.length || 0 }}
                    </p>
                    @if (res.accompanying_guests && res.accompanying_guests.length > 0) {
                      <p class="mt-0.5 text-sm font-semibold text-white" dir="auto">
                        {{ res.accompanying_guests.join(' · ') }}
                      </p>
                    }
                  </div>
                  <div class="flex items-center justify-between border-t border-emerald-500/25 pt-2">
                    <span class="text-xs font-semibold text-emerald-300">Total · الإجمالي</span>
                    <span class="rounded-full bg-emerald-500 px-3 py-0.5 text-sm font-bold text-white">
                      {{ res.total_guests || 1 }}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  (click)="confirmEntry(res.qr_token!)"
                  [disabled]="confirming()"
                  class="mt-4 w-full cursor-pointer rounded-full bg-emerald-500 py-3 text-sm font-bold text-white shadow hover:bg-emerald-600 disabled:opacity-60"
                >
                  {{ confirming() ? 'Confirming...' : 'Confirm Entry (' + (res.total_guests || 1) + ') & Expire QR' }}
                </button>
                <button
                  type="button"
                  (click)="dismissAndResume()"
                  class="mt-2 w-full cursor-pointer text-xs text-emerald-200 underline"
                >
                  Cancel / Scan Next
                </button>
              } @else if (res.status === 'used') {
                <p class="text-xs font-bold tracking-widest text-red-300 uppercase">
                  Already Scanned / Expired ✕
                </p>
                <p class="mt-1 text-xl font-bold text-white" dir="auto">
                  {{ res.attendee_name }}
                </p>
                <p class="mt-1 text-xs text-red-200">
                  Used at {{ res.used_at | date:'short' }}
                  @if (res.used_by_guard) {
                    by {{ res.used_by_guard }}
                  }
                </p>
                <button
                  type="button"
                  (click)="dismissAndResume()"
                  class="mt-4 w-full cursor-pointer rounded-full bg-white/15 py-2 text-xs font-semibold text-white"
                >
                  Scan Next Guest
                </button>
              } @else {
                <p class="text-xs font-bold tracking-widest text-red-300 uppercase">
                  Invalid QR Code ✕
                </p>
                <p class="mt-1 text-xs text-red-200">{{ res.message }}</p>
                <button
                  type="button"
                  (click)="dismissAndResume()"
                  class="mt-4 w-full cursor-pointer rounded-full bg-white/15 py-2 text-xs font-semibold text-white"
                >
                  Scan Next Guest
                </button>
              }
            </div>
          }

          @if (confirmBanner()) {
            <div class="mt-4 rounded-xl border border-emerald-500/50 bg-emerald-900/50 px-4 py-3 text-center text-xs font-semibold text-emerald-200">
              {{ confirmBanner() }}
            </div>
          }

          <!-- HIDDEN CONFIRMED GUESTS LIST (manual backup toggle) -->
          <!-- <div class="mt-5">
            <button
              type="button"
              (click)="toggleBackupList()"
              class="w-full cursor-pointer rounded-xl border border-[#c8a26a]/30 bg-[#2a241e] px-4 py-2.5 text-xs font-semibold text-[#e9dfd5] hover:bg-[#352d25]"
            >
              {{ showGuestList() ? 'Hide Confirmed Guest List' : 'Show Hidden Confirmed Guest List (' + confirmedGuests().length + ')' }}
            </button>

            @if (showGuestList()) {
              <div class="mt-3 rounded-2xl border border-[#c8a26a]/25 bg-[#2a241e] p-3">
                <input
                  type="text"
                  [ngModel]="searchQuery()"
                  (ngModelChange)="searchQuery.set($event)"
                  placeholder="Search guest name..."
                  class="mb-2.5 w-full rounded-lg border border-[#c8a26a]/25 bg-[#1c1814] px-3 py-1.5 text-xs text-white outline-none"
                />
                <div class="max-h-72 space-y-2 overflow-y-auto">
                  @for (g of filteredGuests(); track g.qr_token) {
                    <div class="flex items-center justify-between rounded-lg bg-[#1c1814] px-3 py-2 text-xs">
                      <div>
                        <p class="font-semibold text-white" dir="auto">
                          {{ g.primary_guest_name }} ({{ g.total_guests || 1 }})
                        </p>
                        @if (g.accompanying_guests && g.accompanying_guests.length > 0) {
                          <p class="text-[10px] text-[#b59c7d]" dir="auto">
                            + {{ g.accompanying_guests.join(', ') }}
                          </p>
                        }
                      </div>
                      @if (g.is_used) {
                        <span class="rounded-full bg-red-900/50 px-2.5 py-0.5 text-[10px] font-bold text-red-200">
                          Entered
                        </span>
                      } @else {
                        <button
                          type="button"
                          (click)="manualConfirm(g)"
                          class="cursor-pointer rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
                        >
                          Confirm Entry
                        </button>
                      }
                    </div>
                  } @empty {
                    <p class="py-4 text-center text-xs text-[#b59c7d]">No confirmed guests found.</p>
                  }
                </div>
              </div>
            }
          </div> -->
        }
      </div>
    </div>
  `,
})
export class GuardComponent implements OnDestroy {
  private readonly supabase = inject(SupabaseService);

  protected loginName = '';
  protected loginPin = '';
  protected readonly loggingIn = signal(false);
  protected readonly loginError = signal('');

  protected readonly sessionToken = signal(sessionStorage.getItem('guard_session_token') || '');
  protected readonly guardName = signal(sessionStorage.getItem('guard_name') || '');

  protected readonly scanning = signal(false);
  protected readonly cameraError = signal('');
  protected readonly scanResult = signal<GuardLookupResult | null>(null);
  protected readonly confirming = signal(false);
  protected readonly confirmBanner = signal('');

  protected readonly showGuestList = signal(false);
  protected readonly confirmedGuests = signal<GuardConfirmedGuest[]>([]);
  protected readonly searchQuery = signal('');

  protected readonly filteredGuests = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.confirmedGuests();
    return this.confirmedGuests().filter(
      (g) =>
        g.attendee_name.toLowerCase().includes(q) ||
        g.primary_guest_name.toLowerCase().includes(q)
    );
  });

  private scanner: Html5Qrcode | null = null;

  constructor() {
    if (this.sessionToken()) {
      this.refreshGuestList();
    }
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  protected async login(): Promise<void> {
    this.loginError.set('');
    this.loggingIn.set(true);
    const res = await this.supabase.guardLogin(this.loginName, this.loginPin);
    this.loggingIn.set(false);

    if (!res.ok || !res.session_token) {
      this.loginError.set(res.error || 'Invalid guard credentials');
      return;
    }

    sessionStorage.setItem('guard_session_token', res.session_token);
    sessionStorage.setItem('guard_name', res.guard_name || this.loginName);
    this.sessionToken.set(res.session_token);
    this.guardName.set(res.guard_name || this.loginName);
    this.loginPin = '';
    await this.refreshGuestList();
    await this.startCamera();
  }

  protected async logout(): Promise<void> {
    await this.stopCamera();
    sessionStorage.removeItem('guard_session_token');
    sessionStorage.removeItem('guard_name');
    this.sessionToken.set('');
    this.guardName.set('');
    this.scanResult.set(null);
  }

  protected async startCamera(): Promise<void> {
    this.cameraError.set('');
    this.scanResult.set(null);
    this.confirmBanner.set('');

    try {
      if (!this.scanner) {
        this.scanner = new Html5Qrcode('qr-reader');
      }
      this.scanning.set(true);
      await this.scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          await this.handleScan(decodedText);
        },
        () => {}
      );
    } catch {
      this.scanning.set(false);
      this.cameraError.set(
        'Camera permission denied or unavailable. Use the hidden confirmed guest list below as backup.'
      );
    }
  }

  protected async stopCamera(): Promise<void> {
    if (this.scanner && this.scanning()) {
      try {
        await this.scanner.stop();
      } catch {}
    }
    this.scanning.set(false);
  }

  private async handleScan(qrToken: string): Promise<void> {
    await this.stopCamera();
    const res = await this.supabase.guardLookupQr(this.sessionToken(), qrToken);
    if (res.status === 'unauthorized') {
      await this.logout();
      this.loginError.set('Session expired. Please sign in again.');
      return;
    }
    this.scanResult.set(res);
  }

  protected async confirmEntry(qrToken: string): Promise<void> {
    this.confirming.set(true);
    const res = await this.supabase.guardConfirmEntry(this.sessionToken(), qrToken);
    this.confirming.set(false);

    if (!res.ok) {
      this.scanResult.set({ status: 'invalid', message: res.error || 'Could not confirm entry.' });
      return;
    }

    this.scanResult.set(null);
    this.confirmBanner.set(`✓ Entry confirmed for ${res.attendee_name}. QR pass expired.`);
    await this.refreshGuestList();
    setTimeout(() => this.confirmBanner.set(''), 4000);
  }

  protected async dismissAndResume(): Promise<void> {
    this.scanResult.set(null);
    await this.startCamera();
  }

  protected async toggleBackupList(): Promise<void> {
    const next = !this.showGuestList();
    this.showGuestList.set(next);
    if (next) {
      await this.refreshGuestList();
    }
  }

  protected async manualConfirm(g: GuardConfirmedGuest): Promise<void> {
    await this.confirmEntry(g.qr_token);
  }

  private async refreshGuestList(): Promise<void> {
    const list = await this.supabase.guardListConfirmed(this.sessionToken());
    this.confirmedGuests.set(list);
  }
}
