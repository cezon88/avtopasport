/**
 * Bütün ekran siniflərinin (Garage, History, Stats, Passport) miras aldığı baza sinif.
 */
export class BaseView {
  constructor(container, state, modal) {
    this.container = container;
    this.state = state;
    this.modal = modal;
  }

  escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  formatMoney(amount) {
    const num = Number(amount) || 0;
    return `${num.toLocaleString('az-AZ', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} AZN`;
  }

  formatDate(isoDate) {
    if (!isoDate) return '—';
    const [y, m, d] = isoDate.slice(0, 10).split('-');
    if (!y || !m || !d) return isoDate;
    return `${d}.${m}.${y}`;
  }

  renderEmptyGarage() {
    this.container.innerHTML = `
      <div class="card empty-state">
        <div class="empty-state-icon">🚘</div>
        <h3 style="color: var(--text-primary); margin-bottom: 6px;">Qarajın hələ boşdur</h3>
        <p style="margin-bottom: 16px;">İlk avtomobilini əlavə et — yağ, sığorta və bütün təmir xərclərin nəzarətdə olsun.</p>
        <button id="btn-empty-add-car" class="btn btn-primary btn-full">+ İlk maşını əlavə et</button>
      </div>
    `;
    const btn = this.container.querySelector('#btn-empty-add-car');
    if (btn) btn.addEventListener('click', () => this.modal.openVehicleForm());
  }

  render() {
    throw new Error('Hər alt sinif render() metodunu özü yazmalıdır.');
  }
}