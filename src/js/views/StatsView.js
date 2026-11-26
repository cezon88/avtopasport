import { BaseView } from './BaseView.js';
import { ServiceRecord } from '../models/ServiceRecord.js';

export class StatsView extends BaseView {
  render() {
    if (!this.state.activeVehicle) {
      this.renderEmptyGarage();
      return;
    }

    const stats = this.state.getAnalytics();
    const categories = Object.entries(ServiceRecord.CATEGORIES)
      .map(([key, meta]) => ({
        key,
        meta,
        amount: stats.byCategory[key] || 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const pctMap = this.#computeExactPercentages(categories, stats.totalCost);

    const breakdownHtml = categories
      .map(({ key, meta, amount }) => {
        const pct = pctMap.get(key) || 0;
        return `
          <div style="margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 5px;">
              <span>${meta.icon} ${meta.label}</span>
              <span style="font-weight: 700;">${this.formatMoney(amount)} <span style="color: var(--text-muted); font-weight: 500;">(${pct}%)</span></span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width: ${pct}%; background: ${meta.color};"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.container.innerHTML = `
      <section class="stats-grid">
        <div class="stat-box">
          <div class="stat-label">Ümumi xərc</div>
          <div class="stat-value">${this.formatMoney(stats.totalCost)}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Bu ay</div>
          <div class="stat-value">${this.formatMoney(stats.monthCost)}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">1 km-in real qiyməti</div>
          <div class="stat-value" style="color: var(--accent);">
            ${stats.costPerKm !== null ? `${stats.costPerKm.toFixed(2)} AZN` : 'Az data'}
          </div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Orta yanacaq sərfiyyatı</div>
          <div class="stat-value">
            ${stats.avgFuelPer100Km !== null ? `${stats.avgFuelPer100Km.toFixed(1)} L` : `${stats.totalFuelLiters.toFixed(1)} L`}
          </div>
          <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">
            ${stats.avgFuelPer100Km !== null ? `/ 100 km (Cəmi: ${stats.totalFuelLiters.toFixed(1)} L)` : 'L/100km üçün 2+ yanacaq qeydi yazın'}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <span class="section-title">Xərclərin bölgüsü</span>
          <span class="badge badge-neutral">${stats.recordCount} qeyd</span>
        </div>
        ${stats.totalCost > 0 ? breakdownHtml : '<div class="empty-state" style="padding: 18px;">Hələ xərc əlavə edilməyib.</div>'}
      </section>

      <section class="card" style="font-size: 12px; color: var(--text-secondary);">
        <strong style="color: var(--text-primary);">💡 Hesablama qaydası:</strong>
        Ən azı 2 fərqli yürüş qeydi (minimum 100 km fərq) olduqda tətbiq 1 km xərcini hesablayır; 2+ yanacaq qeydində (minimum 50 km fərq) isə orta 100 km yanacaq sərfiyyatını çıxarır.
      </section>
    `;
  }

  /**
   * Kateqoriya faizlərinin cəminin yuvarlaqlaşdırmadan sonra dəqiq 100% olmasını təmin edir.
   */
  #computeExactPercentages(categories, totalCost) {
    const result = new Map();
    if (totalCost <= 0) return result;

    const raw = categories.map((c) => {
      const exact = (c.amount / totalCost) * 100;
      const floorVal = Math.floor(exact);
      return { key: c.key, floorVal, remainder: exact - floorVal };
    });

    let remaining = 100 - raw.reduce((sum, item) => sum + item.floorVal, 0);
    const byRemainder = [...raw].sort((a, b) => b.remainder - a.remainder);
    for (const item of byRemainder) {
      if (remaining <= 0) break;
      if (item.remainder > 0) {
        item.floorVal += 1;
        remaining -= 1;
      }
    }

    for (const item of raw) {
      result.set(item.key, item.floorVal);
    }
    return result;
  }
}