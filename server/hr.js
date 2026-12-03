/**
 * Cake Shop Dessert Cafe — الموارد البشرية: الحضور والانصراف والرواتب (HR & Attendance & Payroll).
 * الجداول: server/shop-hr.sql. الحسابات: server/hr-calc.js.
 *
 * - الموظف هو نفس حساب الموظف الحالي في لوحة التحكم (mc_adminusers.user_id). مفيش أي حسابات جديدة.
 * - تسجيل الحضور والانصراف بوقت السيرفر بس (now() في قاعدة البيانات). الطلب مبيبعتش أي وقت أصلاً،
 *   والتريجر في قاعدة البيانات بيرفض أي وقت مختلف عن ساعة السيرفر أو أي تعديل/حذف من غير التعديل الإداري.
 * - الموظف بيشوف بياناته هو بس (hrMe). أي حاجة تانية محتاجة صلاحيات HR (server/perms.js → مجموعة hr).
 * - أي تعديل إداري بيتسجل في سجل العمليات (mc_activitylogs) بالقيمة قبل وبعد والسبب.
 * - إغلاق الشهر بيثبّت كشف كل موظف (mc_hr_payslips). بعدها أي تعديل = «تعديل إداري موثق» من صاحب المحل بس،
 *   أو «إعادة فتح الشهر» من صاحب المحل بس وبسبب مكتوب.
 * - موظف مش صاحب المحل ميقدرش يعدّل حاجة تخصه هو (حضوره، راتبه، إجازاته، سلفه، صرفه) حتى لو معاه الصلاحية.
 *
 * q(text, params) → rows ؛ كل عملية بتتنفذ جوه transaction واحدة على خزنة المحل (search_path).
 */
import { normalizeConfig, computeMonth, amendPayslip, monthDays, r2, hm, LEAVE_AR, fmtMinutes } from './hr-calc.js';

export const HR_ACTIONS = ['hrMe', 'hrCheckIn', 'hrCheckOut', 'hrBoard', 'hrRecords', 'hrRecordSave', 'hrRecordDelete', 'hrSetup', 'hrConfigSave',
  'hrShiftSave', 'hrShiftDelete', 'hrProfileSave', 'hrLeaves', 'hrLeaveSave', 'hrLeaveDelete', 'hrHolidaySave', 'hrHolidayDelete', 'hrMoney',
  'hrAdvanceSave', 'hrAdvanceCancel', 'hrAdjustSave', 'hrAdjustDelete', 'hrPayroll', 'hrApprove', 'hrPayout', 'hrAmend', 'hrReopen', 'hrReport'];
export const HR_AUDIT = {
  hrRecordSave: 'تعديل إداري لسجل حضور', hrRecordDelete: 'حذف سجل حضور', hrConfigSave: 'تعديل إعدادات الحضور والخصومات',
  hrShiftSave: 'حفظ وردية', hrShiftDelete: 'حذف وردية', hrProfileSave: 'تعديل بيانات موظف (HR)', hrLeaveSave: 'تسجيل إجازة', hrLeaveDelete: 'حذف إجازة',
  hrHolidaySave: 'تسجيل عطلة رسمية', hrHolidayDelete: 'حذف عطلة رسمية', hrAdvanceSave: 'تسجيل سلفة', hrAdvanceCancel: 'إلغاء سلفة',
  hrAdjustSave: 'تسجيل مكافأة/خصم يدوي', hrAdjustDelete: 'حذف مكافأة/خصم يدوي', hrApprove: 'اعتماد وإغلاق رواتب شهر', hrPayout: 'صرف راتب',
  hrAmend: 'تعديل إداري على راتب معتمد', hrReopen: 'إعادة فتح رواتب شهر',
};

const T = (s, n = 300) => String(s === undefined || s === null ? '' : s).trim().slice(0, n);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const LOCAL_RE = /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):[0-5]\d$/;
const KINDS = ['annual', 'sick', 'official', 'unpaid', 'other'];
const money = (v, label) => { const n = r2(v); if (!(n > 0) || n > 1e8) throw new Error('اكتب ' + label + ' صحيح'); return n; };
const ERR_MAP = { HR_TAMPER: 'العملية دي مرفوضة: سجلات الحضور متتعدلش ومتتمسحش غير بتعديل إداري موثق',
  HR_MONTH_CLOSED: 'رواتب الشهر ده معتمدة ومقفولة. أي تغيير لازم يبقى «تعديل إداري» أو «إعادة فتح الشهر» من صاحب المحل',
  HR_PAYSLIP_LOCKED: 'كشف الراتب ده معتمد ومتثبت، ومينفعش يتعدّل غير بتعديل إداري موثق من صاحب المحل' };
export function hrError(e) {
  const m = String((e && e.message) || '');
  for (const k of Object.keys(ERR_MAP)) if (m.indexOf(k) >= 0) return ERR_MAP[k];
  if (/mc_hr_attendance_open_uq/.test(m)) return 'انت مسجّل حضور بالفعل';
  return /[؀-ۿ]/.test(m) ? m : '';
}

/* ---------------- مساعدات قاعدة البيانات ---------------- */
async function loadCfg(q) {
  const r = await q('select data from mc_hr_config where id = 1');
  return normalizeConfig(r.length ? r[0].data : {});
}
async function clock(q, tz) {
  const r = await q(`select to_char(now() at time zone $1, 'YYYY-MM-DD') d, to_char(now() at time zone $1, 'HH24:MI:SS') t,
    (extract(hour from now() at time zone $1) * 60 + extract(minute from now() at time zone $1) + extract(second from now() at time zone $1) / 60)::float8 m,
    to_char(now() at time zone $1, 'YYYY-MM') mo`, [tz]);
  return { today: r[0].d, time: r[0].t, nowMin: Number(r[0].m), month: r[0].mo };
}
const adminOn = (q) => q("select set_config('cs.hr_admin', '1', true)");
const overrideOn = (q) => q("select set_config('cs.hr_override', '1', true)");
async function userRow(q, id) {
  const r = await q('select user_id, username, display_name, role, active from mc_adminusers where user_id = $1', [T(id, 80)]);
  if (!r.length) throw new Error('الموظف غير موجود');
  return r[0];
}
const nameOf = (u) => (u && (u.display_name || u.username)) || '';
function notSelf(st, userId, what) {
  if (!st.owner && userId === st.user_id) throw new Error('مينفعش تعدّل ' + what + ' بتاعتك انت بنفسك. اطلب من صاحب المحل');
}
async function monthClosed(q, month) {
  const r = await q("select status from mc_hr_runs where month = $1", [month]);
  return !!(r.length && r[0].status === 'approved');
}
function monthOf(day) { return String(day).slice(0, 7); }
function checkMonth(m) { const x = T(m, 7); if (!MONTH_RE.test(x)) throw new Error('الشهر غير صحيح'); return x; }
function checkDay(d, label) { const x = T(d, 10); if (!DAY_RE.test(x)) throw new Error('اكتب ' + (label || 'التاريخ') + ' صحيح'); return x; }

const profCols = `p.user_id, p.enabled, p.shift_id::text shift_id, p.custom_schedule, p.pay_type, p.monthly_salary::float8 monthly_salary, p.hourly_rate::float8 hourly_rate,
  p.overtime_enabled, to_char(p.hire_date, 'YYYY-MM-DD') hire_date, p.annual_leave_days, p.notes`;

/**
 * كل بيانات الشهر لموظف أو أكتر، وحساب كل واحد.
 * ids = null → كل الموظفين المفعّلين في الـ HR + أي حد ليه حضور في الشهر.
 */
