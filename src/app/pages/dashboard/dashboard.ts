import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  RsvpRecord,
  SupabaseService,
  VoiceNoteRecord,
  WishRecord,
} from '../../services/supabase.service';

type DashboardTab = 'overview' | 'guests' | 'wishes' | 'voice';

@Component({
  selector: 'app-dashboard',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './dashboard.html',
})
export class DashboardComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);

  protected readonly activeTab = signal<DashboardTab>('overview');
  protected readonly loading = signal(true);
  protected readonly errorMsg = signal('');

  protected readonly rsvps = signal<RsvpRecord[]>([]);
  protected readonly wishes = signal<WishRecord[]>([]);
  protected readonly voiceNotes = signal<VoiceNoteRecord[]>([]);

  // Filters
  protected readonly guestSearch = signal('');
  protected readonly guestStatusFilter = signal<'all' | 'confirmed' | 'declined'>('all');
  protected readonly wishFilter = signal<'all' | 'approved' | 'hidden' | 'favorite'>('all');
  protected readonly wishSearch = signal('');

  // Add Guest modal/inline form
  protected showAddGuest = signal(false);
  protected newGuestName = '';
  protected newGuestPhone = '';
  protected newGuestCount = 2;
  protected newGuestStatus: 'confirmed' | 'declined' = 'confirmed';
  protected newGuestNote = '';

  // KPIs
  protected readonly confirmedHeadcount = computed(() =>
    this.rsvps()
      .filter((r) => r.status === 'confirmed')
      .reduce((sum, r) => sum + (r.guest_count || 0), 0)
  );
  protected readonly confirmedResponses = computed(
    () => this.rsvps().filter((r) => r.status === 'confirmed').length
  );
  protected readonly declinedResponses = computed(
    () => this.rsvps().filter((r) => r.status === 'declined').length
  );
  protected readonly approvedWishesCount = computed(
    () => this.wishes().filter((w) => w.is_approved).length
  );
  protected readonly totalVoiceDuration = computed(() => {
    const secs = this.voiceNotes().reduce((sum, n) => sum + (n.duration_seconds || 0), 0);
    return this.formatDuration(secs);
  });

  // Filtered lists
  protected readonly filteredRsvps = computed(() => {
    const q = this.guestSearch().trim().toLowerCase();
    const status = this.guestStatusFilter();
    return this.rsvps().filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (!q) return true;
      return (
        r.guest_name.toLowerCase().includes(q) ||
        (r.phone ?? '').toLowerCase().includes(q) ||
        (r.note ?? '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly filteredWishes = computed(() => {
    const q = this.wishSearch().trim().toLowerCase();
    const f = this.wishFilter();
    return this.wishes().filter((w) => {
      if (f === 'approved' && !w.is_approved) return false;
      if (f === 'hidden' && w.is_approved) return false;
      if (f === 'favorite' && !w.is_favorite) return false;
      if (!q) return true;
      return (
        w.guest_name.toLowerCase().includes(q) ||
        w.message.toLowerCase().includes(q)
      );
    });
  });

  constructor() {
    this.refreshAll();
  }

  protected async refreshAll(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');

    const [rsvpRes, wishRes, voiceRes] = await Promise.all([
      this.supabase.getAllRsvps(),
      this.supabase.getAllWishes(),
      this.supabase.getAllVoiceNotes(),
    ]);

    const firstErr = rsvpRes.error || wishRes.error || voiceRes.error;
    if (firstErr) {
      this.errorMsg.set(firstErr);
    }

    this.rsvps.set(rsvpRes.data);
    this.wishes.set(wishRes.data);
    this.voiceNotes.set(voiceRes.data);
    this.loading.set(false);
  }

  protected async signOut(): Promise<void> {
    await this.supabase.signOut();
    this.router.navigateByUrl('/login');
  }

  // --- Guests ---
  protected async addGuest(): Promise<void> {
    const name = this.newGuestName.trim();
    if (!name) return;

    const { error } = await this.supabase.submitRsvp({
      guest_name: name,
      phone: this.newGuestPhone,
      guest_count: Number(this.newGuestCount),
      status: this.newGuestStatus,
      note: this.newGuestNote,
    });
    if (error) {
      this.errorMsg.set(error);
      return;
    }

    this.newGuestName = '';
    this.newGuestPhone = '';
    this.newGuestCount = 2;
    this.newGuestStatus = 'confirmed';
    this.newGuestNote = '';
    this.showAddGuest.set(false);
    await this.refreshAll();
  }

  protected async toggleRsvpStatus(r: RsvpRecord): Promise<void> {
    const nextStatus = r.status === 'confirmed' ? 'declined' : 'confirmed';
    const nextCount = nextStatus === 'declined' ? 0 : Math.max(1, r.guest_count || 1);
    const { error } = await this.supabase.updateRsvp(r.id, {
      status: nextStatus,
      guest_count: nextCount,
    });
    if (!error) {
      this.rsvps.update((list) =>
        list.map((item) =>
          item.id === r.id ? { ...item, status: nextStatus, guest_count: nextCount } : item
        )
      );
    }
  }

  protected async deleteRsvp(id: string): Promise<void> {
    const { error } = await this.supabase.deleteRsvp(id);
    if (!error) {
      this.rsvps.update((list) => list.filter((r) => r.id !== id));
    }
  }

  protected exportGuestsCsv(): void {
    const rows = [
      ['Name', 'Phone', 'Status', 'Guest Count', 'Note', 'Submitted At'],
      ...this.rsvps().map((r) => [
        r.guest_name,
        r.phone ?? '',
        r.status,
        String(r.guest_count),
        r.note ?? '',
        r.created_at,
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amjad-noor-guests.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- Wishes ---
  protected async toggleWishApproved(w: WishRecord): Promise<void> {
    const next = !w.is_approved;
    const { error } = await this.supabase.updateWish(w.id, { is_approved: next });
    if (!error) {
      this.wishes.update((list) =>
        list.map((item) => (item.id === w.id ? { ...item, is_approved: next } : item))
      );
    }
  }

  protected async toggleWishFavorite(w: WishRecord): Promise<void> {
    const next = !w.is_favorite;
    const { error } = await this.supabase.updateWish(w.id, { is_favorite: next });
    if (!error) {
      this.wishes.update((list) =>
        list.map((item) => (item.id === w.id ? { ...item, is_favorite: next } : item))
      );
    }
  }

  protected async deleteWish(id: string): Promise<void> {
    const { error } = await this.supabase.deleteWish(id);
    if (!error) {
      this.wishes.update((list) => list.filter((w) => w.id !== id));
    }
  }

  // --- Voice Notes ---
  protected async toggleVoiceFavorite(n: VoiceNoteRecord): Promise<void> {
    const next = !n.is_favorite;
    const { error } = await this.supabase.updateVoiceNote(n.id, { is_favorite: next });
    if (!error) {
      this.voiceNotes.update((list) =>
        list.map((item) => (item.id === n.id ? { ...item, is_favorite: next } : item))
      );
    }
  }

  protected async deleteVoiceNote(n: VoiceNoteRecord): Promise<void> {
    const { error } = await this.supabase.deleteVoiceNote(n);
    if (!error) {
      this.voiceNotes.update((list) => list.filter((item) => item.id !== n.id));
    }
  }

  protected formatDuration(secs: number): string {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
}
