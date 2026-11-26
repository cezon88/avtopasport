import { APP_CONFIG, isSupabaseConfigured } from '../config.js';
import { Vehicle } from '../models/Vehicle.js';
import { ServiceRecord } from '../models/ServiceRecord.js';
import { Reminder } from '../models/Reminder.js';

/**
 * Bulud Repository (Supabase):
 * StorageRepository ilə eyni interfeysi saxlayır — beləliklə AppState və View-lar
 * dəyişmədən həm lokal, həm də bulud rejimində işləyir.
 */
export class SupabaseRepository {
  constructor(localNamespace = 'avtopasport_v1') {
    this.localSettingsKey = `${localNamespace}_settings`;
    this.client = null;
    this.sdkPromise = null;
  }

  get isConfigured() {
    return isSupabaseConfigured();
  }

  async getClient() {
    if (!this.isConfigured) return null;
    if (this.client) return this.client;
    if (!this.sdkPromise) {
      this.sdkPromise = import('https://esm.sh/@supabase/supabase-js@2').then(({ createClient }) => {
        this.client = createClient(APP_CONFIG.SUPABASE_URL.trim(), APP_CONFIG.SUPABASE_ANON_KEY.trim(), {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return this.client;
      });
    }
    return this.sdkPromise;
  }

  /* --- AUTHENTICATION --- */
  async getSession() {
    const client = await this.getClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data?.session || null;
  }

  async getCurrentUser() {
    const session = await this.getSession();
    return session?.user || null;
  }

  async signInWithGoogle() {
    const client = await this.getClient();
    if (!client) throw new Error('Supabase konfiqurasiya edilməyib.');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href.split('#')[0] },
    });
    if (error) throw new Error(error.message);
  }

  async signInWithEmail(email, password) {
    const client = await this.getClient();
    if (!client) throw new Error('Supabase konfiqurasiya edilməyib.');
    const { data, error } = await client.auth.signInWithPassword({
      email: String(email).trim(),
      password: String(password),
    });
    if (error) throw new Error(error.message);
    return data.user;
  }

  async signUpWithEmail(email, password) {
    const client = await this.getClient();
    if (!client) throw new Error('Supabase konfiqurasiya edilməyib.');
    const { data, error } = await client.auth.signUp({
      email: String(email).trim(),
      password: String(password),
    });
    if (error) throw new Error(error.message);
    return data;
  }

  async signOut() {
    const client = await this.getClient();
    if (!client) return;
    await client.auth.signOut();
  }

  async onAuthStateChange(callback) {
    const client = await this.getClient();
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
    return () => data.subscription.unsubscribe();
  }

  async #requireUser() {
    const client = await this.getClient();
    const user = await this.getCurrentUser();
    if (!client || !user) {
      throw new Error('Bulud əməliyyatı üçün daxil olun.');
    }
    return { client, user };
  }

  /* --- VEHICLES --- */
  async getAllVehicles() {
    const { client, user } = await this.#requireUser();
    const { data, error } = await client
      .from('vehicles')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return (data || []).map((row) => this.#rowToVehicle(row));
  }

  async saveVehicle(vehicle) {
    const { client, user } = await this.#requireUser();
    const payload = this.#vehicleToRow(vehicle, user.id);
    const { error } = await client.from('vehicles').upsert(payload, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    return vehicle;
  }

  async deleteVehicle(vehicleId) {
    const { client, user } = await this.#requireUser();
    const { error } = await client
      .from('vehicles')
      .delete()
      .eq('id', vehicleId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
  }

  /* --- SERVICE RECORDS & STORAGE --- */
  async getRecordsByVehicle(vehicleId) {
    const { client, user } = await this.#requireUser();
    const { data, error } = await client
      .from('service_records')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .eq('user_id', user.id)
      .order('service_date', { ascending: false })
      .order('km_at_service', { ascending: false });

    if (error) throw new Error(error.message);

    const rows = data || [];
    const results = [];
    for (const row of rows) {
      let receiptUrl = null;
      if (row.receipt_image_url) {
        if (row.receipt_image_url.startsWith('http') || row.receipt_image_url.startsWith('data:')) {
          receiptUrl = row.receipt_image_url;
        } else {
          const { data: signed } = await client.storage
            .from('receipts')
            .createSignedUrl(row.receipt_image_url, 3600);
          receiptUrl = signed?.signedUrl || null;
        }
      }
      results.push(this.#rowToRecord(row, receiptUrl));
    }
    return results;
  }

  async saveRecord(record) {
    const { client, user } = await this.#requireUser();
    let storagePath = null;

    if (record.receiptImage) {
      if (record.receiptImage.startsWith('data:image/')) {
        storagePath = await this.#uploadReceiptBase64(client, user.id, record.id, record.receiptImage);
      } else {
        // Mövcud signed URL-dirsə bazadakı yolu qorumaq üçün əvvəlki dəyəri yoxla
        const { data: existing } = await client
          .from('service_records')
          .select('receipt_image_url')
          .eq('id', record.id)
          .maybeSingle();
        storagePath = existing?.receipt_image_url || null;
      }
    }

    const payload = this.#recordToRow(record, user.id, storagePath);
    const { error } = await client.from('service_records').upsert(payload, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    return record;
  }

  async deleteRecord(recordId) {
    const { client, user } = await this.#requireUser();
    const { data: existing } = await client
      .from('service_records')
      .select('receipt_image_url')
      .eq('id', recordId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing?.receipt_image_url && !existing.receipt_image_url.startsWith('http')) {
      await client.storage.from('receipts').remove([existing.receipt_image_url]).catch(() => {});
    }

    const { error } = await client
      .from('service_records')
      .delete()
      .eq('id', recordId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
  }

  /* --- REMINDERS --- */
  async getRemindersByVehicle(vehicleId) {
    const { client, user } = await this.#requireUser();
    const { data, error } = await client
      .from('reminders')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
    return (data || []).map((row) => this.#rowToReminder(row));
  }

  async saveReminder(reminder) {
    const { client, user } = await this.#requireUser();
    const payload = this.#reminderToRow(reminder, user.id);
    const { error } = await client.from('reminders').upsert(payload, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    return reminder;
  }

  async deleteReminder(reminderId) {
    const { client, user } = await this.#requireUser();
    const { error } = await client
      .from('reminders')
      .delete()
      .eq('id', reminderId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
  }

  /* --- SETTINGS (Cihazda saxlanır) --- */
  async getSettings() {
    try {
      const raw = localStorage.getItem(this.localSettingsKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return { activeVehicleId: null, geminiApiKey: '', usageMode: null, ...parsed };
    } catch {
      return { activeVehicleId: null, geminiApiKey: '', usageMode: null };
    }
  }

  async saveSettings(partialSettings) {
    const current = await this.getSettings();
    const updated = { ...current, ...partialSettings };
    localStorage.setItem(this.localSettingsKey, JSON.stringify(updated));
    return updated;
  }

  /* --- BACKUP / MIGRATION --- */
  async exportBackup() {
    const vehicles = await this.getAllVehicles();
    const records = [];
    const reminders = [];
    for (const v of vehicles) {
      records.push(...(await this.getRecordsByVehicle(v.id)));
      reminders.push(...(await this.getRemindersByVehicle(v.id)));
    }
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      vehicles: vehicles.map((v) => v.toJSON()),
      records: records.map((r) => r.toJSON()),
      reminders: reminders.map((r) => r.toJSON()),
    };
  }

  async importBackup(jsonObj) {
    if (!jsonObj || typeof jsonObj !== 'object' || !Array.isArray(jsonObj.vehicles)) {
      throw new Error('Fayl formatı düzgün deyil.');
    }
    for (const v of jsonObj.vehicles) {
      if (v && typeof v === 'object') await this.saveVehicle(Vehicle.fromJSON(v));
    }
    for (const r of jsonObj.records || []) {
      if (r && typeof r === 'object') await this.saveRecord(ServiceRecord.fromJSON(r));
    }
    for (const rem of jsonObj.reminders || []) {
      if (rem && typeof rem === 'object') await this.saveReminder(Reminder.fromJSON(rem));
    }
  }

  async seedDemoDataIfEmpty() {
    return false;
  }

  /**
   * İstifadəçi ilk dəfə buluda daxil olanda bulud boşdursa, lokal cihazdakı maşınları köçürür.
   */
  async migrateLocalDataIfCloudEmpty(localRepo) {
    const cloudVehicles = await this.getAllVehicles();
    if (cloudVehicles.length > 0) return false;

    const localBackup = await localRepo.exportBackup();
    if (!localBackup.vehicles.length) return false;

    await this.importBackup(localBackup);
    return true;
  }

  /* --- İCTİMAİ QR PASPORT --- */
  async fetchPublicPassport(slug) {
    const client = await this.getClient();
    if (!client) return null;
    const { data, error } = await client.rpc('get_public_passport', {
      p_slug: String(slug || '').trim(),
    });
    if (error) throw new Error(error.message);
    return data || null;
  }

  async verifyRecordWithCode(recordId, code) {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('verify_service_record_with_code', {
      p_record_id: recordId,
      p_code: String(code || '').trim(),
    });
    if (error) throw new Error(error.message);
    return data;
  }

  /* --- PLAN & LİSENZİYA KODLARI --- */
  async getUserSubscription() {
    const { client, user } = await this.#requireUser();
    const { data, error } = await client
      .from('user_profiles')
      .select('plan, plan_expires_at, is_admin')
      .eq('id', user.id)
      .maybeSingle();
    if (error) return { plan: 'free', planExpiresAt: null, isAdmin: false };
    return {
      plan: data?.plan || 'free',
      planExpiresAt: data?.plan_expires_at || null,
      isAdmin: Boolean(data?.is_admin),
    };
  }

  async redeemLicenseCode(code) {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('redeem_license_code', {
      p_code: String(code || '').trim(),
    });
    if (error) throw new Error(error.message);
    return data;
  }

  async setUserUsageMode(mode) {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('set_user_usage_mode', {
      p_mode: mode === 'business' ? 'business' : 'personal',
    });
    if (error) throw new Error(error.message);
    return data;
  }

  /* --- ADMİN PANELİ RPC-LƏRİ --- */
  async adminGetOverview() {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('admin_list_overview');
    if (error) throw new Error(error.message);
    return data;
  }

  async adminSetUserPlan(email, plan, days = 30) {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('admin_set_user_plan', {
      p_email: String(email || '').trim(),
      p_plan: plan,
      p_days: Number(days) || 30,
    });
    if (error) throw new Error(error.message);
    return data;
  }

  async adminCreateLicenseCode(plan, days = 30, note = '') {
    const { client } = await this.#requireUser();
    const { data, error } = await client.rpc('admin_create_license_code', {
      p_plan: plan,
      p_days: Number(days) || 30,
      p_note: String(note || '').trim(),
    });
    if (error) throw new Error(error.message);
    return data;
  }

  /* --- HELPERS --- */
  async #uploadReceiptBase64(client, userId, recordId, dataUrl) {
    const base64Body = dataUrl.split(',')[1];
    const binaryStr = atob(base64Body);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const path = `${userId}/${recordId}.jpg`;
    const { error } = await client.storage.from('receipts').upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (error) throw new Error(`Qəbz yüklənmədi: ${error.message}`);
    return path;
  }

  #rowToVehicle(row) {
    return new Vehicle({
      id: row.id,
      brand: row.brand,
      model: row.model,
      year: row.year,
      plateNumber: row.plate_number,
      vin: row.vin,
      engine: row.engine,
      fuelType: row.fuel_type,
      currentKm: row.current_km,
      avgDailyKm: row.avg_daily_km,
      lastKmUpdate: row.last_km_update,
      passportSlug: row.passport_slug,
      driverName: row.driver_name || '',
      driverPhone: row.driver_phone || '',
      dailyPlanAzn: row.daily_plan_azn || 0,
      oilSpec: row.oil_spec || '',
      tireSize: row.tire_size || '',
      batterySpec: row.battery_spec || '',
      documents: Array.isArray(row.documents) ? row.documents : [],
      planPayments: Array.isArray(row.plan_payments) ? row.plan_payments : [],
      createdAt: row.created_at,
    });
  }

  #vehicleToRow(v, userId) {
    return {
      id: v.id,
      user_id: userId,
      brand: v.brand,
      model: v.model,
      year: v.year,
      plate_number: v.plateNumber,
      vin: v.vin,
      engine: v.engine,
      fuel_type: v.fuelType,
      current_km: v.currentKm,
      avg_daily_km: v.avgDailyKm,
      last_km_update: v.lastKmUpdate,
      passport_slug: v.passportSlug,
      driver_name: v.driverName || '',
      driver_phone: v.driverPhone || '',
      daily_plan_azn: v.dailyPlanAzn || 0,
      oil_spec: v.oilSpec || '',
      tire_size: v.tireSize || '',
      battery_spec: v.batterySpec || '',
      documents: v.documents || [],
      plan_payments: v.planPayments || [],
    };
  }

  #rowToRecord(row, receiptUrl) {
    return new ServiceRecord({
      id: row.id,
      vehicleId: row.vehicle_id,
      category: row.category,
      title: row.title,
      notes: row.notes,
      kmAtService: row.km_at_service,
      costAzn: row.cost_azn,
      fuelLiters: row.fuel_liters,
      serviceDate: row.service_date,
      receiptImage: receiptUrl,
      verifiedServiceName: row.verified_service_name,
      isServiceVerified: Boolean(row.is_service_verified),
      createdAt: row.created_at,
    });
  }

  #recordToRow(r, userId, storagePath) {
    return {
      id: r.id,
      vehicle_id: r.vehicleId,
      user_id: userId,
      category: r.category,
      title: r.title,
      notes: r.notes,
      km_at_service: r.kmAtService,
      cost_azn: r.costAzn,
      fuel_liters: r.fuelLiters,
      service_date: r.serviceDate,
      receipt_image_url: storagePath,
      verified_service_name: r.verifiedServiceName,
      is_service_verified: r.isServiceVerified,
    };
  }

  #rowToReminder(row) {
    return new Reminder({
      id: row.id,
      vehicleId: row.vehicle_id,
      type: row.type,
      title: row.title,
      targetKm: row.target_km,
      intervalKm: row.interval_km,
      targetDate: row.target_date,
      intervalDays: row.interval_days,
      isActive: row.is_active,
    });
  }

  #reminderToRow(rem, userId) {
    return {
      id: rem.id,
      vehicle_id: rem.vehicleId,
      user_id: userId,
      type: rem.type,
      title: rem.title,
      target_km: rem.targetKm,
      interval_km: rem.intervalKm,
      target_date: rem.targetDate,
      interval_days: rem.intervalDays,
      is_active: rem.isActive,
    };
  }
}
