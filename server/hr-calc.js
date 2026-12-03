/**
 * Cake Shop Dessert Cafe — محرك حساب الحضور والأجور والخصومات (HR & Payroll engine).
 * كله حسابات بحتة من غير قاعدة بيانات، علشان يتختبر لوحده (server/test/hr-calc.test.mjs).
 *
 * الأوقات كلها بتوصل هنا بتوقيت المحل المحلي ('YYYY-MM-DD HH:MM:SS') ومتسجلة أصلاً من ساعة السيرفر.
 *
 * القواعد:
 *  - اليوم بيتحسب حسب جدول الموظف: جدوله الخاص لو مفعّل، وإلا ورديته، وإلا «دوام مرن» (من غير تأخير/غياب).
 *  - التأخير = أول حضور − بداية الدوام، وبيتحسب بس لو عدّى فترة السماح (grace_late). لو عدّاها بيتحسب كله.
 *  - الانصراف المبكر = نهاية الدوام − آخر انصراف، لو أكبر من فترة السماح (grace_early).
 *  - الغياب = يوم عمل من غير أي تسجيل حضور، ومن غير إجازة أو عطلة رسمية (والأيام الجاية مبتتحسبش).
 *  - نسيان الانصراف = تسجيل حضور مفتوح عدّى عليه stale_hours ساعة أو اتقفل من السيستم.
 *    ساعاته بتتحسب صفر (zero) أو لحد نهاية الدوام (shift_end) حسب الإعداد.
 *  - الإضافي = الشغل الزيادة عن ساعات اليوم (لو ≥ min_minutes)، وكل شغل يوم الإجازة/العطلة إضافي.
 *  - الراتب الشهري: أجر اليوم = الراتب ÷ أيام الحساب (أيام الشهر / 30 / أيام العمل الفعلية في الشهر)،
 *    وأجر الساعة = أجر اليوم ÷ ساعات اليوم الافتراضية. لو الموظف بدأ الشغل في نص الشهر الراتب بيتحسب بنسبة أيامه.
 *  - الأجر بالساعة: بيتقبض على الساعات اللي اشتغلها فعلاً + ساعات الإجازات والعطلات المدفوعة.
 *    (الوقت الضايع بالتأخير أو الغياب أصلاً مش مدفوع، فخصم «الوقت» و«أيام» مبيتكررش عليه — الخصم الثابت بس بيتطبق.)
 */

export const DEFAULT_CONFIG = {
  tz: 'Africa/Cairo',
  grace_late: 15,            // دقايق سماح التأخير
  grace_early: 10,           // دقايق سماح الانصراف المبكر
  month_basis: 'calendar',   // calendar = أيام الشهر | fixed30 = 30 يوم | workdays = أيام العمل الفعلية في الشهر
  daily_hours: 8,            // ساعات اليوم الافتراضية (لحساب أجر الساعة للراتب الشهري وللدوام المرن)
  late: { mode: 'time', value: 1 },     // none | fixed (مبلغ لكل مرة) | per_minute (مبلغ لكل دقيقة) | time (الوقت × أجر الساعة × القيمة)
  early: { mode: 'time', value: 1 },    // نفس أنواع التأخير
  absence: { mode: 'days', value: 1 },  // none | days (عدد أيام أجر لكل غياب) | fixed (مبلغ لكل غياب)
  missing: { mode: 'fixed', value: 0, hours: 'zero' }, // none | fixed (مبلغ لكل مرة) ؛ hours: zero | shift_end
  overtime: { enabled: true, rate: 1.5, min_minutes: 30 },
  stale_hours: 16,           // بعد كام ساعة الحضور المفتوح يتعتبر «نسي يسجل انصراف»
  allowed_ips: '',           // لو مكتوبة: تسجيل الحضور من الشبكات دي بس (IP مفصولة بفاصلة)
  default_shift_id: '',      // الوردية الافتراضية لأي موظف ملوش وردية
};
const MODES_LATE = ['none', 'fixed', 'per_minute', 'time'];
const MODES_ABS = ['none', 'days', 'fixed'];
const MODES_MISS = ['none', 'fixed'];
const BASIS = ['calendar', 'fixed30', 'workdays'];

