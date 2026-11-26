import { BaseView } from './BaseView.js';

export class GarageView extends BaseView {
  render() {
    const car = this.state.activeVehicle;
    if (!car) {
      this.renderEmptyGarage();
      return;
    }

    const estKm = car.getEstimatedKm();
    const daysSince = car.getDaysSinceUpdate();
    const stats = this.state.getAnalytics();

    // Xatırlatmaları ən kritik olan yuxarıda olmaqla sırala
    const evaluatedReminders = this.state.reminders
      .map((rem) => ({ rem, evalInfo: rem.evaluate(estKm) }))
      .sort((a, b) => {
        const order = { danger: 3, warning: 2, ok: 1 };
        return order[b.evalInfo.status] - order[a.evalInfo.status] || b.evalInfo.progress - a.evalInfo.progress;
      });

    const reminderHtml = evaluatedReminders.length
      ? evaluatedReminders
          .map(({ rem, evalInfo }) => {
            const badgeClass =
              evalInfo.status === 'danger'
                ? 'badge-danger'
                : evalInfo.status === 'warning'
                  ? 'badge-warning'
                  : 'badge-ok';
            const fillClass =
              evalInfo.status === 'danger'
                ? 'fill-danger'
                : evalInfo.status === 'warning'
                  ? 'fill-warning'
                  : 'fill-ok';

            const insuranceActionHtml =
              rem.type === 'insurance'
                ? `<div style="margin-top: 10px;">
                    <button type="button" class="btn btn-primary btn-sm btn-full" data-renew-insurance-id="${rem.id}">
                      🛡️ 1 kliklə İcbari Sığortanı yenilə
                    </button>
                  </div>`
                : '';

            return `
              <div class="reminder-item" data-reminder-id="${rem.id}" style="cursor: pointer;">
                <div class="reminder-top">
                  <div class="reminder-name">
                    <span>${rem.typeMeta.icon}</span>
                    <span>${this.escapeHtml(rem.title)}</span>
                  </div>
                  <span class="badge ${badgeClass}">${this.escapeHtml(evalInfo.text)}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${fillClass}" style="width: ${evalInfo.progress}%;"></div>
                </div>
                <div class="reminder-meta">
                  <span>${this.escapeHtml(evalInfo.details)}</span>
                  <span>${rem.targetKm ? `Hədəf: ${rem.targetKm.toLocaleString('az-AZ')} km` : this.formatDate(rem.targetDate)}</span>
                </div>
                ${insuranceActionHtml}
              </div>
            `;
          })
          .join('')
      : `<div class="empty-state" style="padding: 18px;">Xatırlatma yoxdur. "+ Əlavə et" ilə yarat.</div>`;

    const demoBannerHtml = car.isDemo
      ? `
        <section class="card" style="padding: 12px 14px; background: rgba(59, 130, 246, 0.1); border-color: rgba(59, 130, 246, 0.4); display: flex; align-items: center; justify-content: space-between; gap: 10px;">
          <div style="font-size: 12px; color: var(--text-secondary);">
            <strong style="color: var(--text-primary); display: block;">👋 Nümunə avtomobil göstərilir</strong>
            Öz avtomobilini əlavə edib tarixçəni sıfırdan başla.
          </div>
          <button id="btn-demo-add-car" class="btn btn-primary btn-sm" style="white-space: nowrap;">+ Öz maşınım</button>
        </section>
      `
      : '';

    const businessBarHtml = this.state.isBusinessMode
      ? `
        <section class="card" style="padding: 11px 14px; background: rgba(245, 158, 11, 0.08); border-color: rgba(245, 158, 11, 0.35); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
          <div style="font-size: 12px; color: var(--text-secondary);">
            <strong style="color: var(--text-primary);">🚕 Biznes Park</strong> • ${this.state.vehicles.length} maşın
          </div>
          <div style="display: flex; gap: 6px;">
            <button id="btn-garage-plan-pay" class="btn btn-primary btn-sm" style="white-space: nowrap;">💵 Plan al</button>
            <button id="btn-garage-fleet" class="btn btn-secondary btn-sm" style="white-space: nowrap;">📊 Park</button>
          </div>
        </section>
      `
      : '';

    const specPills = [
      car.oilSpec ? `🛢️ ${this.escapeHtml(car.oilSpec)}` : null,
      car.tireSize ? `⭕ ${this.escapeHtml(car.tireSize)}` : null,
      car.batterySpec ? `🔋 ${this.escapeHtml(car.batterySpec)}` : null,
    ].filter(Boolean);

    const specsHtml = specPills.length
      ? `<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px;">
          ${specPills.map((p) => `<span class="badge badge-neutral" style="font-weight: 600;">${p}</span>`).join('')}
        </div>`
      : '';

    this.container.innerHTML = `
      ${businessBarHtml}
      ${demoBannerHtml}
      <!-- Aktiv Maşın Kartı -->
      <section class="card card-hero">
        <div class="card-header" style="margin-bottom: 6px;">
          <div>
            <h2 style="font-size: 19px; font-weight: 800;">${this.escapeHtml(car.brand)} ${this.escapeHtml(car.model)}</h2>
            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">
              ${car.year} • ${this.escapeHtml(car.engine || 'Mühərrik qeyd edilməyib')} • ${this.escapeHtml(car.fuelType)}
            </div>
            ${
              car.driverName
                ? `<div style="font-size: 12px; color: #fcd34d; margin-top: 3px;">👤 Sürücü: ${this.escapeHtml(car.driverName)} ${car.dailyPlanAzn > 0 ? `(${car.dailyPlanAzn} AZN/gün)` : ''}</div>`
                : ''
            }
          </div>
          <span class="plate-tag">
            <span class="plate-az">AZ</span>
            ${this.escapeHtml(car.plateNumber)}
          </span>
        </div>

        ${specsHtml}

        <div class="odometer-box">
          <div>
            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
              ${daysSince > 0 ? 'Təxmini cari yürüş' : 'Cari yürüş'}
            </div>
            <div class="odometer-value">
              ${daysSince > 0 ? '~' : ''}${estKm.toLocaleString('az-AZ')} <span class="odometer-unit">km</span>
            </div>
            <div class="odometer-hint">
              Son qeyd: ${car.currentKm.toLocaleString('az-AZ')} km (${daysSince === 0 ? 'bu gün' : `${daysSince} gün əvvəl`}) • ~${car.avgDailyKm} km/gün
            </div>
          </div>
          <button id="btn-update-km" class="btn btn-primary btn-sm">Yürüşü yenilə</button>
        </div>
      </section>

      <!-- Sürətli AI Skan + Aylıq Xülasə -->
      <section class="stats-grid">
        <div class="stat-box">
          <div class="stat-label">Bu ayın xərci</div>
          <div class="stat-value">${this.formatMoney(stats.monthCost)}</div>
        </div>
        <div class="stat-box" id="btn-quick-ai-scan" style="cursor: pointer; border-color: rgba(99, 102, 241, 0.45); background: rgba(99, 102, 241, 0.12);">
          <div class="stat-label" style="color: #a5b4fc;">Sıfır əziyyət</div>
          <div class="stat-value" style="font-size: 16px; color: #e0e7ff;">📸 AI Qəbz Skan</div>
        </div>
        <div class="stat-box" id="btn-quick-obd-check" style="cursor: pointer; border-color: rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.08);">
          <div class="stat-label" style="color: #fcd34d;">Check Engine & Pribor</div>
          <div class="stat-value" style="font-size: 15px; color: #fef3c7;">🔌 Oşibka Yoxla</div>
        </div>
        <div class="stat-box" id="btn-quick-parts" style="cursor: pointer;">
          <div class="stat-label">VIN ilə qiymət al</div>
          <div class="stat-value" style="font-size: 15px;">🛒 Detal Axtar</div>
        </div>
      </section>

      <!-- Baxım və Sənəd Vəziyyəti -->
      <section class="card">
        <div class="card-header">
          <span class="section-title">Vəziyyət & Xatırlatmalar</span>
          <button id="btn-add-reminder" class="btn btn-secondary btn-sm">+ Əlavə et</button>
        </div>
        <div class="reminder-list">
          ${reminderHtml}
        </div>
      </section>
    `;

    this.#bindEvents();
  }