async function monthData(q, cfg, month, ids, clk) {
  const days = monthDays(month), from = days[0], to = days[days.length - 1];
  let profiles = await q(`select ${profCols}, u.username, u.display_name, u.role, u.active from mc_hr_profiles p join mc_adminusers u on u.user_id = p.user_id
    ${ids ? 'where p.user_id = any($1::text[])' : 'where p.enabled or exists (select 1 from mc_hr_attendance a where a.user_id = p.user_id and a.work_date between $1::date and $2::date)'}
    order by u.display_name, u.username`, ids ? [ids] : [from, to]);
  if (ids && !profiles.length) return [];
  const uids = profiles.map((p) => p.user_id);
  const shifts = {};
  (await q("select id::text id, name, start_time, end_time, days, break_minutes from mc_hr_shifts")).forEach((s) => { shifts[s.id] = s; });
  const holidays = {};
  (await q("select to_char(day, 'YYYY-MM-DD') d, name, paid from mc_hr_holidays where day between $1::date and $2::date", [from, to])).forEach((h) => { holidays[h.d] = { name: h.name, paid: h.paid }; });
  const leaves = await q(`select id::text id, user_id, kind, paid, to_char(date_from, 'YYYY-MM-DD') date_from, to_char(date_to, 'YYYY-MM-DD') date_to, note
    from mc_hr_leaves where user_id = any($1::text[]) and date_from <= $3::date and date_to >= $2::date order by date_from`, [uids, from, to]);
  const att = await q(`select id::text id, user_id, to_char(work_date, 'YYYY-MM-DD') work_date, to_char(check_in at time zone $4, 'YYYY-MM-DD HH24:MI:SS') "in",
    to_char(check_out at time zone $4, 'YYYY-MM-DD HH24:MI:SS') "out", missing_out missing, source, note, edited_by, edit_reason
    from mc_hr_attendance where user_id = any($1::text[]) and work_date between $2::date and $3::date order by check_in`, [uids, from, to, cfg.tz]);
  const adj = await q(`select id::text id, user_id, kind, amount::float8 amount, reason, to_char(day, 'YYYY-MM-DD') as day, after_close, created_by
    from mc_hr_adjustments where user_id = any($1::text[]) and month = $2 order by day, created_at`, [uids, month]);
  const adv = await q(`select a.id::text id, a.user_id, a.amount::float8 amount, a.installment::float8 installment, a.start_month, to_char(a.given_on, 'YYYY-MM-DD') given_on, a.note, a.cancelled,
    coalesce((select sum((x->>'amount')::numeric) from mc_hr_payslips ps join mc_hr_runs r on r.month = ps.month and r.status = 'approved',
      jsonb_array_elements(coalesce(ps.data->'advances', '[]'::jsonb)) x where ps.user_id = a.user_id and ps.month < $2 and x->>'id' = a.id::text), 0)::float8 repaid_before
    from mc_hr_advances a where a.user_id = any($1::text[]) and a.start_month <= $2`, [uids, month]);
  const by = (rows) => { const m = {}; rows.forEach((r) => { (m[r.user_id] = m[r.user_id] || []).push(r); }); return m; };
  const L = by(leaves), A = by(att), J = by(adj), V = by(adv);
  return profiles.map((p) => {
    const shift = shifts[p.shift_id || ''] || shifts[cfg.default_shift_id] || null;
    const res = computeMonth({ cfg, month, today: clk.today, nowMin: clk.nowMin, profile: p, shift, holidays,
      leaves: L[p.user_id] || [], attendance: A[p.user_id] || [], adjustments: J[p.user_id] || [], advances: V[p.user_id] || [] });
    res.user = { user_id: p.user_id, name: nameOf(p), username: p.username, role: p.role, active: p.active, enabled: p.enabled, pay_type: p.pay_type,
      shift: shift ? shift.name : (p.custom_schedule && p.custom_schedule.enabled ? 'جدول خاص' : 'دوام مرن') };
    if (p.custom_schedule && p.custom_schedule.enabled) res.user.shift = 'جدول خاص';
    res.records = A[p.user_id] || []; res.leaves = L[p.user_id] || []; res.adjustments = J[p.user_id] || []; res.advances_list = V[p.user_id] || [];
    return res;
  });
}

async function frozen(q, month, ids) {
  const rows = await q(`select user_id, data, gross::float8 gross, deductions::float8 deductions, advances::float8 advances, net::float8 net, amended_at
    from mc_hr_payslips where month = $1 ${ids ? 'and user_id = any($2::text[])' : ''}`, ids ? [month, ids] : [month]);
  const m = {}; rows.forEach((r) => { m[r.user_id] = typeof r.data === 'string' ? JSON.parse(r.data) : r.data; m[r.user_id].amended_at = r.amended_at; });
  return m;
}
async function paidMap(q, month, ids) {
  const rows = await q(`select user_id, coalesce(sum(amount), 0)::float8 paid from mc_hr_payouts where month = $1 ${ids ? 'and user_id = any($2::text[])' : ''} group by user_id`, ids ? [month, ids] : [month]);
  const m = {}; rows.forEach((r) => { m[r.user_id] = r.paid; }); return m;
}
// بيشيل الفلوس من البيانات لما اللي بيطلب ملوش صلاحية يشوف الرواتب
function stripMoney(x) {
  delete x.payslip; delete x.adjustments; delete x.advances_list;
  return x;
}
function dayLite(d) {
  return { date: d.date, dow: d.dow, kind: d.kind, status: d.status, expected: d.expected, worked: d.worked, late: d.late, early: d.early, overtime: d.overtime,
    absent: d.absent, missing: d.missing, open: d.open, holiday: d.holiday, leave: d.leave, first_in: d.first_in, last_out: d.last_out };
}