const num = (v, d, lo, hi) => { const n = Number(v); if (!isFinite(n)) return d; return Math.min(hi, Math.max(lo, n)); };
const pick = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
export const r2 = (n) => Math.round((Number(n) || 0) * 100 + Number.EPSILON * 100) / 100;

/** يدمج إعدادات المحل مع الافتراضي ويتأكد من كل قيمة */
export function normalizeConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const D = DEFAULT_CONFIG;
  const rule = (x, d, modes) => ({ mode: pick(x && x.mode, modes, d.mode), value: num(x && x.value, d.value, 0, 1e6) });
  const miss = c.missing || {};
  const ot = c.overtime || {};
  return {
    tz: typeof c.tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/.test(c.tz) ? c.tz : D.tz,
    grace_late: Math.round(num(c.grace_late, D.grace_late, 0, 240)),
    grace_early: Math.round(num(c.grace_early, D.grace_early, 0, 240)),
    month_basis: pick(c.month_basis, BASIS, D.month_basis),
    daily_hours: num(c.daily_hours, D.daily_hours, 1, 24),
    late: rule(c.late, D.late, MODES_LATE),
    early: rule(c.early, D.early, MODES_LATE),
    absence: rule(c.absence, D.absence, MODES_ABS),
    missing: { mode: pick(miss.mode, MODES_MISS, D.missing.mode), value: num(miss.value, D.missing.value, 0, 1e6), hours: pick(miss.hours, ['zero', 'shift_end'], D.missing.hours) },
    overtime: { enabled: ot.enabled === undefined ? D.overtime.enabled : !!ot.enabled && ot.enabled !== 'false', rate: num(ot.rate, D.overtime.rate, 0, 10), min_minutes: Math.round(num(ot.min_minutes, D.overtime.min_minutes, 0, 600)) },
    stale_hours: num(c.stale_hours, D.stale_hours, 2, 48),
    allowed_ips: String(c.allowed_ips || '').split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-fA-F]{0,4}(:[0-9a-fA-F]{0,4}){2,7})$/.test(x)).slice(0, 30).join(', '),
    default_shift_id: typeof c.default_shift_id === 'string' && /^[0-9a-f-]{36}$/i.test(c.default_shift_id) ? c.default_shift_id : '',
  };
}

/* ---------------- التواريخ (بتوقيت المحل) ---------------- */
const DAY_MS = 86400000;
export const HM_RE = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;
export const hm = (s) => { const m = HM_RE.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const dayNum = (ymd) => Math.round(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / DAY_MS);
export const ymdOf = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const dowOf = (ymd) => new Date(dayNum(ymd) * DAY_MS).getUTCDay(); // 0 = الأحد
export function monthDays(month) {
  const y = +month.slice(0, 4), m = +month.slice(5, 7);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out = []; for (let d = 1; d <= n; d++) out.push(month + '-' + String(d).padStart(2, '0'));
  return out;
}
/** 'YYYY-MM-DD HH:MM[:SS]' → دقايق من بداية يوم base (ممكن تعدي 1440 لو الانصراف بعد نص الليل) */
export function minOf(local, base) {
  const s = String(local || '');
  const d = dayNum(s.slice(0, 10)) - dayNum(base);
  return d * 1440 + Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16)) + (Number(s.slice(17, 19)) || 0) / 60;
}

/* ---------------- الجدول ---------------- */
/**
 * جدول الموظف في يوم معين.
 * profile.custom_schedule = { enabled: true, days: { '0': { off: true } | { start: 'HH:MM', end: 'HH:MM', brk: 30 } } }
 * shift = { start_time, end_time, days: [0..6], break_minutes }
 * بيرجع { kind: 'work' | 'off' | 'flex', start, end (دقايق؛ end > start ولو عدّى نص الليل end > 1440), expected (دقايق) }
 */
