import { Injectable } from '@angular/core';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

export interface RsvpRecord {
  id: string;
  guest_name: string;
  phone: string | null;
  guest_count: number;
  status: 'confirmed' | 'declined';
  note: string | null;
  created_at: string;
}

export interface WishRecord {
  id: string;
  guest_name: string;
  message: string;
  is_approved: boolean;
  is_favorite: boolean;
  created_at: string;
}

export interface VoiceNoteRecord {
  id: string;
  sender_name: string;
  audio_path: string;
  mime_type: string;
  duration_seconds: number;
  is_approved: boolean;
  is_favorite: boolean;
  created_at: string;
  signedUrl?: string;
}

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  readonly client: SupabaseClient;

  constructor() {
    this.client = createClient(
      environment.supabaseUrl,
      environment.supabasePublishableKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      }
    );
  }

  // --- Auth ---
  async getSession(): Promise<Session | null> {
    const { data } = await this.client.auth.getSession();
    return data.session;
  }

  async signIn(email: string, password: string): Promise<{ error: string | null }> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    return { error: error ? error.message : null };
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  // --- Public Invitation Actions ---
  async submitRsvp(payload: {
    guest_name: string;
    phone?: string;
    guest_count: number;
    status: 'confirmed' | 'declined';
    note?: string;
  }): Promise<{ error: string | null }> {
    const { error } = await this.client.from('rsvps').insert({
      guest_name: payload.guest_name.trim(),
      phone: payload.phone?.trim() || null,
      guest_count: payload.status === 'declined' ? 0 : payload.guest_count,
      status: payload.status,
      note: payload.note?.trim() || null,
    });
    return { error: error ? error.message : null };
  }

  async submitWish(payload: {
    guest_name: string;
    message: string;
  }): Promise<{ error: string | null }> {
    const { error } = await this.client.from('wishes').insert({
      guest_name: payload.guest_name.trim(),
      message: payload.message.trim(),
    });
    return { error: error ? error.message : null };
  }

  async getApprovedWishes(): Promise<WishRecord[]> {
    const { data, error } = await this.client
      .from('wishes')
      .select('id, guest_name, message, is_approved, is_favorite, created_at')
      .eq('is_approved', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !data) return [];
    return data as WishRecord[];
  }

  async uploadVoiceNote(payload: {
    sender_name: string;
    blob: Blob;
    duration_seconds: number;
  }): Promise<{ error: string | null }> {
    const ext = payload.blob.type.includes('mp4')
      ? 'm4a'
      : payload.blob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    const fileName = `${crypto.randomUUID()}.${ext}`;
    const mimeType = payload.blob.type || 'audio/webm';

    const { error: uploadError } = await this.client.storage
      .from('voice-notes')
      .upload(fileName, payload.blob, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      return { error: uploadError.message };
    }

    const { error: dbError } = await this.client.from('voice_notes').insert({
      sender_name: payload.sender_name.trim() || 'Guest',
      audio_path: fileName,
      mime_type: mimeType,
      duration_seconds: Math.max(0, Math.round(payload.duration_seconds)),
    });

    return { error: dbError ? dbError.message : null };
  }

  // --- Admin Dashboard Actions ---
  async getAllRsvps(): Promise<{ data: RsvpRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('rsvps')
      .select('*')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as RsvpRecord[], error: error ? error.message : null };
  }

  async updateRsvp(
    id: string,
    patch: Partial<Pick<RsvpRecord, 'guest_name' | 'phone' | 'guest_count' | 'status' | 'note'>>
  ): Promise<{ error: string | null }> {
    const { error } = await this.client.from('rsvps').update(patch).eq('id', id);
    return { error: error ? error.message : null };
  }

  async deleteRsvp(id: string): Promise<{ error: string | null }> {
    const { error } = await this.client.from('rsvps').delete().eq('id', id);
    return { error: error ? error.message : null };
  }

  async getAllWishes(): Promise<{ data: WishRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('wishes')
      .select('*')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as WishRecord[], error: error ? error.message : null };
  }

  async updateWish(
    id: string,
    patch: Partial<Pick<WishRecord, 'is_approved' | 'is_favorite'>>
  ): Promise<{ error: string | null }> {
    const { error } = await this.client.from('wishes').update(patch).eq('id', id);
    return { error: error ? error.message : null };
  }

  async deleteWish(id: string): Promise<{ error: string | null }> {
    const { error } = await this.client.from('wishes').delete().eq('id', id);
    return { error: error ? error.message : null };
  }

  async getAllVoiceNotes(): Promise<{ data: VoiceNoteRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('voice_notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return { data: [], error: error.message };
    }

    const notes = (data ?? []) as VoiceNoteRecord[];
    // Generate 1-hour signed URLs for the private voice-notes bucket
    const withUrls = await Promise.all(
      notes.map(async (n) => {
        const { data: signed } = await this.client.storage
          .from('voice-notes')
          .createSignedUrl(n.audio_path, 3600);
        return { ...n, signedUrl: signed?.signedUrl };
      })
    );

    return { data: withUrls, error: null };
  }

  async updateVoiceNote(
    id: string,
    patch: Partial<Pick<VoiceNoteRecord, 'is_approved' | 'is_favorite'>>
  ): Promise<{ error: string | null }> {
    const { error } = await this.client.from('voice_notes').update(patch).eq('id', id);
    return { error: error ? error.message : null };
  }

  async deleteVoiceNote(note: VoiceNoteRecord): Promise<{ error: string | null }> {
    const { error: storageError } = await this.client.storage
      .from('voice-notes')
      .remove([note.audio_path]);
    if (storageError) {
      return { error: storageError.message };
    }
    const { error } = await this.client.from('voice_notes').delete().eq('id', note.id);
    return { error: error ? error.message : null };
  }
}
