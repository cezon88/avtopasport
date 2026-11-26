/**
 * Komponentlər arasında zəif əlaqəli (loosely coupled) xəbərləşmə üçün Pub/Sub EventBus
 */
export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(eventName, callback) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(callback);
    return () => this.off(eventName, callback);
  }

  off(eventName, callback) {
    if (!this.listeners.has(eventName)) return;
    this.listeners.get(eventName).delete(callback);
  }

  emit(eventName, payload = null) {
    if (!this.listeners.has(eventName)) return;
    for (const callback of this.listeners.get(eventName)) {
      try {
        callback(payload);
      } catch (err) {
        console.error(`[EventBus] "${eventName}" dinləyicisində xəta:`, err);
      }
    }
  }
}