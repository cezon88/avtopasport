import { Vehicle } from '../models/Vehicle.js';
import { ServiceRecord } from '../models/ServiceRecord.js';
import { Reminder } from '../models/Reminder.js';

/**
 * Repository Pattern:
 * Bütün metodlar async yazılıb ki, gələcəkdə LocalStorage əvəzinə
 * Supabase qoşulduqda tətbiqin qalan hissəsində heç bir dəyişiklik edilməsin.
 */
export class StorageRepository {
  constructor(namespace = 'avtopasport_v1') {
    this.keys = {
      vehicles: `${namespace}_vehicles`,
      records: `${namespace}_records`,
      reminders: `${namespace}_reminders`,
      settings: `${namespace}_settings`,
    };
  }

  #read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      console.error(`[StorageRepository] Oxuma xətası (${key}):`, err);
      return fallback;
    }
  }

  #write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error(`[StorageRepository] Yazma xətası (${key}):`, err);
      throw new Error('Yaddaş doludur. Köhnə qəbz şəkillərini silməyi yoxlayın.');
    }
  }

  /* --- VEHICLES --- */
  async getAllVehicles() {
    return this.#read(this.keys.vehicles, []).map((v) => Vehicle.fromJSON(v));
  }

  async saveVehicle(vehicle) {
    const list = await this.getAllVehicles();
    const idx = list.findIndex((v) => v.id === vehicle.id);
    if (idx >= 0) list[idx] = vehicle;
    else list.push(vehicle);
    this.#write(this.keys.vehicles, list.map((v) => v.toJSON()));
    return vehicle;
  }

  async deleteVehicle(vehicleId) {
    const vehicles = (await this.getAllVehicles()).filter((v) => v.id !== vehicleId);
    const records = this.#read(this.keys.records, []).filter((r) => r.vehicleId !== vehicleId);
    const reminders = this.#read(this.keys.reminders, []).filter((r) => r.vehicleId !== vehicleId);
    this.#write(this.keys.vehicles, vehicles.map((v) => v.toJSON()));
    this.#write(this.keys.records, records);
    this.#write(this.keys.reminders, reminders);
  }

  /* --- SERVICE RECORDS --- */
  async getRecordsByVehicle(vehicleId) {
    const all = this.#read(this.keys.records, []);
    return all
      .filter((r) => r.vehicleId === vehicleId)
      .map((r) => ServiceRecord.fromJSON(r))
      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate) || b.kmAtService - a.kmAtService);
  }

  async saveRecord(record) {
    const all = this.#read(this.keys.records, []);
    const idx = all.findIndex((r) => r.id === record.id);
    if (idx >= 0) all[idx] = record.toJSON();
    else all.push(record.toJSON());
    this.#write(this.keys.records, all);
    return record;
  }

  async deleteRecord(recordId) {
    const all = this.#read(this.keys.records, []).filter((r) => r.id !== recordId);
    this.#write(this.keys.records, all);
  }

  /* --- REMINDERS --- */
  async getRemindersByVehicle(vehicleId) {
    const all = this.#read(this.keys.reminders, []);
    return all
      .filter((r) => r.vehicleId === vehicleId)
      .map((r) => Reminder.fromJSON(r));
  }

  async saveReminder(reminder) {
    const all = this.#read(this.keys.reminders, []);
    const idx = all.findIndex((r) => r.id === reminder.id);
    if (idx >= 0) all[idx] = reminder.toJSON();
    else all.push(reminder.toJSON());
    this.#write(this.keys.reminders, all);
    return reminder;
  }

  async deleteReminder(reminderId) {
    const all = this.#read(this.keys.reminders, []).filter((r) => r.id !== reminderId);
    this.#write(this.keys.reminders, all);
  }

  /* --- SETTINGS --- */
  async getSettings() {
    const saved = this.#read(this.keys.settings, {});
    return {
      activeVehicleId: null,
      geminiApiKey: '',
      usageMode: null, // null = ilk açılış seçimi, 'personal' | 'business'
      plan: 'free', // 'free' | 'pro' | 'business'
      planExpiresAt: null,
      ...saved,
    };
  }

  async saveSettings(partialSettings) {
    const current = await this.getSettings();
    const updated = { ...current, ...partialSettings };
    this.#write(this.keys.settings, updated);
    return updated;
  }

  /* --- BACKUP / RESTORE --- */
  async exportBackup() {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      vehicles: this.#read(this.keys.vehicles, []),
      records: this.#read(this.keys.records, []),
      reminders: this.#read(this.keys.reminders, []),
    };
  }

  async importBackup(jsonObj) {
    if (!jsonObj || typeof jsonObj !== 'object' || !Array.isArray(jsonObj.vehicles)) {
      throw new Error('Fayl formatı düzgün deyil.');
    }
    if (jsonObj.records !== undefined && !Array.isArray(jsonObj.records)) {
      throw new Error('Fayl formatı düzgün deyil (records).');
    }
    if (jsonObj.reminders !== undefined && !Array.isArray(jsonObj.reminders)) {
      throw new Error('Fayl formatı düzgün deyil (reminders).');
    }

    const vehicles = jsonObj.vehicles
      .filter((v) => v && typeof v === 'object')
      .map((v) => Vehicle.fromJSON(v).toJSON());
    const records = (jsonObj.records || [])
      .filter((r) => r && typeof r === 'object')
      .map((r) => ServiceRecord.fromJSON(r).toJSON());
    const reminders = (jsonObj.reminders || [])
      .filter((r) => r && typeof r === 'object')
      .map((r) => Reminder.fromJSON(r).toJSON());

    this.#write(this.keys.vehicles, vehicles);
    this.#write(this.keys.records, records);
    this.#write(this.keys.reminders, reminders);
  }

  /* --- İLK AÇILIŞ (BOŞ QARAJ — KÖHNƏ DEMO OPEL ASTRA F TƏMİZLƏNİR) --- */
  async seedDemoDataIfEmpty() {
    const cleanedKey = `${this.keys.vehicles}_demo_cleaned`;
    if (!localStorage.getItem(cleanedKey)) {
      const vehicles = await this.getAllVehicles();
      const demo = vehicles.find(
        (v) => v.plateNumber === '90-AP-197' && v.vin === 'W0L000051V2148932'
      );
      if (demo) {
        await this.deleteVehicle(demo.id);
        const remaining = await this.getAllVehicles();
        if (remaining.length === 0) {
          await this.saveSettings({ activeVehicleId: null });
        }
      }
      localStorage.setItem(cleanedKey, '1');
    }
    return false;
  }
}