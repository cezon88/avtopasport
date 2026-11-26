import { isSupabaseConfigured } from './config.js';
import { SupabaseRepository } from './services/SupabaseRepository.js';
import { StorageRepository } from './services/StorageRepository.js';
import { Vehicle } from './models/Vehicle.js';
import { ServiceRecord } from './models/ServiceRecord.js';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount) {
  if (amount === null || amount === undefined) return 'Gizli';
  const num = Number(amount) || 0;
  return `${num.toLocaleString('az-AZ', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} AZN`;
}

function maskVin(vin) {
  const s = String(vin || '').trim();
  if (!s) return 'Daxil edilməyib';
  if (s.length >= 10) return `${s.slice(0, 6)}*******${s.slice(-4)}`;
  return s;
}

async function loadLocalFallback(slug) {
  const localRepo = new StorageRepository();
  const vehicles = await localRepo.getAllVehicles();
  const car = vehicles.find((v) => v.passportSlug.toLowerCase() === slug.toLowerCase());
  if (!car) return null;

  const records = (await localRepo.getRecordsByVehicle(car.id)).filter((r) => r.category !== 'fuel');
  return {
    source: 'local',
    vehicle: {
      brand: car.brand,
      model: car.model,
      year: car.year,
      plateNumber: car.plateNumber,
      vin: maskVin(car.vin),
      engine: car.engine,
      fuelType: car.fuelType,
      currentKm: car.currentKm,
      estimatedKm: car.getEstimatedKm(),
      avgDailyKm: car.avgDailyKm,
      lastKmUpdate: car.lastKmUpdate,
      passportSlug: car.passportSlug,
    },
    records: records.map((r) => ({
      id: r.id,
      category: r.category,
      title: r.title,
      notes: r.notes,
      kmAtService: r.kmAtService,
      costAzn: r.costAzn,
      serviceDate: r.serviceDate,
      verifiedServiceName: r.verifiedServiceName,
      isServiceVerified: r.isServiceVerified,
      hasReceipt: Boolean(r.receiptImage),
    })),
  };
}

function renderNotFound(container, slug) {
  container.innerHTML = `
    <div class="card empty-state">
      <div class="empty-state-icon">🔍</div>
      <h2 style="color: var(--text-primary); margin-bottom: 6px; font-size: 18px;">Pasport tapılmadı</h2>
      <p style="margin-bottom: 16px;">
        ${slug ? `"${esc(slug)}" kodlu avtomobil pasportu mövcud deyil və ya silinib.` : 'Linkdə pasport kodu (slug) göstərilməyib.'}
      </p>
      <a href="./index.html" class="btn btn-primary btn-full" style="text-decoration: none;">AvtoPasport-a keç</a>
    </div>
  `;
}

