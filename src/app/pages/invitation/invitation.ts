import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PublicInvitationInfo, SupabaseService } from '../../services/supabase.service';

interface TimelineItem {
  arTitle: string;
  enTitle: string;
  time: string;
  icon: string;
}

interface LocalVoiceNote {
  url: string;
  duration: string;
  sender: string;
  uploaded: boolean;
}

@Component({
  selector: 'app-invitation',
  imports: [FormsModule, RouterLink],
  templateUrl: './invitation.html',
  styleUrl: './invitation.css',
})
export class InvitationComponent implements AfterViewInit, OnDestroy {
  private readonly supabase = inject(SupabaseService);
  private readonly route = inject(ActivatedRoute);

  @ViewChild('coverStage') coverStage?: ElementRef<HTMLElement>;
  @ViewChild('introLogo') introLogo?: ElementRef<HTMLImageElement>;
  @ViewChild('coverCar') coverCar?: ElementRef<HTMLImageElement>;
  @ViewChild('coverTexts') coverTexts?: ElementRef<HTMLElement>;
  @ViewChild('flowerLeft') flowerLeft?: ElementRef<HTMLImageElement>;
  @ViewChild('flowerRight') flowerRight?: ElementRef<HTMLImageElement>;

  protected readonly hasStarted = signal(false);
  protected readonly scrollUnlocked = signal(false);
  protected readonly isMuted = signal(false);

  // Cover car & opposite-moving side flowers
  protected readonly carTransform = signal('translate3d(-50%, -130%, 0)');
  protected readonly carOpacity = signal(0);
  protected readonly flowersTransform = signal('translate3d(0, 0px, 0)');
  protected readonly logoOpacity = signal(1);
  protected readonly logoClip = signal('inset(0% 0 0 0)');
  protected readonly coverTextsClip = signal('inset(0 0 100% 0)');

  // Countdown state
  protected readonly days = signal('00');
  protected readonly hours = signal('00');
  protected readonly minutes = signal('00');
  protected readonly seconds = signal('00');

  // Personalized invite token state (/?invite=<token>)
  protected inviteToken = '';
  protected readonly inviteInfo = signal<PublicInvitationInfo | null>(null);
  protected readonly inviteLoading = signal(false);
  protected readonly gateChecked = signal(false);
  protected gatePhone = '';
  protected readonly gateChecking = signal(false);
  protected readonly gateError = signal('');
  protected readonly showNamesModal = signal(false);
  protected attendeeNames: string[] = [];

  // RSVP state
  protected rsvpName = '';
  protected rsvpPhone = '';
  protected rsvpStatus: 'confirmed' | 'declined' = 'confirmed';
  protected guestCount = 1;
  protected rsvpNote = '';
  protected readonly rsvpSubmitting = signal(false);
  protected readonly rsvpConfirmed = signal(false);
  protected readonly rsvpError = signal('');

  // Guest Book state (private: shows only wishes sent by this visitor in their session)
  protected wishName = '';
  protected wishMessage = '';
  protected readonly wishSubmitting = signal(false);
  protected readonly wishSent = signal(false);
  protected readonly wishError = signal('');
  protected readonly wishes = signal<{ id: string; guest_name: string; message: string }[]>([]);

  // Voice Note state
  protected voiceSender = '';
  protected readonly isRecording = signal(false);
  protected readonly recordingSeconds = signal(0);
  protected readonly voiceUploading = signal(false);
  protected readonly voiceSaved = signal(false);
  protected readonly voiceError = signal('');
  protected readonly voiceNotes = signal<LocalVoiceNote[]>([]);

  // Ordered timeline matching card segments/amjad and noor-04.png
  protected readonly timeline: TimelineItem[] = [
    { arTitle: 'الاستقبال', enTitle: 'Reception', time: '7:00 PM', icon: 'assets/icon-reception.png' },
    { arTitle: 'زفة العروس', enTitle: 'Grand Entrance', time: '8:00 PM', icon: 'assets/icon-entrance.png' },
    { arTitle: 'البوفيه', enTitle: 'Dinner', time: '10:00 PM', icon: 'assets/icon-dinner.png' },
    { arTitle: 'قص الكيكة', enTitle: 'Cake Show', time: '11:00 PM', icon: 'assets/icon-cake.png' },
  ];

  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private recordTimer: ReturnType<typeof setInterval> | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private bgAudio: HTMLAudioElement | null = null;
  private rafId: number | null = null;
  private revealObserver: IntersectionObserver | null = null;
  private readonly weddingDate = new Date('2027-01-14T19:00:00+03:00').getTime();

