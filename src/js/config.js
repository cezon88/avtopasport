/**
 * AvtoPasport Konfiqurasiyası
 * Bulud (Supabase) rejimini aktivləşdirmək üçün SUPABASE_URL və SUPABASE_ANON_KEY daxil edin.
 * Boş qaldıqda tətbiq avtomatik Lokal (Offline) rejimdə işləyir.
 */
export const APP_CONFIG = {
  SUPABASE_URL: 'https://cfvnscxucmtywykfnshr.supabase.co',
  SUPABASE_ANON_KEY:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmdm5zY3h1Y210eXd5a2Zuc2hyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2OTg4NTksImV4cCI6MjExMTI3NDg1OX0.OnVo8WRFwE3B4KaV0FqIevkD76vDMVzs-gYZwIuXZQ4',
  // İstəyə bağlı: öz domeniniz (məs: 'https://avtopasport.az'). Boş qalsa cari brauzer ünvanı işlənir.
  PUBLIC_PASSPORT_BASE_URL: 'https://cezon88.github.io/avtopasport',
};

/**
 * Gəlir və Partnyor Kanalları:
 * Real sığorta agentinizin və ehtiyat hissəsi mağazası qrupunuzun WhatsApp nömrəsini (99450XXXXXXX) yazın.
 */
export const PARTNER_CONFIG = {
  INSURANCE_WHATSAPP: '994707885747',
  INSURANCE_PARTNER_NAME: 'AvtoPasport Sığorta Partnyoru',
  PARTS_WHATSAPP: '994707885747',
  PARTS_PARTNER_NAME: 'AvtoPasport Detal Mərkəzi',
  BILLING_WHATSAPP: '994707885747',
};

/**
 * Plan, Qiymət və Maşın Limiti Ayarları:
 * - Qiymətləri istədiyiniz vaxt buradan dəyişə bilərsiniz.
 * - Ödəniş qəbul edib limitləri sərtləşdirmək üçün ENFORCE_LIMITS: true edin.
 */
export const PLAN_LIMITS = {
  FREE_PERSONAL_VEHICLES: 2,
  PERSONAL_PRO_PRICE_AZN: 15,
  BUSINESS_PARK_PRICE_AZN: 50,
  ENFORCE_LIMITS: false,
};

/**
 * Lokal test üçün nümunə aktivasiya kodları (Bulud qoşulanda real kodlar Supabase admin.html-dən yaradılır).
 */
export const DEMO_LICENSE_CODES = {
  'AVTO-PRO-TEST': { plan: 'pro', days: 30 },
  'AVTO-PARK-TEST': { plan: 'business', days: 30 },
};

/**
 * Təsdiqli Partnyor Servis Kodları (Lokal MVP və ya Demo üçün).
 * Bulud rejimində əlavə olaraq Supabase `verify_service_record_with_code` RPC işlənir.
 */
export const PARTNER_SERVICE_CODES = {
  'BABEK-2026': 'Babək Avto Yağ Mərkəzi',
  'AVTOPRO-77': 'AvtoPro Servis Bakı',
  'FORMULA-10': 'Formula 10 Yağlama',
};

export function resolveLocalPartnerCode(code) {
  const clean = String(code || '').trim().toUpperCase();
  return PARTNER_SERVICE_CODES[clean] || null;
}

export function isSupabaseConfigured() {
  return Boolean(APP_CONFIG.SUPABASE_URL?.trim() && APP_CONFIG.SUPABASE_ANON_KEY?.trim());
}

export function getPublicPassportUrl(slug) {
  const cleanSlug = encodeURIComponent(String(slug || '').trim());
  const customBase = APP_CONFIG.PUBLIC_PASSPORT_BASE_URL?.trim().replace(/\/+$/, '');
  if (customBase) {
    return `${customBase}/passport.html?slug=${cleanSlug}`;
  }
  const url = new URL('./passport.html', window.location.href);
  url.searchParams.set('slug', String(slug || '').trim());
  return url.toString();
}

export function buildWhatsAppUrl(phoneDigits, messageText) {
  const cleanPhone = String(phoneDigits || '').replace(/[^0-9]/g, '');
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
}