function renderPassport(container, data) {
  const { vehicle, records, source } = data;
  const verifiedCount = records.filter((r) => Boolean(r.isServiceVerified && r.verifiedServiceName)).length;
  const lastService = records[0]?.serviceDate ? Vehicle.formatDisplayDate(records[0].serviceDate) : '—';

  const timelineHtml = records.length
    ? records
        .map((rec) => {
          const meta = ServiceRecord.CATEGORIES[rec.category] || ServiceRecord.CATEGORIES.repair;
          const trustBadge = rec.isServiceVerified && rec.verifiedServiceName
            ? `<span class="badge badge-verified">✓ ${esc(rec.verifiedServiceName)}</span>`
            : rec.verifiedServiceName
              ? `<span class="badge badge-neutral">🔧 ${esc(rec.verifiedServiceName)} • Sürücü qeydi</span>`
              : `<span class="badge badge-neutral">Sürücü qeydi</span>`;

          return `
            <article class="record-card" style="cursor: default;">
              <div class="record-icon">${meta.icon}</div>
              <div class="record-body">
                <div class="record-top">
                  <div class="record-title" style="white-space: normal;">${esc(rec.title)}</div>
                  <div class="record-cost">${formatMoney(rec.costAzn)}</div>
                </div>
                <div class="record-sub">
                  <span>📅 ${esc(Vehicle.formatDisplayDate(rec.serviceDate))}</span>
                  ${rec.kmAtService ? `<span>🛣️ ${Number(rec.kmAtService).toLocaleString('az-AZ')} km</span>` : ''}
                  ${rec.hasReceipt ? '<span>📎 Qəbz var</span>' : ''}
                </div>
                ${rec.notes ? `<div style="font-size: 12px; color: var(--text-secondary); margin-top: 6px;">${esc(rec.notes)}</div>` : ''}
                <div style="margin-top: 8px;">${trustBadge}</div>
              </div>
            </article>
          `;
        })
        .join('')
    : `
      <div class="card empty-state">
        <div class="empty-state-icon">📋</div>
        <div>Bu avtomobil üçün hələ ictimai servis qeydi əlavə edilməyib.</div>
      </div>
    `;

  container.innerHTML = `
    <section class="card card-hero">
      <div class="card-header" style="margin-bottom: 8px;">
        <span class="badge ${source === 'cloud' ? 'badge-verified' : 'badge-warning'}">
          ${source === 'cloud' ? '✓ Buludda Təsdiqli Pasport' : '⚡ Lokal Önizləmə (Demo)'}
        </span>
        <span class="plate-tag">
          <span class="plate-az">AZ</span>
          ${esc(vehicle.plateNumber)}
        </span>
      </div>

      <h2 style="font-size: 20px; font-weight: 800;">
        ${esc(vehicle.brand)} ${esc(vehicle.model)} (${esc(vehicle.year)})
      </h2>
      <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
        ${esc(vehicle.engine || 'Mühərrik qeyd edilməyib')} • ${esc(vehicle.fuelType)}
      </div>
      <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
        VIN: <strong style="color: var(--text-primary);">${esc(vehicle.vin || 'Daxil edilməyib')}</strong>
      </div>

      <div class="odometer-box">
        <div>
          <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase;">Təxmini cari yürüş</div>
          <div class="odometer-value">~${Number(vehicle.estimatedKm || vehicle.currentKm).toLocaleString('az-AZ')} <span class="odometer-unit">km</span></div>
          <div class="odometer-hint">Son qeyd: ${Number(vehicle.currentKm).toLocaleString('az-AZ')} km (${esc(Vehicle.formatDisplayDate(vehicle.lastKmUpdate))})</div>
        </div>
      </div>
    </section>

    <section class="stats-grid">
      <div class="stat-box">
        <div class="stat-label">Servis qeydləri</div>
        <div class="stat-value">${records.length} <span style="font-size: 12px; font-weight: 500; color: var(--success);">(${verifiedCount} təsdiqli)</span></div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Son baxım tarixi</div>
        <div class="stat-value" style="font-size: 17px;">${esc(lastService)}</div>
      </div>
    </section>

    <section style="display: flex; flex-direction: column; gap: 10px;">
      <div class="section-title" style="padding: 0 2px;">Servis və Baxım Tarixçəsi</div>
      ${timelineHtml}
    </section>

    <section class="card" style="text-align: center; background: rgba(59, 130, 246, 0.08); border-color: rgba(59, 130, 246, 0.35);">
      <div style="font-size: 14px; font-weight: 700; margin-bottom: 4px;">Öz avtomobilin üçün Rəqəmsal Servis Kitabçası yarat</div>
      <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 12px;">
        Yağ, sığorta və təmir tarixçəni qoruyub satarkən QR Pasport ilə maşının dəyərini artır.
      </p>
      <a href="./index.html" class="btn btn-primary btn-full" style="text-decoration: none;">Pulsuz Başla</a>
    </section>
  `;
}

document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('public-passport-container');
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get('slug') || '').trim();

  if (!slug) {
    renderNotFound(container, '');
    return;
  }

  try {
    if (isSupabaseConfigured()) {
      const cloudRepo = new SupabaseRepository();
      const cloudData = await cloudRepo.fetchPublicPassport(slug);
      if (cloudData?.vehicle) {
        renderPassport(container, { ...cloudData, source: 'cloud' });
        return;
      }
    }

    const localData = await loadLocalFallback(slug);
    if (localData) {
      renderPassport(container, localData);
      return;
    }

    renderNotFound(container, slug);
  } catch (err) {
    container.innerHTML = `
      <div class="card empty-state">
        <div class="empty-state-icon">⚠️</div>
        <div>Pasport yüklənərkən xəta baş verdi: ${esc(err.message)}</div>
      </div>
    `;
  }
});
