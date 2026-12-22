import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DatePipe } from '@angular/common';
import * as QRCode from 'qrcode';
import { PublicPassBundle, SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-pass',
  imports: [DatePipe],
  template: `
    <div class="min-h-dvh bg-[#e9dfd5] px-4 py-8 text-[#6d5439]">
      <div class="mx-auto max-w-md">
        <div class="mb-5 flex flex-col items-center text-center">
          <img src="assets/monogram-full.webp" alt="Amjad & Noor" class="mb-2 w-28 select-none" />
          <h1 class="text-xl font-bold text-[#6d5439]">Wedding Entry Pass</h1>
          <p class="text-xs text-[#8b6a3e]" dir="rtl">
            بطاقة الدخول الموحدة — يرجى إبراز رمز الاستجابة عند المدخل
          </p>
          <p class="mt-1 text-[11px] text-[#9b805c]">
            Thursday 14 January 2027 · 7:00 PM · Rixos Gulf Hotel Doha
          </p>
        </div>

        @if (loading()) {
          <div class="py-12 text-center text-sm text-[#8b6a3e]">Loading your QR pass...</div>
        } @else if (!bundle()) {
          <div class="rounded-2xl border border-[#9b3b3b]/30 bg-[#faf7f4] p-6 text-center">
            <p class="font-bold text-[#9b3b3b]">Pass not found or not confirmed yet.</p>
            <p class="mt-1 text-xs text-[#8b6a3e]">
              Please check the link from WhatsApp or contact the host.
            </p>
          </div>
        } @else {
          <div class="overflow-hidden rounded-2xl border border-[#8b6a3e]/35 bg-[#faf7f4] p-5 shadow-md">
            <div class="mb-3 flex items-center justify-between">
              <p class="text-sm font-bold text-[#6d5439]">Single Group QR Pass</p>
              <span
                class="rounded-full px-3 py-0.5 text-[10px] font-bold uppercase"
                [class.bg-[#5c7c48]/15]="!bundle()!.is_used"
                [class.text-[#4a6638]]="!bundle()!.is_used"
                [class.bg-[#9b3b3b]/15]="bundle()!.is_used"
                [class.text-[#9b3b3b]]="bundle()!.is_used"
              >
                {{ bundle()!.is_used ? 'Used' : 'Valid' }}
              </span>
            </div>

            @if (cardDataUrl()) {
              <img
                [src]="cardDataUrl()"
                [alt]="'QR Pass for ' + bundle()!.primary_guest_name"
                class="mx-auto w-full max-w-[320px] rounded-xl border border-[#8b6a3e]/20"
              />
            }

            <!-- Full Guest Details -->
            <div class="mt-4 space-y-2 rounded-xl border border-[#8b6a3e]/20 bg-[#e9dfd5]/45 p-3.5 text-xs">
              <div class="flex items-start justify-between gap-2">
                <span class="font-semibold text-[#8b6a3e]">Primary Guest · الضيف الرئيسي</span>
                <div class="text-right">
                  <p class="font-bold text-[#6d5439]" dir="auto">{{ bundle()!.primary_guest_name }}</p>
                  <p class="text-[11px] text-[#8b6a3e]">{{ bundle()!.phone }}</p>
                </div>
              </div>

              <div class="flex items-start justify-between gap-2 border-t border-[#8b6a3e]/15 pt-2">
                <span class="font-semibold text-[#8b6a3e]">Number of Accompanying Guests · عدد المرافقين</span>
                <div class="text-right">
                  <p class="font-bold text-[#6d5439]">{{ bundle()!.accompanying_guests.length }}</p>
                  @if (bundle()!.accompanying_guests.length > 0) {
                    <p class="text-[11px] font-medium text-[#6d5439]" dir="auto">
                      {{ bundle()!.accompanying_guests.join('، ') }}
                    </p>
                  }
                </div>
              </div>

              <div class="flex items-center justify-between border-t border-[#8b6a3e]/15 pt-2">
                <span class="font-semibold text-[#8b6a3e]">Total · الإجمالي</span>
                <span class="rounded-full bg-[#7c5c33] px-3 py-0.5 text-xs font-bold text-white">
                  {{ bundle()!.total_guests }}
                </span>
              </div>
            </div>

            @if (bundle()!.is_used && bundle()!.used_at) {
              <p class="mt-2.5 text-center text-[11px] text-[#9b3b3b]">
                Checked in at {{ bundle()!.used_at | date:'short' }}
              </p>
            }

            <div class="mt-4 text-center">
              <a
                [href]="cardDataUrl()"
                [download]="'pass-' + sanitizeFilename(bundle()!.primary_guest_name) + '.png'"
                class="inline-block rounded-full bg-[#7c5c33] px-7 py-2.5 text-xs font-semibold text-white transition hover:bg-[#6d5439]"
              >
                ↓ Save QR Pass Image
              </a>
            </div>
          </div>

          <div class="mt-5 rounded-xl border border-[#8b6a3e]/25 bg-[#faf7f4]/80 p-4 text-center text-[11px] text-[#7c5c33]">
            <p class="font-bold">Entry Instructions</p>
            <p class="mt-1">
              This single QR pass covers all <strong>{{ bundle()!.total_guests }}</strong> confirmed guest(s) for <strong>one-time entry only</strong>. Please show it to security at Rixos Gulf Hotel Doha.
            </p>
            <p class="mt-1" dir="rtl">
              هذا الرمز الموحد يشمل جميع الحضور ({{ bundle()!.total_guests }}) وصالح للدخول مرة واحدة فقط. يرجى إبرازه لموظف الأمن عند الوصول.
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
  protected readonly cardDataUrl = signal('');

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
    this.cardDataUrl.set(await this.renderPassCard(data));
    this.loading.set(false);
  }

  protected sanitizeFilename(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '') || 'guest';
  }

  private async renderPassCard(data: PublicPassBundle): Promise<string> {
    const canvas = document.createElement('canvas');
    const W = 640;
    const H = 960;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#e9dfd5';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#8b6a3e';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(34, 34, W - 68, H - 68);

    ctx.fillStyle = '#6d5439';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px Tajawal, sans-serif';
    ctx.fillText('Amjad & Noor', W / 2, 94);
    ctx.font = 'bold 30px Tajawal, sans-serif';
    ctx.fillStyle = '#7c5c33';
    ctx.fillText('أمجد و نور', W / 2, 134);

    ctx.font = '600 18px Tajawal, sans-serif';
    ctx.fillStyle = '#8b6a3e';
    ctx.fillText('WEDDING ENTRY PASS', W / 2, 174);

    // Encode single QR token (guard scans this token directly)
    const qrDataUrl = await QRCode.toDataURL(data.qr_token, {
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

    ctx.fillStyle = '#faf7f4';
    ctx.fillRect(140, 198, 360, 360);
    ctx.drawImage(qrImg, 150, 208, 340, 340);

    // Primary Invitee + Phone + Accompanying + Total
    let y = 610;
    ctx.fillStyle = '#8b6a3e';
    ctx.font = '600 18px Tajawal, sans-serif';
    ctx.fillText('Primary Guest · الضيف الرئيسي', W / 2, y);
    y += 34;
    ctx.fillStyle = '#6d5439';
    ctx.font = 'bold 28px Tajawal, sans-serif';
    ctx.fillText(data.primary_guest_name, W / 2, y);
    y += 28;
    ctx.fillStyle = '#8b6a3e';
    ctx.font = '500 18px Tajawal, sans-serif';
    ctx.fillText(data.phone, W / 2, y);

    y += 38;
    ctx.fillStyle = '#8b6a3e';
    ctx.font = '600 17px Tajawal, sans-serif';
    ctx.fillText(`Number of Accompanying Guests · عدد المرافقين: ${data.accompanying_guests.length}`, W / 2, y);
    if (data.accompanying_guests.length > 0) {
      y += 28;
      ctx.fillStyle = '#6d5439';
      ctx.font = '600 21px Tajawal, sans-serif';
      const accLine = data.accompanying_guests.join(' · ');
      ctx.fillText(accLine.length > 42 ? accLine.slice(0, 42) + '…' : accLine, W / 2, y);
    }

    y += 42;
    ctx.fillStyle = '#7c5c33';
    ctx.font = 'bold 26px Tajawal, sans-serif';
    ctx.fillText(`Total · الإجمالي: ${data.total_guests}`, W / 2, y);

    ctx.fillStyle = '#8b6a3e';
    ctx.font = '500 19px Tajawal, sans-serif';
    ctx.fillText('Thursday 14 January 2027 · 7:00 PM', W / 2, 858);
    ctx.fillText('Rixos Gulf Hotel Doha', W / 2, 888);

    ctx.font = '500 15px Tajawal, sans-serif';
    ctx.fillStyle = '#9b805c';
    ctx.fillText('Single Group Entry · Valid Once Only', W / 2, 918);

    return canvas.toDataURL('image/png');
  }
}
