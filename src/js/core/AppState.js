import { Vehicle } from '../models/Vehicle.js';
import { ServiceRecord } from '../models/ServiceRecord.js';
import { Reminder } from '../models/Reminder.js';
import { isSupabaseConfigured, resolveLocalPartnerCode, PLAN_LIMITS, DEMO_LICENSE_CODES } from '../config.js';

/**
 * Tətbiqin mərkəzi biznes məntiqi və vəziyyət (State) idarəedicisi.
 * Bütün UI ekranları datanı buradan oxuyur və əməliyyatları buradan çağırır.
 */
export class AppState {
  constructor(localRepository, eventBus, aiScanner, cloudRepository = null, notificationService = null, obdService = null) {
    this.localRepo = localRepository;
    this.cloudRepo = cloudRepository;
    this.repo = localRepository;
    this.bus = eventBus;
    this.aiScanner = aiScanner;
    this.notifications = notificationService;
    this.obd = obdService;

    this.vehicles = [];
    this.activeVehicle = null;
    this.records = [];
    this.reminders = [];
    this.settings = { activeVehicleId: null, geminiApiKey: '' };
    this.activeTab = 'garage';
    this.cloudSession = null;
    this.cloudUser = null;
    this.subscription = { plan: 'free', planExpiresAt: null, isAdmin: false };
    this.isCloudConfigured = isSupabaseConfigured();
    this.deferredInstallPrompt = null;
    this.#authSubscribed = false;
  }

  #authSubscribed;

  setDeferredInstallPrompt(promptEvent) {
    this.deferredInstallPrompt = promptEvent;
    this.bus.emit('state:changed');
  }

  async promptPwaInstall() {
    if (!this.deferredInstallPrompt) return false;
    this.deferredInstallPrompt.prompt();
    const { outcome } = await this.deferredInstallPrompt.userChoice;
    this.deferredInstallPrompt = null;
    this.bus.emit('state:changed');
    return outcome === 'accepted';
  }

  async init() {
    if (this.isCloudConfigured && this.cloudRepo) {
      if (!this.#authSubscribed) {
        this.#authSubscribed = true;
        await this.cloudRepo.onAuthStateChange(async (_event, session) => {
          const prevUserId = this.cloudUser?.id || null;
          const nextUserId = session?.user?.id || null;
          this.cloudSession = session || null;
          this.cloudUser = session?.user || null;
          if (prevUserId !== nextUserId) {
            await this.#reloadActiveStorage();
          }
        });
      }
      this.cloudSession = await this.cloudRepo.getSession();
      this.cloudUser = this.cloudSession?.user || null;
    }

    await this.#reloadActiveStorage();
  }

  async #reloadActiveStorage() {
    if (this.cloudUser && this.cloudRepo) {
      this.repo = this.cloudRepo;
      try {
        const migrated = await this.cloudRepo.migrateLocalDataIfCloudEmpty(this.localRepo);
        if (migrated) {
          this.notify('Lokal məlumatlarınız bulud hesabınıza köçürüldü', 'success');
        }
      } catch (err) {
        console.warn('[AppState] Lokal miqrasiya xətası:', err);
      }
    } else {
      this.repo = this.localRepo;
      await this.repo.seedDemoDataIfEmpty();
    }

    this.settings = await this.repo.getSettings();
    this.vehicles = await this.repo.getAllVehicles();

    if (this.cloudUser && this.cloudRepo && this.repo === this.cloudRepo) {
      this.subscription = await this.cloudRepo.getUserSubscription();
    } else {
      const localPlan = this.settings.plan || 'free';
      const localExp = this.settings.planExpiresAt || null;
      const isExpired = localExp && new Date(localExp).getTime() <= Date.now();
      this.subscription = {
        plan: isExpired ? 'free' : localPlan,
        planExpiresAt: isExpired ? null : localExp,
        isAdmin: false,
      };
    }

    const savedActive = this.vehicles.find((v) => v.id === this.settings.activeVehicleId);
    this.activeVehicle = savedActive || this.vehicles[0] || null;

    if (this.activeVehicle) {
      await this.#loadActiveVehicleData();
    } else {
      this.records = [];
      this.reminders = [];
    }