/* ---------------- الموظف نفسه ---------------- */
function ipAllowed(cfg, ip) {
  if (!cfg.allowed_ips) return true;
  const list = cfg.allowed_ips.split(/[\s,]+/).filter(Boolean);
  return list.indexOf(String(ip || '')) >= 0;
}
async function openRecord(q, userId) {
  const r = await q(`select id::text id, to_char(work_date, 'YYYY-MM-DD') work_date, extract(epoch from (now() - check_in))::float8 age from mc_hr_attendance
    where user_id = $1 and check_out is null and not missing_out for update`, [userId]);
  return r[0] || null;
}
async function hrMe(q, st, p, cfg, clk) {
  const prof = await q(`select ${profCols} from mc_hr_profiles p where p.user_id = $1`, [st.user_id]);
  const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : clk.month;
  const base = { server: { date: clk.today, time: clk.time, tz: cfg.tz }, name: st.name, month, grace_late: cfg.grace_late, ip_locked: !!cfg.allowed_ips };
  if (!prof.length || !prof[0].enabled) return Object.assign(base, { enrolled: false });
  const open = await q(`select to_char(check_in at time zone $2, 'YYYY-MM-DD HH24:MI:SS') "in", extract(epoch from (now() - check_in))::float8 age
    from mc_hr_attendance where user_id = $1 and check_out is null and not missing_out`, [st.user_id, cfg.tz]);
  const [m] = await monthData(q, cfg, month, [st.user_id], clk);
  const closed = await monthClosed(q, month);
  let payslip = m ? m.payslip : null;
  if (closed) { const f = await frozen(q, month, [st.user_id]); payslip = f[st.user_id] || null; }
  const paid = (await paidMap(q, month, [st.user_id]))[st.user_id] || 0;
  const today = m ? m.days.filter((d) => d.date === clk.today)[0] : null;
  const isOpen = open.length && open[0].age < cfg.stale_hours * 3600;
  return Object.assign(base, {
    enrolled: true, open: isOpen ? { in: open[0].in } : null, today: today ? dayLite(today) : null,
    shift: m ? m.user.shift : '', summary: m ? m.summary : null, days: m ? m.days.filter((d) => d.status !== 'future').map(dayLite) : [],
    records: m ? m.records.map((r) => ({ work_date: r.work_date, in: r.in, out: r.out, missing: r.missing, source: r.source, edited: !!r.edited_by, reason: r.edit_reason })) : [],
    payslip, payslip_final: closed, paid: r2(paid), remaining: payslip ? r2(payslip.net - paid) : 0, pay_type: prof[0].pay_type,
  });
}
async function checkIn(q, st, cfg, meta) {
  const prof = await q('select enabled from mc_hr_profiles where user_id = $1', [st.user_id]);
  if (!prof.length || !prof[0].enabled) throw new Error('حسابك مش مسجل في نظام الحضور. كلّم صاحب المحل');
  if (!ipAllowed(cfg, meta.ip)) throw new Error('تسجيل الحضور مسموح من شبكة المحل بس. اتصل بواي فاي المحل وجرب تاني');
  await q('select pg_advisory_xact_lock(hashtextextended(current_schema() || $1, 0))', [':hr:' + st.user_id]);
  const open = await openRecord(q, st.user_id);
  if (open) {
    const clk = await clock(q, cfg.tz);
    if (open.age > cfg.stale_hours * 3600 || open.work_date < clk.today) {
      // نسي يسجل انصراف المرة اللي فاتت: السيستم بيقفلها «نسيان انصراف» من غير وقت
      await q('update mc_hr_attendance set missing_out = true where id = $1', [open.id]);
    } else throw new Error('انت مسجّل حضور بالفعل. سجّل انصراف الأول');
  }
  const last = await q('select extract(epoch from (now() - max(check_out)))::float8 s from mc_hr_attendance where user_id = $1', [st.user_id]);
  if (last.length && last[0].s !== null && last[0].s < 60) throw new Error('لسه مسجّل انصراف حالاً. استنى دقيقة');
  const r = await q(`insert into mc_hr_attendance (user_id, work_date, check_in, source, in_ip, in_agent)
    values ($1, (now() at time zone $2)::date, now(), 'self', $3, $4) returning to_char(check_in at time zone $2, 'YYYY-MM-DD HH24:MI:SS') "in"`,
    [st.user_id, cfg.tz, T(meta.ip, 60), T(meta.agent, 200)]);
  return { in: r[0].in };
}
async function checkOut(q, st, cfg, meta) {
  if (!ipAllowed(cfg, meta.ip)) throw new Error('تسجيل الانصراف مسموح من شبكة المحل بس. اتصل بواي فاي المحل وجرب تاني');
  await q('select pg_advisory_xact_lock(hashtextextended(current_schema() || $1, 0))', [':hr:' + st.user_id]);
  const open = await openRecord(q, st.user_id);
  if (!open) throw new Error('مفيش تسجيل حضور مفتوح. سجّل حضور الأول');
  if (open.age > cfg.stale_hours * 3600) {
    await q('update mc_hr_attendance set missing_out = true where id = $1', [open.id]);
    return { stale: true, message: 'تسجيل الحضور ده عدّى عليه أكتر من ' + cfg.stale_hours + ' ساعة، فاتسجل «نسيان انصراف». لو فيه غلط كلّم صاحب المحل' };
  }
  if (open.age < 60) throw new Error('لسه مسجّل حضور حالاً. استنى دقيقة');
  const r = await q(`update mc_hr_attendance set check_out = now(), out_ip = $2 where id = $1
    returning to_char(check_in at time zone $3, 'YYYY-MM-DD HH24:MI:SS') "in", to_char(check_out at time zone $3, 'YYYY-MM-DD HH24:MI:SS') "out",
    extract(epoch from (check_out - check_in))::float8 secs`, [open.id, T(meta.ip, 60), cfg.tz]);
  return { in: r[0].in, out: r[0].out, worked: fmtMinutes(r[0].secs / 60) };
}

/* ---------------- الإدارة ---------------- */
async function setup(q, st, cfg, meta) {
  const canPay = st.can('hr.salaries');
  const staff = await q(`select u.user_id, u.username, u.display_name, u.role, u.active, ${profCols.replace(/p\.user_id, /, '')}, (p.user_id is not null) has_profile
    from mc_adminusers u left join mc_hr_profiles p on p.user_id = u.user_id order by u.active desc, u.display_name, u.username`);
  const shifts = await q("select id::text id, name, start_time, end_time, days, break_minutes, active from mc_hr_shifts order by name");
  const holidays = await q("select to_char(day, 'YYYY-MM-DD') as day, name, paid, created_by from mc_hr_holidays where day >= (now() - interval '400 days')::date order by day");
  return {
    config: cfg, shifts, holidays,
    staff: staff.map((u) => { const x = Object.assign({}, u, { name: nameOf(u) }); if (!canPay) { delete x.monthly_salary; delete x.hourly_rate; } return x; }),
    can: { settings: st.can('hr.settings'), salaries: canPay, edit: st.can('hr.attendance_edit'), leaves: st.can('hr.leaves'), advances: st.can('hr.advances'),
      payroll: st.can('hr.payroll'), reports: st.can('hr.reports'), view: st.can('hr.view'), owner: st.owner },
    me: st.user_id, your_ip: String((meta && meta.ip) || '').slice(0, 60),
  };
}
function cleanSchedule(cs) {
  if (!cs || typeof cs !== 'object' || !cs.enabled) return null;
  const days = {};
  for (let i = 0; i < 7; i++) {
    const d = cs.days && cs.days[String(i)];
    if (!d || d.off) { days[i] = { off: true }; continue; }
    if (hm(d.start) === null || hm(d.end) === null || d.start === d.end) throw new Error('اكتب مواعيد صحيحة لكل يوم في الجدول الخاص (أو خليه إجازة)');
    days[i] = { start: d.start, end: d.end, brk: Math.max(0, Math.min(600, Math.round(Number(d.brk) || 0))) };
  }
  return { enabled: true, days };
}

