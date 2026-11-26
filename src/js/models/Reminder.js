import { Vehicle } from './Vehicle.js';

export class Reminder {
  static TYPES = {
    oil: { label: 'Mühərrik Yağı', icon: '🛢️', defaultKm: 8000, defaultDays: 365 },
    pads: { label: 'Nakladka Yoxlanışı', icon: '🛑', defaultKm: 20000, defaultDays: 365 },
    insurance: { label: 'İcbari Sığorta', icon: '🛡️', defaultKm: null, defaultDays: 365 },
    inspection: { label: 'Texniki Baxış', icon: '✅', defaultKm: null, defaultDays: 365 },
    poa: { label: 'Etibarnamə', icon: '📜', defaultKm: null, defaultDays: 365 },
    custom: { label: 'Digər Xatırlatma', icon: '🔔', defaultKm: null, defaultDays: 180 },
  };

  constructor({
    id = null,
    vehicleId = '',
    type = 'custom',
    title = '',
    targetKm = null,
    intervalKm = null,
    targetDate = null,
    intervalDays = null,
    isActive = true,
  } = {}) {
    this.id = id || `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.vehicleId = vehicleId;
    this.type = Reminder.TYPES[type] ? type : 'custom';
    this.title = String(title).trim() || Reminder.TYPES[this.type].label;
    this.targetKm = targetKm !== null && targetKm !== '' ? Math.round(Number(targetKm)) : null;
    this.intervalKm = intervalKm !== null && intervalKm !== '' ? Math.round(Number(intervalKm)) : Reminder.TYPES[this.type].defaultKm;
    this.targetDate = targetDate || null;
    this.intervalDays = intervalDays !== null && intervalDays !== '' ? Math.round(Number(intervalDays)) : Reminder.TYPES[this.type].defaultDays;
    this.isActive = Boolean(isActive);
  }

  get typeMeta() {
    return Reminder.TYPES[this.type] || Reminder.TYPES.custom;
  }

  /**
   * Həm kilometr, həm də tarix üzrə statusu hesablayır və ən kritik olanı qaytarır.
   */
  evaluate(estimatedKm) {
    const results = [];

    if (this.targetKm !== null && Number.isFinite(this.targetKm)) {
      const remKm = this.targetKm - estimatedKm;
      const baseInterval = this.intervalKm || 8000;
      const usedRatio = (baseInterval - remKm) / baseInterval;
      const progress = Math.max(0, Math.min(100, Math.round(usedRatio * 100)));

      let status = 'ok';
      if (remKm <= 500) status = 'danger';
      else if (remKm <= 1500) status = 'warning';

      const text = remKm > 0
        ? `${remKm.toLocaleString('az-AZ')} km qalıb`
        : `${Math.abs(remKm).toLocaleString('az-AZ')} km gecikir!`;

      results.push({ status, progress, text, priority: status === 'danger' ? 3 : status === 'warning' ? 2 : 1 });
    }

    if (this.targetDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const target = new Date(`${this.targetDate.slice(0, 10)}T00:00:00`);
      const remDays = Math.ceil((target - today) / 86400000);
      const baseDays = this.intervalDays || 365;
      const usedRatio = (baseDays - remDays) / baseDays;
      const progress = Math.max(0, Math.min(100, Math.round(usedRatio * 100)));

      let status = 'ok';
      if (remDays <= 7) status = 'danger';
      else if (remDays <= 25) status = 'warning';

      const text = remDays > 0
        ? `${remDays} gün qalıb`
        : remDays === 0
          ? 'Bu gün bitir!'
          : `${Math.abs(remDays)} gün gecikir!`;

      results.push({ status, progress, text, priority: status === 'danger' ? 3 : status === 'warning' ? 2 : 1 });
    }

    if (results.length === 0) {
      return { status: 'ok', progress: 0, text: 'Limit təyin edilməyib', details: '' };
    }

    // Ən yüksək prioritetli (və ya faizi çox olan) xəbərdarlığı seç
    results.sort((a, b) => b.priority - a.priority || b.progress - a.progress);
    const primary = results[0];
    const details = results.map((r) => r.text).join(' • ');

    return {
      status: primary.status,
      progress: primary.progress,
      text: primary.text,
      details,
    };
  }

  /**
   * Xidmət yeniləndikdə (məs: yağ dəyişildi) xatırlatmanı növbəti dövrə atır.
   */
  resetFromService(kmAtService, serviceDateIso) {
    if (this.intervalKm && kmAtService > 0) {
      this.targetKm = kmAtService + this.intervalKm;
    }
    if (this.intervalDays && serviceDateIso) {
      this.targetDate = Vehicle.addDaysIso(serviceDateIso, this.intervalDays);
    }
  }

  toJSON() {
    return {
      id: this.id,
      vehicleId: this.vehicleId,
      type: this.type,
      title: this.title,
      targetKm: this.targetKm,
      intervalKm: this.intervalKm,
      targetDate: this.targetDate,
      intervalDays: this.intervalDays,
      isActive: this.isActive,
    };
  }

  static fromJSON(data) {
    return new Reminder(data);
  }
}