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

export type InvitationStatus = 'created' | 'sent' | 'opened' | 'requested' | 'confirmed';

export interface InvitationRecord {
  id: string;
  primary_guest_name: string;
  phone: string;
  max_guests: number;
  invite_token: string;
  pass_token: string;
  status: InvitationStatus;
  requested_count: number | null;
  attendee_names: string[];
  guest_note: string | null;
  sent_at: string | null;
  opened_at: string | null;
  requested_at: string | null;
  confirmed_at: string | null;
  created_at: string;
}

export interface PublicInvitationInfo {
  id: string;
  primary_guest_name: string;
  max_guests: number;
  status: InvitationStatus;
  requested_count: number | null;
  attendee_names: string[];
  pass_token: string | null;
}

export interface QrPassRecord {
  id: string;
  invitation_id: string;
  attendee_name: string;
  qr_token: string;
  is_used: boolean;
  used_at: string | null;
  used_by_guard: string | null;
  created_at: string;
}

export interface AdminProfile {
  user_id: string;
  display_name: string;
  invite_quota: number;
}

export interface PublicPassBundle {
  primary_guest_name: string;
  phone: string;
  accompanying_guests: string[];
  total_guests: number;
  confirmed_at: string;
  qr_token: string;
  is_used: boolean;
  used_at: string | null;
}

export interface GuardRecord {
  id: string;
  name: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface ActivityLogRecord {
  id: string;
  action: string;
  actor: string;
  target_name: string | null;
  details: string | null;
  created_at: string;
}

export interface GuardLookupResult {
  status: 'valid' | 'used' | 'invalid' | 'unauthorized';
  qr_token?: string;
  attendee_name?: string;
  primary_guest_name?: string;
  phone?: string;
  accompanying_guests?: string[];
  total_guests?: number;
  used_at?: string;
  used_by_guard?: string;
  message?: string;
}

export interface GuardConfirmedGuest {
  attendee_name: string;
  primary_guest_name: string;
  phone?: string;
  accompanying_guests?: string[];
  total_guests?: number;
  qr_token: string;
  is_used: boolean;
  used_at: string | null;
  used_by_guard: string | null;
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

  private async currentActor(): Promise<string> {
    const session = await this.getSession();
    return session?.user.email || 'Admin';
  }

  async logAction(action: string, targetName: string | null, details: string): Promise<void> {
    const session = await this.getSession();
    if (!session) return;
    await this.client.from('activity_logs').insert({
      owner_id: session.user.id,
      action,
      actor: session.user.email || 'Admin',
      target_name: targetName,
      details,
    });
  }

  // --- Public Invitation Actions ---
  async lookupInvitationByPhone(
    phone: string
  ): Promise<{ found: boolean; invite_token?: string; primary_guest_name?: string; error?: string }> {
    const { data, error } = await this.client.rpc('lookup_invitation_by_phone', {
      p_phone: phone,
    });
    if (error) return { found: false, error: error.message };
    return data as { found: boolean; invite_token?: string; primary_guest_name?: string; error?: string };
  }

  async getMyAdminProfile(): Promise<AdminProfile | null> {
    const session = await this.getSession();
    if (!session) return null;
    const { data, error } = await this.client
      .from('admin_profiles')
      .select('user_id, display_name, invite_quota')
      .eq('user_id', session.user.id)
      .maybeSingle();
    if (error || !data) return null;
    return data as AdminProfile;
  }

  async getInvitationByToken(token: string): Promise<PublicInvitationInfo | null> {
    const { data, error } = await this.client.rpc('get_invitation_by_token', {
      p_token: token,
    });
    if (error || !data) return null;
    return data as PublicInvitationInfo;
  }

  async submitInvitationRsvp(payload: {
    token: string;
    count: number;
    names: string[];
    note?: string;
  }): Promise<{ error: string | null }> {
    const { error } = await this.client.rpc('submit_invitation_rsvp', {
      p_token: payload.token,
      p_count: payload.count,
      p_names: payload.names,
      p_note: payload.note?.trim() || null,
    });
    return { error: error ? error.message : null };
  }

