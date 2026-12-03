-- Cake Shop Dessert Cafe — الموارد البشرية: الحضور والانصراف والرواتب (HR & Attendance & Payroll) — آمن للتكرار
-- بيتطبق على cakeshop + cs_template + كل خزن المحلات المشتركة (t_*) زي ما platform.sql بيقول.
-- الموظفين هما نفس حسابات الموظفين الحالية (mc_adminusers.user_id)، مفيش أي حسابات جديدة أو مكررة.
-- مفيش أي بيانات قديمة بتتمسح أو بتتغير هنا.
--
--   mc_hr_config       إعدادات الحضور وقواعد الخصومات والإضافي (صف واحد، data jsonb). الشرح في server/hr.js (DEFAULT_CONFIG).
--   mc_hr_shifts       الورديات: بداية ونهاية الدوام، أيام العمل، الراحة.
--   mc_hr_profiles     بيانات الموظف في الـ HR: مفعّل ولا لأ، ورديته أو جدوله الخاص، نظام الأجر (شهري/بالساعة) وقيمته.
--   mc_hr_attendance   الحضور والانصراف. الوقت بييجي من السيرفر بس (now())، والتريجر بيمنع أي وقت تاني أو تعديل/حذف
--                      إلا من التعديل الإداري (cs.hr_admin) اللي بيتسجل في سجل العمليات.
--   mc_hr_holidays     العطلات الرسمية للمحل كله.
--   mc_hr_leaves       إجازات الموظفين (سنوية/مرضية/رسمية/بدون أجر/أخرى) مدفوعة أو غير مدفوعة.
--   mc_hr_advances     السلف: المبلغ والقسط الشهري وأول شهر يتخصم فيه.
--   mc_hr_adjustments  إضافات (مكافآت) وخصومات يدوية بالسبب والتاريخ. after_close = تعديل إداري بعد اعتماد الشهر.
--   mc_hr_runs         إغلاق رواتب الشهر (approved) أو إعادة فتحه (reopened) بالسبب.
--   mc_hr_payslips     كشف راتب كل موظف متثبت وقت الاعتماد (data فيها كل السطور). التريجر بيمنع تعديله إلا بتعديل إداري موثق.
--   mc_hr_payouts      الصرف الفعلي للرواتب (المدفوع والمتبقي).
do $mig$
declare s text;
begin
  for s in select 'cakeshop' union select 'cs_template' union select schema_name from csplatform.tenants loop
    if not exists (select 1 from information_schema.schemata where schema_name = s) then continue; end if;

    execute format($q$create table if not exists %1$I.mc_hr_config (
      id int primary key default 1 check (id = 1),
      data jsonb not null default '{}',
      updated_at timestamptz not null default now(),
      updated_by text not null default ''
    )$q$, s);
    execute format($q$insert into %1$I.mc_hr_config (id) values (1) on conflict (id) do nothing$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_shifts (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
      end_time text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
      days jsonb not null default '[0,1,2,3,4,6]',
      break_minutes int not null default 0 check (break_minutes between 0 and 600),
      active boolean not null default true,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      updated_by text not null default ''
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_profiles (
      user_id text primary key,
      enabled boolean not null default true,
      shift_id uuid,
      custom_schedule jsonb,
      pay_type text not null default 'monthly' check (pay_type in ('monthly', 'hourly')),
      monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
      hourly_rate numeric(12,2) not null default 0 check (hourly_rate >= 0),
      overtime_enabled boolean not null default true,
      hire_date date,
      annual_leave_days int not null default 21 check (annual_leave_days between 0 and 365),
      notes text not null default '',
      updated_at timestamptz not null default now(),
      updated_by text not null default ''
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_attendance (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      work_date date not null,
      check_in timestamptz not null,
      check_out timestamptz,
      missing_out boolean not null default false,
      source text not null default 'self' check (source in ('self', 'admin')),
      in_ip text not null default '',
      out_ip text not null default '',
      in_agent text not null default '',
      note text not null default '',
      created_at timestamptz not null default now(),
      edited_by text not null default '',
      edited_at timestamptz,
      edit_reason text not null default '',
      check (check_out is null or check_out > check_in)
    )$q$, s);
    execute format($q$create index if not exists mc_hr_attendance_user_idx on %1$I.mc_hr_attendance (user_id, work_date)$q$, s);
    execute format($q$create index if not exists mc_hr_attendance_date_idx on %1$I.mc_hr_attendance (work_date)$q$, s);
    -- تسجيل حضور مفتوح واحد بس لكل موظف (يمنع الضغط مرتين أو طلبين في نفس اللحظة)
    execute format($q$create unique index if not exists mc_hr_attendance_open_uq on %1$I.mc_hr_attendance (user_id) where check_out is null and not missing_out$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_holidays (
      day date primary key,
      name text not null default '',
      paid boolean not null default true,
      created_by text not null default '',
      created_at timestamptz not null default now()
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_leaves (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      kind text not null check (kind in ('annual', 'sick', 'official', 'unpaid', 'other')),
      paid boolean not null default true,
      date_from date not null,
      date_to date not null,
      note text not null default '',
      created_by text not null default '',
      created_at timestamptz not null default now(),
      check (date_to >= date_from)
    )$q$, s);
    execute format($q$create index if not exists mc_hr_leaves_user_idx on %1$I.mc_hr_leaves (user_id, date_from)$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_advances (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      amount numeric(12,2) not null check (amount > 0),
      installment numeric(12,2) not null check (installment > 0),
      start_month text not null check (start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      given_on date not null,
      note text not null default '',
      cancelled boolean not null default false,
      created_by text not null default '',
      created_at timestamptz not null default now()
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_adjustments (
      id uuid primary key default gen_random_uuid(),
      user_id text not null,
      month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      kind text not null check (kind in ('bonus', 'deduction')),
      amount numeric(12,2) not null check (amount > 0),
      reason text not null,
      day date not null,
      after_close boolean not null default false,
      created_by text not null default '',
      created_at timestamptz not null default now()
    )$q$, s);
    execute format($q$create index if not exists mc_hr_adjustments_idx on %1$I.mc_hr_adjustments (month, user_id)$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_runs (
      month text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      status text not null check (status in ('approved', 'reopened')),
      totals jsonb not null default '{}',
      approved_by text not null default '',
      approved_at timestamptz,
      reopened_by text not null default '',
      reopened_at timestamptz,
      reopen_reason text not null default ''
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_payslips (
      month text not null,
      user_id text not null,
      data jsonb not null,
      gross numeric(12,2) not null default 0,
      deductions numeric(12,2) not null default 0,
      advances numeric(12,2) not null default 0,
      net numeric(12,2) not null default 0,
      created_at timestamptz not null default now(),
      amended_at timestamptz,
      primary key (month, user_id)
    )$q$, s);

    execute format($q$create table if not exists %1$I.mc_hr_payouts (
      id uuid primary key default gen_random_uuid(),
      month text not null,
      user_id text not null,
      amount numeric(12,2) not null check (amount > 0),
      paid_on date not null,
      method text not null default 'cash',
      note text not null default '',
      created_by text not null default '',
      created_at timestamptz not null default now()
    )$q$, s);
    execute format($q$create index if not exists mc_hr_payouts_idx on %1$I.mc_hr_payouts (month, user_id)$q$, s);

    -- ---------- منع التلاعب من قاعدة البيانات نفسها ----------
    -- الشهر المعتمد مقفول: محدش يقدر يضيف/يعدّل/يمسح حضور أو إجازة أو إضافة/خصم فيه إلا بإعادة فتح موثقة (cs.hr_override)
    execute format($q$create or replace function %1$I.mc_hr_month_closed(d date) returns boolean language sql stable as
      'select exists (select 1 from %1$I.mc_hr_runs where month = to_char($1, ''YYYY-MM'') and status = ''approved'')'$q$, s);

    -- الحضور: الموظف (من غير cs.hr_admin) يقدر بس يسجل حضور بوقت السيرفر الحالي، ويقفل حضوره المفتوح بوقت السيرفر الحالي.
    -- أي وقت تاني أو تعديل أو حذف = مرفوض. التعديل الإداري لازم cs.hr_admin = 1 (السيرفر بيسجله في سجل العمليات).
    execute format($q$create or replace function %1$I.mc_hr_attendance_guard() returns trigger language plpgsql as $f$
    declare adm boolean := coalesce(current_setting('cs.hr_admin', true), '') = '1';
            ovr boolean := coalesce(current_setting('cs.hr_override', true), '') = '1';
            flip boolean := false;
    begin
      -- قفل تسجيل مفتوح قديم كـ «نسيان انصراف» (من غير أي تغيير تاني) مسموح حتى في شهر معتمد،
      -- لأنه أصلاً اتحسب نسيان انصراف في الكشف، ومن غيره الموظف ميقدرش يسجل حضور تاني.
      if tg_op = 'UPDATE' then
        flip := old.check_out is null and new.check_out is null and not old.missing_out and new.missing_out
          and (new.user_id, new.work_date, new.check_in, new.source, new.in_ip, new.in_agent, new.note, new.edited_by, new.edit_reason)
          is not distinct from (old.user_id, old.work_date, old.check_in, old.source, old.in_ip, old.in_agent, old.note, old.edited_by, old.edit_reason);
      end if;
      if flip then return new; end if;
      if not ovr then
        if tg_op in ('UPDATE', 'DELETE') and %1$I.mc_hr_month_closed(old.work_date) then raise exception 'HR_MONTH_CLOSED'; end if;
        if tg_op in ('INSERT', 'UPDATE') and %1$I.mc_hr_month_closed(new.work_date) then raise exception 'HR_MONTH_CLOSED'; end if;
      end if;
      if adm then return case when tg_op = 'DELETE' then old else new end; end if;
      if tg_op = 'INSERT' then
        if new.source <> 'self' or new.check_out is not null or new.missing_out
           or abs(extract(epoch from (new.check_in - now()))) > 120 then raise exception 'HR_TAMPER'; end if;
        return new;
      end if;
      if tg_op = 'DELETE' then raise exception 'HR_TAMPER'; end if;
      if (new.user_id, new.work_date, new.check_in, new.source, new.in_ip, new.in_agent, new.note, new.edited_by, new.edit_reason)
         is distinct from (old.user_id, old.work_date, old.check_in, old.source, old.in_ip, old.in_agent, old.note, old.edited_by, old.edit_reason) then raise exception 'HR_TAMPER'; end if;
      -- انصراف: مرة واحدة، بوقت السيرفر
      if old.check_out is null and new.check_out is not null and not old.missing_out and not new.missing_out
         and abs(extract(epoch from (new.check_out - now()))) <= 120 then return new; end if;
      raise exception 'HR_TAMPER';
    end $f$$q$, s);
    execute format($q$drop trigger if exists mc_hr_attendance_guard on %1$I.mc_hr_attendance$q$, s);
    execute format($q$create trigger mc_hr_attendance_guard before insert or update or delete on %1$I.mc_hr_attendance for each row execute function %1$I.mc_hr_attendance_guard()$q$, s);

    -- الإجازات والإضافات/الخصومات: شهر معتمد = مقفول (التعديل الإداري بعد الاعتماد بيتسجل after_close)
    execute format($q$create or replace function %1$I.mc_hr_lock_guard() returns trigger language plpgsql as $f$
    declare ovr boolean := coalesce(current_setting('cs.hr_override', true), '') = '1'; r record;
    begin
      if ovr then return case when tg_op = 'DELETE' then old else new end; end if;
      if tg_table_name = 'mc_hr_leaves' then
        if tg_op in ('UPDATE', 'DELETE') and exists (select 1 from %1$I.mc_hr_runs where status = 'approved' and month between to_char(old.date_from, 'YYYY-MM') and to_char(old.date_to, 'YYYY-MM')) then raise exception 'HR_MONTH_CLOSED'; end if;
        if tg_op in ('INSERT', 'UPDATE') and exists (select 1 from %1$I.mc_hr_runs where status = 'approved' and month between to_char(new.date_from, 'YYYY-MM') and to_char(new.date_to, 'YYYY-MM')) then raise exception 'HR_MONTH_CLOSED'; end if;
      elsif tg_table_name = 'mc_hr_holidays' then
        if tg_op in ('UPDATE', 'DELETE') and %1$I.mc_hr_month_closed(old.day) then raise exception 'HR_MONTH_CLOSED'; end if;
        if tg_op in ('INSERT', 'UPDATE') and %1$I.mc_hr_month_closed(new.day) then raise exception 'HR_MONTH_CLOSED'; end if;
      else
        if tg_op in ('UPDATE', 'DELETE') and exists (select 1 from %1$I.mc_hr_runs where status = 'approved' and month = old.month) then raise exception 'HR_MONTH_CLOSED'; end if;
        if tg_op in ('INSERT', 'UPDATE') and exists (select 1 from %1$I.mc_hr_runs where status = 'approved' and month = new.month) then raise exception 'HR_MONTH_CLOSED'; end if;
      end if;
      return case when tg_op = 'DELETE' then old else new end;
    end $f$$q$, s);
    execute format($q$drop trigger if exists mc_hr_leaves_lock on %1$I.mc_hr_leaves$q$, s);
    execute format($q$create trigger mc_hr_leaves_lock before insert or update or delete on %1$I.mc_hr_leaves for each row execute function %1$I.mc_hr_lock_guard()$q$, s);
    execute format($q$drop trigger if exists mc_hr_holidays_lock on %1$I.mc_hr_holidays$q$, s);
    execute format($q$create trigger mc_hr_holidays_lock before insert or update or delete on %1$I.mc_hr_holidays for each row execute function %1$I.mc_hr_lock_guard()$q$, s);
    execute format($q$drop trigger if exists mc_hr_adjustments_lock on %1$I.mc_hr_adjustments$q$, s);
    execute format($q$create trigger mc_hr_adjustments_lock before insert or update or delete on %1$I.mc_hr_adjustments for each row execute function %1$I.mc_hr_lock_guard()$q$, s);

    -- كشف الراتب المعتمد ثابت: أي تعديل أو حذف لازم cs.hr_override (تعديل إداري من صاحب المحل بس، وبيتسجل)
    execute format($q$create or replace function %1$I.mc_hr_payslip_guard() returns trigger language plpgsql as $f$
    begin
      if coalesce(current_setting('cs.hr_override', true), '') <> '1' then raise exception 'HR_PAYSLIP_LOCKED'; end if;
      return case when tg_op = 'DELETE' then old else new end;
    end $f$$q$, s);
    execute format($q$drop trigger if exists mc_hr_payslip_guard on %1$I.mc_hr_payslips$q$, s);
    execute format($q$create trigger mc_hr_payslip_guard before update or delete on %1$I.mc_hr_payslips for each row execute function %1$I.mc_hr_payslip_guard()$q$, s);

    -- القفل الكامل أمام المتصفح: كل حاجة بتعدي من السيرفر (Edge Function) بس
    execute format($q$alter table %1$I.mc_hr_config enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_shifts enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_profiles enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_attendance enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_holidays enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_leaves enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_advances enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_adjustments enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_runs enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_payslips enable row level security$q$, s);
    execute format($q$alter table %1$I.mc_hr_payouts enable row level security$q$, s);
    execute format($q$revoke all on %1$I.mc_hr_config, %1$I.mc_hr_shifts, %1$I.mc_hr_profiles, %1$I.mc_hr_attendance, %1$I.mc_hr_holidays, %1$I.mc_hr_leaves,
      %1$I.mc_hr_advances, %1$I.mc_hr_adjustments, %1$I.mc_hr_runs, %1$I.mc_hr_payslips, %1$I.mc_hr_payouts from anon, authenticated$q$, s);
    execute format($q$revoke all on function %1$I.mc_hr_month_closed(date), %1$I.mc_hr_attendance_guard(), %1$I.mc_hr_lock_guard(), %1$I.mc_hr_payslip_guard() from public, anon, authenticated$q$, s);
  end loop;
end $mig$;
