-- Cake Shop Dessert Cafe — المرتجعات وخصم النقاط (Returns & Points Adjustment) — آمن للتكرار
-- بيتطبق على cakeshop + cs_template + كل خزن المحلات المشتركة (t_*) زي ما platform.sql بيقول.
--
--   mc_shop_returns            كل مرتجع مربوط بالفاتورة الأصلية (txn_id + invoice_no). الحالة: draft → confirmed أو cancelled.
--                              الخصم من النقاط بيحصل بس عند الاعتماد (confirmed)، والمسودة مبتخصمش حاجة.
--   mc_shop_settings.return_points_mode   لو العميل صرف نقاط الفاتورة قبل ما يرجعها:
--                              negative = الرصيد يبقى بالسالب ويتسدد من نقاط مشترياته الجاية (الافتراضي)
--                              cap      = يتخصم المتاح في رصيده بس والباقي يتلغى
--                              block    = المرتجع ميتعتمدش لحد ما رصيده يكفي
--   mc_pointsledger            كل خصم بيتسجل كحركة نوع RETURN (ref_type = 'return', ref_id = <رقم المرتجع>:<السطر>).
--                              فهرس فريد على ref_id بيمنع خصم نفس السطر من نفس المرتجع مرتين. مفيش أي حركة قديمة بتتمسح.
do $mig$
declare s text;
begin
  for s in select 'cakeshop' union select 'cs_template' union select schema_name from csplatform.tenants loop
    if not exists (select 1 from information_schema.schemata where schema_name = s) then continue; end if;
    execute format($q$alter table %1$I.mc_shop_settings add column if not exists return_points_mode text not null default 'negative'$q$, s);
    execute format($q$alter table %1$I.mc_shop_settings drop constraint if exists mc_shop_settings_return_mode_check$q$, s);
    execute format($q$alter table %1$I.mc_shop_settings add constraint mc_shop_settings_return_mode_check check (return_points_mode in ('negative', 'cap', 'block'))$q$, s);
    execute format($q$create sequence if not exists %1$I.mc_shop_return_no start 1001$q$, s);
    execute format($q$create table if not exists %1$I.mc_shop_returns (
      id uuid primary key default gen_random_uuid(),
      return_no bigint not null unique default nextval(%2$L),
      txn_id text not null,
      invoice_no text not null,
      source text not null check (source in ('cashier', 'online', 'table')),
      customer_id text not null default '',
      customer_name text not null default '',
      member_no text not null default '',
      kind text not null default 'partial' check (kind in ('full', 'partial')),
      status text not null default 'draft' check (status in ('draft', 'confirmed', 'cancelled')),
      items jsonb not null default '[]',
      amount numeric(12,2) not null default 0,
      points_due integer not null default 0,
      points_deducted integer not null default 0,
      points_written_off integer not null default 0,
      points_mode text not null default '',
      balance_after numeric(12,2),
      reason text not null default '',
      created_by text not null default '',
      created_at timestamptz not null default now(),
      confirmed_by text not null default '',
      confirmed_at timestamptz,
      cancelled_by text not null default '',
      cancelled_at timestamptz,
      cancel_reason text not null default ''
    )$q$, s, s || '.mc_shop_return_no');
    execute format($q$create index if not exists mc_shop_returns_txn_idx on %1$I.mc_shop_returns (txn_id, status)$q$, s);
    execute format($q$create index if not exists mc_shop_returns_created_idx on %1$I.mc_shop_returns (created_at desc)$q$, s);
    execute format($q$create unique index if not exists mc_pointsledger_return_uq on %1$I.mc_pointsledger (ref_id) where ref_type = 'return'$q$, s);
    execute format($q$alter table %1$I.mc_shop_returns enable row level security$q$, s);
    execute format($q$revoke all on %1$I.mc_shop_returns from anon, authenticated$q$, s);
    execute format($q$revoke all on sequence %1$I.mc_shop_return_no from anon, authenticated$q$, s);
  end loop;
end $mig$;
