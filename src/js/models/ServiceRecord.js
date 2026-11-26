import { Vehicle } from './Vehicle.js';

export class ServiceRecord {
  static CATEGORIES = {
    oil: { label: 'Yağ & Filtr', icon: '🛢️', color: '#f59e0b' },
    brakes: { label: 'Əyləc / Nakladka', icon: '🛑', color: '#ef4444' },
    repair: { label: 'Təmir & Detal', icon: '🔧', color: '#3b82f6' },
    fuel: { label: 'Yanacaq', icon: '⛽', color: '#10b981' },
    document: { label: 'Sənəd & Sığorta', icon: '📄', color: '#a855f7' },
  };

  constructor({
    id = null,
    vehicleId = '',
    category = 'repair',
    title = '',
    notes = '',
    kmAtService = 0,
    costAzn = 0,
    fuelLiters = 0,
    serviceDate = null,
    receiptImage = null,
    verifiedServiceName = null,
    isServiceVerified = false,
    createdAt = null,
  } = {}) {
    this.id = id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.vehicleId = vehicleId;
    this.category = ServiceRecord.CATEGORIES[category] ? category : 'repair';
    this.title = String(title).trim();
    this.notes = String(notes).trim();
    this.kmAtService = Math.max(0, Math.round(Number(kmAtService) || 0));
    this.costAzn = Math.max(0, Number(Number(costAzn || 0).toFixed(2)));
    this.fuelLiters = Math.max(0, Number(Number(fuelLiters || 0).toFixed(2)));
    this.serviceDate = serviceDate || Vehicle.todayIso();
    this.receiptImage = receiptImage || null;
    this.verifiedServiceName = verifiedServiceName ? String(verifiedServiceName).trim() : null;
    this.isServiceVerified = Boolean(isServiceVerified && this.verifiedServiceName);
    this.createdAt = createdAt || new Date().toISOString();
  }

  get categoryMeta() {
    return ServiceRecord.CATEGORIES[this.category] || ServiceRecord.CATEGORIES.repair;
  }

  get isVerified() {
    return Boolean(this.isServiceVerified && this.verifiedServiceName);
  }

  validate() {
    const errors = [];
    if (!this.vehicleId) errors.push('Maşın seçilməyib.');
    if (!this.title) errors.push('Xidmət və ya detalın adını yazın.');
    if (this.costAzn < 0) errors.push('Məbləğ mənfi ola bilməz.');
    return errors;
  }

  toJSON() {
    return {
      id: this.id,
      vehicleId: this.vehicleId,
      category: this.category,
      title: this.title,
      notes: this.notes,
      kmAtService: this.kmAtService,
      costAzn: this.costAzn,
      fuelLiters: this.fuelLiters,
      serviceDate: this.serviceDate,
      receiptImage: this.receiptImage,
      verifiedServiceName: this.verifiedServiceName,
      isServiceVerified: this.isServiceVerified,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(data) {
    return new ServiceRecord(data);
  }
}