  constructor() {
    this.updateCountdown();
    this.countdownTimer = setInterval(() => this.updateCountdown(), 1000);
    const token = this.route.snapshot.queryParamMap.get('invite');
    if (token) {
      this.inviteToken = token;
      this.loadInvite(token);
    } else {
      this.gateChecked.set(true);
    }
  }

  private async loadInvite(token: string): Promise<void> {
    this.inviteLoading.set(true);
    const info = await this.supabase.getInvitationByToken(token);
    this.inviteLoading.set(false);
    this.gateChecked.set(true);
    if (info) {
      this.inviteInfo.set(info);
      this.guestCount = Math.min(info.max_guests, info.requested_count ?? 1);
      this.rsvpName = info.primary_guest_name;
      setTimeout(() => {
        this.setBodyScrollLocked(true);
        this.preloadAssets();
        this.setupWidgetReveals();
      }, 60);
    }
  }

  protected async findInvitationByPhone(): Promise<void> {
    this.gateError.set('');
    const phone = this.gatePhone.trim();
    if (!phone) {
      this.gateError.set('Please enter your mobile number / يرجى إدخال رقم الجوال');
      return;
    }

    this.gateChecking.set(true);
    const res = await this.supabase.lookupInvitationByPhone(phone);
    this.gateChecking.set(false);

    if (!res.found || !res.invite_token) {
      this.gateError.set(
        res.error || 'You are not invited with this number. Please contact the host.'
      );
      return;
    }

    // Redirect to the encrypted/tokenized invite link
    window.location.href = `/?invite=${encodeURIComponent(res.invite_token)}`;
  }

  protected allowedCounts(): number[] {
    const max = this.inviteInfo()?.max_guests ?? 6;
    return Array.from({ length: max }, (_, i) => i + 1);
  }

  protected openNamesPopup(): void {
    const info = this.inviteInfo();
    if (!info) return;
    const count = Math.max(1, Math.min(info.max_guests, Number(this.guestCount) || 1));
    this.rsvpError.set('');
    this.rsvpName = info.attendee_names?.[0] || info.primary_guest_name;
    this.guestCount = count;
    this.showNamesModal.set(true);
  }

  protected closeNamesPopup(): void {
    this.showNamesModal.set(false);
  }

  protected trackByIndex(index: number): number {
    return index;
  }

  protected async submitTokenRsvp(): Promise<void> {
    const info = this.inviteInfo();
    if (!info || !this.inviteToken) return;
    const primaryName = this.rsvpName.trim();
    if (!primaryName) {
      this.rsvpError.set('Please enter your name / يرجى إدخال الاسم');
      return;
    }

    const count = Math.max(1, Math.min(info.max_guests, Number(this.guestCount) || 1));
    const namesPayload = [primaryName, ...Array(Math.max(0, count - 1)).fill('Guest')];

    this.rsvpError.set('');
    this.rsvpSubmitting.set(true);
    const { error } = await this.supabase.submitInvitationRsvp({
      token: this.inviteToken,
      count,
      names: namesPayload,
      note: this.rsvpNote,
    });
    this.rsvpSubmitting.set(false);

    if (error) {
      this.rsvpError.set(error);
      return;
    }

    this.inviteInfo.set({
      ...info,
      primary_guest_name: primaryName,
      status: 'requested',
      requested_count: count,
      attendee_names: namesPayload,
    });
    this.showNamesModal.set(false);
    this.rsvpConfirmed.set(true);
  }

  ngAfterViewInit(): void {
    if (typeof document !== 'undefined' && this.inviteInfo()) {
      document.body.style.overflow = 'hidden';
      this.preloadAssets();
      this.setupWidgetReveals();
    }
  }

