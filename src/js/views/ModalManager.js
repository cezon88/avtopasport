import { ServiceRecord } from '../models/ServiceRecord.js';
import { Reminder } from '../models/Reminder.js';
import { Vehicle } from '../models/Vehicle.js';
import { PARTNER_CONFIG, buildWhatsAppUrl, PLAN_LIMITS } from '../config.js';

/**
 * Bütün aşağıdan açılan (Bottom Sheet) modalları, formları və AI Skaneri idarə edən sinif.
 */
export class ModalManager {
  constructor(backdropEl, sheetEl, state) {
    this.backdrop = backdropEl;
    this.sheet = sheetEl;
    this.state = state;

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.backdrop.classList.contains('hidden')) {
        this.close();
      }
    });
  }

  #esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  #safeImageSrc(src) {
    if (typeof src !== 'string') return '';
    const trimmed = src.trim();
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed;
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) {
      return trimmed;
    }
    return '';
  }

  open(title, bodyHtml, onMount = null) {
    this.sheet.innerHTML = `
      <div class="modal-header">
        <h3 style="font-size: 17px; font-weight: 700;">${this.#esc(title)}</h3>
        <button id="btn-modal-close" class="modal-close" aria-label="Bağla">✕</button>
      </div>
      <div id="modal-body">${bodyHtml}</div>
    `;
    this.backdrop.classList.remove('hidden');
    this.sheet.querySelector('#btn-modal-close').addEventListener('click', () => this.close());
    if (onMount) onMount(this.sheet.querySelector('#modal-body'));
  }

  close() {
    this.backdrop.classList.add('hidden');
    this.sheet.innerHTML = '';
  }

  /* --- İLK AÇILIŞ SEÇİMİ (ŞƏXSİ vs BİZNES) --- */
  openOnboardingModeModal() {
    this.open(
      'AvtoPasport-a Xoş Gəldiniz!',
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <p style="font-size: 13px; color: var(--text-secondary);">
            Tətbiqi necə istifadə edəcəksiniz? Seçiminizə uyğun ekranlar açılacaq (sonradan Pasport bölməsindən dəyişə bilərsiniz).
          </p>

          <button type="button" id="btn-mode-personal" class="card" style="text-align: left; cursor: pointer; border-color: rgba(59, 130, 246, 0.45); background: rgba(59, 130, 246, 0.1);">
            <div style="font-size: 15px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">🚘 Şəxsi Avtomobilim</div>
            <div style="font-size: 12px; color: var(--text-secondary);">1–2 maşın, yağ/sığorta xatırlatması, AI qəbz skaneri, OBD-II və QR Pasport.</div>
          </button>

          <button type="button" id="btn-mode-business" class="card" style="text-align: left; cursor: pointer; border-color: rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.08);">
            <div style="font-size: 15px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">🚕 Biznes / Taksi Parkı</div>
            <div style="font-size: 12px; color: var(--text-secondary);">Çoxsaylı (10–50+) maşınlar, sürücü təhkim etmə, günlük plan gəliri və park hesabatı.</div>
          </button>
        </div>
      `,
      (root) => {
        root.querySelector('#btn-mode-personal')?.addEventListener('click', async () => {
          await this.state.setUsageMode('personal');
          this.close();
        });
        root.querySelector('#btn-mode-business')?.addEventListener('click', async () => {
          await this.state.setUsageMode('business');
          await this.openFleetModal();
        });
      }
    );
  }

  /* --- MƏRKƏZİ "+" MENYUSU --- */
  openAddActionSheet() {
    if (!this.state.activeVehicle) {
      this.openVehicleForm();
      return;
    }

    this.open(
      'Nə əlavə edək?',
      `
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <button id="act-ai-scan" class="btn btn-ai btn-full">📸 AI Skan Et (Qəbz / Pribor şəkli)</button>
          <button id="act-manual-record" class="btn btn-primary btn-full">✍️ Əl ilə servis / xərc yaz</button>
          <button id="act-update-km" class="btn btn-secondary btn-full">🛣️ Yürüşü (km) yenilə</button>
          <button id="act-new-reminder" class="btn btn-secondary btn-full">🔔 Yeni xatırlatma yarat</button>
          <button id="act-find-parts" class="btn btn-secondary btn-full">🛒 VIN ilə Detal Axtar</button>
          <button id="act-obd-scan" class="btn btn-secondary btn-full">🔌 OBD-II Check Engine Oxu</button>
        </div>
      `,
      (root) => {
        root.querySelector('#act-ai-scan').addEventListener('click', () =>
          this.openRecordForm(null, { triggerAiPicker: true })
        );
        root.querySelector('#act-manual-record').addEventListener('click', () => this.openRecordForm());
        root.querySelector('#act-update-km').addEventListener('click', () => this.openOdometerModal());
        root.querySelector('#act-new-reminder').addEventListener('click', () => this.openReminderForm());
        root.querySelector('#act-find-parts').addEventListener('click', () =>
          this.openPartsRequestModal(this.state.activeVehicle)
        );
        root.querySelector('#act-obd-scan').addEventListener('click', () =>
          this.openObdModal(this.state.activeVehicle)
        );
      }
    );
  }

  /* --- MAŞIN SEÇİCİ --- */
  openVehicleSwitcher() {
    const items = this.state.vehicles
      .map((v) => {
        const isActive = this.state.activeVehicle && v.id === this.state.activeVehicle.id;
        return `
          <button
            class="btn ${isActive ? 'btn-primary' : 'btn-secondary'} btn-full"
            data-switch-id="${v.id}"
            style="justify-content: space-between;"
          >
            <span>🚘 ${this.#esc(v.fullName)}</span>
            <span style="font-size: 12px; opacity: 0.9;">${this.#esc(v.plateNumber)}</span>
          </button>
        `;
      })
      .join('');

    this.open(
      'Qarajdakı Maşınlar',
      `
        <div style="display: flex; flex-direction: column; gap: 10px;">
          ${items || '<div class="empty-state" style="padding: 12px;">Hələ maşın yoxdur.</div>'}
          <div class="divider"></div>
          <button id="btn-switch-add-car" class="btn btn-ai btn-full">+ Yeni maşın əlavə et</button>
          <button id="btn-open-fleet" class="btn btn-secondary btn-full">🚕 Avtopark İdarəetmə Paneli</button>
        </div>
      `,
      (root) => {
        root.querySelectorAll('[data-switch-id]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await this.state.selectVehicle(btn.dataset.switchId);
            this.close();
          });
        });
        root.querySelector('#btn-switch-add-car').addEventListener('click', () => this.openVehicleForm());
        root.querySelector('#btn-open-fleet').addEventListener('click', () => this.openFleetModal());
      }
    );
  }

  /* --- MAŞIN ƏLAVƏ / REDAKTƏ --- */
  openVehicleForm(existing = null) {
    const v = existing || new Vehicle();
    this.open(
      existing ? 'Avtomobili Redaktə Et' : 'Yeni Avtomobil',
      `
        <form id="vehicle-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Marka *</label>
              <input name="brand" list="az-car-brands" class="form-control" required placeholder="Məs: Opel" value="${this.#esc(v.brand)}" />
              <datalist id="az-car-brands">
                ${Vehicle.POPULAR_BRANDS.map((b) => `<option value="${this.#esc(b)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="form-group">
              <label class="form-label">Model *</label>
              <input name="model" class="form-control" required placeholder="Məs: Astra F" value="${this.#esc(v.model)}" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Buraxılış ili *</label>
              <input name="year" type="number" min="1950" max="${new Date().getFullYear() + 1}" class="form-control" required value="${v.year}" />
            </div>
            <div class="form-group">
              <label class="form-label">Dövlət nömrəsi *</label>
              <input name="plateNumber" class="form-control" required placeholder="90-AA-001" value="${this.#esc(v.plateNumber)}" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Mühərrik</label>
              <input name="engine" class="form-control" placeholder="1.6L 8V" value="${this.#esc(v.engine)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Yanacaq</label>
              <select name="fuelType" class="form-control">
                ${['Benzin', 'Dizel', 'Hibrid', 'Elektrik', 'Qaz (LPG/CNG)']
                  .map((f) => `<option value="${f}" ${v.fuelType === f ? 'selected' : ''}>${f}</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">VIN Kod (Pasport və Detal axtarışı üçün)</label>
            <input name="vin" class="form-control" placeholder="17 simvolluq ban nömrəsi" value="${this.#esc(v.vin)}" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Cari yürüş (km)</label>
              <input name="currentKm" type="number" min="0" class="form-control" required value="${v.currentKm}" />
            </div>
            <div class="form-group">
              <label class="form-label">Orta günlük sürüş (km)</label>
              <input name="avgDailyKm" type="number" min="1" max="1000" class="form-control" required value="${v.avgDailyKm}" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Yağ (viskozitet / litr)</label>
              <input name="oilSpec" class="form-control" placeholder="Məs: 5W-30 (4.2 L)" value="${this.#esc(v.oilSpec)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Şin ölçüsü</label>
              <input name="tireSize" class="form-control" placeholder="Məs: 205/55 R16" value="${this.#esc(v.tireSize)}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Akkumulyator</label>
            <input name="batterySpec" class="form-control" placeholder="Məs: 60 Ah" value="${this.#esc(v.batterySpec)}" />
          </div>

          ${
            this.state.isBusinessMode || v.driverName || v.dailyPlanAzn > 0
              ? `
                <div class="divider"></div>
                <div style="font-size: 12px; font-weight: 700; color: var(--text-secondary); margin-bottom: 8px;">🚕 Taksi / İcarə Parkı Məlumatı</div>
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label">Sürücü adı</label>
                    <input name="driverName" class="form-control" placeholder="Məs: Rəşad Əliyev" value="${this.#esc(v.driverName)}" />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Sürücü telefonu</label>
                    <input name="driverPhone" type="tel" class="form-control" placeholder="050 000 00 00" value="${this.#esc(v.driverPhone)}" />
                  </div>
                </div>
                <div class="form-group">
                  <label class="form-label">Günlük plan / icarə (AZN)</label>
                  <input name="dailyPlanAzn" type="number" min="0" step="0.5" class="form-control" placeholder="Məs: 35" value="${v.dailyPlanAzn || ''}" />
                </div>
              `
              : ''
          }

          <button type="submit" class="btn btn-primary btn-full" style="margin-top: 8px;">Yadda saxla</button>
        </form>
      `,
      (root) => {
        root.querySelector('#vehicle-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const parsedKm = Math.max(0, Math.round(Number(fd.get('currentKm')) || 0));
          const kmChanged = existing && parsedKm !== existing.currentKm;
          try {
            await this.state.saveVehicle({
              id: existing ? existing.id : null,
              passportSlug: existing ? existing.passportSlug : null,
              lastKmUpdate: !existing || kmChanged ? Vehicle.todayIso() : existing.lastKmUpdate,
              brand: fd.get('brand'),
              model: fd.get('model'),
              year: fd.get('year'),
              plateNumber: fd.get('plateNumber'),
              engine: fd.get('engine'),
              fuelType: fd.get('fuelType'),
              vin: fd.get('vin'),
              currentKm: parsedKm,
              avgDailyKm: fd.get('avgDailyKm'),
              oilSpec: fd.get('oilSpec'),
              tireSize: fd.get('tireSize'),
              batterySpec: fd.get('batterySpec'),
              documents: existing ? existing.documents : [],
              planPayments: existing ? existing.planPayments : [],
              driverName: fd.has('driverName') ? fd.get('driverName') : v.driverName,
              driverPhone: fd.has('driverPhone') ? fd.get('driverPhone') : v.driverPhone,
              dailyPlanAzn: fd.has('dailyPlanAzn') ? fd.get('dailyPlanAzn') : v.dailyPlanAzn,
            });
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
      }
    );
  }

  /* --- YÜRÜŞ YENİLƏMƏ --- */
  openOdometerModal() {
    const car = this.state.activeVehicle;
    if (!car) return;

    this.open(
      'Cari Yürüşü Yenilə',
      `
        <form id="odo-form">
          <div class="form-group">
            <label class="form-label">Yeni yürüş (km) — əvvəlki: ${car.currentKm.toLocaleString('az-AZ')} km</label>
            <input name="km" type="number" min="0" class="form-control" required value="${car.getEstimatedKm()}" />
          </div>
          <label class="checkbox-row">
            <input type="checkbox" name="force" />
            <span>Səhv yazılıbsa, aşağı rəqəmlə düzəliş etməyə icazə ver</span>
          </label>
          <button type="submit" class="btn btn-primary btn-full">Yenilə</button>
        </form>
      `,
      (root) => {
        root.querySelector('#odo-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await this.state.updateOdometer(fd.get('km'), fd.get('force') === 'on');
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
      }
    );
  }

  /* --- SERVİS / XƏRC QEYDİ + AI SKANER --- */
  openRecordForm(existing = null, { triggerAiPicker = false } = {}) {
    const car = this.state.activeVehicle;
    if (!car) return;

    const r = existing || new ServiceRecord({
      kmAtService: car.getEstimatedKm(),
      serviceDate: Vehicle.todayIso(),
    });

    let currentReceiptImage = this.#safeImageSrc(r.receiptImage) || null;

    this.open(
      existing ? 'Qeydi Redaktə Et' : 'Yeni Servis / Xərc Qeydi',
      `
        <form id="record-form">
          <!-- AI Qəbz Skaner Zonu -->
          <div class="card" style="padding: 12px; margin-bottom: 12px; background: rgba(99, 102, 241, 0.08); border-color: rgba(99, 102, 241, 0.35);">
            <div style="display: flex; gap: 8px; align-items: center;">
              <label class="btn btn-ai btn-sm" style="flex: 1; cursor: pointer;">
                📸 Qəbz / Pribor şəkli çək
                <input id="receipt-file-input" type="file" accept="image/*" capture="environment" hidden />
              </label>
              <button type="button" id="btn-run-ai" class="btn btn-secondary btn-sm" ${currentReceiptImage ? '' : 'disabled'}>
                ✨ AI oxut
              </button>
            </div>
            <div id="ai-status" style="font-size: 11px; color: var(--text-secondary); margin-top: 6px;">
              Şəkil əlavə edib "AI oxut" bassan, xanalar özü dolacaq.
            </div>
            <img id="receipt-img-preview" class="receipt-preview" style="display: ${currentReceiptImage ? 'block' : 'none'};" src="${this.#esc(currentReceiptImage || '')}" alt="Qəbz" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Kateqoriya</label>
              <select id="rec-category" name="category" class="form-control">
                ${Object.entries(ServiceRecord.CATEGORIES)
                  .map(([k, v]) => `<option value="${k}" ${r.category === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Tarix</label>
              <input id="rec-date" name="serviceDate" type="date" class="form-control" required value="${r.serviceDate}" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Başlıq (Nə dəyişildi / görülən iş) *</label>
            <input id="rec-title" name="title" class="form-control" required placeholder="Məs: Mühərrik yağı 5W-30 + Filtr" value="${this.#esc(r.title)}" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Məbləğ (AZN)</label>
              <input id="rec-cost" name="costAzn" type="number" min="0" step="0.01" class="form-control" value="${r.costAzn}" />
            </div>
            <div class="form-group">
              <label class="form-label">Yürüş (km)</label>
              <input id="rec-km" name="kmAtService" type="number" min="0" class="form-control" value="${r.kmAtService}" />
            </div>
          </div>

          <div id="fuel-liters-group" class="form-group" style="display: ${r.category === 'fuel' ? 'block' : 'none'};">
            <label class="form-label">Yanacaq miqdarı (Litr)</label>
            <input id="rec-liters" name="fuelLiters" type="number" min="0" step="0.1" class="form-control" value="${r.fuelLiters}" />
          </div>

          <div class="form-group">
            <label class="form-label">Servis / Usta adı (istəyə bağlı)</label>
            <input id="rec-service" name="verifiedServiceName" class="form-control" placeholder="Boş qalsa 'Sürücü qeydi' kimi düşəcək" value="${this.#esc(r.verifiedServiceName || '')}" />
          </div>

          <div class="form-group">
            <label class="form-label">Əlavə qeydlər</label>
            <textarea id="rec-notes" name="notes" rows="2" class="form-control" placeholder="Detal markası, yağın kodu və s.">${this.#esc(r.notes)}</textarea>
          </div>

          ${
            !existing
              ? `<label class="checkbox-row">
                  <input type="checkbox" name="autoReset" checked />
                  <span>Yağ/Nakladka xatırlatmasını avtomatik növbəti dövrə sıfırla</span>
                </label>`
              : ''
          }

          <button type="submit" class="btn btn-primary btn-full">Yadda saxla</button>
        </form>
      `,
      (root) => {
        const catSelect = root.querySelector('#rec-category');
        const fuelGroup = root.querySelector('#fuel-liters-group');
        const fileInput = root.querySelector('#receipt-file-input');
        const previewImg = root.querySelector('#receipt-img-preview');
        const aiBtn = root.querySelector('#btn-run-ai');
        const aiStatus = root.querySelector('#ai-status');

        catSelect.addEventListener('change', () => {
          fuelGroup.style.display = catSelect.value === 'fuel' ? 'block' : 'none';
        });

        const runAiAnalysis = async () => {
          if (!currentReceiptImage) return;
          aiBtn.disabled = true;
          aiStatus.textContent = '⏳ AI şəkli oxuyur...';
          try {
            const parsed = await this.state.analyzeReceiptImage(currentReceiptImage);

            if (parsed.category && ServiceRecord.CATEGORIES[parsed.category]) {
              catSelect.value = parsed.category;
              fuelGroup.style.display = parsed.category === 'fuel' ? 'block' : 'none';
            }
            if (parsed.title) root.querySelector('#rec-title').value = parsed.title;
            if (parsed.costAzn > 0) root.querySelector('#rec-cost').value = parsed.costAzn;
            if (parsed.km > 0) root.querySelector('#rec-km').value = parsed.km;
            if (parsed.fuelLiters > 0) root.querySelector('#rec-liters').value = parsed.fuelLiters;
            if (parsed.serviceDate) root.querySelector('#rec-date').value = parsed.serviceDate;
            if (parsed.notes) root.querySelector('#rec-notes').value = parsed.notes;

            aiStatus.textContent = '✅ AI məlumatları doldurdu — yoxlayıb yadda saxla.';
            this.state.notify('AI şəkli uğurla oxudu', 'success');
          } catch (err) {
            aiStatus.textContent = `❌ ${err.message}`;
            this.state.notify(err.message, 'error');
          } finally {
            aiBtn.disabled = false;
          }
        };

        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            aiStatus.textContent = 'Şəkil sıxılır...';
            currentReceiptImage = this.#safeImageSrc(await this.state.aiScanner.compressImage(file)) || null;
            previewImg.src = currentReceiptImage || '';
            previewImg.style.display = currentReceiptImage ? 'block' : 'none';
            aiBtn.disabled = !currentReceiptImage;

            if (this.state.cloudUser || this.state.settings.geminiApiKey) {
              await runAiAnalysis();
            } else {
              aiStatus.textContent = this.state.isCloudConfigured
                ? 'Şəkil əlavə olundu. AI oxuma üçün hesaba daxil olun və ya Pasportda API açarı yazın.'
                : 'Şəkil əlavə olundu. AI oxuma üçün Pasport bölməsinə API açarı yaz.';
            }
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        aiBtn.addEventListener('click', runAiAnalysis);

        if (triggerAiPicker) {
          setTimeout(() => fileInput.click(), 180);
        }

        root.querySelector('#record-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const enteredServiceName = String(fd.get('verifiedServiceName') || '').trim() || null;
          const keepVerified = Boolean(
            existing?.isServiceVerified && enteredServiceName === existing.verifiedServiceName
          );
          try {
            await this.state.saveRecord(
              {
                id: existing ? existing.id : null,
                category: fd.get('category'),
                serviceDate: fd.get('serviceDate'),
                title: fd.get('title'),
                costAzn: fd.get('costAzn'),
                kmAtService: fd.get('kmAtService'),
                fuelLiters: fd.get('fuelLiters'),
                verifiedServiceName: enteredServiceName,
                isServiceVerified: keepVerified,
                notes: fd.get('notes'),
                receiptImage: currentReceiptImage,
              },
              { autoResetReminder: fd.get('autoReset') === 'on' }
            );
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
      }
    );
  }

  /* --- QEYD TƏFƏRRÜATI --- */
  openRecordDetail(record) {
    const meta = record.categoryMeta;
    const safeImg = this.#safeImageSrc(record.receiptImage);
    this.open(
      `${meta.icon} ${record.title}`,
      `
        <div style="display: flex; flex-direction: column; gap: 10px; font-size: 14px;">
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-secondary);">Kateqoriya:</span>
            <strong>${meta.icon} ${this.#esc(meta.label)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-secondary);">Məbləğ:</span>
            <strong>${record.costAzn.toLocaleString('az-AZ')} AZN</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-secondary);">Tarix:</span>
            <strong>${this.#esc(Vehicle.formatDisplayDate(record.serviceDate))}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: var(--text-secondary);">Yürüş:</span>
            <strong>${record.kmAtService ? `${record.kmAtService.toLocaleString('az-AZ')} km` : '—'}</strong>
          </div>
          ${
            record.fuelLiters > 0
              ? `<div style="display: flex; justify-content: space-between;">
                  <span style="color: var(--text-secondary);">Yanacaq:</span>
                  <strong>${record.fuelLiters} L</strong>
                </div>`
              : ''
          }
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="color: var(--text-secondary);">Mənbə:</span>
            ${
              record.isVerified
                ? `<span class="badge badge-verified">✓ ${this.#esc(record.verifiedServiceName)}</span>`
                : record.verifiedServiceName
                  ? `<span class="badge badge-neutral">🔧 ${this.#esc(record.verifiedServiceName)} • Sürücü qeydi</span>`
                  : `<span class="badge badge-neutral">Sürücü qeydi</span>`
            }
          </div>
          ${
            record.notes
              ? `<div class="stat-box" style="font-size: 13px; color: var(--text-secondary);">${this.#esc(record.notes)}</div>`
              : ''
          }
          ${
            safeImg
              ? `<img src="${this.#esc(safeImg)}" class="receipt-preview" alt="Qəbz şəkli" />`
              : ''
          }

          ${
            !record.isVerified
              ? `<div class="card" style="padding: 10px; background: var(--bg-input); margin-top: 4px;">
                  <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px;">
                    Servisdəsinizsə, ustadan <strong>Partnyor Təsdiq Kodu</strong> istəyin (Demo: <code>BABEK-2026</code>):
                  </div>
                  <div style="display: flex; gap: 6px;">
                    <input id="input-partner-code" class="form-control" placeholder="Məs: BABEK-2026" style="text-transform: uppercase;" />
                    <button type="button" id="btn-verify-partner" class="btn btn-primary btn-sm" style="white-space: nowrap;">✓ Təsdiqlə</button>
                  </div>
                </div>`
              : ''
          }

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;">
            <button id="btn-det-edit" class="btn btn-secondary">✏️ Redaktə</button>
            <button id="btn-det-del" class="btn btn-danger-ghost">🗑️ Sil</button>
          </div>
        </div>
      `,
      (root) => {
        root.querySelector('#btn-verify-partner')?.addEventListener('click', async () => {
          const code = root.querySelector('#input-partner-code')?.value || '';
          try {
            await this.state.verifyRecordWithPartnerCode(record.id, code);
            const updated = this.state.records.find((r) => r.id === record.id);
            if (updated) this.openRecordDetail(updated);
            else this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
        root.querySelector('#btn-det-edit').addEventListener('click', () => this.openRecordForm(record));
        root.querySelector('#btn-det-del').addEventListener('click', async () => {
          if (confirm('Bu qeyd silinsin?')) {
            await this.state.deleteRecord(record.id);
            this.close();
          }
        });
      }
    );
  }

  /* --- XATIRLATMA FORMASI --- */
  openReminderForm(existing = null) {
    const car = this.state.activeVehicle;
    if (!car) return;

    const rem = existing || new Reminder({ type: 'oil', targetKm: car.getEstimatedKm() + 8000 });

    this.open(
      existing ? 'Xatırlatmanı Redaktə Et' : 'Yeni Xatırlatma',
      `
        <form id="rem-form">
          <div class="form-group">
            <label class="form-label">Növü</label>
            <select name="type" class="form-control">
              ${Object.entries(Reminder.TYPES)
                .map(([k, v]) => `<option value="${k}" ${rem.type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Başlıq</label>
            <input name="title" class="form-control" required value="${this.#esc(rem.title)}" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Hədəf yürüş (km)</label>
              <input name="targetKm" type="number" class="form-control" placeholder="Məs: 250000" value="${rem.targetKm ?? ''}" />
            </div>
            <div class="form-group">
              <label class="form-label">Dövr (hər neçə km)</label>
              <input name="intervalKm" type="number" class="form-control" placeholder="8000" value="${rem.intervalKm ?? ''}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Hədəf tarix</label>
              <input name="targetDate" type="date" class="form-control" value="${rem.targetDate || ''}" />
            </div>
            <div class="form-group">
              <label class="form-label">Dövr (gün)</label>
              <input name="intervalDays" type="number" class="form-control" placeholder="365" value="${rem.intervalDays ?? ''}" />
            </div>
          </div>

          <div style="display: flex; gap: 8px; margin-top: 8px;">
            <button type="submit" class="btn btn-primary" style="flex: 1;">Saxla</button>
            ${existing ? '<button type="button" id="btn-rem-del" class="btn btn-danger-ghost">Sil</button>' : ''}
          </div>
        </form>
      `,
      (root) => {
        root.querySelector('#rem-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await this.state.saveReminder({
              id: existing ? existing.id : null,
              type: fd.get('type'),
              title: fd.get('title'),
              targetKm: fd.get('targetKm') || null,
              intervalKm: fd.get('intervalKm') || null,
              targetDate: fd.get('targetDate') || null,
              intervalDays: fd.get('intervalDays') || null,
            });
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        root.querySelector('#btn-rem-del')?.addEventListener('click', async () => {
          if (confirm('Xatırlatma silinsin?')) {
            await this.state.deleteReminder(existing.id);
            this.close();
          }
        });
      }
    );
  }

  /* --- BULUD GİRİŞ / QEYDİYYAT --- */
  openAuthModal() {
    this.open(
      'AvtoPasport Bulud Hesabı',
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <button type="button" id="btn-auth-google" class="btn btn-ai btn-full">Google ilə daxil ol</button>
          <div class="divider" style="margin: 4px 0;"></div>
          <form id="auth-email-form">
            <div class="form-group">
              <label class="form-label">E-poçt</label>
              <input name="email" type="email" class="form-control" required placeholder="ad@gmail.com" />
            </div>
            <div class="form-group">
              <label class="form-label">Şifrə (minimum 6 simvol)</label>
              <input name="password" type="password" minlength="6" class="form-control" required placeholder="••••••" />
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;">
              <button type="submit" data-mode="login" class="btn btn-primary">Daxil ol</button>
              <button type="button" id="btn-auth-signup" class="btn btn-secondary">Qeydiyyat</button>
            </div>
          </form>
        </div>
      `,
      (root) => {
        root.querySelector('#btn-auth-google')?.addEventListener('click', async () => {
          try {
            await this.state.signInWithGoogle();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        const form = root.querySelector('#auth-email-form');
        form?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          try {
            await this.state.signInWithEmail(fd.get('email'), fd.get('password'));
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        root.querySelector('#btn-auth-signup')?.addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            await this.state.signUpWithEmail(fd.get('email'), fd.get('password'));
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
      }
    );
  }

  /* --- 1 KLİKLƏ İCBARİ SIĞORTA YENİLƏMƏ --- */
  openInsuranceRenewModal(car, reminder = null) {
    if (!car) return;
    const dueText = reminder?.targetDate ? Vehicle.formatDisplayDate(reminder.targetDate) : 'Qeyd edilməyib';
    this.open(
      '🛡️ İcbari Sığorta Yeniləmə',
      `
        <form id="insurance-renew-form">
          <div class="stat-box" style="margin-bottom: 12px; font-size: 13px;">
            <div><strong>${this.#esc(car.fullName)}</strong> • ${this.#esc(car.plateNumber)}</div>
            <div style="color: var(--text-secondary); margin-top: 4px;">
              Bitmə tarixi: <strong style="color: var(--text-primary);">${this.#esc(dueText)}</strong>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Əlaqə telefonunuz (istəyə bağlı)</label>
            <input name="phone" type="tel" class="form-control" placeholder="050 000 00 00" />
          </div>

          <div class="form-group">
            <label class="form-label">Sürücü FİN kodu və ya qeyd (istəyə bağlı)</label>
            <input name="fin" class="form-control" placeholder="Məs: 5AB12CD (hesablamanı sürətləndirir)" />
          </div>

          <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 12px;">
            Sorğu <strong>${this.#esc(PARTNER_CONFIG.INSURANCE_PARTNER_NAME)}</strong> xəttinə göndəriləcək — rəsmi İSB qiyməti ilə 5 dəqiqəyə yenilənir.
          </p>

          <button type="submit" class="btn btn-primary btn-full">📲 WhatsApp ilə qiymət al / yenilə</button>
        </form>
      `,
      (root) => {
        root.querySelector('#insurance-renew-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const phone = String(fd.get('phone') || '').trim();
          const fin = String(fd.get('fin') || '').trim();
          const lines = [
            'Salam! AvtoPasport üzərindən İcbari Sığorta yeniləmək istəyirəm:',
            `🚘 Maşın: ${car.fullName}`,
            `🔢 Nömrə: ${car.plateNumber}`,
            car.vin ? `🆔 VIN: ${car.vin}` : null,
            `📅 Sığorta tarixi: ${dueText}`,
            phone ? `📞 Əlaqə: ${phone}` : null,
            fin ? `📄 FİN/Qeyd: ${fin}` : null,
            `[AvtoPasport Ref: ${car.passportSlug}]`,
          ].filter(Boolean);

          const url = buildWhatsAppUrl(PARTNER_CONFIG.INSURANCE_WHATSAPP, lines.join('\n'));
          window.open(url, '_blank', 'noopener');
          this.state.notify('Sığorta sorğusu WhatsApp-a yönləndirildi', 'success');
          this.close();
        });
      }
    );
  }

  /* --- VIN İLƏ DETAL AXTAR --- */
  openPartsRequestModal(car) {
    if (!car) return;
    this.open(
      '🛒 VIN ilə Detal Axtar',
      `
        <form id="parts-request-form">
          <div class="stat-box" style="margin-bottom: 12px; font-size: 12px; color: var(--text-secondary);">
            <div><strong style="color: var(--text-primary); font-size: 14px;">${this.#esc(car.fullName)}</strong></div>
            <div style="margin-top: 3px;">Mühərrik: ${this.#esc(car.engine || 'Qeyd edilməyib')} • ${this.#esc(car.fuelType)}</div>
            <div style="margin-top: 2px;">VIN: <strong style="color: var(--text-primary);">${this.#esc(car.vin || 'Daxil edilməyib')}</strong></div>
          </div>

          <div class="form-group">
            <label class="form-label">Hansı detal lazımdır? *</label>
            <input name="partName" class="form-control" required placeholder="Məs: Ön nakladka, yağ filtri, pompa..." />
          </div>

          <div class="form-group">
            <label class="form-label">Detal növü</label>
            <select name="condition" class="form-control">
              <option value="Yeni (Orijinal)">Yeni (Orijinal)</option>
              <option value="Yeni (Keyfiyyətli Analogi)">Yeni (Keyfiyyətli Analogi)</option>
              <option value="İşlənmiş (Ölüxana)">İşlənmiş (Ölüxana)</option>
              <option value="Fərqi yoxdur — bütün variantlar">Fərqi yoxdur — bütün variantlar</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label">Əlavə qeyd</label>
            <textarea name="notes" rows="2" class="form-control" placeholder="Şəhər, brend seçimi və s."></textarea>
          </div>

          <button type="submit" class="btn btn-ai btn-full">📩 Mağazalardan qiymət al (WhatsApp)</button>
        </form>
      `,
      (root) => {
        root.querySelector('#parts-request-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const partName = String(fd.get('partName') || '').trim();
          const condition = String(fd.get('condition') || '').trim();
          const notes = String(fd.get('notes') || '').trim();
          const lines = [
            'Salam! AvtoPasport Detal Axtar sorğusu:',
            `🚘 Maşın: ${car.fullName}`,
            `⚙️ Mühərrik: ${car.engine || '—'} (${car.fuelType})`,
            `🆔 VIN: ${car.vin || 'Daxil edilməyib'}`,
            `🔧 Lazım olan detal: ${partName}`,
            `📦 Növ: ${condition}`,
            notes ? `📝 Qeyd: ${notes}` : null,
            `[AvtoPasport Ref: ${car.passportSlug}]`,
          ].filter(Boolean);

          const url = buildWhatsAppUrl(PARTNER_CONFIG.PARTS_WHATSAPP, lines.join('\n'));
          window.open(url, '_blank', 'noopener');
          this.state.notify('Detal sorğusu mağazalara yönləndirildi', 'success');
          this.close();
        });
      }
    );
  }

  /* --- OBD-II CHECK ENGINE + CLASSIC/BLE ELM327 + PRİBOR İŞIĞI AI --- */
  openObdModal(car) {
    if (!car) return;
    const obd = this.state.obd;
    const hasClassic = obd.hasNativeClassicBluetooth;

    this.open(
      '🔌 Maşın Oşibkaları & Diaqnostika',
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <div class="stat-box" style="font-size: 12px; color: var(--text-secondary);">
            <div><strong style="color: var(--text-primary);">${this.#esc(car.fullName)}</strong></div>
            <div style="margin-top: 3px;">
              ELM327 adapteri ilə oxuyun, xəta kodunu (<code>P0300</code>) yazın və ya yanan <strong>pribor işığının şəklini</strong> çəkin.
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            <button type="button" id="btn-obd-connect" class="btn btn-ai btn-sm">
              ${hasClassic ? '📡 ELM327 Oxu' : '📡 ELM327 (BLE)'}
            </button>
            <label class="btn btn-secondary btn-sm" style="cursor: pointer;">
              📸 Pribor İşığı Çək
              <input id="obd-dash-photo" type="file" accept="image/*" capture="environment" hidden />
            </label>
          </div>

          <div id="obd-device-picker"></div>

          <form id="obd-code-form" style="display: flex; gap: 8px;">
            <input id="input-obd-code" name="code" class="form-control" placeholder="Kod yaz (məs: P0300)" style="text-transform: uppercase;" required />
            <button type="submit" class="btn btn-primary" style="white-space: nowrap;">İzah et</button>
          </form>

          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            ${['P0300', 'P0420', 'P0171', 'P0128', 'P0442', 'P0700']
              .map((c) => `<button type="button" class="filter-pill" data-quick-obd="${c}">${c}</button>`)
              .join('')}
          </div>

          <div id="obd-result-box"></div>
        </div>
      `,
      (root) => {
        const inputEl = root.querySelector('#input-obd-code');
        const resultBox = root.querySelector('#obd-result-box');
        const devicePicker = root.querySelector('#obd-device-picker');
        const dashInput = root.querySelector('#obd-dash-photo');

        const showCodeResult = (rawCode) => {
          try {
            const { code, known, info } = obd.lookupLocalCode(rawCode);
            const sevBadge =
              info?.severity === 'Kritik'
                ? 'badge-danger'
                : info?.severity === 'Orta'
                  ? 'badge-warning'
                  : 'badge-ok';

            resultBox.innerHTML = `
              <div class="card" style="background: var(--bg-input); padding: 12px;">
                <div class="card-header" style="margin-bottom: 8px;">
                  <strong>Kod: ${this.#esc(code)}</strong>
                  ${info ? `<span class="badge ${sevBadge}">${this.#esc(info.severity)}</span>` : '<span class="badge badge-neutral">Lüğətdə yoxdur</span>'}
                </div>
                ${
                  known
                    ? `<div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">${this.#esc(info.title)}</div>
                       <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;"><strong>Səbəblər:</strong> ${this.#esc(info.causes)}</div>
                       <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;"><strong>Tövsiyə:</strong> ${this.#esc(info.driveAdvice)}</div>`
                    : `<div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">Bu xəta kodu oflayn siyahıda yoxdur. Modelə özəl dəqiq izah üçün "AI Usta ilə izah et" basın.</div>`
                }
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                  <button type="button" id="btn-obd-ai" class="btn btn-ai btn-sm">✨ AI Usta izahı</button>
                  <button type="button" id="btn-obd-save" class="btn btn-secondary btn-sm">📋 Qeydə sal</button>
                </div>
                <div id="obd-ai-extra" style="margin-top: 10px;"></div>
              </div>
            `;

            root.querySelector('#btn-obd-ai')?.addEventListener('click', async (ev) => {
              const btn = ev.currentTarget;
              const extra = root.querySelector('#obd-ai-extra');
              btn.disabled = true;
              extra.innerHTML = '<div style="font-size: 12px; color: var(--text-secondary);">⏳ AI Usta analiz edir...</div>';
              try {
                const ai = await this.state.explainObdCodeWithAI(code);
                extra.innerHTML = `
                  <div class="stat-box" style="font-size: 12px; border-color: rgba(99, 102, 241, 0.45);">
                    <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">🤖 AI Usta (${this.#esc(car.brand)} ${this.#esc(car.model)})</div>
                    <div><strong>İzah:</strong> ${this.#esc(ai.title)} (${this.#esc(ai.severity)})</div>
                    <div style="margin-top: 3px;"><strong>Əsas səbəblər:</strong> ${this.#esc(ai.causes)}</div>
                    <div style="margin-top: 3px;"><strong>Nə etməli:</strong> ${this.#esc(ai.driveAdvice)}</div>
                    ${ai.estimatedCostAzn ? `<div style="margin-top: 3px;"><strong>Təxmini xərc:</strong> ${this.#esc(ai.estimatedCostAzn)}</div>` : ''}
                  </div>
                `;
              } catch (err) {
                extra.innerHTML = `<div style="font-size: 12px; color: var(--danger);">❌ ${this.#esc(err.message)}</div>`;
              } finally {
                btn.disabled = false;
              }
            });

            root.querySelector('#btn-obd-save')?.addEventListener('click', () => {
              this.openRecordForm(
                new ServiceRecord({
                  category: 'repair',
                  title: `OBD-II Diaqnostika: ${code}${info ? ` — ${info.title}` : ''}`,
                  notes: info ? `Səbəb: ${info.causes}` : '',
                  kmAtService: car.getEstimatedKm(),
                  serviceDate: Vehicle.todayIso(),
                })
              );
            });
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        };

        root.querySelector('#obd-code-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          showCodeResult(inputEl.value);
        });

        root.querySelectorAll('[data-quick-obd]').forEach((btn) => {
          btn.addEventListener('click', () => {
            inputEl.value = btn.dataset.quickObd;
            showCodeResult(btn.dataset.quickObd);
          });
        });

        root.querySelector('#btn-obd-connect')?.addEventListener('click', async (ev) => {
          const btn = ev.currentTarget;
          btn.disabled = true;
          devicePicker.innerHTML = '';
          try {
            if (hasClassic) {
              const devices = await obd.listNativePairedDevices();
              if (!devices.length) {
                throw new Error('Telefonun Bluetooth ayarlarında əvvəlcə ELM327 (OBDII) cihazını qoşun (pair edin).');
              }
              devicePicker.innerHTML = `
                <div class="card" style="padding: 10px; background: var(--bg-input);">
                  <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px;">Qoşulmuş Bluetooth cihazını seçin:</div>
                  <div style="display: flex; flex-direction: column; gap: 6px;">
                    ${devices
                      .map(
                        (d) => `<button type="button" class="btn btn-secondary btn-sm" data-bt-addr="${this.#esc(d.address)}" data-bt-name="${this.#esc(d.name)}">
                                  🔌 ${this.#esc(d.name)} (${this.#esc(d.address)})
                                </button>`
                      )
                      .join('')}
                  </div>
                </div>
              `;

              devicePicker.querySelectorAll('[data-bt-addr]').forEach((devBtn) => {
                devBtn.addEventListener('click', async () => {
                  devBtn.disabled = true;
                  resultBox.innerHTML = '<div class="stat-box" style="font-size: 12px;">⏳ ELM327-dən oşibkalar oxunur...</div>';
                  try {
                    const res = await obd.readFromNativeElm327(devBtn.dataset.btAddr);
                    const codes = res?.codes || [];
                    devicePicker.innerHTML = '';
                    if (!codes.length) {
                      resultBox.innerHTML = `<div class="stat-box" style="font-size: 13px; color: var(--success);">✅ ${this.#esc(devBtn.dataset.btName)}: Aktiv Check Engine oşibkası tapılmadı.</div>`;
                    } else {
                      inputEl.value = codes[0];
                      showCodeResult(codes[0]);
                      this.state.notify(`Oxunan oşibkalar: ${codes.join(', ')}`, 'info');
                    }
                  } catch (err) {
                    resultBox.innerHTML = `<div class="stat-box" style="font-size: 12px; color: var(--danger);">❌ ${this.#esc(err.message)}</div>`;
                  } finally {
                    devBtn.disabled = false;
                  }
                });
              });
            } else {
              const { deviceName, codes } = await obd.readFromBleElm327();
              if (!codes.length) {
                resultBox.innerHTML = `<div class="stat-box" style="font-size: 13px; color: var(--success);">✅ ${this.#esc(deviceName)}: Aktiv Check Engine xətası tapılmadı.</div>`;
              } else {
                inputEl.value = codes[0];
                showCodeResult(codes[0]);
                this.state.notify(`Oxunan kodlar: ${codes.join(', ')}`, 'info');
              }
            }
          } catch (err) {
            this.state.notify(err.message, 'error');
          } finally {
            btn.disabled = false;
          }
        });

        dashInput?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          resultBox.innerHTML = '<div class="stat-box" style="font-size: 12px;">⏳ AI pribor işığını analiz edir...</div>';
          try {
            const compressed = await this.state.aiScanner.compressImage(file);
            const ai = await this.state.analyzeDashboardWarningPhoto(compressed);
            const sevBadge =
              ai?.severity === 'Kritik'
                ? 'badge-danger'
                : ai?.severity === 'Orta'
                  ? 'badge-warning'
                  : 'badge-ok';

            resultBox.innerHTML = `
              <div class="card" style="background: var(--bg-input); padding: 12px;">
                <div class="card-header" style="margin-bottom: 8px;">
                  <strong>📸 ${this.#esc(ai.title || 'Pribor işığı')}</strong>
                  <span class="badge ${sevBadge}">${this.#esc(ai.severity || 'Məlumat')}</span>
                </div>
                <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;"><strong>Səbəblər:</strong> ${this.#esc(ai.causes)}</div>
                <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;"><strong>Tövsiyə:</strong> ${this.#esc(ai.driveAdvice)}</div>
                ${ai.estimatedCostAzn ? `<div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;"><strong>Təxmini xərc:</strong> ${this.#esc(ai.estimatedCostAzn)}</div>` : ''}
                <button type="button" id="btn-dash-save" class="btn btn-secondary btn-sm btn-full">📋 Kitabçaya qeyd et</button>
              </div>
            `;

            root.querySelector('#btn-dash-save')?.addEventListener('click', () => {
              this.openRecordForm(
                new ServiceRecord({
                  category: 'repair',
                  title: `Pribor xəbərdarlığı: ${ai.title || 'İşıq analizi'}`,
                  notes: ai.causes || '',
                  kmAtService: car.getEstimatedKm(),
                  serviceDate: Vehicle.todayIso(),
                  receiptImage: compressed,
                })
              );
            });
          } catch (err) {
            resultBox.innerHTML = `<div class="stat-box" style="font-size: 12px; color: var(--danger);">❌ ${this.#esc(err.message)}</div>`;
          }
        });
      }
    );
  }

  /* --- TAKSİ / AVTOPARK İDARƏETMƏ PANELİ --- */
  async openFleetModal() {
    this.open('🚕 Avtopark İdarəetmə Paneli', '<div class="empty-state">Yüklənir...</div>');
    try {
      const fleet = await this.state.getFleetSummary();
      let activeFilter = 'all';

      const buildRows = () => {
        const filtered = fleet.items.filter((item) => {
          if (activeFilter === 'urgent') return item.worstStatus === 'danger' || item.worstStatus === 'warning';
          return true;
        });

        if (!filtered.length) {
          return '<div class="empty-state" style="padding: 16px;">Bu filtrə uyğun maşın yoxdur.</div>';
        }

        return filtered
          .map((item) => {
            const badgeCls =
              item.worstStatus === 'danger'
                ? 'badge-danger'
                : item.worstStatus === 'warning'
                  ? 'badge-warning'
                  : 'badge-ok';
            const statusLabel =
              item.worstStatus === 'danger' ? 'Təcili' : item.worstStatus === 'warning' ? 'Yaxında' : 'Normal';

            const driverLine = item.car.driverName
              ? `<div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px; display: flex; justify-content: space-between; align-items: center;">
                  <span>👤 ${this.#esc(item.car.driverName)} ${item.car.dailyPlanAzn > 0 ? `• ${item.car.dailyPlanAzn} AZN/gün` : ''}</span>
                  ${item.car.driverPhone ? `<a href="tel:${this.#esc(item.car.driverPhone)}" data-fleet-call style="color: var(--accent); text-decoration: none; font-weight: 600;">📞 Zəng et</a>` : ''}
                </div>`
              : '';

            return `
              <div class="reminder-item" data-fleet-car-id="${item.car.id}" style="cursor: pointer;">
                <div class="reminder-top">
                  <div class="reminder-name">
                    <span>🚘</span>
                    <span>${this.#esc(item.car.fullName)}</span>
                  </div>
                  <span class="badge ${badgeCls}">${statusLabel}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 12px; color: var(--text-secondary);">
                  <span>Nömrə: <strong style="color: var(--text-primary);">${this.#esc(item.car.plateNumber)}</strong></span>
                  <span>~${item.estKm.toLocaleString('az-AZ')} km</span>
                </div>
                ${driverLine}
                <div style="display: flex; justify-content: space-between; font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                  <span>${this.#esc(item.nextAlertText)}</span>
                  <strong>Xərc: ${item.monthCost.toLocaleString('az-AZ')} AZN</strong>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); font-size: 12px;">
                  <span style="color: var(--success);">Bu ay toplanan: <strong>${item.monthCollected.toLocaleString('az-AZ')} AZN</strong></span>
                  <button type="button" class="btn btn-primary btn-sm" data-fleet-pay-id="${item.car.id}">💵 Plan yaz</button>
                </div>
              </div>
            `;
          })
          .join('');
      };

      const estNet = fleet.fleetMonthCollected - fleet.fleetMonthCost;

      this.open(
        '🚕 Avtopark İdarəetmə Paneli',
        `
          <div style="display: flex; flex-direction: column; gap: 12px;">
            <div class="stats-grid">
              <div class="stat-box">
                <div class="stat-label">Parkdakı maşınlar</div>
                <div class="stat-value">${fleet.vehicleCount} ədəd</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">Bu ay toplanan plan</div>
                <div class="stat-value" style="color: var(--success);">${fleet.fleetMonthCollected.toLocaleString('az-AZ')} AZN</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">Bu ay park xərci</div>
                <div class="stat-value">${fleet.fleetMonthCost.toLocaleString('az-AZ')} AZN</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">Bu ay təmiz qalıq</div>
                <div class="stat-value" style="color: ${estNet >= 0 ? 'var(--accent)' : 'var(--danger)'};">${estNet.toLocaleString('az-AZ')} AZN</div>
              </div>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
              <div style="display: flex; gap: 6px;">
                <button type="button" class="filter-pill active" data-fleet-filter="all">Hamısı (${fleet.vehicleCount})</button>
                <button type="button" class="filter-pill" data-fleet-filter="urgent">⚠️ Təcili / Yaxında</button>
              </div>
              <button type="button" id="btn-fleet-csv" class="btn btn-secondary btn-sm">⬇️ Excel (.csv)</button>
            </div>

            <div id="fleet-rows-box" class="reminder-list">
              ${buildRows()}
            </div>

            <button id="btn-fleet-add" class="btn btn-ai btn-full">+ Parka yeni maşın əlavə et</button>
          </div>
        `,
        (root) => {
          const bindRowEvents = () => {
            root.querySelectorAll('[data-fleet-call]').forEach((a) => {
              a.addEventListener('click', (e) => e.stopPropagation());
            });
            root.querySelectorAll('[data-fleet-pay-id]').forEach((payBtn) => {
              payBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const targetCar = this.state.vehicles.find((v) => v.id === payBtn.dataset.fleetPayId);
                if (targetCar) this.openPlanPaymentModal(targetCar);
              });
            });
            root.querySelectorAll('[data-fleet-car-id]').forEach((el) => {
              el.addEventListener('click', async () => {
                await this.state.selectVehicle(el.dataset.fleetCarId);
                this.close();
              });
            });
          };

          root.querySelectorAll('[data-fleet-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
              activeFilter = btn.dataset.fleetFilter;
              root.querySelectorAll('[data-fleet-filter]').forEach((p) =>
                p.classList.toggle('active', p.dataset.fleetFilter === activeFilter)
              );
              root.querySelector('#fleet-rows-box').innerHTML = buildRows();
              bindRowEvents();
            });
          });

          root.querySelector('#btn-fleet-csv')?.addEventListener('click', () => {
            const header = ['Marka/Model', 'Nomre', 'Surucu', 'Telefon', 'Gunluk Plan (AZN)', 'Bu Ay Toplanan (AZN)', 'Texmini Yurus (km)', 'Bu Ay Xerc (AZN)', 'Status', 'Novbeti Xatirlatma'];
            const csvRows = [
              header.join(','),
              ...fleet.items.map((it) =>
                [
                  it.car.fullName,
                  it.car.plateNumber,
                  it.car.driverName || '-',
                  it.car.driverPhone || '-',
                  it.car.dailyPlanAzn || 0,
                  it.monthCollected || 0,
                  it.estKm,
                  it.monthCost,
                  it.worstStatus,
                  it.nextAlertText,
                ]
                  .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
                  .join(',')
              ),
            ];
            const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `avtopark-hesabat-${Vehicle.todayIso()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            this.state.notify('Excel (.csv) hesabatı endirildi', 'success');
          });

          root.querySelector('#btn-fleet-add')?.addEventListener('click', () => this.openVehicleForm());
          bindRowEvents();
        }
      );
    } catch (err) {
      this.state.notify(err.message, 'error');
      this.close();
    }
  }

  /* --- MAŞIN SƏNƏDLƏRİ CİBİ --- */
  openDocumentsModal(car) {
    if (!car) return;
    const docs = car.documents || [];
    let pendingImg = null;

    const docsHtml = docs.length
      ? docs
          .map((d) => {
            const safeSrc = this.#safeImageSrc(d.imageDataUrl);
            return `
              <div class="card" style="padding: 10px; background: var(--bg-input);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <strong>📄 ${this.#esc(d.title)}</strong>
                  <button type="button" class="btn btn-danger-ghost btn-sm" data-del-doc="${d.id}">Sil</button>
                </div>
                ${safeSrc ? `<img src="${this.#esc(safeSrc)}" class="receipt-preview" alt="${this.#esc(d.title)}" />` : ''}
                <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">Əlavə edilib: ${this.#esc(Vehicle.formatDisplayDate(d.updatedAt))}</div>
              </div>
            `;
          })
          .join('')
      : '<div class="empty-state" style="padding: 14px;">Hələ sənəd şəkli əlavə edilməyib.</div>';

    this.open(
      `📄 Sənədlər — ${car.plateNumber}`,
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <form id="doc-add-form" class="card" style="padding: 12px; background: rgba(59, 130, 246, 0.08); border-color: rgba(59, 130, 246, 0.3);">
            <div class="form-group">
              <label class="form-label">Sənəd növü</label>
              <input id="doc-title-input" name="title" list="doc-title-presets" class="form-control" required placeholder="Texniki Pasport (ön/arxa), Sığorta..." />
              <datalist id="doc-title-presets">
                <option value="Texniki Pasport (Ön)"></option>
                <option value="Texniki Pasport (Arxa)"></option>
                <option value="İcbari Sığorta Polisi"></option>
                <option value="Etibarnamə"></option>
                <option value="Taksi Buraxılış Vəsiqəsi"></option>
              </datalist>
            </div>
            <label class="btn btn-secondary btn-sm btn-full" style="cursor: pointer; margin-bottom: 8px;">
              📸 Sənəd şəkli çək / seç
              <input id="doc-file-input" type="file" accept="image/*" capture="environment" hidden />
            </label>
            <img id="doc-preview-img" class="receipt-preview" style="display: none; margin-bottom: 8px;" alt="Önizləmə" />
            <button type="submit" id="btn-doc-save" class="btn btn-primary btn-sm btn-full" disabled>Sənədi Yadda Saxla</button>
          </form>

          <div style="display: flex; flex-direction: column; gap: 10px;">
            ${docsHtml}
          </div>
        </div>
      `,
      (root) => {
        const fileInput = root.querySelector('#doc-file-input');
        const previewImg = root.querySelector('#doc-preview-img');
        const saveBtn = root.querySelector('#btn-doc-save');

        fileInput?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            pendingImg = this.#safeImageSrc(await this.state.aiScanner.compressImage(file, 1000, 0.72));
            previewImg.src = pendingImg;
            previewImg.style.display = pendingImg ? 'block' : 'none';
            saveBtn.disabled = !pendingImg;
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        root.querySelector('#doc-add-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const title = root.querySelector('#doc-title-input').value;
          try {
            await this.state.addVehicleDocument({ title, imageDataUrl: pendingImg });
            this.openDocumentsModal(this.state.activeVehicle);
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        root.querySelectorAll('[data-del-doc]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (confirm('Bu sənəd silinsin?')) {
              await this.state.deleteVehicleDocument(btn.dataset.delDoc);
              this.openDocumentsModal(this.state.activeVehicle);
            }
          });
        });
      }
    );
  }

  /* --- TAKSİ PARKI PLAN / İCARƏ ÖDƏNİŞİ --- */
  openPlanPaymentModal(car) {
    if (!car) return;
    const payments = car.planPayments || [];
    const listHtml = payments.length
      ? payments
          .slice(0, 12)
          .map(
            (p) => `
            <div class="stat-box" style="display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 10px;">
              <div style="font-size: 12px;">
                <div><strong style="color: var(--success);">+${Number(p.amountAzn).toLocaleString('az-AZ')} AZN</strong> • ${this.#esc(Vehicle.formatDisplayDate(p.date))}</div>
                <div style="color: var(--text-secondary);">${this.#esc(p.driverName || 'Sürücü')} ${p.notes ? `• ${this.#esc(p.notes)}` : ''}</div>
              </div>
              <button type="button" class="btn btn-danger-ghost btn-sm" data-del-pay="${p.id}">Sil</button>
            </div>
          `
          )
          .join('')
      : '<div class="empty-state" style="padding: 12px;">Hələ plan ödənişi yazılmayıb.</div>';

    this.open(
      `💵 Plan Ödənişi — ${car.plateNumber}`,
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <form id="plan-pay-form">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Məbləğ (AZN) *</label>
                <input name="amountAzn" type="number" min="0.5" step="0.5" class="form-control" required value="${car.dailyPlanAzn || 35}" />
              </div>
              <div class="form-group">
                <label class="form-label">Tarix</label>
                <input name="date" type="date" class="form-control" required value="${Vehicle.todayIso()}" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Sürücü</label>
              <input name="driverName" class="form-control" placeholder="Sürücü adı" value="${this.#esc(car.driverName)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Qeyd</label>
              <input name="notes" class="form-control" placeholder="Məs: Günlük plan / Avans" />
            </div>
            <button type="submit" class="btn btn-primary btn-full">+ Ödənişi Qəbul Et</button>
          </form>

          <div class="divider" style="margin: 4px 0;"></div>
          <div class="section-title">Son Ödənişlər</div>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            ${listHtml}
          </div>
        </div>
      `,
      (root) => {
        root.querySelector('#plan-pay-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await this.state.addPlanPayment(car.id, {
              amountAzn: fd.get('amountAzn'),
              date: fd.get('date'),
              driverName: fd.get('driverName'),
              notes: fd.get('notes'),
            });
            const refreshed = this.state.vehicles.find((v) => v.id === car.id) || car;
            this.openPlanPaymentModal(refreshed);
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });

        root.querySelectorAll('[data-del-pay]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await this.state.deletePlanPayment(car.id, btn.dataset.delPay);
            const refreshed = this.state.vehicles.find((v) => v.id === car.id) || car;
            this.openPlanPaymentModal(refreshed);
          });
        });
      }
    );
  }

  /* --- ABUNƏLİK, KART ÖDƏNİŞİ & AKTİVASİYA KODU --- */
  openSubscriptionModal() {
    const activePlan = this.state.activePlan;
    const userEmail = this.state.cloudUser?.email || 'Qonaq';
    const plate = this.state.activeVehicle?.plateNumber || '—';

    this.open(
      '⭐ AvtoPasport Abunəlik & Aktivasiya',
      `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <div class="stat-box" style="font-size: 12px;">
            <div>Cari tarif: <strong style="color: var(--text-primary);">${
              activePlan === 'business'
                ? '🚕 Biznes / Taksi Parkı'
                : activePlan === 'pro'
                  ? '⭐ Şəxsi Pro'
                  : 'Pulsuz Plan'
            }</strong></div>
            ${
              this.state.subscription?.planExpiresAt
                ? `<div style="color: var(--text-secondary); margin-top: 3px;">Bitmə tarixi: ${this.#esc(Vehicle.formatDisplayDate(this.state.subscription.planExpiresAt))}</div>`
                : ''
            }
          </div>

          <div class="card" style="padding: 12px; background: rgba(59, 130, 246, 0.08); border-color: rgba(59, 130, 246, 0.35);">
            <div style="font-weight: 700; font-size: 14px;">🚘 Şəxsi Pro — ${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN / ay</div>
            <div style="font-size: 12px; color: var(--text-secondary); margin: 4px 0 8px;">Limitsiz AI Qəbz Skanı, OBD-II AI Usta, Pribor işığı analizi və reklamsız rejim.</div>
            <button type="button" class="btn btn-primary btn-sm btn-full" data-buy-plan="pro">📲 Kart / M10 ilə Pro al (${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN)</button>
          </div>

          <div class="card" style="padding: 12px; background: rgba(245, 158, 11, 0.08); border-color: rgba(245, 158, 11, 0.35);">
            <div style="font-weight: 700; font-size: 14px;">🚕 Biznes / Taksi Parkı — ${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN / ay</div>
            <div style="font-size: 12px; color: var(--text-secondary); margin: 4px 0 8px;">Limitsiz maşın (10–50+), sürücü nəzarəti, plan ödənişi izləmə və Excel hesabat.</div>
            <button type="button" class="btn btn-ai btn-sm btn-full" data-buy-plan="business">📲 Kart / M10 ilə Biznes al (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN)</button>
          </div>

          <div class="divider" style="margin: 2px 0;"></div>

          <form id="redeem-code-form">
            <label class="form-label">Ödənişdən sonra verilən Aktivasiya Kodu:</label>
            <div style="display: flex; gap: 8px;">
              <input id="input-license-code" name="code" class="form-control" required placeholder="Məs: PRO-8F2A1C" style="text-transform: uppercase;" />
              <button type="submit" class="btn btn-primary" style="white-space: nowrap;">Aktiv et</button>
            </div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px;">
              Ödəniş çekini WhatsApp-a göndərdikdən sonra admin hesabınızı birbaşa açacaq və ya sizə kod verəcək.
            </div>
          </form>
        </div>
      `,
      (root) => {
        root.querySelectorAll('[data-buy-plan]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const p = btn.dataset.buyPlan;
            const label =
              p === 'business'
                ? `Biznes / Taksi Parkı (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN/ay)`
                : `Şəxsi Pro (${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN/ay)`;
            const msg = [
              `Salam! AvtoPasport ${label} paketini aktivləşdirmək istəyirəm.`,
              `📧 Hesab: ${userEmail}`,
              `🚘 Maşın: ${plate}`,
              'Kart / M10 məlumatını göndərə bilərsinizmi?',
            ].join('\n');
            window.open(buildWhatsAppUrl(PARTNER_CONFIG.BILLING_WHATSAPP, msg), '_blank', 'noopener');
          });
        });

        root.querySelector('#redeem-code-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const code = root.querySelector('#input-license-code').value;
          try {
            await this.state.redeemLicenseCode(code);
            this.close();
          } catch (err) {
            this.state.notify(err.message, 'error');
          }
        });
      }
    );
  }
}