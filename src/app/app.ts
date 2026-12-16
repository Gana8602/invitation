import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

interface TimelineItem {
  arTitle: string;
  enTitle: string;
  time: string;
  icon: string;
}

interface VoiceNote {
  url: string;
  duration: string;
  sender: string;
}

interface GuestWish {
  name: string;
  message: string;
  createdAt: string;
}

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('shellRef') shellRef?: ElementRef<HTMLElement>;
  @ViewChild('introLogo') introLogo?: ElementRef<HTMLImageElement>;
  @ViewChild('travelCar') travelCar?: ElementRef<HTMLImageElement>;
  @ViewChild('parkedCar') parkedCar?: ElementRef<HTMLImageElement>;
  @ViewChild('coverTexts') coverTexts?: ElementRef<HTMLElement>;
  @ViewChild('sec2Content') sec2Content?: ElementRef<HTMLElement>;
  @ViewChild('sec3Content') sec3Content?: ElementRef<HTMLElement>;
  @ViewChild('sec4Content') sec4Content?: ElementRef<HTMLElement>;
  @ViewChild('secVoiceContent') secVoiceContent?: ElementRef<HTMLElement>;
  @ViewChild('sec5Content') sec5Content?: ElementRef<HTMLElement>;

  protected readonly isOpened = signal(false);
  protected readonly hasStarted = signal(false);

  // Travelling car (car1.png)
  protected readonly carTransform = signal('translate3d(0, -120%, 0)');
  protected readonly travelCarOpacity = signal(0);

  // Parked car (car.png) & speech bubble at the end
  protected readonly parkedCarOpacity = signal(0);
  protected readonly showBubble = signal(false);

  // Logo & section content masks
  protected readonly logoOpacity = signal(1);
  protected readonly logoClip = signal('inset(0% 0 0 0)');
  protected readonly coverTextsClip = signal('inset(0 0 100% 0)');
  protected readonly sec2Clip = signal('inset(0 0 100% 0)');
  protected readonly sec3Clip = signal('inset(0 0 100% 0)');
  protected readonly sec4Clip = signal('inset(0 0 100% 0)');
  protected readonly secVoiceClip = signal('inset(0 0 100% 0)');
  protected readonly sec5Clip = signal('inset(0 0 100% 0)');

  // Countdown state
  protected readonly days = signal('00');
  protected readonly hours = signal('00');
  protected readonly minutes = signal('00');
  protected readonly seconds = signal('00');

  // RSVP state
  protected guestCount = 2;
  protected readonly rsvpConfirmed = signal(false);

  // Guest Book state
  protected wishName = '';
  protected wishMessage = '';
  protected readonly wishSent = signal(false);
  protected readonly wishes = signal<GuestWish[]>([]);

  // Voice Note state
  protected voiceSender = '';
  protected readonly isRecording = signal(false);
  protected readonly recordingSeconds = signal(0);
  protected readonly voiceError = signal('');
  protected readonly voiceNotes = signal<VoiceNote[]>([]);

  protected readonly timeline: TimelineItem[] = [
    { arTitle: 'الاستقبال', enTitle: 'Reception', time: '7:00 PM', icon: 'assets/icon-reception.png' },
    { arTitle: 'زفة العروس', enTitle: 'Grand Entrance', time: '8:00 PM', icon: 'assets/icon-entrance.png' },
    { arTitle: 'البوفيه', enTitle: 'Dinner', time: '10:00 PM', icon: 'assets/icon-dinner.png' },
    { arTitle: 'قص الكيكة', enTitle: 'Cake Show', time: '11:00 PM', icon: 'assets/icon-cake.png' },
    { arTitle: 'التصوير', enTitle: 'Photography', time: '12:00 AM', icon: 'assets/icon-photography.png' },
  ];

  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private recordTimer: ReturnType<typeof setInterval> | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private rafId: number | null = null;
  private userScrolled = false;
  private readonly weddingDate = new Date('2027-01-14T19:00:00+03:00').getTime();

  private readonly onUserScrollInterrupt = (): void => {
    this.userScrolled = true;
  };

  constructor() {
    this.updateCountdown();
    this.countdownTimer = setInterval(() => this.updateCountdown(), 1000);
  }

  ngAfterViewInit(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('wheel', this.onUserScrollInterrupt, { passive: true });
      window.addEventListener('touchstart', this.onUserScrollInterrupt, { passive: true });
    }
  }

  ngOnDestroy(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
    }
    if (this.recordTimer) {
      clearInterval(this.recordTimer);
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('wheel', this.onUserScrollInterrupt);
      window.removeEventListener('touchstart', this.onUserScrollInterrupt);
    }
  }

  protected openInvitation(): void {
    if (this.hasStarted()) return;
    this.isOpened.set(true);
    this.hasStarted.set(true);

    setTimeout(() => {
      this.startJourney();
    }, 50);
  }

  protected replayIntro(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setTimeout(() => {
      this.startJourney();
    }, 50);
  }

  protected confirmAttendance(): void {
    this.rsvpConfirmed.set(true);
  }

  protected sendWish(): void {
    const name = this.wishName.trim();
    const message = this.wishMessage.trim();
    if (!name || !message) return;

    this.wishes.update((list) => [
      { name, message, createdAt: 'Just now' },
      ...list,
    ]);
    this.wishName = '';
    this.wishMessage = '';
    this.wishSent.set(true);
    setTimeout(() => this.wishSent.set(false), 3500);
  }

  protected async toggleRecording(): Promise<void> {
    this.voiceError.set('');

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

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(this.audioChunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const secs = this.recordingSeconds();
        const duration = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
        const sender = this.voiceSender.trim() || 'Guest';
        this.voiceNotes.update((list) => [{ url, duration, sender }, ...list]);
        this.voiceSender = '';
        this.recordingSeconds.set(0);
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

  private startJourney(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }

    this.userScrolled = false;
    this.logoOpacity.set(1);
    this.logoClip.set('inset(0% 0 0 0)');
    this.travelCarOpacity.set(1);
    this.parkedCarOpacity.set(0);
    this.showBubble.set(false);
    this.coverTextsClip.set('inset(0 0 100% 0)');
    this.sec2Clip.set('inset(0 0 100% 0)');
    this.sec3Clip.set('inset(0 0 100% 0)');
    this.sec4Clip.set('inset(0 0 100% 0)');
    this.secVoiceClip.set('inset(0 0 100% 0)');
    this.sec5Clip.set('inset(0 0 100% 0)');

    const TOTAL_DRIVE_MS = 13200;
    const CROSSFADE_MS = 380;
    const DRIFT_START = 0.86;

    const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2;
    const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

    let startTime: number | null = null;

    const computeClipBehind = (
      el: HTMLElement | undefined,
      shellTop: number,
      carRearY: number
    ): string => {
      if (!el) return 'inset(0 0 100% 0)';
      const r = el.getBoundingClientRect();
      const top = r.top - shellTop;
      const bottom = r.bottom - shellTop;
      if (bottom <= top) return 'inset(0 0 0% 0)';
      const ratio = Math.max(0, Math.min(1, (carRearY - top) / (bottom - top)));
      return `inset(0 0 ${((1 - ratio) * 100).toFixed(2)}% 0)`;
    };

    const tick = (now: number): void => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;

      const shell = this.shellRef?.nativeElement;
      const logoEl = this.introLogo?.nativeElement;
      const carEl = this.travelCar?.nativeElement;
      const parkedEl = this.parkedCar?.nativeElement;

      if (!shell || !logoEl || !carEl || !parkedEl) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }

      const shellRect = shell.getBoundingClientRect();
      const shellTop = shellRect.top;
      const shellW = shellRect.width;
      const shellH = shellRect.height;

      const carW = carEl.offsetWidth || shellW * 0.56;
      const carH = carEl.offsetHeight || carW * 1.33;

      const parkRect = parkedEl.getBoundingClientRect();
      const parkCenterX = parkRect.left - shellRect.left + parkRect.width / 2;
      const parkCenterY = parkRect.top - shellTop + parkRect.height / 2;
      const parkUnrotatedW = parkedEl.offsetWidth || 176;

      const startX = (shellW - carW) / 2;
      const startY = -carH - 16;
      const endX = parkCenterX - carW / 2;
      const endY = parkCenterY - carH / 2;
      const endScale = (parkUnrotatedW / (carW * 0.78)) * 0.88;
      const endAngle = -23;

      // Drift starts in the timer section just above the parked spot
      const driftStartY = Math.max(shellH * 0.78, endY - carH * 0.55);

      const driveT = Math.max(0, Math.min(1, elapsed / TOTAL_DRIVE_MS));
      const SCALE_START = 0.72;

      let carX = startX;
      let carY = startY;
      let carAngle = 0;
      let carScale = 1;

      if (driveT >= SCALE_START) {
        const st = easeInOutSine((driveT - SCALE_START) / (1 - SCALE_START));
        carScale = 1 + (endScale - 1) * st;
      }

      if (driveT < DRIFT_START) {
        const cruiseT = easeInOutSine(driveT / DRIFT_START);
        carX = startX;
        carY = startY + (driftStartY - startY) * cruiseT;
      } else {
        const u = (driveT - DRIFT_START) / (1 - DRIFT_START);
        const ue = easeOutCubic(u);
        // Smooth curved drift path into the bottom-left parking spot
        carX = startX + (endX - startX) * ue;
        carY = driftStartY + (endY - driftStartY) * ue;
        // Oversteer swing (-34deg) then settle to -23deg
        const swing = Math.sin(u * Math.PI) * -11;
        carAngle = endAngle * ue + swing;
      }

      this.carTransform.set(
        `translate3d(${carX.toFixed(1)}px, ${carY.toFixed(1)}px, 0) rotate(${carAngle.toFixed(2)}deg) scale(${carScale.toFixed(3)})`
      );

      // Erase logo strictly where car front bumper reaches
      const logoRect = logoEl.getBoundingClientRect();
      const logoTop = logoRect.top - shellTop;
      const logoBottom = logoRect.bottom - shellTop;
      const carFrontY = carY + carH * 0.86;
      const carRearY = carY + carH * 0.14;

      if (logoBottom > logoTop) {
        const logoEraseRatio = Math.max(0, Math.min(1, (carFrontY - logoTop) / (logoBottom - logoTop)));
        this.logoClip.set(`inset(${(logoEraseRatio * 100).toFixed(2)}% 0 0 0)`);
        if (logoEraseRatio >= 1) {
          this.logoOpacity.set(0);
        }
      }

      // Reveal each section's content strictly behind the car
      this.coverTextsClip.set(computeClipBehind(this.coverTexts?.nativeElement, shellTop, carRearY));
      this.sec2Clip.set(computeClipBehind(this.sec2Content?.nativeElement, shellTop, carRearY));
      this.sec3Clip.set(computeClipBehind(this.sec3Content?.nativeElement, shellTop, carRearY));
      this.sec4Clip.set(computeClipBehind(this.sec4Content?.nativeElement, shellTop, carRearY));
      this.secVoiceClip.set(computeClipBehind(this.secVoiceContent?.nativeElement, shellTop, carRearY));

      if (driveT >= DRIFT_START) {
        // As the car drifts in Section 5, ensure all Section 5 text finishes revealing
        const s5Progress = Math.min(1, (driveT - DRIFT_START) / 0.12);
        const currentS5 = computeClipBehind(this.sec5Content?.nativeElement, shellTop, carRearY);
        this.sec5Clip.set(s5Progress >= 1 ? 'inset(0 0 0% 0)' : currentS5);
      } else {
        this.sec5Clip.set(computeClipBehind(this.sec5Content?.nativeElement, shellTop, carRearY));
      }

      // Auto-follow smooth scroll unless user manually scrolled
      if (!this.userScrolled && typeof window !== 'undefined') {
        const docCarCenter = shellTop + window.scrollY + carY + carH * 0.48;
        const targetScroll = Math.max(
          0,
          Math.min(
            document.documentElement.scrollHeight - window.innerHeight,
            docCarCenter - window.innerHeight * 0.48
          )
        );
        window.scrollTo({ top: targetScroll, behavior: 'auto' });
      }

      // Cross-fade car1.png -> car.png after arrival, then show couple speech bubble
      if (elapsed < TOTAL_DRIVE_MS) {
        this.rafId = requestAnimationFrame(tick);
      } else if (elapsed < TOTAL_DRIVE_MS + CROSSFADE_MS) {
        const cf = (elapsed - TOTAL_DRIVE_MS) / CROSSFADE_MS;
        this.travelCarOpacity.set(1 - cf);
        this.parkedCarOpacity.set(cf);
        this.sec5Clip.set('inset(0 0 0% 0)');
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.travelCarOpacity.set(0);
        this.parkedCarOpacity.set(1);
        this.sec5Clip.set('inset(0 0 0% 0)');
        this.showBubble.set(true);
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