  ngOnDestroy(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    if (this.recordTimer) clearInterval(this.recordTimer);
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
    if (this.bgAudio) {
      this.bgAudio.pause();
      this.bgAudio = null;
    }
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.revealObserver?.disconnect();
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  protected openInvitation(): void {
    if (this.hasStarted()) return;
    this.hasStarted.set(true);
    this.scrollUnlocked.set(false);
    this.setBodyScrollLocked(true);
    this.resetWidgetReveals();
    this.playBackgroundAudio();

    setTimeout(() => {
      this.runCoverAnimation();
    }, 40);
  }

  protected replayIntro(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    this.scrollUnlocked.set(false);
    this.setBodyScrollLocked(true);
    this.resetWidgetReveals();

    if (this.bgAudio) {
      this.bgAudio.currentTime = 0;
      if (!this.isMuted()) {
        this.bgAudio.play().catch(() => {});
      }
    }

    setTimeout(() => {
      this.runCoverAnimation();
    }, 40);
  }

  protected scrollToInvitation(): void {
    if (!this.scrollUnlocked()) return;
    const el = document.getElementById('invitation-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected toggleAudio(): void {
    if (!this.bgAudio) return;
    if (this.isMuted()) {
      this.isMuted.set(false);
      this.bgAudio.play().catch(() => {});
    } else {
      this.isMuted.set(true);
      this.bgAudio.pause();
    }
  }

  protected async confirmAttendance(): Promise<void> {
    this.rsvpError.set('');
    const name = this.rsvpName.trim();
    if (!name) {
      this.rsvpError.set('Please enter your name / يرجى إدخال الاسم');
      return;
    }

    this.rsvpSubmitting.set(true);
    const { error } = await this.supabase.submitRsvp({
      guest_name: name,
      phone: this.rsvpPhone,
      guest_count: Number(this.guestCount),
      status: this.rsvpStatus,
      note: this.rsvpNote,
    });
    this.rsvpSubmitting.set(false);

    if (error) {
      this.rsvpError.set(`Could not save RSVP: ${error}`);
      return;
    }

    this.rsvpConfirmed.set(true);
  }

  protected async sendWish(): Promise<void> {
    this.wishError.set('');
    const name = this.wishName.trim();
    const message = this.wishMessage.trim();
    if (!name || !message) {
      this.wishError.set('Please enter your name and message / يرجى إدخال الاسم والتهنئة');
      return;
    }

    this.wishSubmitting.set(true);
    const { error } = await this.supabase.submitWish({
      guest_name: name,
      message,
    });
    this.wishSubmitting.set(false);

    if (error) {
      this.wishError.set(`Could not send wish: ${error}`);
      return;
    }

    this.wishes.update((list) => [
      { id: crypto.randomUUID(), guest_name: name, message },
      ...list,
    ]);
    this.wishName = '';
    this.wishMessage = '';
    this.wishSent.set(true);
    setTimeout(() => this.wishSent.set(false), 3500);
  }

  protected async toggleRecording(): Promise<void> {
    this.voiceError.set('');
    this.voiceSaved.set(false);

    if (this.isRecording()) {
      this.mediaRecorder?.stop();
      this.isRecording.set(false);
      if (this.recordTimer) {
        clearInterval(this.recordTimer);
        this.recordTimer = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.voiceError.set('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioChunks = [];
      const recorder = new MediaRecorder(stream);
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data.size > 0) this.audioChunks.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(this.audioChunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const secs = this.recordingSeconds();
        const duration = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
        const sender = this.voiceSender.trim() || 'Guest';

        this.recordingSeconds.set(0);
        this.voiceUploading.set(true);
        const { error } = await this.supabase.uploadVoiceNote({
          sender_name: sender,
          blob,
          duration_seconds: secs,
        });
        this.voiceUploading.set(false);

        if (error) {
          this.voiceError.set(`Recording saved locally, upload failed: ${error}`);
          this.voiceNotes.update((list) => [{ url, duration, sender, uploaded: false }, ...list]);
        } else {
          this.voiceSaved.set(true);
          this.voiceNotes.update((list) => [{ url, duration, sender, uploaded: true }, ...list]);
          setTimeout(() => this.voiceSaved.set(false), 3500);
        }
        this.voiceSender = '';
      };

      this.recordingSeconds.set(0);
      this.isRecording.set(true);
      recorder.start();

      this.recordTimer = setInterval(() => {
        this.recordingSeconds.update((s) => s + 1);
      }, 1000);
    } catch {
      this.voiceError.set('Please allow microphone access to record a voice note.');
    }
  }

  protected formatRecTime(secs: number): string {
    return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  }

  private setBodyScrollLocked(locked: boolean): void {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = locked ? 'hidden' : '';
    }
  }

  private setupWidgetReveals(): void {
    if (typeof IntersectionObserver === 'undefined' || typeof document === 'undefined') return;
    this.revealObserver?.disconnect();

    this.revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            this.revealObserver?.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    document.querySelectorAll('.reveal-widget').forEach((el) => {
      this.revealObserver?.observe(el);
    });
  }

  private resetWidgetReveals(): void {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.reveal-widget.is-visible').forEach((el) => {
      el.classList.remove('is-visible');
    });
    this.setupWidgetReveals();
  }

  private preloadAssets(): void {
    const urls = [
      'assets/car-drive.webp',
      'assets/car.webp',
      'assets/flowers-left.webp',
      'assets/flowers-right.webp',
      'assets/flowers-sec3.webp',
      'assets/flowers-sec4.webp',
      'assets/flowers-sec5.webp',
      'assets/flowers-sec6-top.webp',
      'assets/flowers-sec6-corner.webp',
      'assets/blessing-top.webp',
      'assets/names-gold.webp',
      'assets/monogram-full.webp',
      'assets/floral-divider.webp?v=2',
      'assets/icon-reception.png',
      'assets/icon-entrance.png',
      'assets/icon-dinner.png',
      'assets/icon-cake.png',
    ];
    for (const url of urls) {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
    }
  }

