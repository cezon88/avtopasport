import { Vehicle } from '../models/Vehicle.js';

/**
 * Lokal Push Bildirişlər Servisi:
 * - Capacitor Android/iOS mühitində `window.Capacitor.Plugins.LocalNotifications` istifadə edir.
 * - Veb brauzerdə `Notification` API ilə (icazə verilərsə) dəstək verir.
 * - Sığortaya 7 gün / 1 gün və yağ/nakladkaya 500 km qaldıqda planlı bildirişlər yaradır.
 */
export class NotificationService {
  constructor() {
    this.channelId = 'avtopasport_reminders';
    this.storageKey = 'avtopasport_v1_notif_state';
  }

  get isNative() {
    return Boolean(window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.LocalNotifications);
  }

  get #nativePlugin() {
    return window.Capacitor?.Plugins?.LocalNotifications || null;
  }

  async getPermissionStatus() {
    if (this.isNative) {
      try {
        const res = await this.#nativePlugin.checkPermissions();
        return res?.display || 'prompt';
      } catch {
        return 'prompt';
      }
    }
    if (typeof Notification !== 'undefined') {
      return Notification.permission;
    }
    return 'unsupported';
  }

  async requestPermissions() {
    if (this.isNative) {
      await this.#ensureAndroidChannel();
      const res = await this.#nativePlugin.requestPermissions();
      return res?.display === 'granted';
    }
    if (typeof Notification !== 'undefined') {
      const res = await Notification.requestPermission();
      return res === 'granted';
    }
    return false;
  }

  async #ensureAndroidChannel() {
    if (!this.isNative) return;
    try {
      await this.#nativePlugin.createChannel({
        id: this.channelId,
        name: 'AvtoPasport Xatırlatmalar',
        description: 'Yağ, nakladka, sığorta və texniki baxış bildirişləri',
        importance: 4,
        visibility: 1,
        vibration: true,
      });
    } catch {
      // Köhnə Android / iOS-da kanal yaratmaq tələb olunmur
    }
  }

  /**
   * Aktiv maşının xatırlatmalarına əsasən gələcək bildirişləri sinxronlaşdırır.
   */
  async syncVehicleReminders(vehicle, reminders) {
    if (!vehicle || !Array.isArray(reminders)) return;

    if (this.isNative) {
      const status = await this.getPermissionStatus();
      if (status !== 'granted') return;
      await this.#ensureAndroidChannel();

      // Əvvəlki AvtoPasport planlı bildirişlərini təmizlə
      try {
        const pending = await this.#nativePlugin.getPending();
        if (pending?.notifications?.length) {
          await this.#nativePlugin.cancel({ notifications: pending.notifications });
        }
      } catch {
        // ignore
      }

      const toSchedule = this.#buildNotificationPlan(vehicle, reminders);
      if (toSchedule.length > 0) {
        await this.#nativePlugin.schedule({ notifications: toSchedule });
      }
      return;
    }

    // Veb brauzer mühitində: yalnız icazə varsa bu gün üçün kritik xəbərdarlıq göstər
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      this.#notifyCriticalOnWeb(vehicle, reminders);
    }
  }

  async sendTestNotification(vehicle) {
    const granted = await this.requestPermissions();
    if (!granted) {
      throw new Error('Bildiriş icazəsi verilmədi.');
    }

    const carName = vehicle ? vehicle.fullName : 'AvtoPasport';
    if (this.isNative) {
      await this.#nativePlugin.schedule({
        notifications: [
          {
            id: 990001,
            title: 'AvtoPasport Bildiriş Testi ✅',
            body: `${carName} üçün yağ, sığorta və baxım xatırlatmaları aktivdir.`,
            channelId: this.channelId,
            schedule: { at: new Date(Date.now() + 3000) },
          },
        ],
      });
      return '3 saniyəyə test bildirişi gələcək';
    }

    new Notification('AvtoPasport Bildiriş Testi ✅', {
      body: `${carName} üçün bildirişlər aktivdir.`,
    });
    return 'Test bildirişi göndərildi';
  }

  #buildNotificationPlan(vehicle, reminders) {
    const now = Date.now();
    const estKm = vehicle.getEstimatedKm();
    const notifications = [];

    for (const rem of reminders) {
      if (!rem.isActive) continue;

      // 1. Tarix əsaslı xatırlatmalar (7 gün əvvəl, 1 gün əvvəl, bitdiyi gün)
      if (rem.targetDate) {
        const offsets = [
          { daysBefore: 7, tag: 'd7', msg: '7 gün qalıb! Vaxtında yeniləməyi unutmayın.' },
          { daysBefore: 1, tag: 'd1', msg: 'Sabah vaxtı bitir!' },
          { daysBefore: 0, tag: 'd0', msg: 'Bu gün son gündür!' },
        ];

        for (const item of offsets) {
          const triggerIso = Vehicle.addDaysIso(rem.targetDate, -item.daysBefore);
          const triggerAt = new Date(`${triggerIso}T10:00:00`);
          if (triggerAt.getTime() > now + 60000) {
            notifications.push({
              id: this.#hashId(`${vehicle.id}_${rem.id}_${item.tag}`),
              title: `${rem.typeMeta.icon} ${rem.title} (${vehicle.plateNumber})`,
              body: item.msg,
              channelId: this.channelId,
              schedule: { at: triggerAt, allowWhileIdle: true },
            });
          }
        }
      }

      // 2. Kilometr əsaslı xatırlatmalar (500 km qalanda)
      if (rem.targetKm !== null && Number.isFinite(rem.targetKm)) {
        const remKm = rem.targetKm - estKm;
        if (remKm <= 500) {
          if (!this.#wasNotifiedToday(`km_${rem.id}`)) {
            notifications.push({
              id: this.#hashId(`${vehicle.id}_${rem.id}_km_now`),
              title: `${rem.typeMeta.icon} ${rem.title} (${vehicle.plateNumber})`,
              body:
                remKm > 0
                  ? `Cəmi ~${remKm.toLocaleString('az-AZ')} km qalıb!`
                  : `Artıq ${Math.abs(remKm).toLocaleString('az-AZ')} km gecikir!`,
              channelId: this.channelId,
              schedule: { at: new Date(now + 10000), allowWhileIdle: true },
            });
            this.#markNotifiedToday(`km_${rem.id}`);
          }
        } else if (vehicle.avgDailyKm > 0) {
          const daysUntil500 = Math.max(1, Math.floor((remKm - 500) / vehicle.avgDailyKm));
          const triggerIso = Vehicle.addDaysIso(Vehicle.todayIso(), daysUntil500);
          const triggerAt = new Date(`${triggerIso}T10:00:00`);
          if (triggerAt.getTime() > now + 60000) {
            notifications.push({
              id: this.#hashId(`${vehicle.id}_${rem.id}_km500`),
              title: `${rem.typeMeta.icon} ${rem.title} (${vehicle.plateNumber})`,
              body: `Təxminən 500 km qalıb (Hədəf: ${rem.targetKm.toLocaleString('az-AZ')} km).`,
              channelId: this.channelId,
              schedule: { at: triggerAt, allowWhileIdle: true },
            });
          }
        }
      }
    }

    return notifications;
  }

  #notifyCriticalOnWeb(vehicle, reminders) {
    const estKm = vehicle.getEstimatedKm();
    for (const rem of reminders) {
      if (!rem.isActive) continue;
      const evalInfo = rem.evaluate(estKm);
      if (evalInfo.status === 'danger' && !this.#wasNotifiedToday(`web_${rem.id}`)) {
        new Notification(`${rem.typeMeta.icon} ${rem.title} (${vehicle.plateNumber})`, {
          body: evalInfo.text,
        });
        this.#markNotifiedToday(`web_${rem.id}`);
      }
    }
  }

  #wasNotifiedToday(key) {
    try {
      const state = JSON.parse(localStorage.getItem(this.storageKey) || '{}');
      return state[key] === Vehicle.todayIso();
    } catch {
      return false;
    }
  }

  #markNotifiedToday(key) {
    try {
      const state = JSON.parse(localStorage.getItem(this.storageKey) || '{}');
      state[key] = Vehicle.todayIso();
      localStorage.setItem(this.storageKey, JSON.stringify(state));
    } catch {
      // ignore
    }
  }

  #hashId(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash * 31 + str.charCodeAt(i)) | 0;
    }
    return Math.abs(hash) % 2000000000 + 1;
  }
}
