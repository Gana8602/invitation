import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DatePipe } from '@angular/common';
import * as QRCode from 'qrcode';
import { PublicPassBundle, SupabaseService } from '../../services/supabase.service';

interface RenderedPass {
  id: string;
  attendee_name: string;
  qr_token: string;
  is_used: boolean;
  used_at: string | null;
  cardDataUrl: string;
}

@Component({
  selector: 'app-pass',
  imports: [DatePipe],
  template: `
    <div class="min-h-dvh bg-[#e9dfd5] px-4 py-8 text-[#6d5439]">
      <div class="mx-auto max-w-md">
        <div class="mb-6 flex flex-col items-center text-center">
          <img src="assets/monogram-full.webp" alt="Amjad & Noor" class="mb-2 w-28 select-none" />
          <h1 class="text-xl font-bold text-[#6d5439]">Wedding Entry Passes</h1>
          <p class="text-xs text-[#8b6a3e]" dir="rtl">
            بطاقات الدخول الشخصية — يرجى إبراز رمز الاستجابة عند المدخل
          </p>
          <p class="mt-1 text-[11px] text-[#9b805c]">
            Thursday 14 January 2027 · 7:00 PM · Rixos Gulf Hotel Doha
          </p>
        </div>

        @if (loading()) {
          <div class="py-12 text-center text-sm text-[#8b6a3e]">Loading your QR passes...</div>
        } @else if (!bundle()) {
          <div class="rounded-2xl border border-[#9b3b3b]/30 bg-[#faf7f4] p-6 text-center">
            <p class="font-bold text-[#9b3b3b]">Pass not found or not confirmed yet.</p>
            <p class="mt-1 text-xs text-[#8b6a3e]">
              Please check the link from WhatsApp or contact the host.
            </p>
          </div>
        } @else {
          <div class="mb-4 rounded-xl border border-[#8b6a3e]/30 bg-[#faf7f4] px-4 py-2.5 text-center text-xs">
            Confirmed for <strong>{{ bundle()!.primary_guest_name }}</strong> ·
            {{ passes().length }} personal pass(es)
          </div>

          <div class="space-y-5">
            @for (p of passes(); track p.id) {
              <div class="overflow-hidden rounded-2xl border border-[#8b6a3e]/35 bg-[#faf7f4] p-4 shadow-md">
                <div class="mb-2 flex items-center justify-between">
                  <p class="text-sm font-bold text-[#6d5439]" dir="auto">{{ p.attendee_name }}</p>
                  <span
                    class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                    [class.bg-[#5c7c48]/15]="!p.is_used"
                    [class.text-[#4a6638]]="!p.is_used"
                    [class.bg-[#9b3b3b]/15]="p.is_used"
                    [class.text-[#9b3b3b]]="p.is_used"
                  >
                    {{ p.is_used ? 'Used' : 'Valid' }}
                  </span>
                </div>

                @if (p.cardDataUrl) {
                  <img
                    [src]="p.cardDataUrl"
                    [alt]="'QR Pass for ' + p.attendee_name"
                    class="mx-auto w-full max-w-[300px] rounded-xl border border-[#8b6a3e]/20"
                  />
                }

                @if (p.is_used && p.used_at) {
                  <p class="mt-2 text-center text-[10px] text-[#9b3b3b]">
                    Checked in at {{ p.used_at | date:'short' }}
                  </p>
                }

                <div class="mt-3 text-center">
                  <a
                    [href]="p.cardDataUrl"
                    [download]="'pass-' + sanitizeFilename(p.attendee_name) + '.png'"
                    class="inline-block rounded-full bg-[#7c5c33] px-6 py-2 text-xs font-semibold text-white transition hover:bg-[#6d5439]"
                  >
                    ↓ Save QR Pass Image
                  </a>
                </div>
              </div>
            }
          </div>

          <div class="mt-6 rounded-xl border border-[#8b6a3e]/25 bg-[#faf7f4]/80 p-4 text-center text-[11px] text-[#7c5c33]">
            <p class="font-bold">Entry Instructions</p>
            <p class="mt-1">
              Each QR code is valid for <strong>one person, one-time entry only</strong>. Please show your QR pass to security upon arrival at Rixos Gulf Hotel Doha.
            </p>
            <p class="mt-1" dir="rtl">
              كل رمز صالح لشخص واحد ولمرة واحدة فقط. يرجى إبراز البطاقة لموظف الأمن عند الوصول.
            </p>
          </div>
        }
      </div>
    </div>
  `,
})
export class PassComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly supabase = inject(SupabaseService);

  protected readonly loading = signal(true);
  protected readonly bundle = signal<PublicPassBundle | null>(null);
  protected readonly passes = signal<RenderedPass[]>([]);

  async ngOnInit(): Promise<void> {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) {
      this.loading.set(false);
      return;
    }

    const data = await this.supabase.getPassesByToken(token);
    if (!data) {
      this.loading.set(false);
      return;
    }

    this.bundle.set(data);
    const rendered: RenderedPass[] = [];
    for (const p of data.passes) {
      const cardDataUrl = await this.renderPassCard(p.attendee_name, p.qr_token);
      rendered.push({ ...p, cardDataUrl });
    }
    this.passes.set(rendered);
    this.loading.set(false);
  }

  protected sanitizeFilename(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '') || 'guest';
  }

  private async renderPassCard(attendeeName: string, qrToken: string): Promise<string> {
    const canvas = document.createElement('canvas');
    const W = 600;
    const H = 820;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Background matching card color
    ctx.fillStyle = '#e9dfd5';
    ctx.fillRect(0, 0, W, H);

    // Inner gold frame
    ctx.strokeStyle = '#8b6a3e';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(34, 34, W - 68, H - 68);

    // Header text
    ctx.fillStyle = '#6d5439';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px Tajawal, sans-serif';
    ctx.fillText('Amjad & Noor', W / 2, 100);
    ctx.font = 'bold 30px Tajawal, sans-serif';
    ctx.fillStyle = '#7c5c33';
    ctx.fillText('أمجد و نور', W / 2, 142);

    ctx.font = '500 18px Tajawal, sans-serif';
    ctx.fillStyle = '#8b6a3e';
    ctx.fillText('WEDDING ENTRY PASS', W / 2, 182);

    // Generate QR onto temp canvas
    const qrDataUrl = await QRCode.toDataURL(qrToken, {
      width: 340,
      margin: 2,
      color: { dark: '#4f3a24', light: '#faf7f4' },
    });
    const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = qrDataUrl;
    });

    // White rounded box behind QR
    ctx.fillStyle = '#faf7f4';
    ctx.fillRect(120, 210, 360, 360);
    ctx.drawImage(qrImg, 130, 220, 340, 340);

    // Attendee Name
    ctx.fillStyle = '#6d5439';
    ctx.font = 'bold 32px Tajawal, sans-serif';
    ctx.fillText(attendeeName, W / 2, 628);

    // Event Details
    ctx.fillStyle = '#8b6a3e';
    ctx.font = '500 20px Tajawal, sans-serif';
    ctx.fillText('Thursday 14 January 2027 · 7:00 PM', W / 2, 678);
    ctx.fillText('Rixos Gulf Hotel Doha', W / 2, 710);

    ctx.font = '500 16px Tajawal, sans-serif';
    ctx.fillStyle = '#9b805c';
    ctx.fillText('Single Entry · Valid Once Only', W / 2, 756);

    return canvas.toDataURL('image/png');
  }
}
