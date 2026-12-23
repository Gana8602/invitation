import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import * as XLSX from 'xlsx';
import {
  ActivityLogRecord,
  AdminProfile,
  GuardRecord,
  InvitationRecord,
  QrPassRecord,
  SupabaseService,
  VoiceNoteRecord,
  WishRecord,
} from '../../services/supabase.service';

type DashboardTab = 'overview' | 'invitations' | 'guards' | 'logs' | 'wishes' | 'voice';
type InviteFilter = 'all' | 'created' | 'sent' | 'not_opened' | 'opened' | 'requested' | 'confirmed';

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
  protected readonly noticeMsg = signal('');
  protected readonly adminEmail = signal('');
  protected readonly adminProfile = signal<AdminProfile | null>(null);
  protected readonly importingExcel = signal(false);

  protected readonly invitations = signal<InvitationRecord[]>([]);
  protected readonly qrPasses = signal<QrPassRecord[]>([]);
  protected readonly guards = signal<GuardRecord[]>([]);
  protected readonly logs = signal<ActivityLogRecord[]>([]);
  protected readonly wishes = signal<WishRecord[]>([]);
  protected readonly voiceNotes = signal<VoiceNoteRecord[]>([]);

  // Invitation creation form (Main Guest + Companions = Total)
  protected newInvName = '';
  protected newInvPhone = '';
  protected newInvCompanions = 0;
  protected readonly creatingInv = signal(false);

  // Filters
  protected readonly invSearch = signal('');
  protected readonly invFilter = signal<InviteFilter>('all');
  protected readonly logSearch = signal('');
  protected readonly logActionFilter = signal('all');
  protected readonly wishFilter = signal<'all' | 'approved' | 'hidden' | 'favorite'>('all');
  protected readonly wishSearch = signal('');

  // Guard creation form
  protected newGuardName = '';
  protected newGuardPin = '';
  protected readonly creatingGuard = signal(false);

  // KPIs: 1 row (main guest + companions) = 1 invitation count
  protected readonly inviteQuota = computed(() => this.adminProfile()?.invite_quota ?? 50);
  protected readonly usedSeats = computed(() => this.invitations().length);
  protected readonly balanceSeats = computed(() =>
    Math.max(0, this.inviteQuota() - this.usedSeats())
  );
  protected readonly sentCount = computed(
    () => this.invitations().filter((i) => i.sent_at !== null || i.status !== 'created').length
  );
  protected readonly openedCount = computed(
    () => this.invitations().filter((i) => i.opened_at !== null).length
  );
  protected readonly notOpenedCount = computed(
    () => this.invitations().filter((i) => i.status === 'sent' && !i.opened_at).length
  );
  protected readonly requestedCount = computed(
    () => this.invitations().filter((i) => i.status === 'requested').length
  );
  protected readonly confirmedCount = computed(
    () => this.invitations().filter((i) => i.status === 'confirmed').length
  );
  protected readonly confirmedPeopleCount = computed(() =>
    this.invitations()
      .filter((i) => i.status === 'confirmed')
      .reduce((sum, i) => sum + (i.attendee_names?.length || i.requested_count || 1), 0)
  );
  protected readonly totalPassesCount = computed(() => this.qrPasses().length);
  protected readonly checkedInCount = computed(
    () => this.qrPasses().filter((p) => p.is_used).length
  );
  protected readonly totalVoiceDuration = computed(() => {
    const secs = this.voiceNotes().reduce((sum, n) => sum + (n.duration_seconds || 0), 0);
    return this.formatDuration(secs);
  });

  // Filtered lists
  protected readonly filteredInvitations = computed(() => {
    const q = this.invSearch().trim().toLowerCase();
    const f = this.invFilter();
    return this.invitations().filter((i) => {
      if (f === 'created' && i.status !== 'created') return false;
      if (f === 'sent' && !i.sent_at && i.status === 'created') return false;
      if (f === 'not_opened' && !(i.status === 'sent' && !i.opened_at)) return false;
      if (f === 'opened' && !i.opened_at) return false;
      if (f === 'requested' && i.status !== 'requested') return false;
      if (f === 'confirmed' && i.status !== 'confirmed') return false;
      if (!q) return true;
      return (
        i.primary_guest_name.toLowerCase().includes(q) ||
        i.phone.toLowerCase().includes(q) ||
        (i.attendee_names ?? []).some((n) => n.toLowerCase().includes(q))
      );
    });
  });

  protected readonly filteredLogs = computed(() => {
    const q = this.logSearch().trim().toLowerCase();
    const a = this.logActionFilter();
    return this.logs().filter((l) => {
      if (a !== 'all' && l.action !== a) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        (l.target_name ?? '').toLowerCase().includes(q) ||
        (l.details ?? '').toLowerCase().includes(q)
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
    this.supabase.getSession().then((s) => this.adminEmail.set(s?.user.email || ''));
    this.refreshAll();
  }

  protected async refreshAll(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');

    const [profile, invRes, passRes, guardRes, logRes, wishRes, voiceRes] = await Promise.all([
      this.supabase.getMyAdminProfile(),
      this.supabase.getAllInvitations(),
      this.supabase.getAllQrPasses(),
      this.supabase.getAllGuards(),
      this.supabase.getActivityLogs(),
      this.supabase.getAllWishes(),
      this.supabase.getAllVoiceNotes(),
    ]);
    this.adminProfile.set(profile);

    const firstErr =
      invRes.error ||
      passRes.error ||
      guardRes.error ||
      logRes.error ||
      wishRes.error ||
      voiceRes.error;
    if (firstErr) {
      this.errorMsg.set(firstErr);
    }

    this.invitations.set(invRes.data);
    this.qrPasses.set(passRes.data);
    this.guards.set(guardRes.data);
    this.logs.set(logRes.data);
    this.wishes.set(wishRes.data);
    this.voiceNotes.set(voiceRes.data);
    this.loading.set(false);
  }

  protected async signOut(): Promise<void> {
    await this.supabase.signOut();
    this.router.navigateByUrl('/login');
  }

  protected baseUrl(): string {
    return typeof window !== 'undefined' ? window.location.origin : '';
  }

  protected guardScannerUrl(): string {
    return `${this.baseUrl()}/guard`;
  }

  protected async copyGuardLink(): Promise<void> {
    await navigator.clipboard?.writeText(this.guardScannerUrl());
    this.showNotice('Guard scanner link copied to clipboard!');
  }

  // --- Invitations Workflow ---
  protected newInvTotal(): number {
    return 1 + Math.max(0, Number(this.newInvCompanions) || 0);
  }

  protected async createInvitation(sendImmediately = false): Promise<void> {
    this.errorMsg.set('');
    const name = this.newInvName.trim();
    const phone = this.newInvPhone.trim();
    const total = this.newInvTotal();
    if (!name || !phone) {
      this.errorMsg.set('Please enter Main Guest name and mobile number.');
      return;
    }
    if (this.balanceSeats() === 0) {
      const msg = 'Invitation limit reached. You cannot send more invitations.';
      this.errorMsg.set(msg);
      alert(msg);
      return;
    }

    this.creatingInv.set(true);
    const { data, error } = await this.supabase.createInvitation({
      primary_guest_name: name,
      phone,
      max_guests: total,
    });
    this.creatingInv.set(false);

    if (error || !data) {
      this.errorMsg.set(error || 'Could not add guest.');
      return;
    }

    this.newInvName = '';
    this.newInvPhone = '';
    this.newInvCompanions = 0;

    if (sendImmediately) {
      await this.sendInviteWhatsApp(data);
    } else {
      this.showNotice(`Added ${name} (${total} guest(s), 1 invitation). Balance left: ${this.balanceSeats() - 1}.`);
      await this.refreshAll();
    }
  }

  protected async sendInviteWhatsApp(inv: InvitationRecord): Promise<void> {
    const cleanPhone = this.cleanPhone(inv.phone);
    const link = `${this.baseUrl()}/?invite=${encodeURIComponent(inv.invite_token)}`;
    const msg =
      `السيدة منار ربيع الملاحي والسيدة نائلة شكري الملاحي تتشرفان بدعوتكم لحضور حفل زفاف أمجد ونور يوم الخميس ١٤ يناير ٢٠٢٧ في فندق ريكسوس الخليج الدوحة 💍\n` +
      `Mrs. Manar Rabi El Malahi and Mrs. Naela Shukri Al-Malahi cordially invite you to the wedding of Amjad & Noor on Thursday, 14 January 2027 at Rixos Gulf Hotel Doha.\n\n` +
      `عزيزي/عزيزتي ${inv.primary_guest_name}، عدد المقاعد المحجوزة لكم: حتى ${inv.max_guests} ضيف.\n` +
      `Dear ${inv.primary_guest_name}, seats reserved for you: up to ${inv.max_guests} guest(s).\n\n` +
      `افتح دعوتك الخاصة وأكد حضورك:\n` +
      `Open your personal invitation & confirm attendance:\n${link}`;

    this.openWhatsApp(cleanPhone, msg);
    await this.supabase.markInvitationSent(inv);
    await this.refreshAll();
  }

  protected async confirmAndSendQr(inv: InvitationRecord): Promise<void> {
    this.errorMsg.set('');
    const { totalGuests, error } = await this.supabase.confirmInvitationAndGeneratePasses(inv);
    if (error) {
      this.errorMsg.set(error);
      return;
    }

    const passLink = `${this.baseUrl()}/pass/${encodeURIComponent(inv.pass_token)}`;
    const accompanying = (inv.attendee_names ?? []).slice(1);
    const cleanPhone = this.cleanPhone(inv.phone);

    const msg =
      `مرحباً ${inv.primary_guest_name}، تم تأكيد حضوركم لحفل زفاف أمجد ونور\n` +
      `Welcome ${inv.primary_guest_name}, your attendance is confirmed.\n\n` +
      `الضيف الرئيسي: ${inv.primary_guest_name}\n` +
      `عدد المرافقين: ${accompanying.length}\n` +
      `الإجمالي: ${totalGuests}\n\n` +
      `Primary Guest: ${inv.primary_guest_name}\n` +
      `Number of Accompanying Guests: ${accompanying.length}\n` +
      `Total: ${totalGuests}\n\n` +
      `افتح الرابط أدناه لعرض وحفظ بطاقة الدخول الموحدة (صالحة للدخول مرة واحدة فقط في فندق ريكسوس الخليج الدوحة):\n` +
      `Open the link below to view and save your single QR entry pass (valid once at Rixos Gulf Hotel Doha):\n${passLink}`;

    this.openWhatsApp(cleanPhone, msg);
    this.showNotice(`Confirmed ${inv.primary_guest_name} & generated 1 QR pass (Total: ${totalGuests}).`);
    await this.refreshAll();
  }

  protected downloadSampleExcel(): void {
    const sample = [
      { Name: 'Ahmed Al-Malahi', Quantity: 3, Mobile: '+97455551234' },
      { Name: 'Fatima Hassan', Quantity: 2, Mobile: '+97455559876' },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Guests');
    XLSX.writeFile(wb, 'guest-list-template.xlsx');
  }

  protected async onExcelFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.errorMsg.set('');
    this.importingExcel.set(true);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const parsed: { primary_guest_name: string; phone: string; max_guests: number }[] = [];
      let skipped = 0;

      for (const row of rawRows) {
        const keys = Object.keys(row);
        const findVal = (patterns: string[]): string => {
          const matchKey = keys.find((k) =>
            patterns.some((p) => k.trim().toLowerCase().includes(p))
          );
          return matchKey ? String(row[matchKey] ?? '').trim() : '';
        };

        const name = findVal(['name', 'guest', 'الاسم', 'المدعو']);
        const phone = findVal(['mobile', 'phone', 'whatsapp', 'tel', 'جوال', 'هاتف']);
        const qtyRaw = findVal(['quantity', 'qty', 'count', 'attend', 'max', 'العدد', 'المجموع', 'عدد']);
        const maxGuests = Math.max(1, Math.min(20, parseInt(qtyRaw, 10) || 1));

        if (!name || !phone) {
          skipped++;
          continue;
        }
        parsed.push({ primary_guest_name: name, phone, max_guests: maxGuests });
      }

      if (parsed.length === 0) {
        this.errorMsg.set(
          'No valid rows found. Please include columns: Name, Quantity, and Mobile.'
        );
        return;
      }

      const { inserted, error } = await this.supabase.bulkCreateInvitations(parsed);
      if (error) {
        this.errorMsg.set(`Excel import failed: ${error}`);
        return;
      }

      this.showNotice(
        `Imported ${inserted} guest(s) from Excel${skipped > 0 ? ` (${skipped} skipped)` : ''}.`
      );
      await this.refreshAll();
    } catch (err) {
      this.errorMsg.set(`Could not read Excel file: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.importingExcel.set(false);
      input.value = '';
    }
  }

  protected async resendPassWhatsApp(inv: InvitationRecord): Promise<void> {
    const passLink = `${this.baseUrl()}/pass/${encodeURIComponent(inv.pass_token)}`;
    const totalGuests = inv.requested_count || inv.attendee_names?.length || 1;
    const accompanyingCount = Math.max(0, totalGuests - 1);
    const cleanPhone = this.cleanPhone(inv.phone);
    const msg =
      `مرحباً ${inv.primary_guest_name}، تم تأكيد حضوركم لحفل زفاف أمجد ونور\n` +
      `Welcome ${inv.primary_guest_name}, your attendance is confirmed.\n\n` +
      `الضيف الرئيسي: ${inv.primary_guest_name}\n` +
      `عدد المرافقين: ${accompanyingCount}\n` +
      `الإجمالي: ${totalGuests}\n\n` +
      `Primary Guest: ${inv.primary_guest_name}\n` +
      `Number of Accompanying Guests: ${accompanyingCount}\n` +
      `Total: ${totalGuests}\n\n` +
      `افتح الرابط أدناه لعرض وحفظ بطاقة الدخول الموحدة (صالحة للدخول مرة واحدة فقط في فندق ريكسوس الخليج الدوحة):\n` +
      `Open the link below to view and save your single QR entry pass (valid once at Rixos Gulf Hotel Doha):\n${passLink}`;
    this.openWhatsApp(cleanPhone, msg);
    await this.supabase.logAction('qr_resent', inv.primary_guest_name, `Resent pass link via WhatsApp`);
    await this.refreshAll();
  }

  protected async deleteInvitation(inv: InvitationRecord): Promise<void> {
    const { error } = await this.supabase.deleteInvitation(inv);
    if (!error) {
      await this.refreshAll();
    }
  }

  protected exportInvitationsCsv(): void {
    const rows = [
      ['Primary Guest', 'Phone', 'Status', 'Max Guests', 'Requested Count', 'Attendee Names', 'Sent At', 'Opened At', 'Confirmed At'],
      ...this.invitations().map((i) => [
        i.primary_guest_name,
        i.phone,
        i.status,
        String(i.max_guests),
        String(i.requested_count ?? ''),
        (i.attendee_names ?? []).join(' | '),
        i.sent_at ?? '',
        i.opened_at ?? '',
        i.confirmed_at ?? '',
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amjad-noor-invitations.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- Guards ---
  protected async createGuard(): Promise<void> {
    this.errorMsg.set('');
    const name = this.newGuardName.trim();
    const pin = this.newGuardPin.trim();
    if (!name || pin.length < 4) {
      this.errorMsg.set('Enter a guard name and a PIN with at least 4 digits.');
      return;
    }

    this.creatingGuard.set(true);
    const { error } = await this.supabase.createGuard(name, pin);
    this.creatingGuard.set(false);
    if (error) {
      this.errorMsg.set(error);
      return;
    }

    this.newGuardName = '';
    this.newGuardPin = '';
    this.showNotice(`Created guard "${name}". Share ${this.guardScannerUrl()} with them.`);
    await this.refreshAll();
  }

  protected async toggleGuard(g: GuardRecord): Promise<void> {
    const { error } = await this.supabase.toggleGuardActive(g);
    if (!error) await this.refreshAll();
  }

  protected async deleteGuard(g: GuardRecord): Promise<void> {
    const { error } = await this.supabase.deleteGuard(g);
    if (!error) await this.refreshAll();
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

  protected statusLabel(status: string): string {
    switch (status) {
      case 'sent':
      case 'opened':
        return 'Invitation Sent';
      case 'requested':
        return 'Pending Approval';
      case 'confirmed':
        return 'Confirmed (Code Sent)';
      default:
        return 'Not Sent';
    }
  }

  protected passesFor(invitationId: string): QrPassRecord[] {
    return this.qrPasses().filter((p) => p.invitation_id === invitationId);
  }

  protected formatDuration(secs: number): string {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private openWhatsApp(cleanPhone: string, msg: string): void {
    const encoded = encodeURIComponent(msg);
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      // Directly launch native WhatsApp app on iOS/Android (avoids popup blockers & extra tabs)
      window.location.href = `https://wa.me/${cleanPhone}?text=${encoded}`;
      return;
    }

    const url = `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encoded}`;

    // If the companion Chrome extension is installed, reuse any already-open web.whatsapp.com tab
    if (document.documentElement.dataset['waTabReuser'] === '1') {
      window.postMessage({ type: 'OPEN_WHATSAPP_TAB', url }, window.location.origin);
      return;
    }

    // Fallback when extension is not installed
    const win = window.open(url, 'whatsapp_tab');
    win?.focus();
  }

  private cleanPhone(phone: string): string {
    return phone.replace(/[^0-9]/g, '');
  }

  private showNotice(msg: string): void {
    this.noticeMsg.set(msg);
    setTimeout(() => this.noticeMsg.set(''), 4000);
  }
}