  async getPassesByToken(passToken: string): Promise<PublicPassBundle | null> {
    const { data, error } = await this.client.rpc('get_passes_by_token', {
      p_pass_token: passToken,
    });
    if (error || !data) return null;
    return data as PublicPassBundle;
  }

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

  // --- Admin: Invitations & QR Passes ---
  async getAllInvitations(): Promise<{ data: InvitationRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('invitations')
      .select('*')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as InvitationRecord[], error: error ? error.message : null };
  }

  async createInvitation(payload: {
    primary_guest_name: string;
    phone: string;
    max_guests: number;
  }): Promise<{ data: InvitationRecord | null; error: string | null }> {
    const session = await this.getSession();
    const { data, error } = await this.client
      .from('invitations')
      .insert({
        owner_id: session?.user.id,
        primary_guest_name: payload.primary_guest_name.trim(),
        phone: payload.phone.trim(),
        max_guests: Math.max(1, Math.min(20, Math.round(payload.max_guests))),
      })
      .select('*')
      .single();

    if (error) return { data: null, error: error.message };

    await this.logAction(
      'invitation_created',
      payload.primary_guest_name.trim(),
      `Added guest (${payload.phone.trim()}), max ${payload.max_guests} invite(s)`
    );
    return { data: data as InvitationRecord, error: null };
  }

  async bulkCreateInvitations(
    rows: { primary_guest_name: string; phone: string; max_guests: number }[]
  ): Promise<{ inserted: number; error: string | null }> {
    if (rows.length === 0) return { inserted: 0, error: null };
    const session = await this.getSession();
    const payload = rows.map((r) => ({
      owner_id: session?.user.id,
      primary_guest_name: r.primary_guest_name.trim(),
      phone: r.phone.trim(),
      max_guests: Math.max(1, Math.min(20, Math.round(r.max_guests || 1))),
    }));

    const { data, error } = await this.client
      .from('invitations')
      .insert(payload)
      .select('id');

    if (error) return { inserted: 0, error: error.message };

    const count = data?.length ?? rows.length;
    await this.logAction(
      'excel_imported',
      `${count} guest(s)`,
      `Bulk imported ${count} guest(s) from Excel sheet`
    );
    return { inserted: count, error: null };
  }

  async markInvitationSent(inv: InvitationRecord): Promise<{ error: string | null }> {
    const nextStatus: InvitationStatus = inv.status === 'created' ? 'sent' : inv.status;
    const { error } = await this.client
      .from('invitations')
      .update({
        status: nextStatus,
        sent_at: inv.sent_at ?? new Date().toISOString(),
      })
      .eq('id', inv.id);

    if (!error) {
      await this.logAction(
        'invitation_sent',
        inv.primary_guest_name,
        `WhatsApp invite link opened (${inv.phone}, max ${inv.max_guests})`
      );
    }
    return { error: error ? error.message : null };
  }

  async confirmInvitationAndGeneratePasses(
    inv: InvitationRecord
  ): Promise<{ pass: QrPassRecord | null; totalGuests: number; error: string | null }> {
    const session = await this.getSession();
    const names =
      inv.attendee_names && inv.attendee_names.length > 0
        ? inv.attendee_names
        : [inv.primary_guest_name];
    const totalGuests = names.length;

    // Single QR code per invitation containing all guest details
    const { data: existing } = await this.client
      .from('qr_passes')
      .select('*')
      .eq('invitation_id', inv.id)
      .order('created_at', { ascending: true })
      .limit(1);

    let pass: QrPassRecord | null = (existing?.[0] as QrPassRecord) ?? null;

    if (!pass) {
      const { data: created, error: passErr } = await this.client
        .from('qr_passes')
        .insert({
          owner_id: session?.user.id ?? undefined,
          invitation_id: inv.id,
          attendee_name: inv.primary_guest_name,
        })
        .select('*')
        .single();

      if (passErr) {
        return { pass: null, totalGuests, error: passErr.message };
      }
      pass = created as QrPassRecord;
    }

    const { error: invErr } = await this.client
      .from('invitations')
      .update({
        status: 'confirmed',
        confirmed_at: inv.confirmed_at ?? new Date().toISOString(),
      })
      .eq('id', inv.id);

    if (invErr) {
      return { pass, totalGuests, error: invErr.message };
    }

    await this.logAction(
      'invitation_confirmed',
      inv.primary_guest_name,
      `Confirmed & generated 1 QR pass (Total: ${totalGuests}): ${names.join(', ')}`
    );

    return { pass, totalGuests, error: null };
  }

