import { BaseView } from './BaseView.js';
import { ServiceRecord } from '../models/ServiceRecord.js';

export class HistoryView extends BaseView {
  constructor(container, state, modal) {
    super(container, state, modal);
    this.activeFilter = 'all';
    this.searchQuery = '';
  }

  render() {
    if (!this.state.activeVehicle) {
      this.renderEmptyGarage();
      return;
    }

    const filterEntries = [
      ['all', 'Hamısı'],
      ...Object.entries(ServiceRecord.CATEGORIES).map(([k, v]) => [k, `${v.icon} ${v.label}`]),
    ];

    this.container.innerHTML = `
      <div class="form-group" style="margin-bottom: 0;">
        <input
          id="history-search"
          type="search"
          class="form-control"
          placeholder="Axtar... (məs: yağ, nakladka, Liqui Moly)"
          value="${this.escapeHtml(this.searchQuery)}"
        />
      </div>

      <div class="filter-row">
        ${filterEntries
          .map(
            ([key, label]) => `
            <button class="filter-pill ${this.activeFilter === key ? 'active' : ''}" data-filter="${key}">
              ${label}
            </button>
          `
          )
          .join('')}
      </div>

      <div id="history-records-list" style="display: flex; flex-direction: column; gap: 10px;">
        ${this.#buildRecordsHtml()}
      </div>
    `;

    this.#bindEvents();
  }

  #buildRecordsHtml() {
    const filtered = this.state.records.filter((rec) => {
      const matchCat = this.activeFilter === 'all' || rec.category === this.activeFilter;
      const q = this.searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        rec.title.toLowerCase().includes(q) ||
        rec.notes.toLowerCase().includes(q) ||
        (rec.verifiedServiceName && rec.verifiedServiceName.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });

    if (!filtered.length) {
      return `
        <div class="card empty-state">
          <div class="empty-state-icon">📋</div>
          <div>Bu filtrə uyğun servis qeydi tapılmadı.</div>
        </div>
      `;
    }

    return filtered
      .map((rec) => {
        const meta = rec.categoryMeta;
        const trustBadge = rec.isVerified
          ? `<span class="badge badge-verified">✓ ${this.escapeHtml(rec.verifiedServiceName)}</span>`
          : rec.verifiedServiceName
            ? `<span class="badge badge-neutral">🔧 ${this.escapeHtml(rec.verifiedServiceName)} • Sürücü qeydi</span>`
            : `<span class="badge badge-neutral">Sürücü qeydi</span>`;

        return `
          <article class="record-card" data-record-id="${rec.id}">
            <div class="record-icon">${meta.icon}</div>
            <div class="record-body">
              <div class="record-top">
                <div class="record-title">${this.escapeHtml(rec.title)}</div>
                <div class="record-cost">${this.formatMoney(rec.costAzn)}</div>
              </div>
              <div class="record-sub">
                <span>📅 ${this.formatDate(rec.serviceDate)}</span>
                ${rec.kmAtService ? `<span>🛣️ ${rec.kmAtService.toLocaleString('az-AZ')} km</span>` : ''}
                ${rec.receiptImage ? '<span>📎 Qəbz</span>' : ''}
              </div>
              <div style="margin-top: 6px;">${trustBadge}</div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  #updateRecordsList() {
    const listEl = this.container.querySelector('#history-records-list');
    if (!listEl) return;
    listEl.innerHTML = this.#buildRecordsHtml();
    this.#bindRecordCardClicks();
  }

  #bindRecordCardClicks() {
    this.container.querySelectorAll('[data-record-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const record = this.state.records.find((r) => r.id === card.dataset.recordId);
        if (record) this.modal.openRecordDetail(record);
      });
    });
  }

  #bindEvents() {
    this.container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilter = btn.dataset.filter;
        this.container.querySelectorAll('[data-filter]').forEach((pill) => {
          pill.classList.toggle('active', pill.dataset.filter === this.activeFilter);
        });
        this.#updateRecordsList();
      });
    });

    const searchInput = this.container.querySelector('#history-search');
    searchInput?.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this.#updateRecordsList();
    });

    this.#bindRecordCardClicks();
  }
}