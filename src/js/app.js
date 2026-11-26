import { EventBus } from './core/EventBus.js';
import { AppState } from './core/AppState.js';
import { StorageRepository } from './services/StorageRepository.js';
import { SupabaseRepository } from './services/SupabaseRepository.js';
import { AIScannerService } from './services/AIScannerService.js';
import { NotificationService } from './services/NotificationService.js';
import { OBDService } from './services/OBDService.js';
import { ModalManager } from './views/ModalManager.js';
import { GarageView } from './views/GarageView.js';
import { HistoryView } from './views/HistoryView.js';
import { StatsView } from './views/StatsView.js';
import { PassportView } from './views/PassportView.js';

/**
 * Əsas Tətbiq Kontrolçusu (Bootstrap & Routing)
 */
class AvtoPasportApp {
  constructor() {
    this.bus = new EventBus();
    this.localRepo = new StorageRepository();
    this.cloudRepo = new SupabaseRepository();
    this.aiScanner = new AIScannerService();
    this.notifications = new NotificationService();
    this.obd = new OBDService();
    this.state = new AppState(this.localRepo, this.bus, this.aiScanner, this.cloudRepo, this.notifications, this.obd);

    this.viewContainer = document.getElementById('view-container');
    this.plateBadge = document.getElementById('active-plate-badge');
    this.subtitle = document.getElementById('header-subtitle');
    this.toastContainer = document.getElementById('toast-container');

    this.modal = new ModalManager(
      document.getElementById('modal-backdrop'),
      document.getElementById('modal-sheet'),
      this.state
    );

    this.views = {
      garage: new GarageView(this.viewContainer, this.state, this.modal),
      history: new HistoryView(this.viewContainer, this.state, this.modal),
      stats: new StatsView(this.viewContainer, this.state, this.modal),
      passport: new PassportView(this.viewContainer, this.state, this.modal),
    };
  }

  async start() {
    this.#registerPwa();
    this.#bindGlobalEvents();
    this.#bindDomEvents();
    await this.state.init();

    if (!this.state.settings.usageMode) {
      this.modal.openOnboardingModeModal();
    }
  }

  #registerPwa() {
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
    if (!isNative && 'serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('[PWA] Service Worker qeydiyyat xətası:', err);
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.state.setDeferredInstallPrompt(e);
    });

    window.addEventListener('appinstalled', () => {
      this.state.setDeferredInstallPrompt(null);
      this.state.notify('AvtoPasport telefonunuza quraşdırıldı!', 'success');
    });
  }

  #bindGlobalEvents() {
    this.bus.on('state:changed', () => {
      this.#syncHeader();
      this.#renderActiveView();
    });

    this.bus.on('tab:changed', (tabName) => {
      document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
      });
      this.#renderActiveView();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });

    this.bus.on('toast', ({ message, type }) => {
      this.#showToast(message, type);
    });
  }

  #bindDomEvents() {
    document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.setActiveTab(btn.dataset.tab);
      });
    });

    document.getElementById('btn-fab-add').addEventListener('click', () => {
      this.modal.openAddActionSheet();
    });

    document.getElementById('btn-vehicle-switcher').addEventListener('click', () => {
      this.modal.openVehicleSwitcher();
    });
  }

  #syncHeader() {
    const car = this.state.activeVehicle;
    if (car) {
      this.plateBadge.textContent = car.plateNumber;
      this.subtitle.textContent = car.fullName;
    } else {
      this.plateBadge.textContent = 'Maşın əlavə et';
      this.subtitle.textContent = 'Rəqəmsal Servis Kitabçası';
    }
  }

  #renderActiveView() {
    const view = this.views[this.state.activeTab] || this.views.garage;
    view.render();
  }

  #showToast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
    el.textContent = message;
    this.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new AvtoPasportApp();
  app.start();
});