  async deleteInvitation(inv: InvitationRecord): Promise<{ error: string | null }> {
    const { error } = await this.client.from('invitations').delete().eq('id', inv.id);
    if (!error) {
      await this.logAction('invitation_deleted', inv.primary_guest_name, 'Deleted invitation entry');
    }
    return { error: error ? error.message : null };
  }

  async getAllQrPasses(): Promise<{ data: QrPassRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('qr_passes')
      .select('*')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as QrPassRecord[], error: error ? error.message : null };
  }

  // --- Admin: Guards ---
  async getAllGuards(): Promise<{ data: GuardRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('guards')
      .select('id, name, is_active, last_login_at, created_at')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as GuardRecord[], error: error ? error.message : null };
  }

  async createGuard(name: string, pin: string): Promise<{ error: string | null }> {
    const { error } = await this.client.rpc('admin_create_guard', {
      p_name: name,
      p_pin: pin,
    });
    return { error: error ? error.message : null };
  }

  async toggleGuardActive(guard: GuardRecord): Promise<{ error: string | null }> {
    const next = !guard.is_active;
    const { error } = await this.client
      .from('guards')
      .update({ is_active: next })
      .eq('id', guard.id);
    if (!error) {
      await this.logAction(
        'guard_toggled',
        guard.name,
        next ? 'Guard account enabled' : 'Guard account disabled'
      );
    }
    return { error: error ? error.message : null };
  }

  async deleteGuard(guard: GuardRecord): Promise<{ error: string | null }> {
    const { error } = await this.client.from('guards').delete().eq('id', guard.id);
    if (!error) {
      await this.logAction('guard_deleted', guard.name, 'Guard account deleted');
    }
    return { error: error ? error.message : null };
  }

  // --- Admin: Activity Logs ---
  async getActivityLogs(): Promise<{ data: ActivityLogRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    return { data: (data ?? []) as ActivityLogRecord[], error: error ? error.message : null };
  }

  // --- Guard Scanner RPCs ---
  async guardLogin(
    name: string,
    pin: string
  ): Promise<{ ok: boolean; guard_name?: string; session_token?: string; error?: string }> {
    const { data, error } = await this.client.rpc('guard_login', {
      p_name: name,
      p_pin: pin,
    });
    if (error) return { ok: false, error: error.message };
    return data as { ok: boolean; guard_name?: string; session_token?: string; error?: string };
  }

  async guardLookupQr(sessionToken: string, qrToken: string): Promise<GuardLookupResult> {
    const { data, error } = await this.client.rpc('guard_lookup_qr', {
      p_session_token: sessionToken,
      p_qr_token: qrToken,
    });
    if (error) return { status: 'invalid', message: error.message };
    return data as GuardLookupResult;
  }

  async guardConfirmEntry(
    sessionToken: string,
    qrToken: string
  ): Promise<{ ok: boolean; attendee_name?: string; used_at?: string; error?: string }> {
    const { data, error } = await this.client.rpc('guard_confirm_entry', {
      p_session_token: sessionToken,
      p_qr_token: qrToken,
    });
    if (error) return { ok: false, error: error.message };
    return data as { ok: boolean; attendee_name?: string; used_at?: string; error?: string };
  }

  async guardListConfirmed(sessionToken: string): Promise<GuardConfirmedGuest[]> {
    const { data, error } = await this.client.rpc('guard_list_confirmed', {
      p_session_token: sessionToken,
    });
    if (error || !data?.guests) return [];
    return data.guests as GuardConfirmedGuest[];
  }

  // --- Legacy / General RSVPs, Wishes & Voice Notes ---
  async getAllRsvps(): Promise<{ data: RsvpRecord[]; error: string | null }> {
    const { data, error } = await this.client
      .from('rsvps')
      .select('*')
      .order('created_at', { ascending: false });
    return { data: (data ?? []) as RsvpRecord[], error: error ? error.message : null };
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
