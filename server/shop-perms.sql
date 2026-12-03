-- Cake Shop Dessert Cafe — نظام صلاحيات الموظفين المتقدم (Advanced Staff Permissions) — آمن للتكرار
-- بيتطبق على cakeshop + cs_template + كل خزن المحلات المشتركة (t_*) زي ما platform.sql بيقول.
--
--   mc_staff_perms       صلاحيات كل موظف بالتفصيل (مفاتيح زي products.view / orders.status ...). شوف server/perms.js.
--                        صاحب المحل (role = owner) ملوش صف هنا: معاه كل الصلاحيات دايماً.
--                        الموظفين الحاليين: أول ما يدخلوا أو يتفتح لهم شاشة الصلاحيات بيتسجل لهم صف
--                        محسوب من صلاحياتهم القديمة بالظبط (legacyToFine)، فمحدش صلاحياته بتتغير لوحدها.
--   mc_perm_templates    قوالب الصلاحيات اللي صاحب المحل بيعملها (القوالب الجاهزة متعرّفة في الكود).
--   mc_shop_products.cost_price   سعر التكلفة (اختياري) لتقرير الأرباح والتكاليف. بيظهر بس لصلاحية reports.profit.
-- مفيش أي بيانات قديمة بتتمسح أو بتتغير هنا.
do $mig$
declare s text;
begin
  for s in select 'cakeshop' union select 'cs_template' union select schema_name from csplatform.tenants loop
    if not exists (select 1 from information_schema.schemata where schema_name = s) then continue; end if;
    execute format($q$create table if not exists %1$I.mc_staff_perms (
      user_id text primary key,
      perms text[] not null default '{}',
      updated_at timestamptz not null default now(),
      updated_by text not null default ''
    )$q$, s);
    execute format($q$create table if not exists %1$I.mc_perm_templates (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      perms text[] not null default '{}',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      updated_by text not null default ''
    )$q$, s);
    execute format($q$create unique index if not exists mc_perm_templates_name_uq on %1$I.mc_perm_templates (lower(name))$q$, s);
    execute format($q$alter table %1$I.mc_shop_products add column if not exists cost_price numeric(12,2)$q$, s);
    execute format($q$alter table %1$I.mc_staff_perms enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_perm_templates enable row level security$q$, s);
    execute format($q$revoke all on %1$I.mc_staff_perms from anon, authenticated$q$, s);
    execute format($q$revoke all on %1$I.mc_perm_templates from anon, authenticated$q$, s);
  end loop;
end
$mig$;