export async function hrAdmin(q, st, action, p, meta) {
  if (!st) throw new Error('سجّل الدخول');
  p = p && typeof p === 'object' ? p : {};
  meta = meta || {};
  const cfg = await loadCfg(q);
  if (action === 'hrCheckIn') return checkIn(q, st, cfg, meta);
  if (action === 'hrCheckOut') return checkOut(q, st, cfg, meta);
  const clk = await clock(q, cfg.tz);
  if (action === 'hrMe') return hrMe(q, st, p, cfg, clk);
  if (action === 'hrSetup') return setup(q, st, cfg, meta);

  // ---------- لوحة الحضور (يومي + شهري) ----------
  if (action === 'hrBoard') {
    const date = p.date && DAY_RE.test(T(p.date, 10)) ? T(p.date, 10) : clk.today;
    const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : monthOf(date);
    const canPay = st.can('hr.salaries') || st.can('hr.payroll');
    const all = await monthData(q, cfg, month, null, clk);
    const dayRows = monthOf(date) === month ? all : await monthData(q, cfg, monthOf(date), null, clk);
    const daily = { date, employees: 0, present: 0, late: 0, absent: 0, leave: 0, off: 0, missing: 0, in_now: 0, pending: 0, rows: [] };
    dayRows.filter((m) => m.user.enabled).forEach((m) => {
      const d = m.days.filter((x) => x.date === date)[0];
      if (!d || d.status === 'not_employed') return;
      daily.employees++;
      if (d.records) daily.present++;
      if (d.late) daily.late++;
      if (d.absent) daily.absent++;
      if (d.leave || d.holiday) daily.leave++;
      if (d.kind === 'off' && !d.records) daily.off++;
      if (d.missing) daily.missing++;
      if (d.open) daily.in_now++;
      if (d.status === 'pending') daily.pending++;
      daily.rows.push(Object.assign({ user_id: m.user.user_id, name: m.user.name, shift: m.user.shift }, dayLite(d)));
    });
    const closed = await monthClosed(q, month);
    const fz = closed ? await frozen(q, month, null) : {};
    const paid = canPay ? await paidMap(q, month, null) : {};
    const monthly = { month, closed, employees: all.length, rows: [], totals: { present_days: 0, absent_days: 0, late_count: 0, missing_count: 0, early_count: 0, worked_minutes: 0, overtime_minutes: 0 } };
    if (canPay) Object.assign(monthly.totals, { gross: 0, deductions: 0, advances: 0, net: 0, paid: 0, remaining: 0 });
    all.forEach((m) => {
      const S = m.summary;
      ['present_days', 'absent_days', 'late_count', 'missing_count', 'early_count', 'worked_minutes', 'overtime_minutes'].forEach((k) => { monthly.totals[k] += S[k]; });
      const row = { user_id: m.user.user_id, name: m.user.name, shift: m.user.shift, pay_type: m.user.pay_type, summary: S };
      if (canPay) {
        const slip = closed ? fz[m.user.user_id] : m.payslip;
        if (slip) {
          const pd = paid[m.user.user_id] || 0;
          Object.assign(row, { gross: slip.gross, deductions: slip.deductions_total, advances: slip.advances_total, net: slip.net, paid: r2(pd), remaining: r2(slip.net - pd) });
          monthly.totals.gross += slip.gross; monthly.totals.deductions += slip.deductions_total; monthly.totals.advances += slip.advances_total;
          monthly.totals.net += slip.net; monthly.totals.paid += pd; monthly.totals.remaining += slip.net - pd;
        }
      }
      monthly.rows.push(row);
    });
    if (canPay) ['gross', 'deductions', 'advances', 'net', 'paid', 'remaining'].forEach((k) => { monthly.totals[k] = r2(monthly.totals[k]); });
    return { today: clk.today, time: clk.time, daily, monthly, money: canPay };
  }

  // ---------- سجل الحضور ----------
  if (action === 'hrRecords') {
    const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : clk.month;
    const days = monthDays(month);
    const args = [days[0], days[days.length - 1], cfg.tz];
    let w = '';
    if (p.user_id) { args.push(T(p.user_id, 80)); w = ` and a.user_id = $${args.length}`; }
    const rows = await q(`select a.id::text id, a.user_id, coalesce(nullif(u.display_name, ''), u.username, a.user_id) name, to_char(a.work_date, 'YYYY-MM-DD') work_date,
      to_char(a.check_in at time zone $3, 'YYYY-MM-DD HH24:MI:SS') "in", to_char(a.check_out at time zone $3, 'YYYY-MM-DD HH24:MI:SS') "out", a.missing_out missing, a.source,
      a.in_ip, a.note, a.edited_by, to_char(a.edited_at at time zone $3, 'YYYY-MM-DD HH24:MI') edited_at, a.edit_reason
      from mc_hr_attendance a left join mc_adminusers u on u.user_id = a.user_id where a.work_date between $1::date and $2::date ${w} order by a.check_in desc limit 3000`, args);
    return { month, closed: await monthClosed(q, month), records: rows, can_edit: st.can('hr.attendance_edit') };
  }
  if (action === 'hrRecordSave') {
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب سبب التعديل (إجباري وبيتسجل في سجل العمليات)');
    const inL = T(p.check_in, 16), outL = T(p.check_out, 16);
    if (!LOCAL_RE.test(inL)) throw new Error('اكتب وقت الحضور صحيح');
    if (outL && !LOCAL_RE.test(outL)) throw new Error('اكتب وقت الانصراف صحيح');
    const chk = await q(`select ($1::timestamp at time zone $3) i, case when $2 = '' then null else ($2::timestamp at time zone $3) end o, now() n`, [inL.replace('T', ' '), outL.replace('T', ' '), cfg.tz]);
    const c = chk[0];
    if (new Date(c.i) > new Date(c.n)) throw new Error('مينفعش تسجل حضور في وقت لسه مجاش');
    if (c.o && new Date(c.o) > new Date(c.n)) throw new Error('مينفعش تسجل انصراف في وقت لسه مجاش');
    if (c.o && !(new Date(c.o) > new Date(c.i))) throw new Error('وقت الانصراف لازم يكون بعد وقت الحضور');
    if (c.o && new Date(c.o) - new Date(c.i) > 24 * 3600 * 1000) throw new Error('مدة التسجيل الواحد متعديش 24 ساعة');
    const sel = `id::text id, user_id, to_char(work_date, 'YYYY-MM-DD') work_date, to_char(check_in at time zone $2, 'YYYY-MM-DD HH24:MI') "in",
      to_char(check_out at time zone $2, 'YYYY-MM-DD HH24:MI') "out", missing_out`;
    await adminOn(q);
    let before = null, after;
    if (p.id) {
      if (!UUID.test(T(p.id, 40))) throw new Error('السجل غير موجود');
      const b = await q(`select ${sel} from mc_hr_attendance where id = $1 for update`, [T(p.id, 40), cfg.tz]);
      if (!b.length) throw new Error('السجل غير موجود');
      before = b[0];
      notSelf(st, before.user_id, 'سجلات الحضور');
      const r = await q(`update mc_hr_attendance set work_date = ($3::timestamp)::date, check_in = $4, check_out = $5, missing_out = false,
        edited_by = $6, edited_at = now(), edit_reason = $7 where id = $1 returning ${sel}`, [before.id, cfg.tz, inL.replace('T', ' '), c.i, c.o, st.name, reason]);
      after = r[0];
    } else {
      const u = await userRow(q, p.user_id);
      notSelf(st, u.user_id, 'سجلات الحضور');
      if (!c.o) {
        const open = await q('select 1 from mc_hr_attendance where user_id = $1 and check_out is null and not missing_out', [u.user_id]);
        if (open.length) throw new Error('الموظف ده عنده تسجيل حضور مفتوح بالفعل. عدّله بدل ما تضيف واحد جديد');
      }
      const r = await q(`insert into mc_hr_attendance (user_id, work_date, check_in, check_out, source, note, edited_by, edited_at, edit_reason)
        values ($1, ($3::timestamp)::date, $4, $5, 'admin', 'تسجيل إداري', $6, now(), $7) returning ${sel}`, [u.user_id, cfg.tz, inL.replace('T', ' '), c.i, c.o, st.name, reason]);
      after = r[0];
    }
    return { record: after, audit: { user_id: after.user_id, before, after, reason } };
  }
  if (action === 'hrRecordDelete') {
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب سبب الحذف (إجباري وبيتسجل في سجل العمليات)');
    if (!UUID.test(T(p.id, 40))) throw new Error('السجل غير موجود');
    await adminOn(q);
    const r = await q(`delete from mc_hr_attendance where id = $1 returning id::text id, user_id, to_char(work_date, 'YYYY-MM-DD') work_date,
      to_char(check_in at time zone $2, 'YYYY-MM-DD HH24:MI') "in", to_char(check_out at time zone $2, 'YYYY-MM-DD HH24:MI') "out"`, [T(p.id, 40), cfg.tz]);
    if (!r.length) throw new Error('السجل غير موجود');
    notSelf(st, r[0].user_id, 'سجلات الحضور');
    return { done: true, audit: { user_id: r[0].user_id, before: r[0], reason } };
  }

  // ---------- الإعدادات والورديات وبيانات الموظفين ----------
  if (action === 'hrConfigSave') {
    const next = normalizeConfig(Object.assign({}, cfg, p.config || {}));
    const tz = await q('select 1 from pg_timezone_names where name = $1', [next.tz]);
    if (!tz.length) throw new Error('المنطقة الزمنية غير صحيحة');
    if (next.default_shift_id) { const s = await q('select 1 from mc_hr_shifts where id::text = $1', [next.default_shift_id]); if (!s.length) next.default_shift_id = ''; }
    await q('update mc_hr_config set data = $1::text::jsonb, updated_at = now(), updated_by = $2 where id = 1', [JSON.stringify(next), st.name]);
    const changed = {}; Object.keys(next).forEach((k) => { if (JSON.stringify(next[k]) !== JSON.stringify(cfg[k])) changed[k] = { from: cfg[k], to: next[k] }; });
    return { config: next, audit: { changed } };
  }
  if (action === 'hrShiftSave') {
    const name = T(p.name, 60);
    if (name.length < 2) throw new Error('اكتب اسم الوردية');
    if (hm(p.start_time) === null || hm(p.end_time) === null || p.start_time === p.end_time) throw new Error('اكتب مواعيد بداية ونهاية صحيحة (HH:MM)');
    const days = Array.from(new Set((Array.isArray(p.days) ? p.days : []).map(Number).filter((d) => d >= 0 && d <= 6))).sort();
    if (!days.length) throw new Error('اختار يوم عمل واحد على الأقل');
    const brk = Math.max(0, Math.min(600, Math.round(Number(p.break_minutes) || 0)));
    const vals = [name, p.start_time, p.end_time, JSON.stringify(days), brk, p.active !== false, st.name];
    let r;
    if (p.id) {
      r = await q(`update mc_hr_shifts set name = $2, start_time = $3, end_time = $4, days = $5::text::jsonb, break_minutes = $6, active = $7, updated_at = now(), updated_by = $8
        where id::text = $1 returning id::text id`, [T(p.id, 40)].concat(vals));
      if (!r.length) throw new Error('الوردية غير موجودة');
    } else r = await q(`insert into mc_hr_shifts (name, start_time, end_time, days, break_minutes, active, updated_by) values ($1, $2, $3, $4::text::jsonb, $5, $6, $7) returning id::text id`, vals);
    return { id: r[0].id, audit: { name, start_time: p.start_time, end_time: p.end_time, days, break_minutes: brk } };
  }
  if (action === 'hrShiftDelete') {
    const used = await q('select count(*)::int n from mc_hr_profiles where shift_id::text = $1', [T(p.id, 40)]);
    if (used[0].n) throw new Error('الوردية دي عليها ' + used[0].n + ' موظف. غيّر ورديتهم الأول');
    const r = await q('delete from mc_hr_shifts where id::text = $1 returning name', [T(p.id, 40)]);
    if (!r.length) throw new Error('الوردية غير موجودة');
    return { done: true, audit: { name: r[0].name } };
  }
  if (action === 'hrProfileSave') {
    const u = await userRow(q, p.user_id);
    notSelf(st, u.user_id, 'بيانات الحضور والراتب');
    const cur = (await q(`select ${profCols} from mc_hr_profiles p where p.user_id = $1`, [u.user_id]))[0] || null;
    const next = {
      enabled: p.enabled !== undefined ? !!p.enabled && p.enabled !== 'false' : (cur ? cur.enabled : true),
      shift_id: p.shift_id !== undefined ? (UUID.test(T(p.shift_id, 40)) ? T(p.shift_id, 40) : null) : (cur ? cur.shift_id : null),
      custom_schedule: p.custom_schedule !== undefined ? cleanSchedule(p.custom_schedule) : (cur ? cur.custom_schedule : null),
      hire_date: p.hire_date !== undefined ? (p.hire_date ? checkDay(p.hire_date, 'تاريخ بداية الشغل') : null) : (cur ? cur.hire_date : null),
      annual_leave_days: p.annual_leave_days !== undefined ? Math.max(0, Math.min(365, Math.round(Number(p.annual_leave_days) || 0))) : (cur ? cur.annual_leave_days : 21),
      overtime_enabled: p.overtime_enabled !== undefined ? !!p.overtime_enabled && p.overtime_enabled !== 'false' : (cur ? cur.overtime_enabled : true),
      notes: p.notes !== undefined ? T(p.notes, 500) : (cur ? cur.notes : ''),
      pay_type: p.pay_type !== undefined ? (p.pay_type === 'hourly' ? 'hourly' : 'monthly') : (cur ? cur.pay_type : 'monthly'),
      monthly_salary: p.monthly_salary !== undefined ? r2(Math.max(0, Number(p.monthly_salary) || 0)) : (cur ? cur.monthly_salary : 0),
      hourly_rate: p.hourly_rate !== undefined ? r2(Math.max(0, Number(p.hourly_rate) || 0)) : (cur ? cur.hourly_rate : 0),
    };
    if (next.shift_id) { const s = await q('select 1 from mc_hr_shifts where id::text = $1', [next.shift_id]); if (!s.length) throw new Error('الوردية غير موجودة'); }
    const was = cur || { enabled: false, shift_id: null, custom_schedule: null, hire_date: null, annual_leave_days: 21, overtime_enabled: true, notes: '', pay_type: 'monthly', monthly_salary: 0, hourly_rate: 0 };
    const diff = (k) => JSON.stringify(was[k] === undefined ? null : was[k]) !== JSON.stringify(next[k]);
    const payKeys = ['pay_type', 'monthly_salary', 'hourly_rate', 'overtime_enabled'];
    const schedKeys = ['enabled', 'shift_id', 'custom_schedule', 'hire_date', 'annual_leave_days', 'notes'];
    if (payKeys.some(diff) && !st.can('hr.salaries')) throw new Error('ليس لديك صلاحية: عرض وتحديد رواتب وأجور الموظفين');
    if (schedKeys.some(diff) && !st.can('hr.settings')) throw new Error('ليس لديك صلاحية: إعدادات الدوام والورديات');
    if (next.pay_type === 'monthly' && next.enabled && !(next.monthly_salary >= 0)) throw new Error('اكتب الراتب الشهري');
    await q(`insert into mc_hr_profiles (user_id, enabled, shift_id, custom_schedule, hire_date, annual_leave_days, overtime_enabled, notes, pay_type, monthly_salary, hourly_rate, updated_at, updated_by)
      values ($1, $2, $3::uuid, $4::text::jsonb, $5::date, $6, $7, $8, $9, $10, $11, now(), $12)
      on conflict (user_id) do update set enabled = excluded.enabled, shift_id = excluded.shift_id, custom_schedule = excluded.custom_schedule, hire_date = excluded.hire_date,
        annual_leave_days = excluded.annual_leave_days, overtime_enabled = excluded.overtime_enabled, notes = excluded.notes, pay_type = excluded.pay_type,
        monthly_salary = excluded.monthly_salary, hourly_rate = excluded.hourly_rate, updated_at = now(), updated_by = excluded.updated_by`,
      [u.user_id, next.enabled, next.shift_id, next.custom_schedule ? JSON.stringify(next.custom_schedule) : null, next.hire_date, next.annual_leave_days, next.overtime_enabled,
        next.notes, next.pay_type, next.monthly_salary, next.hourly_rate, st.name]);
    const changed = {}; payKeys.concat(schedKeys).forEach((k) => { if (diff(k)) changed[k] = { from: was[k] === undefined ? null : was[k], to: next[k] }; });
    return { done: true, audit: { user_id: u.user_id, name: nameOf(u), changed } };
  }

  // ---------- الإجازات والعطلات ----------
  if (action === 'hrLeaves') {
    const year = /^\d{4}$/.test(T(p.year, 4)) ? T(p.year, 4) : clk.today.slice(0, 4);
    const rows = await q(`select l.id::text id, l.user_id, coalesce(nullif(u.display_name, ''), u.username, l.user_id) name, l.kind, l.paid, to_char(l.date_from, 'YYYY-MM-DD') date_from,
      to_char(l.date_to, 'YYYY-MM-DD') date_to, (l.date_to - l.date_from + 1) days, l.note, l.created_by
      from mc_hr_leaves l left join mc_adminusers u on u.user_id = l.user_id where to_char(l.date_from, 'YYYY') = $1 or to_char(l.date_to, 'YYYY') = $1 order by l.date_from desc`, [year]);
    const bal = await q(`select p.user_id, coalesce(nullif(u.display_name, ''), u.username) name, p.annual_leave_days,
      coalesce((select sum(least(l.date_to, make_date($1::int, 12, 31)) - greatest(l.date_from, make_date($1::int, 1, 1)) + 1) from mc_hr_leaves l
        where l.user_id = p.user_id and l.kind = 'annual' and l.date_from <= make_date($1::int, 12, 31) and l.date_to >= make_date($1::int, 1, 1)), 0)::int used
      from mc_hr_profiles p join mc_adminusers u on u.user_id = p.user_id where p.enabled order by name`, [year]);
    const holidays = await q("select to_char(day, 'YYYY-MM-DD') as day, name, paid, created_by from mc_hr_holidays where to_char(day, 'YYYY') = $1 order by day", [year]);
    return { year, leaves: rows, balances: bal, holidays, kinds: LEAVE_AR, can_edit: st.can('hr.leaves') };
  }
  if (action === 'hrLeaveSave') {
    const u = await userRow(q, p.user_id);
    notSelf(st, u.user_id, 'الإجازات');
    const kind = KINDS.indexOf(p.kind) >= 0 ? p.kind : 'annual';
    const from = checkDay(p.date_from, 'تاريخ البداية'), to = checkDay(p.date_to || p.date_from, 'تاريخ النهاية');
    if (to < from) throw new Error('تاريخ النهاية لازم يكون بعد البداية');
    if (to.slice(0, 4) - from.slice(0, 4) > 1) throw new Error('مدة الإجازة طويلة جداً');
    const paid = kind === 'unpaid' ? false : p.paid === undefined ? true : !!p.paid && p.paid !== 'false';
    const over = await q('select 1 from mc_hr_leaves where user_id = $1 and date_from <= $3::date and date_to >= $2::date and id::text <> $4', [u.user_id, from, to, T(p.id, 40)]);
    if (over.length) throw new Error('فيه إجازة تانية متسجلة للموظف ده في نفس الفترة');
    let before = null, r;
    if (p.id) {
      const b = await q("select kind, paid, to_char(date_from, 'YYYY-MM-DD') date_from, to_char(date_to, 'YYYY-MM-DD') date_to, note from mc_hr_leaves where id::text = $1", [T(p.id, 40)]);
      if (!b.length) throw new Error('الإجازة غير موجودة');
      before = b[0];
      r = await q('update mc_hr_leaves set kind = $2, paid = $3, date_from = $4, date_to = $5, note = $6 where id::text = $1 returning id::text id', [T(p.id, 40), kind, paid, from, to, T(p.note, 300)]);
    } else r = await q('insert into mc_hr_leaves (user_id, kind, paid, date_from, date_to, note, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id::text id', [u.user_id, kind, paid, from, to, T(p.note, 300), st.name]);
    return { id: r[0].id, audit: { user_id: u.user_id, name: nameOf(u), before, after: { kind, paid, date_from: from, date_to: to, note: T(p.note, 300) } } };
  }
  if (action === 'hrLeaveDelete') {
    const b = await q("select user_id, kind, paid, to_char(date_from, 'YYYY-MM-DD') date_from, to_char(date_to, 'YYYY-MM-DD') date_to from mc_hr_leaves where id::text = $1", [T(p.id, 40)]);
    if (!b.length) throw new Error('الإجازة غير موجودة');
    notSelf(st, b[0].user_id, 'الإجازات');
    await q('delete from mc_hr_leaves where id::text = $1', [T(p.id, 40)]);
    return { done: true, audit: { user_id: b[0].user_id, before: b[0] } };
  }
  if (action === 'hrHolidaySave') {
    const day = checkDay(p.day, 'تاريخ العطلة');
    const name = T(p.name, 80);
    if (name.length < 2) throw new Error('اكتب اسم العطلة');
    const paid = p.paid === undefined ? true : !!p.paid && p.paid !== 'false';
    await q('insert into mc_hr_holidays (day, name, paid, created_by) values ($1, $2, $3, $4) on conflict (day) do update set name = excluded.name, paid = excluded.paid', [day, name, paid, st.name]);
    return { done: true, audit: { day, name, paid } };
  }
  if (action === 'hrHolidayDelete') {
    const day = checkDay(p.day);
    const r = await q('delete from mc_hr_holidays where day = $1::date returning name', [day]);
    if (!r.length) throw new Error('العطلة غير موجودة');
    return { done: true, audit: { day, name: r[0].name } };
  }

  // ---------- السلف والمكافآت والخصومات اليدوية ----------
  if (action === 'hrMoney') {
    const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : clk.month;
    const adv = await q(`select a.id::text id, a.user_id, coalesce(nullif(u.display_name, ''), u.username, a.user_id) name, a.amount::float8 amount, a.installment::float8 installment,
      a.start_month, to_char(a.given_on, 'YYYY-MM-DD') given_on, a.note, a.cancelled, a.created_by,
      coalesce((select sum((x->>'amount')::numeric) from mc_hr_payslips ps join mc_hr_runs r on r.month = ps.month and r.status = 'approved',
        jsonb_array_elements(coalesce(ps.data->'advances', '[]'::jsonb)) x where ps.user_id = a.user_id and x->>'id' = a.id::text), 0)::float8 repaid
      from mc_hr_advances a left join mc_adminusers u on u.user_id = a.user_id order by a.cancelled, a.given_on desc`);
    const adj = await q(`select a.id::text id, a.user_id, coalesce(nullif(u.display_name, ''), u.username, a.user_id) name, a.kind, a.amount::float8 amount, a.reason,
      to_char(a.day, 'YYYY-MM-DD') as day, a.after_close, a.created_by from mc_hr_adjustments a left join mc_adminusers u on u.user_id = a.user_id where a.month = $1 order by a.day desc, a.created_at desc`, [month]);
    return { month, closed: await monthClosed(q, month), advances: adv.map((a) => Object.assign(a, { remaining: a.cancelled ? 0 : r2(a.amount - a.repaid) })), adjustments: adj, can_edit: st.can('hr.advances') };
  }
  if (action === 'hrAdvanceSave') {
    const u = await userRow(q, p.user_id);
    notSelf(st, u.user_id, 'السلف');
    const amount = money(p.amount, 'مبلغ السلفة');
    const inst = p.installment ? money(p.installment, 'القسط الشهري') : amount;
    if (inst > amount) throw new Error('القسط الشهري أكبر من مبلغ السلفة');
    const start = p.start_month ? checkMonth(p.start_month) : clk.month;
    if (await monthClosed(q, start)) throw new Error('رواتب شهر ' + start + ' معتمدة بالفعل. اختار شهر بعده لبداية الخصم');
    const given = p.given_on ? checkDay(p.given_on) : clk.today;
    const r = await q('insert into mc_hr_advances (user_id, amount, installment, start_month, given_on, note, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id::text id',
      [u.user_id, amount, inst, start, given, T(p.note, 300), st.name]);
    return { id: r[0].id, audit: { user_id: u.user_id, name: nameOf(u), amount, installment: inst, start_month: start, given_on: given, note: T(p.note, 300) } };
  }
  if (action === 'hrAdvanceCancel') {
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب سبب إلغاء السلفة');
    const b = await q('select user_id, amount::float8 amount, cancelled from mc_hr_advances where id::text = $1', [T(p.id, 40)]);
    if (!b.length) throw new Error('السلفة غير موجودة');
    notSelf(st, b[0].user_id, 'السلف');
    if (b[0].cancelled) throw new Error('السلفة ملغية بالفعل');
    await q('update mc_hr_advances set cancelled = true, note = note || $2 where id::text = $1', [T(p.id, 40), ' [إلغاء: ' + reason + ' — ' + st.name + ']']);
    return { done: true, audit: { user_id: b[0].user_id, amount: b[0].amount, reason } };
  }
  if (action === 'hrAdjustSave') {
    const u = await userRow(q, p.user_id);
    notSelf(st, u.user_id, 'المكافآت والخصومات');
    const kind = p.kind === 'bonus' ? 'bonus' : 'deduction';
    const amount = money(p.amount, 'المبلغ');
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب السبب (بيظهر في كشف راتب الموظف)');
    const day = p.day ? checkDay(p.day) : clk.today;
    const month = monthOf(day);
    if (await monthClosed(q, month)) throw new Error(ERR_MAP.HR_MONTH_CLOSED);
    const r = await q('insert into mc_hr_adjustments (user_id, month, kind, amount, reason, day, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id::text id',
      [u.user_id, month, kind, amount, reason, day, st.name]);
    return { id: r[0].id, audit: { user_id: u.user_id, name: nameOf(u), kind, amount, reason, day } };
  }
  if (action === 'hrAdjustDelete') {
    const b = await q("select user_id, kind, amount::float8 amount, reason, to_char(day, 'YYYY-MM-DD') as day, after_close from mc_hr_adjustments where id::text = $1", [T(p.id, 40)]);
    if (!b.length) throw new Error('السطر غير موجود');
    notSelf(st, b[0].user_id, 'المكافآت والخصومات');
    if (b[0].after_close) throw new Error('ده تعديل إداري على راتب معتمد، ومينفعش يتمسح. اعمل تعديل إداري عكسه لو محتاج');
    await q('delete from mc_hr_adjustments where id::text = $1', [T(p.id, 40)]);
    return { done: true, audit: { user_id: b[0].user_id, before: b[0] } };
  }

  // ---------- الرواتب وإغلاق الشهر ----------
  if (action === 'hrPayroll') {
    const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : clk.month;
    const run = (await q("select month, status, totals, approved_by, approved_at, reopened_by, reopened_at, reopen_reason from mc_hr_runs where month = $1", [month]))[0] || null;
    const closed = !!(run && run.status === 'approved');
    const live = await monthData(q, cfg, month, null, clk);
    const fz = closed ? await frozen(q, month, null) : {};
    const paid = await paidMap(q, month, null);
    const payouts = await q(`select o.id::text id, o.user_id, coalesce(nullif(u.display_name, ''), u.username, o.user_id) name, o.amount::float8 amount, to_char(o.paid_on, 'YYYY-MM-DD') paid_on,
      o.method, o.note, o.created_by from mc_hr_payouts o left join mc_adminusers u on u.user_id = o.user_id where o.month = $1 order by o.created_at desc`, [month]);
    const ids = closed ? Object.keys(fz) : live.map((m) => m.user.user_id);
    const liveBy = {}; live.forEach((m) => { liveBy[m.user.user_id] = m; });
    const names = {}; (await q('select user_id, display_name, username from mc_adminusers')).forEach((u) => { names[u.user_id] = nameOf(u); });
    const rows = ids.map((id) => {
      const slip = closed ? fz[id] : liveBy[id].payslip;
      const pd = paid[id] || 0;
      return { user_id: id, name: names[id] || id, summary: closed ? slip.summary : liveBy[id].summary, payslip: slip, paid: r2(pd), remaining: r2(slip.net - pd) };
    });
    const tot = rows.reduce((a, r) => { a.gross += r.payslip.gross; a.deductions += r.payslip.deductions_total; a.advances += r.payslip.advances_total; a.net += r.payslip.net; a.paid += r.paid; return a; },
      { gross: 0, deductions: 0, advances: 0, net: 0, paid: 0 });
    Object.keys(tot).forEach((k) => { tot[k] = r2(tot[k]); });
    tot.remaining = r2(tot.net - tot.paid);
    const last = monthDays(month).slice(-1)[0];
    return { month, run, closed, rows, totals: tot, payouts, can_approve: st.can('hr.payroll') && !closed && last <= clk.today, month_ended: last < clk.today,
      last_day: last, can_pay: st.can('hr.payroll') && closed, owner: st.owner, today: clk.today };
  }
  if (action === 'hrApprove') {
    const month = checkMonth(p.month);
    const last = monthDays(month).slice(-1)[0];
    if (last > clk.today) throw new Error('الشهر لسه مخلصش. الاعتماد بيبقى من آخر يوم في الشهر (' + last + ')');
    await q('select pg_advisory_xact_lock(hashtextextended(current_schema() || $1, 0))', [':hr:run:' + month]);
    if (await monthClosed(q, month)) throw new Error('رواتب الشهر ده معتمدة بالفعل');
    const open = await q(`select count(*)::int n from mc_hr_attendance where work_date between $1::date and $2::date and check_out is null and not missing_out
      and now() - check_in < make_interval(hours => $3::int)`, [month + '-01', last, Math.round(cfg.stale_hours)]);
    if (open[0].n && last === clk.today) throw new Error('فيه ' + open[0].n + ' موظف لسه مسجلين حضور ومسجلوش انصراف النهارده. استنى لما يسجلوا انصراف');
    // أي تسجيل مفتوح قديم في الشهر ده بيتقفل «نسيان انصراف» قبل التثبيت، علشان الكشف والسجل يبقوا نفس الحالة
    await q(`update mc_hr_attendance set missing_out = true where work_date between $1::date and $2::date and check_out is null and not missing_out
      and now() - check_in >= make_interval(hours => $3::int)`, [month + '-01', last, Math.round(cfg.stale_hours)]);
    const all = await monthData(q, cfg, month, null, clk);
    if (!all.length) throw new Error('مفيش موظفين في نظام الحضور للشهر ده');
    await overrideOn(q);
    await q('delete from mc_hr_payslips where month = $1', [month]);
    const totals = { employees: all.length, gross: 0, deductions: 0, advances: 0, net: 0 };
    for (const m of all) {
      const slip = Object.assign({}, m.payslip, { summary: m.summary, user: m.user, days: m.days.filter((d) => d.status !== 'future').map(dayLite), cfg: { grace_late: cfg.grace_late, grace_early: cfg.grace_early } });
      await q('insert into mc_hr_payslips (month, user_id, data, gross, deductions, advances, net) values ($1, $2, $3::text::jsonb, $4, $5, $6, $7)',
        [month, m.user.user_id, JSON.stringify(slip), m.payslip.gross, m.payslip.deductions_total, m.payslip.advances_total, m.payslip.net]);
      totals.gross += m.payslip.gross; totals.deductions += m.payslip.deductions_total; totals.advances += m.payslip.advances_total; totals.net += m.payslip.net;
    }
    ['gross', 'deductions', 'advances', 'net'].forEach((k) => { totals[k] = r2(totals[k]); });
    await q(`insert into mc_hr_runs (month, status, totals, approved_by, approved_at) values ($1, 'approved', $2::text::jsonb, $3, now())
      on conflict (month) do update set status = 'approved', totals = excluded.totals, approved_by = excluded.approved_by, approved_at = now()`, [month, JSON.stringify(totals), st.name]);
    return { month, totals, audit: { month, totals } };
  }
  if (action === 'hrPayout') {
    const month = checkMonth(p.month);
    const u = await userRow(q, p.user_id);
    notSelf(st, u.user_id, 'صرف الراتب');
    if (!(await monthClosed(q, month))) throw new Error('اعتمد رواتب الشهر الأول، وبعدين سجّل الصرف');
    const slip = (await frozen(q, month, [u.user_id]))[u.user_id];
    if (!slip) throw new Error('الموظف ده ملوش كشف راتب في الشهر ده');
    const amount = money(p.amount, 'المبلغ');
    await q('select pg_advisory_xact_lock(hashtextextended(current_schema() || $1, 0))', [':hr:pay:' + month + ':' + u.user_id]);
    const paid = (await paidMap(q, month, [u.user_id]))[u.user_id] || 0;
    if (amount > r2(slip.net - paid) + 0.001) throw new Error('المبلغ أكبر من المتبقي (' + r2(slip.net - paid) + ')');
    const method = ['cash', 'vodafone_cash', 'instapay', 'bank', 'other'].indexOf(p.method) >= 0 ? p.method : 'cash';
    const paidOn = p.paid_on ? checkDay(p.paid_on) : clk.today;
    await q('insert into mc_hr_payouts (month, user_id, amount, paid_on, method, note, created_by) values ($1, $2, $3, $4, $5, $6, $7)', [month, u.user_id, amount, paidOn, method, T(p.note, 300), st.name]);
    return { paid: r2(paid + amount), remaining: r2(slip.net - paid - amount), audit: { user_id: u.user_id, name: nameOf(u), month, amount, method, paid_on: paidOn } };
  }
  if (action === 'hrAmend') {
    if (!st.owner) throw new Error('التعديل على راتب معتمد لصاحب المحل بس');
    const month = checkMonth(p.month);
    if (!(await monthClosed(q, month))) throw new Error('الشهر ده لسه مش معتمد. سجّل المكافأة أو الخصم عادي من «السلف والإضافات»');
    const u = await userRow(q, p.user_id);
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب سبب التعديل (إجباري وبيظهر في كشف الراتب)');
    const kind = p.kind === 'bonus' ? 'bonus' : 'deduction';
    const amount = money(p.amount, 'المبلغ');
    const slips = await frozen(q, month, [u.user_id]);
    if (!slips[u.user_id]) throw new Error('الموظف ده ملوش كشف راتب في الشهر ده');
    const day = clk.today;
    await overrideOn(q);
    const ins = await q('insert into mc_hr_adjustments (user_id, month, kind, amount, reason, day, after_close, created_by) values ($1, $2, $3, $4, $5, $6, true, $7) returning id::text id',
      [u.user_id, month, kind, amount, reason, day, st.name]);
    const before = slips[u.user_id];
    const after = amendPayslip(before, { id: ins[0].id, kind, amount, reason, day });
    delete after.amended_at;
    await q('update mc_hr_payslips set data = $3::text::jsonb, gross = $4, deductions = $5, advances = $6, net = $7, amended_at = now() where month = $1 and user_id = $2',
      [month, u.user_id, JSON.stringify(after), after.gross, after.deductions_total, after.advances_total, after.net]);
    const run = (await q('select totals from mc_hr_runs where month = $1', [month]))[0];
    const t = Object.assign({}, run.totals || {});
    t.gross = r2((t.gross || 0) - before.gross + after.gross); t.deductions = r2((t.deductions || 0) - before.deductions_total + after.deductions_total); t.net = r2((t.net || 0) - before.net + after.net);
    await q('update mc_hr_runs set totals = $2::text::jsonb where month = $1', [month, JSON.stringify(t)]);
    return { net: after.net, audit: { user_id: u.user_id, name: nameOf(u), month, kind, amount, reason, net_before: before.net, net_after: after.net } };
  }
  if (action === 'hrReopen') {
    if (!st.owner) throw new Error('إعادة فتح رواتب شهر معتمد لصاحب المحل بس');
    const month = checkMonth(p.month);
    const reason = T(p.reason, 300);
    if (reason.length < 3) throw new Error('اكتب سبب إعادة الفتح (إجباري وبيتسجل)');
    const run = (await q("select totals from mc_hr_runs where month = $1 and status = 'approved'", [month]))[0];
    if (!run) throw new Error('الشهر ده مش معتمد');
    await overrideOn(q);
    const old = await q('select user_id, net::float8 net from mc_hr_payslips where month = $1', [month]);
    await q('delete from mc_hr_payslips where month = $1', [month]);
    await q("update mc_hr_runs set status = 'reopened', reopened_by = $2, reopened_at = now(), reopen_reason = $3 where month = $1", [month, st.name, reason]);
    return { done: true, audit: { month, reason, totals_before: run.totals, payslips_before: old } };
  }

  // ---------- تقرير موظف ----------
  if (action === 'hrReport') {
    const month = p.month && MONTH_RE.test(T(p.month, 7)) ? T(p.month, 7) : clk.month;
    const u = await userRow(q, p.user_id);
    const [m] = await monthData(q, cfg, month, [u.user_id], clk);
    if (!m) throw new Error('الموظف ده مش مسجل في نظام الحضور');
    const closed = await monthClosed(q, month);
    const out = { month, closed, user: m.user, summary: m.summary, days: m.days.filter((d) => d.status !== 'future').map(dayLite), records: m.records, leaves: m.leaves, kinds: LEAVE_AR,
      shop_tz: cfg.tz, generated_at: clk.today + ' ' + clk.time };
    if (st.can('hr.salaries') || st.can('hr.payroll')) {
      out.payslip = closed ? (await frozen(q, month, [u.user_id]))[u.user_id] || m.payslip : m.payslip;
      out.adjustments = m.adjustments; out.advances = m.advances_list;
      const pd = (await paidMap(q, month, [u.user_id]))[u.user_id] || 0;
      out.paid = r2(pd); out.remaining = r2(out.payslip.net - pd);
      out.payouts = await q("select amount::float8 amount, to_char(paid_on, 'YYYY-MM-DD') paid_on, method, note, created_by from mc_hr_payouts where month = $1 and user_id = $2 order by created_at", [month, u.user_id]);
    }
    return out;
  }
  throw new Error('طلب غير معروف');
}