export function scheduleFor(profile, shift, dow, cfg) {
  const cs = profile && profile.custom_schedule;
  let s = null, brk = 0;
  if (cs && cs.enabled && cs.days && typeof cs.days === 'object') {
    const d = cs.days[String(dow)];
    if (!d || d.off) return { kind: 'off', expected: 0 };
    s = { start: d.start, end: d.end }; brk = Number(d.brk) || 0;
  } else if (shift) {
    const days = Array.isArray(shift.days) ? shift.days.map(Number) : [];
    if (days.indexOf(dow) < 0) return { kind: 'off', expected: 0 };
    s = { start: shift.start_time, end: shift.end_time }; brk = Number(shift.break_minutes) || 0;
  } else {
    return { kind: 'flex', expected: Math.round(cfg.daily_hours * 60) };
  }
  const a = hm(s.start), b0 = hm(s.end);
  if (a === null || b0 === null) return { kind: 'flex', expected: Math.round(cfg.daily_hours * 60) };
  const b = b0 > a ? b0 : b0 + 1440;
  brk = Math.max(0, brk);
  return { kind: 'work', start: a, end: b, expected: Math.max(0, b - a - brk), brk };
}

/* ---------------- تقييم يوم ---------------- */
/**
 * ctx: { cfg, sched, holiday: {name, paid}|null, leave: {kind, paid}|null, recs: [{in, out, missing}], today, nowMin, employed, otOn }
 * بيرجع وصف كامل لليوم.
 */
export function evalDay(date, ctx) {
  const { cfg, sched } = ctx;
  const day = { date, dow: dowOf(date), kind: sched.kind, status: '', expected: 0, worked: 0, late: 0, early: 0, overtime: 0, paid: 0,
    absent: false, missing: 0, open: false, holiday: ctx.holiday || null, leave: ctx.leave || null, first_in: '', last_out: '', records: (ctx.recs || []).length };
  if (!ctx.employed) { day.status = 'not_employed'; return day; }
  const dd = dayNum(date) - dayNum(ctx.today);
  if (dd > 0) { day.status = 'future'; return day; }
  const nowAbs = -dd * 1440 + ctx.nowMin; // «دلوقتي» بالدقايق من بداية اليوم ده
  const recs = (ctx.recs || []).slice().sort((x, y) => (x.in < y.in ? -1 : 1));
  const stale = cfg.stale_hours * 60;
  let lastClosedOut = null, firstIn = null;
  for (const r of recs) {
    const a = minOf(r.in, date);
    if (firstIn === null) { firstIn = a; day.first_in = r.in; }
    if (r.out) {
      const b = minOf(r.out, date);
      day.worked += Math.max(0, b - a);
      lastClosedOut = b; day.last_out = r.out;
    } else if (r.missing || nowAbs - a > stale) {
      day.missing += 1;
      if (cfg.missing.hours === 'shift_end' && sched.kind === 'work') day.worked += Math.max(0, sched.end - a);
      lastClosedOut = null;
    } else {
      day.open = true;
      day.worked += Math.max(0, nowAbs - a);
      lastClosedOut = null;
    }
  }
  // الراحة جوه الدوام مبيتعملهاش تسجيل، فبتتشال من ساعات يوم العمل (زي ما اتشالت من الساعات المطلوبة)
  if (sched.kind === 'work' && sched.brk && !ctx.holiday && !ctx.leave && !day.open && day.worked > 0) day.worked = Math.max(0, day.worked - sched.brk);
  day.worked = Math.round(day.worked);
  const workday = sched.kind === 'work' && !ctx.holiday && !ctx.leave;
  const otMin = cfg.overtime.min_minutes;
  if (workday) {
    day.expected = sched.expected;
    if (!recs.length) {
      // يوم النهارده: غياب بس لما الدوام يخلص
      if (dd < 0 || nowAbs >= sched.end) { day.absent = true; day.status = 'absent'; }
      else day.status = 'pending';
      return day;
    }
    const late = Math.round(firstIn - sched.start);
    if (late > cfg.grace_late) day.late = late;
    if (lastClosedOut !== null && !day.open) {
      const early = Math.round(sched.end - lastClosedOut);
      if (early > cfg.grace_early) day.early = early;
    }
    const extra = day.worked - sched.expected;
    if (ctx.otOn && extra >= otMin && extra > 0) day.overtime = extra;
    day.paid = day.worked - day.overtime;
    day.status = day.open ? 'in' : day.missing ? 'missing' : day.late ? 'late' : 'present';
    return day;
  }
  // يوم إجازة / عطلة / راحة / دوام مرن
  if (sched.kind === 'flex' && !ctx.holiday && !ctx.leave) {
    day.expected = sched.expected;
    const extra = day.worked - sched.expected;
    if (ctx.otOn && extra >= otMin && extra > 0) day.overtime = extra;
    day.paid = day.worked - day.overtime;
    day.status = !recs.length ? 'flex' : day.open ? 'in' : day.missing ? 'missing' : 'present';
    return day;
  }
  const paidOff = sched.kind === 'work' && ((ctx.holiday && ctx.holiday.paid) || (ctx.leave && ctx.leave.paid));
  if (sched.kind === 'work') day.expected = sched.expected; // يوم عمل وقع عليه إجازة أو عطلة
  if (ctx.otOn && day.worked >= otMin && day.worked > 0) day.overtime = day.worked;
  day.paid = (day.worked - day.overtime) + (paidOff ? sched.expected : 0);
  day.status = ctx.leave ? 'leave' : ctx.holiday ? 'holiday' : 'off';
  if (recs.length && (day.open || day.missing)) day.status = day.open ? 'in' : 'missing';
  return day;
}