  #bindEvents() {
    this.container.querySelector('#btn-garage-plan-pay')?.addEventListener('click', () => {
      this.modal.openPlanPaymentModal(this.state.activeVehicle);
    });

    this.container.querySelector('#btn-garage-fleet')?.addEventListener('click', () => {
      this.modal.openFleetModal();
    });

    this.container.querySelector('#btn-demo-add-car')?.addEventListener('click', () => {
      this.modal.openVehicleForm();
    });

    this.container.querySelector('#btn-update-km')?.addEventListener('click', () => {
      this.modal.openOdometerModal();
    });

    this.container.querySelector('#btn-quick-ai-scan')?.addEventListener('click', () => {
      this.modal.openRecordForm(null, { triggerAiPicker: true });
    });

    this.container.querySelector('#btn-quick-obd-check')?.addEventListener('click', () => {
      this.modal.openObdModal(this.state.activeVehicle);
    });

    this.container.querySelector('#btn-quick-parts')?.addEventListener('click', () => {
      this.modal.openPartsRequestModal(this.state.activeVehicle);
    });

    this.container.querySelector('#btn-add-reminder')?.addEventListener('click', () => {
      this.modal.openReminderForm();
    });

    this.container.querySelectorAll('[data-renew-insurance-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rem = this.state.reminders.find((r) => r.id === btn.dataset.renewInsuranceId);
        if (rem && this.state.activeVehicle) {
          this.modal.openInsuranceRenewModal(this.state.activeVehicle, rem);
        }
      });
    });

    this.container.querySelectorAll('[data-reminder-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const rem = this.state.reminders.find((r) => r.id === el.dataset.reminderId);
        if (rem) this.modal.openReminderForm(rem);
      });
    });
  }
}