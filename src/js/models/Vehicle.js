export class Vehicle {
  static POPULAR_BRANDS = [
    'Mercedes-Benz',
    'Hyundai',
    'Kia',
    'Toyota',
    'Opel',
    'Chevrolet',
    'BMW',
    'LADA (VAZ)',
    'Nissan',
    'Volkswagen',
    'Ford',
    'BYD',
    'Changan',
    'Geely',
    'Chery',
    'Lexus',
    'Honda',
    'Mazda',
    'Mitsubishi',
    'Renault',
    'Skoda',
    'Audi',
    'Land Rover',
    'Porsche',
  ];

  constructor({
    id = null,
    brand = '',
    model = '',
    year = new Date().getFullYear(),
    plateNumber = '',
    vin = '',
    engine = '',
    fuelType = 'Benzin',
    currentKm = 0,
    avgDailyKm = 40,
    lastKmUpdate = null,
    passportSlug = null,
    driverName = '',
    driverPhone = '',
    dailyPlanAzn = 0,
    oilSpec = '',
    tireSize = '',
    batterySpec = '',
    documents = [],
    planPayments = [],
    isDemo = false,
    createdAt = null,
  } = {}) {
    this.id = id || `veh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.brand = String(brand).trim();
    this.model = String(model).trim();
    this.year = Number(year) || new Date().getFullYear();
    this.plateNumber = String(plateNumber).trim().toUpperCase();
    this.vin = String(vin).trim().toUpperCase();
    this.engine = String(engine).trim();
    this.fuelType = fuelType;
    this.currentKm = Math.max(0, Math.round(Number(currentKm) || 0));
    this.avgDailyKm = Math.max(1, Math.min(1000, Math.round(Number(avgDailyKm) || 40)));
    this.lastKmUpdate = lastKmUpdate || Vehicle.todayIso();
    this.passportSlug = passportSlug || this.#generateSlug();
    this.driverName = String(driverName || '').trim();
    this.driverPhone = String(driverPhone || '').trim();
    this.dailyPlanAzn = Math.max(0, Number(Number(dailyPlanAzn || 0).toFixed(2)));
    this.oilSpec = String(oilSpec || '').trim();
    this.tireSize = String(tireSize || '').trim();
    this.batterySpec = String(batterySpec || '').trim();
    this.documents = Array.isArray(documents) ? documents : [];
    this.planPayments = Array.isArray(planPayments) ? planPayments : [];
    this.isDemo = Boolean(isDemo);
    this.createdAt = createdAt || new Date().toISOString();
  }

  static todayIso() {
    return Vehicle.formatLocalIso(new Date());
  }

  static formatLocalIso(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  static addDaysIso(isoDate, days) {
    const d = Vehicle.parseLocalDate(isoDate);
    d.setDate(d.getDate() + Number(days || 0));
    return Vehicle.formatLocalIso(d);
  }

  static formatDisplayDate(isoDate) {
    if (!isoDate) return '—';
    const [y, m, d] = String(isoDate).slice(0, 10).split('-');
    if (!y || !m || !d) return String(isoDate);
    return `${d}.${m}.${y}`;
  }

  static parseLocalDate(isoDate) {
    if (!isoDate) return new Date();
    return new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  }

  #generateSlug() {
    const cleanPlate = (this.plateNumber || 'CAR').replace(/[^A-Z0-9]/g, '');
    const suffix = Math.random().toString(36).slice(2, 6);
    return `${cleanPlate}-${suffix}`.toLowerCase();
  }

  get fullName() {
    return `${this.brand} ${this.model} (${this.year})`.trim();
  }

  /**
   * Son yürüş yenilənməsindən keçən gün sayı
   */
  getDaysSinceUpdate() {
    const last = Vehicle.parseLocalDate(this.lastKmUpdate);
    const today = Vehicle.parseLocalDate(Vehicle.todayIso());
    const diffMs = today - last;
    return Math.max(0, Math.floor(diffMs / 86400000));
  }

  /**
   * Gündəlik orta yürüşə əsasən bugünkü təxmini yürüş
   */
  getEstimatedKm() {
    const days = this.getDaysSinceUpdate();
    return this.currentKm + days * this.avgDailyKm;
  }

  /**
   * Yeni yürüş daxil edildikdə gündəlik ortalamanı avtomatik dəqiqləşdirir.
   * Qoruma: köhnə tarixli və ya aşağı km daxil edilərsə cari yürüşü geri salmır.
   */
  applyOdometerReading(newKm, readingDateIso = Vehicle.todayIso()) {
    const parsedKm = Math.round(Number(newKm));
    if (!Number.isFinite(parsedKm) || parsedKm <= 0) return false;

    if (parsedKm <= this.currentKm) {
      return false; // Köhnə servis qeydi ola bilər, cari yürüşü pozmuruq
    }

    const oldDate = Vehicle.parseLocalDate(this.lastKmUpdate);
    const newDate = Vehicle.parseLocalDate(readingDateIso);
    const daysDiff = Math.floor((newDate - oldDate) / 86400000);
    const kmDiff = parsedKm - this.currentKm;

    // Ən azı 3 gün fərq varsa gündəlik ortalamanı yumşaq şəkildə yenilə (EMA: 70/30)
    if (daysDiff >= 3 && kmDiff > 0) {
      const observedDaily = kmDiff / daysDiff;
      if (observedDaily >= 2 && observedDaily <= 800) {
        this.avgDailyKm = Math.round(this.avgDailyKm * 0.7 + observedDaily * 0.3);
      }
    }

    this.currentKm = parsedKm;
    this.lastKmUpdate = readingDateIso;
    return true;
  }

  validate() {
    const errors = [];
    if (!this.brand) errors.push('Marka daxil edilməlidir.');
    if (!this.model) errors.push('Model daxil edilməlidir.');
    if (!this.plateNumber) errors.push('Dövlət nömrə nişanı daxil edilməlidir.');
    if (this.year < 1950 || this.year > new Date().getFullYear() + 1) {
      errors.push('Buraxılış ili düzgün deyil.');
    }
    return errors;
  }

  toJSON() {
    return {
      id: this.id,
      brand: this.brand,
      model: this.model,
      year: this.year,
      plateNumber: this.plateNumber,
      vin: this.vin,
      engine: this.engine,
      fuelType: this.fuelType,
      currentKm: this.currentKm,
      avgDailyKm: this.avgDailyKm,
      lastKmUpdate: this.lastKmUpdate,
      passportSlug: this.passportSlug,
      driverName: this.driverName,
      driverPhone: this.driverPhone,
      dailyPlanAzn: this.dailyPlanAzn,
      oilSpec: this.oilSpec,
      tireSize: this.tireSize,
      batterySpec: this.batterySpec,
      documents: this.documents,
      planPayments: this.planPayments,
      isDemo: this.isDemo,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(data) {
    return new Vehicle(data);
  }
}