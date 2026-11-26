import { BaseView } from './BaseView.js';
import { Vehicle } from '../models/Vehicle.js';
import { getPublicPassportUrl, PLAN_LIMITS } from '../config.js';

export class PassportView extends BaseView {
  render() {
    const car = this.state.activeVehicle;
    const hasKey = Boolean(this.state.settings.geminiApiKey);
    const isCloud = this.state.isCloudConfigured;
    const cloudUser = this.state.cloudUser;
    const aiServerReady = Boolean(isCloud && cloudUser);
    const activePlan = this.state.activePlan;
    const planExp = this.state.subscription?.planExpiresAt
      ? this.formatDate(this.state.subscription.planExpiresAt)
      : null;

    let qrSectionHtml = '';
    let printSectionHtml = '';
    let passportUrl = '';

    if (car) {
      const stats = this.state.getAnalytics();
      passportUrl = getPublicPassportUrl(car.passportSlug);
      const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&margin=6&data=${encodeURIComponent(passportUrl)}`;

      const printRowsHtml = this.state.records.length
        ? this.state.records
            .map(
              (rec) => `
              <tr>
                <td>${this.escapeHtml(this.formatDate(rec.serviceDate))}</td>
                <td>${rec.kmAtService ? `${rec.kmAtService.toLocaleString('az-AZ')} km` : '—'}</td>
                <td>${rec.categoryMeta.icon} ${this.escapeHtml(rec.categoryMeta.label)}</td>
                <td>
                  <strong>${this.escapeHtml(rec.title)}</strong>
                  ${rec.notes ? `<div class="print-note">${this.escapeHtml(rec.notes)}</div>` : ''}
                </td>
                <td>${
                  rec.isVerified
                    ? `✓ ${this.escapeHtml(rec.verifiedServiceName)}`
                    : rec.verifiedServiceName
                      ? `${this.escapeHtml(rec.verifiedServiceName)} (Sürücü qeydi)`
                      : 'Sürücü qeydi'
                }</td>
                <td style="text-align: right; white-space: nowrap;">${this.formatMoney(rec.costAzn)}</td>
              </tr>
            `
            )
            .join('')
        : `<tr><td colspan="6" style="text-align: center; padding: 14px;">Hələ servis qeydi yoxdur.</td></tr>`;

      qrSectionHtml = `
        <section class="card">
          <div class="card-header">
            <span class="section-title">QR Servis Pasportu</span>
            <span class="badge badge-verified">${stats.verifiedCount} təsdiqli qeyd</span>
          </div>

          <div style="display: flex; gap: 14px; align-items: center;">
            <div class="qr-box">
              <img id="passport-qr-img" src="${qrSrc}" alt="AvtoPasport QR" class="qr-img" />
              <div id="passport-qr-fallback" class="qr-fallback hidden">QR (Offline)</div>
            </div>
            <div style="font-size: 12px; color: var(--text-secondary); min-width: 0;">
              <div style="font-size: 15px; font-weight: 700; color: var(--text-primary);">${this.escapeHtml(car.fullName)}</div>
              <div style="margin-top: 4px;">Nömrə: <strong style="color: var(--text-primary);">${this.escapeHtml(car.plateNumber)}</strong></div>
              <div style="margin-top: 2px; word-break: break-all;">VIN: <strong style="color: var(--text-primary);">${this.escapeHtml(car.vin || 'Daxil edilməyib')}</strong></div>
              <div style="margin-top: 2px;">Yürüş: <strong style="color: var(--text-primary);">${car.getEstimatedKm().toLocaleString('az-AZ')} km</strong></div>
              <div class="passport-slug-pill" title="Pasport linki">${this.escapeHtml(passportUrl)}</div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 14px;" class="no-print">
            <button id="btn-copy-passport" class="btn btn-primary btn-sm">🔗 Kopyala</button>
            <a id="btn-open-passport" href="${this.escapeHtml(passportUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="text-decoration: none;">👁️ Önizlə</a>
            <button id="btn-print-passport" class="btn btn-secondary btn-sm">🖨️ PDF</button>
          </div>
        </section>
      `;

      printSectionHtml = `
        <section class="card print-only-section">
          <div class="print-meta-bar">
            <span>Çap tarixi: <strong>${this.escapeHtml(this.formatDate(Vehicle.todayIso()))}</strong></span>
            <span>Ümumi xərc: <strong>${this.formatMoney(stats.totalCost)}</strong></span>
            <span>Qeydlər: <strong>${stats.recordCount}</strong> (${stats.verifiedCount} təsdiqli)</span>
          </div>
          <h3 style="font-size: 14px; margin-bottom: 10px;">Servis və Baxım Tarixçəsi</h3>
          <table class="print-table">
            <thead>
              <tr>
                <th>Tarix</th>
                <th>Yürüş</th>
                <th>Kateqoriya</th>
                <th>İş / Detal</th>
                <th>Mənbə</th>
                <th style="text-align: right;">Məbləğ</th>
              </tr>
            </thead>
            <tbody>
              ${printRowsHtml}
            </tbody>
          </table>
        </section>
      `;
    } else {
      qrSectionHtml = `
        <section class="card empty-state">
          <div class="empty-state-icon">🚘</div>
          <h3 style="color: var(--text-primary); margin-bottom: 6px;">Qarajda hələ maşın yoxdur</h3>
          <p style="margin-bottom: 14px;">QR Pasport və servis xatırlatmaları üçün ilk maşını əlavə et.</p>
          <button id="btn-empty-passport-add" class="btn btn-primary btn-sm btn-full">+ İlk maşını əlavə et</button>
        </section>
      `;
    }

    const planBadgeLabel =
      activePlan === 'business'
        ? '🚕 Biznes Park Aktiv'
        : activePlan === 'pro'
          ? '⭐ Şəxsi Pro Aktiv'
          : 'Pulsuz Plan';
    const planBadgeCls = activePlan === 'free' ? 'badge-neutral' : 'badge-verified';

    this.container.innerHTML = `
      ${qrSectionHtml}

      <!-- Abunəlik & Pro / Biznes Aktivasiya -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Abunəlik & Tarif</span>
          <span class="badge ${planBadgeCls}">${planBadgeLabel}</span>
        </div>
        <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
          ${
            planExp
              ? `Bitmə tarixi: <strong style="color: var(--text-primary);">${this.escapeHtml(planExp)}</strong>`
              : `Şəxsi Pro: <strong>${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN/ay</strong> • Biznes / Taksi Parkı: <strong>${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN/ay</strong>`
          }
        </div>
        <button id="btn-open-subscription" class="btn btn-ai btn-sm btn-full">⭐ Planı yenilə / Aktivasiya kodu yaz</button>
        ${
          this.state.subscription?.isAdmin
            ? `<a href="./admin.html" class="btn btn-secondary btn-sm btn-full" style="margin-top: 8px; text-decoration: none;">🔐 Admin Paneli aç</a>`
            : ''
        }
      </section>

      <!-- Bulud Hesabı & Sinxronizasiya (Supabase) -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Bulud Yaddaş & Sinxronizasiya</span>
          <span class="badge ${cloudUser ? 'badge-verified' : isCloud ? 'badge-warning' : 'badge-neutral'}">
            ${cloudUser ? 'Bulud Aktiv' : isCloud ? 'Daxil olunmayıb' : 'Lokal Rejim'}
          </span>
        </div>
        ${
          cloudUser
            ? `
              <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
                Hesab: <strong style="color: var(--text-primary);">${this.escapeHtml(cloudUser.email || 'İstifadəçi')}</strong> — məlumatlarınız və QR pasportunuz buludda sinxronlaşdırılır.
              </p>
              <button id="btn-cloud-logout" class="btn btn-secondary btn-sm btn-full">Hesabdan çıxış</button>
            `
            : isCloud
              ? `
                <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
                  Daxil olun ki, məlumatlarınız buludda saxlansın, QR linki hər cihazda açılsın və AI skaner açarsız işləsin.
                </p>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                  <button id="btn-cloud-google" class="btn btn-ai btn-sm">Google ilə gir</button>
                  <button id="btn-cloud-email" class="btn btn-secondary btn-sm">Email ilə gir</button>
                </div>
              `
              : `
                <p style="font-size: 12px; color: var(--text-secondary);">
                  Hazırda lokal rejimdə işləyir. Bulud bazanı qoşmaq üçün <code>src/js/config.js</code> faylına Supabase açarlarını yazın (bax: <code>SUPABASE_SETUP.md</code>).
                </p>
              `
        }
      </section>

      ${printSectionHtml}

      <!-- İstifadə Rejimi (Şəxsi vs Biznes Park) -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">İstifadə Rejimi</span>
          <span class="badge ${this.state.isBusinessMode ? 'badge-warning' : 'badge-ok'}">
            ${this.state.isBusinessMode ? '🚕 Biznes / Park' : '🚘 Şəxsi'}
          </span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button id="btn-set-mode-personal" class="btn ${!this.state.isBusinessMode ? 'btn-primary' : 'btn-secondary'} btn-sm">🚘 Şəxsi (1–2 maşın)</button>
          <button id="btn-set-mode-business" class="btn ${this.state.isBusinessMode ? 'btn-primary' : 'btn-secondary'} btn-sm">🚕 Biznes / Taksi Parkı</button>
        </div>
      </section>

      ${
        car
          ? `
      <!-- Maşın Sənədləri Cibi -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Maşın Sənədləri</span>
          <span class="badge badge-neutral">${(car.documents || []).length} sənəd</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
          Texniki pasport, sığorta polisi və etibarnamə şəkillərini burada saxlayın — yolda DYP və ya mağazada tez tapılsın.
        </p>
        <button id="btn-open-documents" class="btn btn-secondary btn-sm btn-full">📄 Sənədləri aç / Əlavə et</button>
      </section>

      <!-- Maşın İdarəetmə -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Avtomobil Ayarları</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button id="btn-edit-car" class="btn btn-secondary btn-sm">✏️ Redaktə et</button>
          <button id="btn-delete-car" class="btn btn-danger-ghost btn-sm">🗑️ Maşını sil</button>
        </div>
      </section>`
          : ''
      }

      <!-- AI Skaner Ayarı -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">AI Qəbz Skaneri (Gemini)</span>
          <span class="badge ${aiServerReady || hasKey ? 'badge-ok' : 'badge-warning'}">
            ${aiServerReady ? 'Server AI Aktiv' : hasKey ? 'Lokal Açar Aktiv' : 'Açar yoxdur'}
          </span>
        </div>
        ${
          aiServerReady
            ? `<p style="font-size: 12px; color: var(--text-secondary);">
                Server tərəfli AI Skaner aktivdir — qəbz və pribor şəkillərini açar yazmadan birbaşa oxuda bilərsiniz.
              </p>`
            : `<p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
                Pulsuz Gemini API açarını daxil et — qəbz və pribor şəkilləri avtomatik oxunsun. Açar yalnız bu cihazda saxlanılır.
              </p>
              <div style="display: flex; gap: 8px;">
                <input
                  id="input-gemini-key"
                  type="password"
                  class="form-control"
                  placeholder="AIzaSy..."
                  value="${this.escapeHtml(this.state.settings.geminiApiKey || '')}"
                />
                <button id="btn-save-key" class="btn btn-primary btn-sm" style="white-space: nowrap;">Saxla</button>
              </div>`
        }
      </section>

      <!-- Push Bildirişlər -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Bildirişlər (Yağ & Sığorta)</span>
          <span class="badge ${this.state.notifications?.isNative ? 'badge-verified' : 'badge-neutral'}">
            ${this.state.notifications?.isNative ? 'Android Push' : 'Veb / Cihaz'}
          </span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
          Sığortaya 7 gün və ya yağ dəyişməyə 500 km qalanda telefona avtomatik xəbərdarlıq gəlməsi üçün bildirişləri aktivləşdirin.
        </p>
        <button id="btn-test-notifications" class="btn btn-secondary btn-sm btn-full">🔔 Bildirişləri aktivləşdir / Test et</button>
      </section>

      <!-- Telefona Quraşdırma (PWA) -->
      ${
        this.state.notifications?.isNative
          ? ''
          : `<section class="card no-print">
              <div class="card-header">
                <span class="section-title">Telefona Tətbiq Kimi Yaz</span>
                <span class="badge ${this.state.deferredInstallPrompt ? 'badge-ok' : 'badge-neutral'}">PWA</span>
              </div>
              <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
                Play Store olmadan da tətbiqi telefon ekranına əlavə edə bilərsiniz (iPhone Safari: Paylaş ▸ Ana ekrana əlavə et; Android Chrome: Quraşdır).
              </p>
              ${
                this.state.deferredInstallPrompt
                  ? `<button id="btn-pwa-install" class="btn btn-primary btn-sm btn-full">📲 Telefona Quraşdır</button>`
                  : ''
              }
            </section>`
      }

      <!-- Partnyor Xidmətlər (Sığorta & Detal Axtar) -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Sığorta & Detal Xidməti</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button id="btn-passport-insurance" class="btn btn-primary btn-sm">🛡️ Sığorta yenilə</button>
          <button id="btn-passport-parts" class="btn btn-ai btn-sm">🛒 Detal axtar</button>
        </div>
      </section>

      <!-- Ehtiyat Nüsxə (Backup) -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Məlumatların Ehtiyat Nüsxəsi</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button id="btn-export-backup" class="btn btn-secondary btn-sm">⬇️ Backup yüklə</button>
          <button type="button" id="btn-import-backup" class="btn btn-secondary btn-sm">⬆️ Bərpa et</button>
          <input id="input-import-backup" type="file" accept="application/json" hidden />
        </div>
      </section>

      <!-- Diaqnostika & Avtopark (B2B / Pro Alətlər) -->
      <section class="card no-print">
        <div class="card-header">
          <span class="section-title">Diaqnostika & Avtopark</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button id="btn-passport-obd" class="btn btn-secondary btn-sm">🔌 OBD-II Oxu</button>
          <button id="btn-passport-fleet" class="btn btn-secondary btn-sm">🚕 Avtopark (${this.state.vehicles.length})</button>
        </div>
      </section>
    `;

    this.#bindEvents(passportUrl);
  }

  #bindEvents(passportUrl) {
    const qrImg = this.container.querySelector('#passport-qr-img');
    const qrFallback = this.container.querySelector('#passport-qr-fallback');
    qrImg?.addEventListener('error', () => {
      qrImg.classList.add('hidden');
      qrFallback?.classList.remove('hidden');
    });

    this.container.querySelector('#btn-copy-passport')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(passportUrl);
        this.state.notify('Pasport linki kopyalandı (Turbo.az elanına əlavə edə bilərsən)', 'success');
      } catch {
        this.state.notify(passportUrl, 'info');
      }
    });

    this.container.querySelector('#btn-print-passport')?.addEventListener('click', () => {
      window.print();
    });

    this.container.querySelector('#btn-cloud-google')?.addEventListener('click', async () => {
      try {
        await this.state.signInWithGoogle();
      } catch (err) {
        this.state.notify(err.message, 'error');
      }
    });

    this.container.querySelector('#btn-cloud-email')?.addEventListener('click', () => {
      this.modal.openAuthModal();
    });

    this.container.querySelector('#btn-cloud-logout')?.addEventListener('click', async () => {
      await this.state.signOut();
    });

    this.container.querySelector('#btn-test-notifications')?.addEventListener('click', async () => {
      try {
        await this.state.enableAndTestNotifications();
      } catch (err) {
        this.state.notify(err.message, 'error');
      }
    });

    this.container.querySelector('#btn-pwa-install')?.addEventListener('click', async () => {
      await this.state.promptPwaInstall();
    });

    const requireCar = (fn) => {
      if (!this.state.activeVehicle) {
        this.state.notify('Əvvəlcə ilk maşını əlavə et', 'info');
        this.modal.openVehicleForm();
        return;
      }
      fn(this.state.activeVehicle);
    };

    this.container.querySelector('#btn-passport-insurance')?.addEventListener('click', () => {
      requireCar((c) => {
        const insRem = this.state.reminders.find((r) => r.type === 'insurance') || null;
        this.modal.openInsuranceRenewModal(c, insRem);
      });
    });

    this.container.querySelector('#btn-passport-parts')?.addEventListener('click', () => {
      requireCar((c) => this.modal.openPartsRequestModal(c));
    });

    this.container.querySelector('#btn-passport-obd')?.addEventListener('click', () => {
      requireCar((c) => this.modal.openObdModal(c));
    });

    this.container.querySelector('#btn-passport-fleet')?.addEventListener('click', () => {
      this.modal.openFleetModal();
    });

    this.container.querySelector('#btn-empty-passport-add')?.addEventListener('click', () => {
      this.modal.openVehicleForm();
    });

    this.container.querySelector('#btn-open-subscription')?.addEventListener('click', () => {
      this.modal.openSubscriptionModal();
    });

    this.container.querySelector('#btn-set-mode-personal')?.addEventListener('click', async () => {
      await this.state.setUsageMode('personal');
    });

    this.container.querySelector('#btn-set-mode-business')?.addEventListener('click', async () => {
      await this.state.setUsageMode('business');
    });

    this.container.querySelector('#btn-open-documents')?.addEventListener('click', () => {
      this.modal.openDocumentsModal(this.state.activeVehicle);
    });

    this.container.querySelector('#btn-edit-car')?.addEventListener('click', () => {
      this.modal.openVehicleForm(this.state.activeVehicle);
    });

    this.container.querySelector('#btn-delete-car')?.addEventListener('click', async () => {
      const ok = confirm(`${this.state.activeVehicle.fullName} və bütün tarixçəsi silinsin?`);
      if (ok) await this.state.deleteVehicle(this.state.activeVehicle.id);
    });

    this.container.querySelector('#btn-save-key')?.addEventListener('click', async () => {
      const val = this.container.querySelector('#input-gemini-key')?.value || '';
      await this.state.saveGeminiApiKey(val);
    });

    this.container.querySelector('#btn-export-backup')?.addEventListener('click', async () => {
      const data = await this.state.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `avtopasport-backup-${Vehicle.todayIso()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.state.notify('Backup faylı endirildi', 'success');
    });

    const importInput = this.container.querySelector('#input-import-backup');
    this.container.querySelector('#btn-import-backup')?.addEventListener('click', () => {
      importInput?.click();
    });

    importInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        await this.state.importBackup(JSON.parse(text));
      } catch (err) {
        this.state.notify(err.message || 'Fayl oxunmadı', 'error');
      }
    });
  }
}