/* ---------------- الشهر + كشف الراتب ---------------- */
export const LEAVE_AR = { annual: 'إجازة سنوية', sick: 'إجازة مرضية', official: 'إجازة رسمية', unpaid: 'إجازة بدون أجر', other: 'إجازة' };
const fmtMin = (m) => { m = Math.round(m); const h = Math.floor(m / 60), mm = m % 60; return h ? h + ' ساعة' + (mm ? ' و' + mm + ' دقيقة' : '') : mm + ' دقيقة'; };
export const fmtMinutes = fmtMin;

/**
 * input: {
 *   cfg, month 'YYYY-MM', today 'YYYY-MM-DD', nowMin,
 *   profile: { pay_type, monthly_salary, hourly_rate, overtime_enabled, hire_date, custom_schedule },
 *   shift, holidays: { 'YYYY-MM-DD': {name, paid} }, leaves: [{kind, paid, date_from, date_to}],
 *   attendance: [{ work_date, in, out, missing }], adjustments: [{ kind, amount, reason, day, after_close }],
 *   advances: [{ id, amount, installment, start_month, given_on, repaid_before, cancelled }]
 * }
 */
export function computeMonth(input) {
  const cfg = input.cfg, P = input.profile || {}, month = input.month;
  const dates = monthDays(month);
  const hire = P.hire_date ? String(P.hire_date).slice(0, 10) : '';
  const otOn = !!(cfg.overtime.enabled && P.overtime_enabled !== false);
  const byDate = {};
  (input.attendance || []).forEach((r) => { (byDate[r.work_date] = byDate[r.work_date] || []).push(r); });
  const leaveOn = (d) => { for (const l of input.leaves || []) if (d >= String(l.date_from).slice(0, 10) && d <= String(l.date_to).slice(0, 10)) return { kind: l.kind, paid: !!l.paid }; return null; };
  const days = dates.map((date) => {
    const sched = scheduleFor(P, input.shift || null, dowOf(date), cfg);
    return evalDay(date, { cfg, sched, holiday: (input.holidays || {})[date] || null, leave: leaveOn(date), recs: byDate[date] || [],
      today: input.today, nowMin: input.nowMin, employed: !hire || date >= hire, otOn });
  });

  // ---- الملخص ----
  const S = { work_days: 0, present_days: 0, absent_days: 0, late_count: 0, late_minutes: 0, early_count: 0, early_minutes: 0, missing_count: 0,
    worked_minutes: 0, overtime_minutes: 0, expected_minutes: 0, leave_paid_days: 0, leave_unpaid_days: 0, holiday_days: 0, off_days: 0 };
  days.forEach((d) => {
    if (d.status === 'future' || d.status === 'not_employed') return;
    if (d.kind === 'work' && !d.holiday && !d.leave) { S.work_days++; S.expected_minutes += d.expected; }
    if (d.records) S.present_days++;
    if (d.absent) S.absent_days++;
    if (d.late) { S.late_count++; S.late_minutes += d.late; }
    if (d.early) { S.early_count++; S.early_minutes += d.early; }
    S.missing_count += d.missing;
    S.worked_minutes += d.worked; S.overtime_minutes += d.overtime;
    if (d.kind === 'work' && d.leave && !d.holiday) { if (d.leave.paid) S.leave_paid_days++; else S.leave_unpaid_days++; }
    if (d.kind === 'work' && d.holiday) S.holiday_days++;
    if (d.kind === 'off') S.off_days++;
  });

  // ---- الأجر ----
  const hourly = P.pay_type === 'hourly';
  const salary = Math.max(0, Number(P.monthly_salary) || 0);
  const empDates = dates.filter((d) => !hire || d >= hire);
  const workdaysInMonth = dates.filter((d) => scheduleFor(P, input.shift || null, dowOf(d), cfg).kind === 'work').length;
  const basisDays = cfg.month_basis === 'fixed30' ? 30 : cfg.month_basis === 'workdays' ? Math.max(1, workdaysInMonth) : dates.length;
  const dayRate = hourly ? (Number(P.hourly_rate) || 0) * cfg.daily_hours : salary / basisDays;
  const hourRate = hourly ? Math.max(0, Number(P.hourly_rate) || 0) : dayRate / cfg.daily_hours;
  const minRate = hourRate / 60;

  const earnings = [], deductions = [], advances = [];
  if (hourly) {
    const paidMin = days.reduce((a, d) => a + (d.status === 'future' || d.status === 'not_employed' ? 0 : d.paid), 0);
    earnings.push({ code: 'base', label: 'أجر ' + fmtMin(paidMin) + ' × ' + r2(hourRate) + ' للساعة', amount: r2(paidMin / 60 * hourRate), minutes: Math.round(paidMin) });
  } else {
    const prorated = hire && hire > dates[0];
    const base = prorated ? salary * empDates.length / dates.length : salary;
    earnings.push({ code: 'base', label: prorated ? 'الراتب الأساسي (' + empDates.length + ' يوم من ' + dates.length + ' — بداية الشغل ' + hire + ')' : 'الراتب الأساسي', amount: r2(base) });
  }
  if (S.overtime_minutes > 0) {
    earnings.push({ code: 'overtime', label: 'إضافي ' + fmtMin(S.overtime_minutes) + ' × ' + cfg.overtime.rate, amount: r2(S.overtime_minutes * minRate * cfg.overtime.rate), minutes: S.overtime_minutes });
  }

  // المبالغ بتتجمع من غير تقريب، وكل سطر بياخد الفرق بين المجموع التراكمي المقرّب قبله وبعده،
  // فمجموع السطور = الإجمالي بالظبط (مثلاً 27 يوم غياب × أجر يوم فيه كسور = الراتب كله من غير قرش زيادة)
  const raw = [];
  const ded = (date, code, reason, amount) => { if (amount > 0.0001) raw.push({ date, code, reason, amount }); };
  const timeRule = (rule, minutes, label, date, code) => {
    if (!minutes || rule.mode === 'none') return;
    if (rule.mode === 'fixed') ded(date, code, label, rule.value);
    else if (rule.mode === 'per_minute') ded(date, code, label + ' (' + rule.value + ' لكل دقيقة)', minutes * rule.value);
    else if (rule.mode === 'time' && !hourly) ded(date, code, label, minutes * minRate * rule.value);
  };
  days.forEach((d) => {
    if (d.status === 'future' || d.status === 'not_employed') return;
    if (d.absent) {
      if (cfg.absence.mode === 'fixed') ded(d.date, 'absence', 'غياب بدون إذن', cfg.absence.value);
      else if (cfg.absence.mode === 'days' && !hourly) ded(d.date, 'absence', 'غياب بدون إذن' + (cfg.absence.value !== 1 ? ' (خصم ' + cfg.absence.value + ' يوم)' : ''), dayRate * cfg.absence.value);
    }
    timeRule(cfg.late, d.late, 'تأخير ' + fmtMin(d.late), d.date, 'late');
    timeRule(cfg.early, d.early, 'انصراف مبكر ' + fmtMin(d.early), d.date, 'early');
    if (d.missing && cfg.missing.mode === 'fixed') ded(d.date, 'missing', 'نسيان تسجيل الانصراف' + (d.missing > 1 ? ' (' + d.missing + ' مرات)' : ''), cfg.missing.value * d.missing);
    if (!hourly && d.kind === 'work') {
      if (d.leave && !d.leave.paid && !d.holiday) ded(d.date, 'unpaid_leave', LEAVE_AR[d.leave.kind] && d.leave.kind !== 'unpaid' ? LEAVE_AR[d.leave.kind] + ' (غير مدفوعة)' : 'إجازة بدون أجر', dayRate);
      else if (d.holiday && !d.holiday.paid) ded(d.date, 'unpaid_holiday', 'عطلة غير مدفوعة' + (d.holiday.name ? ': ' + d.holiday.name : ''), dayRate);
    }
  });
  let cum = 0;
  raw.forEach((x) => { const before = r2(cum); cum += x.amount; const a = r2(r2(cum) - before); if (a > 0) deductions.push(Object.assign(x, { amount: a })); });
  (input.adjustments || []).forEach((a) => {
    const amt = r2(a.amount);
    if (!(amt > 0)) return;
    const reason = (a.after_close ? 'تعديل إداري بعد الاعتماد: ' : '') + (a.reason || '');
    if (a.kind === 'bonus') earnings.push({ code: 'bonus', date: String(a.day || '').slice(0, 10), label: reason || 'مكافأة', amount: amt, id: a.id });
    else deductions.push({ date: String(a.day || '').slice(0, 10), code: 'manual', reason: reason || 'خصم', amount: amt, id: a.id });
  });
  (input.advances || []).forEach((a) => {
    if (a.cancelled || String(a.start_month) > month) return;
    const remaining = r2(Number(a.amount) - (Number(a.repaid_before) || 0));
    if (remaining <= 0) return;
    const inst = r2(Math.min(remaining, Number(a.installment) || remaining));
    advances.push({ id: a.id, date: String(a.given_on || '').slice(0, 10), reason: 'قسط سلفة (' + r2(a.amount) + ')' + (a.note ? ' — ' + a.note : ''), amount: inst, remaining_after: r2(remaining - inst) });
  });

  const gross = r2(earnings.reduce((s, e) => s + e.amount, 0));
  const dedTotal = r2(deductions.reduce((s, e) => s + e.amount, 0));
  const advTotal = r2(advances.reduce((s, e) => s + e.amount, 0));
  return {
    month, days, summary: S,
    payslip: {
      pay_type: hourly ? 'hourly' : 'monthly', monthly_salary: r2(salary), hourly_rate: r2(hourly ? hourRate : 0),
      day_rate: r2(dayRate), hour_rate: r2(hourRate), basis_days: basisDays,
      earnings, deductions, advances, gross, deductions_total: dedTotal, advances_total: advTotal, net: r2(gross - dedTotal - advTotal),
    },
  };
}

/** بيضيف سطر تعديل إداري على كشف راتب متثبت ويعيد حساب الإجماليات */
export function amendPayslip(slip, adj) {
  const s = JSON.parse(JSON.stringify(slip));
  const amt = r2(adj.amount);
  const reason = 'تعديل إداري بعد الاعتماد: ' + adj.reason;
  if (adj.kind === 'bonus') s.earnings.push({ code: 'bonus', date: adj.day, label: reason, amount: amt, id: adj.id, after_close: true });
  else s.deductions.push({ date: adj.day, code: 'manual', reason, amount: amt, id: adj.id, after_close: true });
  s.gross = r2(s.earnings.reduce((a, e) => a + e.amount, 0));
  s.deductions_total = r2(s.deductions.reduce((a, e) => a + e.amount, 0));
  s.advances_total = r2(s.advances.reduce((a, e) => a + e.amount, 0));
  s.net = r2(s.gross - s.deductions_total - s.advances_total);
  return s;
}