    this.bus.emit('state:changed');
  }

  /* --- BULUD AUTH & AI SKANER --- */
  async signInWithGoogle() {
    if (!this.cloudRepo || !this.isCloudConfigured) {
      throw new Error('Supabase hələ qoşulmayıb (src/js/config.js).');
    }
    await this.cloudRepo.signInWithGoogle();
  }

  async signInWithEmail(email, password) {
    if (!this.cloudRepo || !this.isCloudConfigured) {
      throw new Error('Supabase hələ qoşulmayıb (src/js/config.js).');
    }
    await this.cloudRepo.signInWithEmail(email, password);
    this.notify('Hesaba daxil oldunuz', 'success');
  }

  async signUpWithEmail(email, password) {
    if (!this.cloudRepo || !this.isCloudConfigured) {
      throw new Error('Supabase hələ qoşulmayıb (src/js/config.js).');
    }
    const data = await this.cloudRepo.signUpWithEmail(email, password);
    if (data?.session) {
      this.notify('Qeydiyyat tamamlandı', 'success');
    } else {
      this.notify('Təsdiq linki e-poçtunuza göndərildi', 'info');
    }
  }

  async signOut() {
    if (!this.cloudRepo) return;
    await this.cloudRepo.signOut();
    this.cloudSession = null;
    this.cloudUser = null;
    await this.#reloadActiveStorage();
    this.notify('Hesabdan çıxış edildi', 'info');
  }

  async analyzeReceiptImage(base64DataUrl) {
    const token = this.cloudSession?.access_token || null;
    return this.aiScanner.analyzeReceiptOrOdometer(
      base64DataUrl,
      this.settings.geminiApiKey,
      token
    );
  }

  async explainObdCodeWithAI(code) {
    if (!this.obd) throw new Error('OBD servisi hazır deyil.');
    const token = this.cloudSession?.access_token || null;
    return this.obd.explainWithAI(code, this.activeVehicle, this.settings.geminiApiKey, token);
  }

  async analyzeDashboardWarningPhoto(base64DataUrl) {
    if (!this.obd) throw new Error('OBD servisi hazır deyil.');
    const token = this.cloudSession?.access_token || null;
    return this.obd.explainDashboardPhoto(
      base64DataUrl,
      this.activeVehicle,
      this.settings.geminiApiKey,
      token
    );
  }

  async verifyRecordWithPartnerCode(recordId, code) {
    const rec = this.records.find((r) => r.id === recordId);
    if (!rec) throw new Error('Servis qeydi tapılmadı.');

    let partnerName = null;
    if (this.cloudUser && this.cloudRepo && this.repo === this.cloudRepo) {
      partnerName = await this.cloudRepo.verifyRecordWithCode(recordId, code);
    } else {
      partnerName = resolveLocalPartnerCode(code);
      if (!partnerName) {
        throw new Error('Partnyor servis kodu tapılmadı (Demo kod: BABEK-2026).');
      }
      rec.verifiedServiceName = partnerName;
      rec.isServiceVerified = true;
      await this.repo.saveRecord(rec);
    }

    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify(`✓ ${partnerName} tərəfindən təsdiqləndi`, 'success');
    return partnerName;
  }

  async getFleetSummary() {
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const order = { danger: 3, warning: 2, ok: 1 };

    let fleetMonthCost = 0;
    let fleetTotalCost = 0;
    let fleetDailyPlanSum = 0;
    let fleetMonthCollected = 0;
    let urgentAlerts = 0;

    const items = await Promise.all(
      this.vehicles.map(async (car) => {
        const [records, reminders] = await Promise.all([
          this.repo.getRecordsByVehicle(car.id),
          this.repo.getRemindersByVehicle(car.id),
        ]);

        const totalCost = records.reduce((s, r) => s + r.costAzn, 0);
        const monthCost = records
          .filter((r) => r.serviceDate.startsWith(currentMonthPrefix))
          .reduce((s, r) => s + r.costAzn, 0);

        const monthCollected = (car.planPayments || [])
          .filter((p) => String(p.date || '').startsWith(currentMonthPrefix))
          .reduce((s, p) => s + (Number(p.amountAzn) || 0), 0);

        fleetTotalCost += totalCost;
        fleetMonthCost += monthCost;
        fleetDailyPlanSum += car.dailyPlanAzn || 0;
        fleetMonthCollected += monthCollected;

        const estKm = car.getEstimatedKm();
        const evaluated = reminders
          .map((rem) => ({ rem, evalInfo: rem.evaluate(estKm) }))
          .sort((a, b) => order[b.evalInfo.status] - order[a.evalInfo.status] || b.evalInfo.progress - a.evalInfo.progress);

        const worst = evaluated[0] || null;
        const worstStatus = worst ? worst.evalInfo.status : 'ok';
        if (worstStatus === 'danger') urgentAlerts += 1;

        return {
          car,
          estKm,
          totalCost,
          monthCost,
          monthCollected,
          recordCount: records.length,
          worstStatus,
          nextAlertText: worst ? `${worst.rem.title}: ${worst.evalInfo.text}` : 'Problem yoxdur',
        };
      })
    );

    items.sort((a, b) => order[b.worstStatus] - order[a.worstStatus]);
    const fleetEstMonthlyRevenue = fleetDailyPlanSum * 30;
    return {
      vehicleCount: this.vehicles.length,
      fleetMonthCost,
      fleetTotalCost,
      fleetDailyPlanSum,
      fleetEstMonthlyRevenue,
      fleetMonthCollected,
      urgentAlerts,
      items,
    };
  }

  /* --- MAŞIN SƏNƏDLƏRİ CİBİ --- */
  async addVehicleDocument({ title, imageDataUrl }) {
    if (!this.activeVehicle) throw new Error('Aktiv maşın yoxdur.');
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) throw new Error('Sənədin adını yazın.');
    if (!imageDataUrl) throw new Error('Sənəd şəkli seçilməyib.');

    const nextDocs = [
      ...(this.activeVehicle.documents || []),
      {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        imageDataUrl,
        updatedAt: Vehicle.todayIso(),
      },
    ];
    this.activeVehicle.documents = nextDocs;
    await this.repo.saveVehicle(this.activeVehicle);
    this.vehicles = await this.repo.getAllVehicles();
    this.activeVehicle = this.vehicles.find((v) => v.id === this.activeVehicle.id);
    this.bus.emit('state:changed');
    this.notify('Sənəd yadda saxlanıldı', 'success');
  }

  async deleteVehicleDocument(docId) {
    if (!this.activeVehicle) return;
    this.activeVehicle.documents = (this.activeVehicle.documents || []).filter((d) => d.id !== docId);
    await this.repo.saveVehicle(this.activeVehicle);
    this.vehicles = await this.repo.getAllVehicles();
    this.activeVehicle = this.vehicles.find((v) => v.id === this.activeVehicle.id);
    this.bus.emit('state:changed');
    this.notify('Sənəd silindi', 'info');
  }

  /* --- TAKSİ PARKI PLAN / İCARƏ ÖDƏNİŞLƏRİ --- */
  async addPlanPayment(vehicleId, { amountAzn, date, driverName, notes }) {
    const car = this.vehicles.find((v) => v.id === vehicleId) || this.activeVehicle;
    if (!car) throw new Error('Maşın tapılmadı.');

    const amt = Number(Number(amountAzn || 0).toFixed(2));
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error('Ödəniş məbləği 0-dan böyük olmalıdır.');
    }

    const payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amountAzn: amt,
      date: date || Vehicle.todayIso(),
      driverName: String(driverName || car.driverName || '').trim(),
      notes: String(notes || '').trim(),
    };

    car.planPayments = [payment, ...(car.planPayments || [])];
    await this.repo.saveVehicle(car);
    this.vehicles = await this.repo.getAllVehicles();
    if (this.activeVehicle?.id === car.id) {
      this.activeVehicle = this.vehicles.find((v) => v.id === car.id);
    }
    this.bus.emit('state:changed');
    this.notify(`Plan ödənişi yazıldı: +${amt} AZN`, 'success');
  }

  async deletePlanPayment(vehicleId, paymentId) {
    const car = this.vehicles.find((v) => v.id === vehicleId) || this.activeVehicle;
    if (!car) return;
    car.planPayments = (car.planPayments || []).filter((p) => p.id !== paymentId);
    await this.repo.saveVehicle(car);
    this.vehicles = await this.repo.getAllVehicles();
    if (this.activeVehicle?.id === car.id) {
      this.activeVehicle = this.vehicles.find((v) => v.id === car.id);
    }
    this.bus.emit('state:changed');
    this.notify('Ödəniş qeydi silindi', 'info');
  }

  get usageMode() {
    return this.settings.usageMode || 'personal';
  }

  get isBusinessMode() {
    return this.usageMode === 'business';
  }

  async setUsageMode(mode) {
    const cleanMode = mode === 'business' ? 'business' : 'personal';
    this.settings = await this.repo.saveSettings({ usageMode: cleanMode });
    if (this.cloudUser && this.cloudRepo && this.repo === this.cloudRepo) {
      this.cloudRepo.setUserUsageMode(cleanMode).catch(() => {});
    }
    this.bus.emit('state:changed');
    this.notify(
      cleanMode === 'business'
        ? 'Biznes (Taksi / Avtopark) rejimi aktivləşdirildi'
        : 'Şəxsi Avtomobil rejimi seçildi',
      'success'
    );
  }

  async #loadActiveVehicleData() {
    if (!this.activeVehicle) {
      this.records = [];
      this.reminders = [];
      return;
    }
    const [records, reminders] = await Promise.all([
      this.repo.getRecordsByVehicle(this.activeVehicle.id),
      this.repo.getRemindersByVehicle(this.activeVehicle.id),
    ]);
    this.records = records;
    this.reminders = reminders;
    if (this.notifications) {
      this.notifications.syncVehicleReminders(this.activeVehicle, this.reminders).catch(() => {});
    }
  }

  get isPaidPlanActive() {
    const p = this.subscription?.plan || 'free';
    if (p === 'free') return false;
    if (!this.subscription?.planExpiresAt) return true;
    return new Date(this.subscription.planExpiresAt).getTime() > Date.now();
  }

  get activePlan() {
    return this.isPaidPlanActive ? this.subscription.plan : 'free';
  }

  async redeemLicenseCode(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) throw new Error('Aktivasiya kodunu daxil edin.');

    if (this.cloudUser && this.cloudRepo && this.repo === this.cloudRepo) {
      const res = await this.cloudRepo.redeemLicenseCode(code);
      this.subscription = await this.cloudRepo.getUserSubscription();
      if (res?.plan === 'business') {
        await this.repo.saveSettings({ usageMode: 'business' });
        this.settings = await this.repo.getSettings();
      }
      this.bus.emit('state:changed');
      this.notify(
        res?.plan === 'business'
          ? 'Biznes / Taksi Parkı paketi aktivləşdirildi!'
          : 'Şəxsi Pro paket aktivləşdirildi!',
        'success'
      );
      return res;
    }

    const demo = DEMO_LICENSE_CODES[code];
    if (!demo) {
      throw new Error('Aktivasiya kodu yanlışdır (Lokal test: AVTO-PRO-TEST və ya AVTO-PARK-TEST).');
    }

    const expDate = new Date();
    expDate.setDate(expDate.getDate() + demo.days);
    const planExpiresAt = expDate.toISOString();

    this.settings = await this.repo.saveSettings({
      plan: demo.plan,
      planExpiresAt,
      ...(demo.plan === 'business' ? { usageMode: 'business' } : {}),
    });
    this.subscription = { plan: demo.plan, planExpiresAt, isAdmin: false };
    this.bus.emit('state:changed');
    this.notify(
      demo.plan === 'business'
        ? 'Biznes / Taksi Parkı paketi aktivləşdirildi!'
        : 'Şəxsi Pro paket aktivləşdirildi!',
      'success'
    );
    return { plan: demo.plan, planExpiresAt };
  }

  async enableAndTestNotifications() {
    if (!this.notifications) throw new Error('Bildiriş servisi hazır deyil.');
    const msg = await this.notifications.sendTestNotification(this.activeVehicle);
    await this.notifications.syncVehicleReminders(this.activeVehicle, this.reminders);
    this.notify(msg, 'success');
  }

  notify(message, type = 'info') {
    this.bus.emit('toast', { message, type });
  }

  setActiveTab(tabName) {
    this.activeTab = tabName;
    this.bus.emit('tab:changed', tabName);
  }

  /* --- MAŞIN ƏMƏLİYYATLARI --- */
  async selectVehicle(vehicleId) {
    const found = this.vehicles.find((v) => v.id === vehicleId);
    if (!found) return;
    this.activeVehicle = found;
    this.settings = await this.repo.saveSettings({ activeVehicleId: found.id });
    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify(`${found.fullName} seçildi`, 'success');
  }

  async saveVehicle(rawData) {
    const isNew = !rawData.id;
    const realCount = this.vehicles.filter((v) => !v.isDemo).length;
    const isBusinessPaid = this.activePlan === 'business';
    if (
      isNew &&
      PLAN_LIMITS.ENFORCE_LIMITS &&
      !isBusinessPaid &&
      realCount >= PLAN_LIMITS.FREE_PERSONAL_VEHICLES
    ) {
      throw new Error(
        `Pulsuz/Şəxsi planda maksimum ${PLAN_LIMITS.FREE_PERSONAL_VEHICLES} maşın əlavə etmək olur. 3+ maşın üçün Biznes / Taksi Parkı (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN/ay) aktivləşdirin.`
      );
    }

    const vehicle = new Vehicle(rawData);
    const errors = vehicle.validate();
    if (errors.length > 0) {
      throw new Error(errors[0]);
    }

    await this.repo.saveVehicle(vehicle);

    // Yeni maşın əlavə olunanda 3 baza xatırlatmasını avtomatik yarat
    if (isNew) {
      const nextYearIso = Vehicle.addDaysIso(Vehicle.todayIso(), 365);

      const defaults = [
        new Reminder({
          vehicleId: vehicle.id,
          type: 'oil',
          title: 'Mühərrik Yağı Dəyişmə',
          targetKm: vehicle.currentKm + 8000,
          intervalKm: 8000,
          targetDate: nextYearIso,
          intervalDays: 365,
        }),
        new Reminder({
          vehicleId: vehicle.id,
          type: 'insurance',
          title: 'İcbari Sığorta',
          targetKm: null,
          intervalKm: null,
          targetDate: nextYearIso,
          intervalDays: 365,
        }),
        new Reminder({
          vehicleId: vehicle.id,
          type: 'pads',
          title: 'Nakladka Yoxlanışı',
          targetKm: vehicle.currentKm + 20000,
          intervalKm: 20000,
          targetDate: null,
          intervalDays: null,
        }),
      ];
      for (const rem of defaults) {
        await this.repo.saveReminder(rem);
      }
    }

    this.vehicles = await this.repo.getAllVehicles();
    this.activeVehicle = this.vehicles.find((v) => v.id === vehicle.id) || this.vehicles[0];
    this.settings = await this.repo.saveSettings({ activeVehicleId: this.activeVehicle.id });
    await this.#loadActiveVehicleData();

    this.bus.emit('state:changed');
    this.notify(isNew ? 'Yeni maşın qaraja əlavə olundu' : 'Maşın məlumatları yeniləndi', 'success');
  }

  async deleteVehicle(vehicleId) {
    await this.repo.deleteVehicle(vehicleId);
    this.vehicles = await this.repo.getAllVehicles();
    this.activeVehicle = this.vehicles[0] || null;
    this.settings = await this.repo.saveSettings({
      activeVehicleId: this.activeVehicle ? this.activeVehicle.id : null,
    });
    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify('Maşın silindi', 'info');
  }

  async updateOdometer(newKm, allowCorrection = false) {
    if (!this.activeVehicle) throw new Error('Aktiv maşın yoxdur.');
    const parsed = Math.round(Number(newKm));
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error('Yürüş düzgün daxil edilməyib.');
    }

    if (parsed < this.activeVehicle.currentKm && !allowCorrection) {
      throw new Error(
        `Yeni yürüş əvvəlki yürüşdən (${this.activeVehicle.currentKm.toLocaleString('az-AZ')} km) az ola bilməz. Düzəliş etmək üçün aşağıdakı xananı işarələ.`
      );
    }

    if (allowCorrection) {
      this.activeVehicle.currentKm = parsed;
      this.activeVehicle.lastKmUpdate = Vehicle.todayIso();
    } else {
      this.activeVehicle.applyOdometerReading(parsed, Vehicle.todayIso());
    }

    await this.repo.saveVehicle(this.activeVehicle);
    this.vehicles = await this.repo.getAllVehicles();
    this.activeVehicle = this.vehicles.find((v) => v.id === this.activeVehicle.id);
    this.bus.emit('state:changed');
    this.notify(`Yürüş yeniləndi: ${parsed.toLocaleString('az-AZ')} km`, 'success');
  }

  /* --- SERVİS QEYDLƏRİ --- */
  async saveRecord(rawData, { autoResetReminder = true } = {}) {
    if (!this.activeVehicle) throw new Error('Əvvəlcə qarajda maşın əlavə et.');

    const isNew = !rawData.id;
    const record = new ServiceRecord({
      ...rawData,
      vehicleId: this.activeVehicle.id,
    });

    const errors = record.validate();
    if (errors.length > 0) throw new Error(errors[0]);

    await this.repo.saveRecord(record);

    // Yürüş yenidirsə avtomatik maşının odometrini də artır
    if (record.kmAtService > this.activeVehicle.currentKm) {
      this.activeVehicle.applyOdometerReading(record.kmAtService, record.serviceDate);
      await this.repo.saveVehicle(this.activeVehicle);
      this.vehicles = await this.repo.getAllVehicles();
      this.activeVehicle = this.vehicles.find((v) => v.id === this.activeVehicle.id);
    }

    // Yağ və ya nakladka dəyişildisə uyğun xatırlatmanı növbəti intervala at
    if (isNew && autoResetReminder) {
      const mapCategoryToReminder = { oil: 'oil', brakes: 'pads' };
      const targetType = mapCategoryToReminder[record.category];
      if (targetType) {
        const matchingRem = this.reminders.find((r) => r.type === targetType);
        if (matchingRem) {
          matchingRem.resetFromService(
            record.kmAtService || this.activeVehicle.getEstimatedKm(),
            record.serviceDate
          );
          await this.repo.saveReminder(matchingRem);
        }
      }
    }

    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify(isNew ? 'Qeyd kitabçaya əlavə olundu' : 'Qeyd yeniləndi', 'success');
  }

  async deleteRecord(recordId) {
    await this.repo.deleteRecord(recordId);
    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify('Qeyd silindi', 'info');
  }

  /* --- XATIRLATMALAR --- */
  async saveReminder(rawData) {
    if (!this.activeVehicle) throw new Error('Aktiv maşın yoxdur.');
    const reminder = new Reminder({
      ...rawData,
      vehicleId: this.activeVehicle.id,
    });
    await this.repo.saveReminder(reminder);
    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify('Xatırlatma yadda saxlanıldı', 'success');
  }

  async deleteReminder(reminderId) {
    await this.repo.deleteReminder(reminderId);
    await this.#loadActiveVehicleData();
    this.bus.emit('state:changed');
    this.notify('Xatırlatma silindi', 'info');
  }

  /* --- AYARLAR & BACKUP --- */
  async saveGeminiApiKey(apiKey) {
    this.settings = await this.repo.saveSettings({ geminiApiKey: String(apiKey || '').trim() });
    this.bus.emit('state:changed');
    this.notify('Gemini API açarı yadda saxlanıldı', 'success');
  }

  async exportBackup() {
    return this.repo.exportBackup();
  }

  async importBackup(jsonObj) {
    await this.repo.importBackup(jsonObj);
    await this.init();
    this.notify('Ehtiyat nüsxə uğurla bərpa olundu', 'success');
  }

  /* --- ANALİTİKA & 1 KM QİYMƏTİ --- */
  getAnalytics() {
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let totalCost = 0;
    let monthCost = 0;
    let totalFuelLiters = 0;
    const byCategory = {};

    for (const key of Object.keys(ServiceRecord.CATEGORIES)) {
      byCategory[key] = 0;
    }

    const kms = [];
    for (const rec of this.records) {
      totalCost += rec.costAzn;
      if (rec.serviceDate.startsWith(currentMonthPrefix)) {
        monthCost += rec.costAzn;
      }
      if (rec.category === 'fuel') {
        totalFuelLiters += rec.fuelLiters;
      }
      byCategory[rec.category] = (byCategory[rec.category] || 0) + rec.costAzn;
      if (rec.kmAtService > 0) kms.push(rec.kmAtService);
    }

    if (this.activeVehicle) {
      kms.push(this.activeVehicle.getEstimatedKm());
    }

    let costPerKm = null;
    if (kms.length >= 2 && totalCost > 0) {
      const spanKm = Math.max(...kms) - Math.min(...kms);
      if (spanKm >= 100) {
        costPerKm = totalCost / spanKm;
      }
    }

    let avgFuelPer100Km = null;
    const fuelEntries = this.records
      .filter((r) => r.category === 'fuel' && r.fuelLiters > 0 && r.kmAtService > 0)
      .sort((a, b) => a.kmAtService - b.kmAtService);
    if (fuelEntries.length >= 2) {
      const drivenKm = fuelEntries[fuelEntries.length - 1].kmAtService - fuelEntries[0].kmAtService;
      if (drivenKm >= 50) {
        const litersUsed = fuelEntries.slice(1).reduce((sum, r) => sum + r.fuelLiters, 0);
        avgFuelPer100Km = (litersUsed / drivenKm) * 100;
      }
    }

    return {
      totalCost,
      monthCost,
      totalFuelLiters,
      avgFuelPer100Km,
      costPerKm,
      byCategory,
      recordCount: this.records.length,
      verifiedCount: this.records.filter((r) => r.isVerified).length,
    };
  }
}