  private playBackgroundAudio(): void {
    if (typeof Audio === 'undefined') return;
    if (!this.bgAudio) {
      this.bgAudio = new Audio('assets/1787090160308-3vq08b.mp3');
      this.bgAudio.loop = true;
      this.bgAudio.volume = 0.65;
    }
    this.isMuted.set(false);
    this.bgAudio.play().catch(() => {});
  }

  /**
   * Slow cover drop animation:
   * - Scroll stays locked until the car completely hides below the bottom of the cover.
   * - Side flowers glide upwards at the exact same speed/progress as the car moves down.
   * - Monogram logo disappears strictly where the car front reaches.
   * - Segment 2 texts reveal strictly behind the car rear.
   */
  private runCoverAnimation(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    this.logoOpacity.set(1);
    this.logoClip.set('inset(0% 0 0 0)');
    this.coverTextsClip.set('inset(0 0 100% 0)');
    this.flowersTransform.set('translate3d(0, 0px, 0)');
    this.carOpacity.set(1);

    const DRIVE_MS = 7800;
    const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2;
    let startTime: number | null = null;

    const tick = (now: number): void => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;

      const stage = this.coverStage?.nativeElement;
      const logoEl = this.introLogo?.nativeElement;
      const carEl = this.coverCar?.nativeElement;
      const textsEl = this.coverTexts?.nativeElement;
      const flowerLeftEl = this.flowerLeft?.nativeElement;

      if (!stage || !logoEl || !carEl || !textsEl) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }

      const stageRect = stage.getBoundingClientRect();
      const stageH = stageRect.height;
      const carH = carEl.offsetHeight || stageH * 0.6;

      // Car drives from completely above the cover to completely hidden below the cover
      const startY = -carH - 24;
      const endY = stageH + 24;
      const travelDistance = endY - startY;

      const t = Math.max(0, Math.min(1, elapsed / DRIVE_MS));
      const p = easeInOutSine(t);
      const carY = startY + travelDistance * p;

      this.carTransform.set(`translate3d(-50%, ${carY.toFixed(1)}px, 0)`);

      // Side flowers glide upwards smoothly at the same speed as the car
      const flowerH = flowerLeftEl?.offsetHeight || stageH * 2;
      const maxFlowerShift = Math.max(stageH * 0.65, flowerH - stageH);
      const flowerShift = Math.min(maxFlowerShift, travelDistance * 0.52) * p;
      this.flowersTransform.set(`translate3d(0, ${(-flowerShift).toFixed(1)}px, 0)`);

      // Wipe monogram logo strictly where car front bumper reaches
      const logoRect = logoEl.getBoundingClientRect();
      const logoTop = logoRect.top - stageRect.top;
      const logoBottom = logoRect.bottom - stageRect.top;
      const carFrontY = carY + carH * 0.94;
      const carRearY = carY + carH * 0.08;

      if (logoBottom > logoTop) {
        const eraseRatio = Math.max(0, Math.min(1, (carFrontY - logoTop) / (logoBottom - logoTop)));
        this.logoClip.set(`inset(${(eraseRatio * 100).toFixed(2)}% 0 0 0)`);
        if (eraseRatio >= 1) this.logoOpacity.set(0);
      }

      // Reveal Segment 2 texts strictly behind the car rear bumper
      const textsRect = textsEl.getBoundingClientRect();
      const textsTop = textsRect.top - stageRect.top;
      const textsBottom = textsRect.bottom - stageRect.top;
      if (textsBottom > textsTop) {
        const revealRatio = Math.max(0, Math.min(1, (carRearY - textsTop) / (textsBottom - textsTop)));
        this.coverTextsClip.set(`inset(0 0 ${((1 - revealRatio) * 100).toFixed(2)}% 0)`);
      }

      if (t < 1) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        // Car is now completely hidden below the cover -> unlock scrolling!
        this.carOpacity.set(0);
        this.logoOpacity.set(0);
        this.logoClip.set('inset(100% 0 0 0)');
        this.coverTextsClip.set('inset(0 0 0% 0)');
        this.scrollUnlocked.set(true);
        this.setBodyScrollLocked(false);
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private updateCountdown(): void {
    const now = Date.now();
    const diff = Math.max(0, this.weddingDate - now);

    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / (1000 * 60)) % 60);
    const s = Math.floor((diff / 1000) % 60);

    this.days.set(String(d).padStart(2, '0'));
    this.hours.set(String(h).padStart(2, '0'));
    this.minutes.set(String(m).padStart(2, '0'));
    this.seconds.set(String(s).padStart(2, '0'));
  }
}
