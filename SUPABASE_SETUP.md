# AvtoPasport — Bulud (Supabase) və Server AI Quraşdırma Bələdçisi

Bu bələdçi ilə tətbiqi `localStorage`-dan **Supabase** bulud bazasına, **Google/Email girişinə**, real işləyən **İctimai QR Pasporta (`passport.html`)** və **Server tərəfli AI Skanerə** qoşa bilərsiniz.

## 1. Supabase Layihəsi Yaradın
1. [supabase.com](https://supabase.com) saytında pulsuz hesab açın və **New Project** yaradın.
2. **SQL Editor** bölməsinə daxil olun, `supabase/schema.sql` faylının bütün məzmununu yapışdırıb **Run** basın.
   - Bu əməliyyat `vehicles`, `service_records`, `reminders`, `user_profiles` cədvəllərini, `receipts` Storage bucket-ini, RLS təhlükəsizlik qaydalarını və `get_public_passport` ictimai funksiyasını yaradacaq.

## 2. Giriş (Auth) Ayarları
1. **Authentication > Providers > Google** bölməsində Google OAuth-u aktivləşdirin (Android və veb giriş üçün pulsuzdur).
2. **Authentication > URL Configuration** bölməsində **Redirect URLs** siyahısına saytınızın ünvanını əlavə edin (məs: `http://localhost:8765/`, `https://avtopasport.az/`).

## 3. Açarları `src/js/config.js` Faylına Yazın
Supabase **Project Settings > API** bölməsindən **Project URL** və **anon public key** dəyərlərini götürüb `src/js/config.js` faylına əlavə edin:

```js
export const APP_CONFIG = {
  SUPABASE_URL: 'https://SIZIN-LAYIHE.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...',
  PUBLIC_PASSPORT_BASE_URL: '', // Boş qalsa cari domen/passport.html istifadə olunur
};
```

> `SUPABASE_URL` və `SUPABASE_ANON_KEY` boş olduqda tətbiq avtomatik **Lokal (Offline) rejimdə** işləməyə davam edir.

## 4. AI Skaner Edge Function-ı Serverə Yerləşdirin
İstifadəçidən Gemini API açarı istəməmək üçün:

```bash
npm i -g supabase
supabase login
supabase link --project-ref SIZIN_PROJECT_REF
supabase secrets set GEMINI_API_KEY=AIzaSy_SIZIN_ACARINIZ
supabase functions deploy ai-scan
```

Bundan sonra giriş etmiş istifadəçilər `Pasport` bölməsində açar yazmadan birbaşa **AI Qəbz Skan** funksiyasından istifadə edə biləcəklər (pulsuz planda ayda 5 skan limiti ilə).
