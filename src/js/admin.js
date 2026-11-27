import { isSupabaseConfigured, PLAN_LIMITS } from './config.js';
import { SupabaseRepository } from './services/SupabaseRepository.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(message, type = 'info') {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

let activeAdminTab = 'parks';
let searchQuery = '';

function isParkOwner(u) {
  return u.usageMode === 'business' || u.plan === 'business' || (Number(u.vehicleCount) || 0) >= 3;
}

function renderUserCard(u, mode) {
  const isPaid = u.plan !== 'free' && (!u.planExpiresAt || new Date(u.planExpiresAt).getTime() > Date.now());
  const expText = u.planExpiresAt ? String(u.planExpiresAt).slice(0, 10) : '—';
  const badgeCls = isPaid ? 'badge-verified' : 'badge-neutral';
  const count = Number(u.vehicleCount) || 0;

  const activateBtn =
    mode === 'parks'
      ? `<button type="button" class="btn btn-ai btn-sm" data-quick-activate="${esc(u.email)}" data-quick-plan="business">🚕 Biznes Et (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN)</button>`
      : `<button type="button" class="btn btn-primary btn-sm" data-quick-activate="${esc(u.email)}" data-quick-plan="pro">⭐ Pro Et (${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN)</button>`;

  return `
    <div class="stat-box" style="padding: 12px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px;">
        <strong style="font-size: 13px; word-break: break-all;">${esc(u.email || '—')}</strong>
        <span class="badge ${badgeCls}">${esc(u.plan)}</span>
      </div>
      <div style="color: var(--text-secondary); font-size: 12px; margin-top: 4px;">
        Maşın: <strong style="color: var(--text-primary);">${count}</strong> • AI Skan: ${u.aiScansMonth || 0} • Bitmə: ${esc(expText)}
      </div>
      <div style="display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap;">
        ${activateBtn}
        ${isPaid ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-quick-activate="${esc(u.email)}" data-quick-plan="free">Dayandır</button>` : ''}
      </div>
    </div>
  `;
}

async function renderAdmin() {
  const container = document.getElementById('admin-container');
  const repo = new SupabaseRepository();

  if (!isSupabaseConfigured()) {
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><span class="section-title">Bulud Qoşulmayıb</span></div>
        <p style="font-size: 13px; color: var(--text-secondary);">
          Admin paneli üçün əvvəlcə <code>src/js/config.js</code> faylına Supabase açarlarını yazın.
        </p>
      </div>
    `;
    return;
  }

  const user = await repo.getCurrentUser();
  if (!user) {
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><span class="section-title">Admin Girişi</span></div>
        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 12px;">
          AvtoPasport Admin panelinə e-poçt və şifrənizlə daxil olun.
        </p>
        <form id="adm-login-form">
          <div class="form-group">
            <label class="form-label">Admin E-poçt</label>
            <input name="email" type="email" class="form-control" required placeholder="cezon88@gmail.com" />
          </div>
          <div class="form-group">
            <label class="form-label">Şifrə</label>
            <input name="password" type="password" class="form-control" required placeholder="••••••••" />
          </div>
          <button type="submit" class="btn btn-primary btn-full">Daxil ol</button>
        </form>
      </div>
    `;

    document.getElementById('adm-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const submitBtn = e.target.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Yoxlanılır...';
      }
      try {
        await repo.signInWithEmail(fd.get('email'), fd.get('password'));
        await renderAdmin();
      } catch (err) {
        toast(err.message || 'Giriş uğursuz oldu. E-poçt və ya şifrə səhvdir.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Daxil ol';
        }
      }
    });
    return;
  }

  let overview;
  try {
    overview = await repo.adminGetOverview();
  } catch (err) {
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><span class="section-title">İcazə Yoxdur</span></div>
        <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 10px;">
          Giriş edilən hesab: <strong>${esc(user.email)}</strong>.<br/>
          Xəta: ${esc(err.message)}
        </p>
        <p style="font-size: 12px; color: var(--text-muted); margin-bottom: 12px;">
          Bu hesabı Admin etmək üçün Supabase SQL Editor-da icra edin:<br/>
          <code>update public.user_profiles set is_admin = true where email = '${esc(user.email)}';</code>
        </p>
        <button id="adm-logout" class="btn btn-secondary btn-sm btn-full">Çıxış et</button>
      </div>
    `;
    document.getElementById('adm-logout')?.addEventListener('click', async () => {
      await repo.signOut();
      await renderAdmin();
    });
    return;
  }

  const users = overview?.users || [];
  const codes = overview?.codes || [];

  const parks = users.filter((u) => isParkOwner(u));
  const individuals = users.filter((u) => !isParkOwner(u));
  const activePaid = users.filter(
    (u) => u.plan !== 'free' && (!u.planExpiresAt || new Date(u.planExpiresAt).getTime() > Date.now())
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredParks = parks.filter((u) => !q || String(u.email || '').toLowerCase().includes(q));
  const filteredIndividuals = individuals.filter((u) => !q || String(u.email || '').toLowerCase().includes(q));
  const filteredCodes = codes.filter(
    (c) => !q || String(c.code || '').toLowerCase().includes(q) || String(c.note || '').toLowerCase().includes(q)
  );

  let tabContentHtml = '';
  if (activeAdminTab === 'parks') {
    tabContentHtml = `
      <section class="card">
        <div class="card-header">
          <span class="section-title">🚕 Taksi Parkları (${filteredParks.length})</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 10px;">
          Park sahibini 1 kliklə <strong>Biznes</strong> etdikdə, onun hesabındakı bütün maşınlar (10–50+) avtomatik aktivləşir.
        </p>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          ${filteredParks.map((u) => renderUserCard(u, 'parks')).join('') || '<div class="empty-state">Hələ Taksi Parkı hesabı yoxdur.</div>'}
        </div>
      </section>
    `;
  } else if (activeAdminTab === 'drivers') {
    tabContentHtml = `
      <section class="card">
        <div class="card-header">
          <span class="section-title">🚘 Şəxsi Sürücülər (${filteredIndividuals.length})</span>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          ${filteredIndividuals.map((u) => renderUserCard(u, 'drivers')).join('') || '<div class="empty-state">Şəxsi sürücü tapılmadı.</div>'}
        </div>
      </section>
    `;
  } else {
    tabContentHtml = `
      <section class="card">
        <div class="card-header">
          <span class="section-title">E-poçtla Aktivləşdir</span>
        </div>
        <form id="adm-set-plan-form">
          <div class="form-group">
            <label class="form-label">Müştərinin E-poçtu</label>
            <input name="email" type="email" class="form-control" required placeholder="musteri@gmail.com" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Paket</label>
              <select name="plan" class="form-control">
                <option value="business">🚕 Biznes Park (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN)</option>
                <option value="pro">⭐ Şəxsi Pro (${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN)</option>
                <option value="free">Pulsuz (Dayandır)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Müddət (gün)</label>
              <input name="days" type="number" min="1" class="form-control" value="30" required />
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-full">✅ Hesabı Aktivləşdir</button>
        </form>
      </section>

      <section class="card">
        <div class="card-header">
          <span class="section-title">1-dəfəlik Kod Yarat</span>
        </div>
        <form id="adm-code-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Paket</label>
              <select name="plan" class="form-control">
                <option value="business">🚕 Biznes Park (${PLAN_LIMITS.BUSINESS_PARK_PRICE_AZN} AZN)</option>
                <option value="pro">⭐ Şəxsi Pro (${PLAN_LIMITS.PERSONAL_PRO_PRICE_AZN} AZN)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Müddət (gün)</label>
              <input name="days" type="number" min="1" class="form-control" value="30" required />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Qeyd (kimin üçün)</label>
            <input name="note" class="form-control" placeholder="Məs: Rəşad Taksi Parkı (50 AZN)" />
          </div>
          <button type="submit" class="btn btn-ai btn-full">🔑 Kod Yarat</button>
        </form>
        <div id="adm-new-code-box" style="margin-top: 10px;"></div>
      </section>

      <section class="card">
        <div class="card-header">
          <span class="section-title">Kodlar (${filteredCodes.length})</span>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px; font-size: 12px;">
          ${filteredCodes
            .map(
              (c) => `
              <div class="stat-box" style="padding: 10px;">
                <div style="display: flex; justify-content: space-between;">
                  <code>${esc(c.code)}</code>
                  <span class="badge ${c.usedAt ? 'badge-neutral' : 'badge-ok'}">${c.usedAt ? 'İstifadə olunub' : 'Aktiv'}</span>
                </div>
                <div style="color: var(--text-secondary); margin-top: 3px;">${esc(c.plan)} (${c.durationDays} gün) ${c.note ? `• ${esc(c.note)}` : ''}</div>
              </div>`
            )
            .join('') || '<div class="empty-state">Kod yoxdur.</div>'}
        </div>
      </section>
    `;
  }

  container.innerHTML = `
    <section class="stats-grid">
      <div class="stat-box">
        <div class="stat-label">Taksi Parkları</div>
        <div class="stat-value" style="color: var(--warning);">${parks.length}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Şəxsi Sürücülər</div>
        <div class="stat-value">${individuals.length}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Ödənişli Aktiv</div>
        <div class="stat-value" style="color: var(--success);">${activePaid.length}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Ümumi Maşınlar</div>
        <div class="stat-value">${users.reduce((s, u) => s + (Number(u.vehicleCount) || 0), 0)}</div>
      </div>
    </section>

    <div class="form-group" style="margin-bottom: 0;">
      <input id="adm-search" type="search" class="form-control" placeholder="E-poçt və ya kod axtar..." value="${esc(searchQuery)}" />
    </div>

    <div class="filter-row">
      <button type="button" class="filter-pill ${activeAdminTab === 'parks' ? 'active' : ''}" data-adm-tab="parks">🚕 Taksi Parkları (${parks.length})</button>
      <button type="button" class="filter-pill ${activeAdminTab === 'drivers' ? 'active' : ''}" data-adm-tab="drivers">🚘 Şəxsi (${individuals.length})</button>
      <button type="button" class="filter-pill ${activeAdminTab === 'codes' ? 'active' : ''}" data-adm-tab="codes">🔑 Kodlar & Aktivasiya</button>
    </div>

    ${tabContentHtml}

    <button id="adm-logout" class="btn btn-danger-ghost btn-full">Admin Hesabından Çıxış</button>
  `;

  document.getElementById('adm-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    const pos = e.target.selectionStart;
    renderAdmin().then(() => {
      const inp = document.getElementById('adm-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    });
  });

  document.querySelectorAll('[data-adm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeAdminTab = btn.dataset.admTab;
      renderAdmin();
    });
  });

  document.querySelectorAll('[data-quick-activate]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const email = btn.dataset.quickActivate;
      const plan = btn.dataset.quickPlan;
      btn.disabled = true;
      try {
        await repo.adminSetUserPlan(email, plan, 30);
        toast(`${email} → ${plan} (30 gün) yeniləndi!`, 'success');
        await renderAdmin();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  document.getElementById('adm-set-plan-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await repo.adminSetUserPlan(fd.get('email'), fd.get('plan'), fd.get('days'));
      toast('Müştərinin paketi yeniləndi!', 'success');
      await renderAdmin();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('adm-code-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const code = await repo.adminCreateLicenseCode(fd.get('plan'), fd.get('days'), fd.get('note'));
      toast(`Kod yaradıldı: ${code}`, 'success');
      document.getElementById('adm-new-code-box').innerHTML = `
        <div class="stat-box" style="border-color: var(--success);">
          Yeni kod: <strong style="font-size: 15px;">${esc(code)}</strong> (Müştəriyə WhatsApp-la göndərin)
        </div>
      `;
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('adm-logout')?.addEventListener('click', async () => {
    await repo.signOut();
    await renderAdmin();
  });
}

document.addEventListener('DOMContentLoaded', renderAdmin);
