-- ============================================================
-- AvtoPasport — Supabase PostgreSQL Sxemi, RLS və İctimai QR RPC
-- Supabase Dashboard > SQL Editor bölməsində icra edin.
-- ============================================================

-- 1. UUID köməkçisi
create extension if not exists "pgcrypto";

-- 2. İstifadəçi profili, abunəlik planı və AI skan limiti
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  usage_mode text not null default 'personal' check (usage_mode in ('personal', 'business')),
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  plan_expires_at timestamptz,
  is_admin boolean not null default false,
  ai_scans_month integer not null default 0,
  ai_scans_period text not null default to_char(now(), 'YYYY-MM'),
  created_at timestamptz not null default now()
);

alter table public.user_profiles
  add column if not exists usage_mode text not null default 'personal';

-- 3. Avtomobillər
create table if not exists public.vehicles (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  brand text not null,
  model text not null,
  year integer not null,
  plate_number text not null,
  vin text not null default '',
  engine text not null default '',
  fuel_type text not null default 'Benzin',
  current_km integer not null default 0 check (current_km >= 0),
  avg_daily_km integer not null default 40 check (avg_daily_km between 1 and 1000),
  last_km_update date not null default current_date,
  passport_slug text not null unique,
  driver_name text not null default '',
  driver_phone text not null default '',
  daily_plan_azn numeric(8, 2) not null default 0,
  oil_spec text not null default '',
  tire_size text not null default '',
  battery_spec text not null default '',
  documents jsonb not null default '[]'::jsonb,
  plan_payments jsonb not null default '[]'::jsonb,
  hide_costs_public boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_vehicles_user on public.vehicles(user_id);
create index if not exists idx_vehicles_slug on public.vehicles(passport_slug);

-- 4. Servis və xərc qeydləri
create table if not exists public.service_records (
  id text primary key,
  vehicle_id text not null references public.vehicles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('oil', 'brakes', 'repair', 'fuel', 'document')),
  title text not null,
  notes text not null default '',
  km_at_service integer not null default 0 check (km_at_service >= 0),
  cost_azn numeric(10, 2) not null default 0 check (cost_azn >= 0),
  fuel_liters numeric(8, 2) not null default 0 check (fuel_liters >= 0),
  service_date date not null default current_date,
  receipt_image_url text,
  verified_service_name text,
  is_service_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_records_vehicle_date on public.service_records(vehicle_id, service_date desc);

-- 5. Xatırlatmalar
create table if not exists public.reminders (
  id text primary key,
  vehicle_id text not null references public.vehicles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('oil', 'pads', 'insurance', 'inspection', 'poa', 'custom')),
  title text not null,
  target_km integer,
  interval_km integer,
  target_date date,
  interval_days integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_reminders_vehicle on public.reminders(vehicle_id);

-- ============================================================
-- ROW LEVEL SECURITY (Yalnız öz məlumatlarına çıxış)
-- ============================================================
alter table public.user_profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.service_records enable row level security;
alter table public.reminders enable row level security;

-- İstifadəçi yalnız öz profilini oxuya bilər (plan/admin sahələrini özü dəyişə bilməz)
drop policy if exists "user_profiles_own" on public.user_profiles;
drop policy if exists "user_profiles_select_own" on public.user_profiles;
create policy "user_profiles_select_own" on public.user_profiles
  for select using (auth.uid() = id);

drop policy if exists "vehicles_own" on public.vehicles;
create policy "vehicles_own" on public.vehicles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "records_own" on public.service_records;
create policy "records_own" on public.service_records
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "reminders_own" on public.reminders;
create policy "reminders_own" on public.reminders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Yeni qeydiyyatda profil sətiri avtomatik yaransın
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.user_profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = coalesce(excluded.email, public.user_profiles.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- STORAGE BUCKET (Qəbz şəkilləri üçün)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "receipts_select_own" on storage.objects;
create policy "receipts_select_own" on storage.objects
  for select using (
    bucket_id = 'receipts'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "receipts_insert_own" on storage.objects;
create policy "receipts_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'receipts'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "receipts_delete_own" on storage.objects;
create policy "receipts_delete_own" on storage.objects
  for delete using (
    bucket_id = 'receipts'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================
-- İCTİMAİ QR PASPORT RPC (Turbo.az alıcıları üçün təhlükəsiz baxış)
-- Şəxsi məlumatlar (user_id, email) gizli saxlanır.
-- ============================================================
create or replace function public.get_public_passport(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_car public.vehicles%rowtype;
  v_records jsonb;
  v_masked_vin text;
  v_days_since integer;
  v_estimated_km integer;
begin
  select * into v_car
  from public.vehicles
  where lower(passport_slug) = lower(trim(p_slug))
  limit 1;

  if not found then
    return null;
  end if;

  v_days_since := greatest(0, current_date - v_car.last_km_update);
  v_estimated_km := v_car.current_km + (v_days_since * v_car.avg_daily_km);

  if length(v_car.vin) >= 10 then
    v_masked_vin := left(v_car.vin, 6) || '*******' || right(v_car.vin, 4);
  else
    v_masked_vin := v_car.vin;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'category', r.category,
      'title', r.title,
      'notes', r.notes,
      'kmAtService', r.km_at_service,
      'costAzn', case when v_car.hide_costs_public then null else r.cost_azn end,
      'fuelLiters', r.fuel_liters,
      'serviceDate', r.service_date,
      'verifiedServiceName', r.verified_service_name,
      'isServiceVerified', r.is_service_verified,
      'hasReceipt', (r.receipt_image_url is not null)
    )
    order by r.service_date desc, r.km_at_service desc
  ), '[]'::jsonb)
  into v_records
  from public.service_records r
  where r.vehicle_id = v_car.id
    and r.category <> 'fuel';

  return jsonb_build_object(
    'vehicle', jsonb_build_object(
      'brand', v_car.brand,
      'model', v_car.model,
      'year', v_car.year,
      'plateNumber', v_car.plate_number,
      'vin', v_masked_vin,
      'engine', v_car.engine,
      'fuelType', v_car.fuel_type,
      'currentKm', v_car.current_km,
      'estimatedKm', v_estimated_km,
      'avgDailyKm', v_car.avg_daily_km,
      'lastKmUpdate', v_car.last_km_update,
      'passportSlug', v_car.passport_slug
    ),
    'records', v_records
  );
end;
$$;

grant execute on function public.get_public_passport(text) to anon, authenticated;

-- ============================================================
-- PARTNYOR SERVİSLƏR VƏ YAŞIL TƏSDİQ KODU
-- ============================================================
create table if not exists public.partner_services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  verification_code text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.partner_services enable row level security;

create or replace function public.verify_service_record_with_code(p_record_id text, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service_name text;
begin
  if auth.uid() is null then
    raise exception 'Daxil olmaq tələb olunur.';
  end if;

  select name into v_service_name
  from public.partner_services
  where is_active = true
    and upper(trim(verification_code)) = upper(trim(p_code))
  limit 1;

  if v_service_name is null then
    raise exception 'Partnyor servis kodu yanlışdır və ya aktiv deyil.';
  end if;

  update public.service_records
  set verified_service_name = v_service_name,
      is_service_verified = true
  where id = p_record_id
    and user_id = auth.uid();

  if not found then
    raise exception 'Servis qeydi tapılmadı.';
  end if;

  return v_service_name;
end;
$$;

grant execute on function public.verify_service_record_with_code(text, text) to authenticated;

-- ============================================================
-- ABUNƏLİK, LİSENZİYA KODLARI VƏ ADMİN PANELİ RPC-LƏRİ
-- Özünüzü admin etmək üçün SQL Editor-da icra edin:
-- update public.user_profiles set is_admin = true where email = 'sizin@gmail.com';
-- ============================================================
create table if not exists public.license_codes (
  code text primary key,
  plan text not null check (plan in ('pro', 'business')),
  duration_days integer not null default 30 check (duration_days > 0),
  note text not null default '',
  used_by uuid references auth.users(id),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.license_codes enable row level security;

create or replace function public.redeem_license_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lic public.license_codes%rowtype;
  v_expires timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Kod aktivləşdirmək üçün əvvəlcə hesaba daxil olun.';
  end if;

  select * into v_lic
  from public.license_codes
  where upper(trim(code)) = upper(trim(p_code))
  for update;

  if not found then
    raise exception 'Aktivasiya kodu tapılmadı.';
  end if;

  if v_lic.used_by is not null then
    raise exception 'Bu kod artıq istifadə olunub.';
  end if;

  v_expires := now() + make_interval(days => v_lic.duration_days);

  update public.license_codes
  set used_by = auth.uid(), used_at = now()
  where code = v_lic.code;

  insert into public.user_profiles (id, plan, plan_expires_at)
  values (auth.uid(), v_lic.plan, v_expires)
  on conflict (id) do update
  set plan = v_lic.plan,
      plan_expires_at = v_expires;

  return jsonb_build_object('plan', v_lic.plan, 'planExpiresAt', v_expires);
end;
$$;

grant execute on function public.redeem_license_code(text) to authenticated;

create or replace function public.increment_ai_scan_count()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period text := to_char(now(), 'YYYY-MM');
  v_next integer;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  insert into public.user_profiles (id, ai_scans_month, ai_scans_period)
  values (auth.uid(), 1, v_period)
  on conflict (id) do update
  set ai_scans_month = case
        when public.user_profiles.ai_scans_period = v_period then public.user_profiles.ai_scans_month + 1
        else 1
      end,
      ai_scans_period = v_period
  returning ai_scans_month into v_next;

  return v_next;
end;
$$;

grant execute on function public.increment_ai_scan_count() to authenticated;

create or replace function public.admin_set_user_plan(p_email text, p_plan text, p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean;
  v_target_id uuid;
  v_expires timestamptz;
begin
  select is_admin into v_is_admin from public.user_profiles where id = auth.uid();
  if coalesce(v_is_admin, false) = false then
    raise exception 'Yalnız Admin icazəlidir.';
  end if;

  if p_plan not in ('free', 'pro', 'business') then
    raise exception 'Yanlış plan adı.';
  end if;

  select id into v_target_id
  from public.user_profiles
  where lower(trim(email)) = lower(trim(p_email))
  limit 1;

  if v_target_id is null then
    raise exception 'Bu e-poçtla istifadəçi tapılmadı (əvvəlcə tətbiqə daxil olmalıdır).';
  end if;

  v_expires := case when p_plan = 'free' then null else now() + make_interval(days => greatest(1, p_days)) end;

  update public.user_profiles
  set plan = p_plan,
      plan_expires_at = v_expires
  where id = v_target_id;

  return jsonb_build_object('email', lower(trim(p_email)), 'plan', p_plan, 'planExpiresAt', v_expires);
end;
$$;

create or replace function public.admin_create_license_code(p_plan text, p_days integer default 30, p_note text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean;
  v_code text;
begin
  select is_admin into v_is_admin from public.user_profiles where id = auth.uid();
  if coalesce(v_is_admin, false) = false then
    raise exception 'Yalnız Admin icazəlidir.';
  end if;

  if p_plan not in ('pro', 'business') then
    raise exception 'Plan pro və ya business olmalıdır.';
  end if;

  v_code := case when p_plan = 'business' then 'PARK-' else 'PRO-' end
            || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.license_codes (code, plan, duration_days, note)
  values (v_code, p_plan, greatest(1, p_days), coalesce(p_note, ''));

  return v_code;
end;
$$;

create or replace function public.set_user_usage_mode(p_mode text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text := case when p_mode = 'business' then 'business' else 'personal' end;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  insert into public.user_profiles (id, usage_mode)
  values (auth.uid(), v_mode)
  on conflict (id) do update
  set usage_mode = v_mode;

  return v_mode;
end;
$$;

grant execute on function public.set_user_usage_mode(text) to authenticated;

create or replace function public.admin_list_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean;
  v_users jsonb;
  v_codes jsonb;
begin
  select is_admin into v_is_admin from public.user_profiles where id = auth.uid();
  if coalesce(v_is_admin, false) = false then
    raise exception 'Yalnız Admin icazəlidir.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'email', u.email,
    'usageMode', u.usage_mode,
    'vehicleCount', (select count(*)::integer from public.vehicles v where v.user_id = u.id),
    'plan', u.plan,
    'planExpiresAt', u.plan_expires_at,
    'aiScansMonth', u.ai_scans_month,
    'createdAt', u.created_at
  ) order by u.created_at desc), '[]'::jsonb)
  into v_users
  from public.user_profiles u
  limit 200;

  select coalesce(jsonb_agg(jsonb_build_object(
    'code', c.code,
    'plan', c.plan,
    'durationDays', c.duration_days,
    'note', c.note,
    'usedAt', c.used_at,
    'createdAt', c.created_at
  ) order by c.created_at desc), '[]'::jsonb)
  into v_codes
  from public.license_codes c
  limit 50;

  return jsonb_build_object('users', v_users, 'codes', v_codes);
end;
$$;

grant execute on function public.admin_set_user_plan(text, text, integer) to authenticated;
grant execute on function public.admin_create_license_code(text, integer, text) to authenticated;
grant execute on function public.admin_list_overview() to authenticated;


