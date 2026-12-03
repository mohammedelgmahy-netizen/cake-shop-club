// اختبارات معادلات الحضور والأجور والخصومات (server/hr-calc.js)
// التشغيل: node --test server/test/hr-calc.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, scheduleFor, evalDay, computeMonth, amendPayslip, monthDays, dowOf, r2 } from '../hr-calc.js';

const cfg0 = normalizeConfig({});
const cfg = (over) => normalizeConfig(Object.assign({}, cfg0, over || {}));
// وردية 9 لـ 5، كل الأيام ما عدا الجمعة (5)
const SHIFT = { start_time: '09:00', end_time: '17:00', days: [0, 1, 2, 3, 4, 6], break_minutes: 0 };
const sched = (c) => scheduleFor({}, SHIFT, 1, c || cfg0);
const day = (date, recs, extra) => evalDay(date, Object.assign({ cfg: cfg0, sched: sched(), holiday: null, leave: null, recs, today: '2026-12-05', nowMin: 600, employed: true, otOn: true }, extra || {}));
const R = (date, a, b, missing) => ({ in: date + ' ' + a + ':00', out: b ? (b.length > 5 ? b : date + ' ' + b + ':00') : null, missing: !!missing });

/* ---------------- الإعدادات ---------------- */
test('الإعدادات الافتراضية', () => {
  assert.equal(cfg0.grace_late, 15); assert.equal(cfg0.grace_early, 10); assert.equal(cfg0.daily_hours, 8);
  assert.deepEqual(cfg0.late, { mode: 'time', value: 1 }); assert.deepEqual(cfg0.absence, { mode: 'days', value: 1 });
  assert.equal(cfg0.overtime.rate, 1.5); assert.equal(cfg0.tz, 'Africa/Cairo');
});
test('الإعدادات بتتصحح لو القيم غلط', () => {
  const c = normalizeConfig({ grace_late: -5, grace_early: 9999, late: { mode: 'hack', value: -3 }, absence: { mode: 'fixed', value: 'abc' }, daily_hours: 0,
    overtime: { enabled: 'false', rate: 99 }, tz: "x'; drop", allowed_ips: '1.2.3.4, bad ip!, 10.0.0.1', month_basis: 'nope', default_shift_id: 'x' });
  assert.equal(c.grace_late, 0); assert.equal(c.grace_early, 240);
  assert.equal(c.late.mode, 'time'); assert.equal(c.late.value, 0);
  assert.equal(c.absence.mode, 'fixed'); assert.equal(c.absence.value, 1);
  assert.equal(c.daily_hours, 1); assert.equal(c.overtime.enabled, false); assert.equal(c.overtime.rate, 10);
  assert.equal(c.tz, 'Africa/Cairo'); assert.equal(c.allowed_ips, '1.2.3.4, 10.0.0.1'); assert.equal(c.month_basis, 'calendar'); assert.equal(c.default_shift_id, '');
});
test('التقريب لقرشين', () => { assert.equal(r2(0.1 + 0.2), 0.3); assert.equal(r2(12.345), 12.35); assert.equal(r2(1.005), 1.01); });

/* ---------------- الجدول ---------------- */
test('الجدول من الوردية: يوم عمل ويوم راحة', () => {
  assert.deepEqual(scheduleFor({}, SHIFT, 1, cfg0), { kind: 'work', start: 540, end: 1020, expected: 480, brk: 0 });
  assert.equal(scheduleFor({}, SHIFT, 5, cfg0).kind, 'off');
  assert.equal(scheduleFor({}, Object.assign({}, SHIFT, { break_minutes: 30 }), 1, cfg0).expected, 450);
});
test('وردية بعد نص الليل (8 مساءً لـ 4 الفجر)', () => {
  const s = scheduleFor({}, { start_time: '20:00', end_time: '04:00', days: [1], break_minutes: 0 }, 1, cfg0);
  assert.deepEqual(s, { kind: 'work', start: 1200, end: 1680, expected: 480, brk: 0 });
});
test('الجدول الخاص بالموظف بيغلب الوردية', () => {
  const p = { custom_schedule: { enabled: true, days: { 1: { start: '12:00', end: '18:00', brk: 0 }, 2: { off: true } } } };
  assert.deepEqual(scheduleFor(p, SHIFT, 1, cfg0), { kind: 'work', start: 720, end: 1080, expected: 360, brk: 0 });
  assert.equal(scheduleFor(p, SHIFT, 2, cfg0).kind, 'off');
  assert.equal(scheduleFor(p, SHIFT, 3, cfg0).kind, 'off'); // يوم مش متحدد = إجازة
});
test('من غير وردية = دوام مرن بساعات اليوم الافتراضية', () => {
  assert.deepEqual(scheduleFor({}, null, 1, cfg0), { kind: 'flex', expected: 480 });
});

/* ---------------- تقييم اليوم ---------------- */
test('حضور في الميعاد', () => {
  const d = day('2026-11-02', [R('2026-11-02', '08:58', '17:05')]);
  assert.equal(d.status, 'present'); assert.equal(d.worked, 487); assert.equal(d.late, 0); assert.equal(d.early, 0); assert.equal(d.overtime, 0); assert.equal(d.paid, 487);
});
test('فترة سماح التأخير: 15 دقيقة مش تأخير، 16 تأخير كامل', () => {
  assert.equal(day('2026-11-02', [R('2026-11-02', '09:15', '17:00')]).late, 0);
  const d = day('2026-11-02', [R('2026-11-02', '09:16', '17:00')]);
  assert.equal(d.late, 16); assert.equal(d.status, 'late');
});
test('الانصراف المبكر بعد فترة السماح', () => {
  assert.equal(day('2026-11-02', [R('2026-11-02', '09:00', '16:50')]).early, 0);
  assert.equal(day('2026-11-02', [R('2026-11-02', '09:00', '16:45')]).early, 15);
});
test('الغياب: يوم عمل فات من غير تسجيل', () => {
  const d = day('2026-11-02', []);
  assert.equal(d.absent, true); assert.equal(d.status, 'absent');
});
test('النهارده قبل نهاية الدوام = لسه، وبعدها = غياب', () => {
  assert.equal(day('2026-12-05', [], { nowMin: 600 }).status, 'pending');
  assert.equal(day('2026-12-05', [], { nowMin: 600 }).absent, false);
  assert.equal(day('2026-12-05', [], { nowMin: 1021 }).absent, true);
});
test('الأيام الجاية مبتتحسبش', () => { assert.equal(day('2026-12-06', []).status, 'future'); });
test('قبل تاريخ بداية الشغل مبيتحسبش غياب', () => {
  const d = day('2026-11-02', [], { employed: false });
  assert.equal(d.absent, false); assert.equal(d.status, 'not_employed');
});
test('الإضافي: ساعتين زيادة', () => {
  const d = day('2026-11-02', [R('2026-11-02', '09:00', '19:00')]);
  assert.equal(d.worked, 600); assert.equal(d.overtime, 120); assert.equal(d.paid, 480);
});
test('الإضافي أقل من الحد الأدنى (30 دقيقة) مبيتحسبش', () => {
  const d = day('2026-11-02', [R('2026-11-02', '09:00', '17:20')]);
  assert.equal(d.overtime, 0); assert.equal(d.paid, 500);
});
test('الإضافي متقفل للموظف', () => {
  const d = day('2026-11-02', [R('2026-11-02', '09:00', '19:00')], { otOn: false });
  assert.equal(d.overtime, 0); assert.equal(d.paid, 600);
});
test('الراحة بتتشال من ساعات الشغل: 9 لـ 5 براحة نص ساعة = مفيش إضافي', () => {
  const c = cfg0, s = scheduleFor({}, Object.assign({}, SHIFT, { break_minutes: 30 }), 1, c);
  const d = day('2026-11-02', [R('2026-11-02', '08:55', '17:05')], { sched: s });
  assert.equal(d.worked, 460); assert.equal(d.overtime, 0); assert.equal(d.paid, 460);
  const e = day('2026-11-02', [R('2026-11-02', '09:00', '19:00')], { sched: s });
  assert.equal(e.worked, 570); assert.equal(e.overtime, 120);
});
test('أكتر من تسجيل في اليوم (وردية متقسمة)', () => {
  const d = day('2026-11-02', [R('2026-11-02', '13:00', '17:00'), R('2026-11-02', '09:05', '12:00')]);
  assert.equal(d.worked, 415); assert.equal(d.late, 0); assert.equal(d.first_in, '2026-11-02 09:05:00'); assert.equal(d.early, 0);
});
test('نسيان الانصراف: الساعات صفر (الافتراضي)', () => {
  const d = day('2026-11-02', [R('2026-11-02', '09:00', null, true)]);
  assert.equal(d.missing, 1); assert.equal(d.worked, 0); assert.equal(d.status, 'missing'); assert.equal(d.early, 0);
});
test('نسيان الانصراف: الساعات لحد نهاية الدوام', () => {
  const c = cfg({ missing: { mode: 'fixed', value: 0, hours: 'shift_end' } });
  const d = day('2026-11-02', [R('2026-11-02', '09:30', null, true)], { cfg: c, sched: sched(c) });
  assert.equal(d.worked, 450); assert.equal(d.late, 30);
});
test('حضور مفتوح النهارده = لسه في الشغل', () => {
  const d = day('2026-12-05', [R('2026-12-05', '09:00', null)], { nowMin: 600 });
  assert.equal(d.open, true); assert.equal(d.status, 'in'); assert.equal(d.worked, 60); assert.equal(d.missing, 0);
});
test('حضور مفتوح من امبارح عدّى عليه أكتر من 16 ساعة = نسيان انصراف', () => {
  const d = day('2026-12-04', [R('2026-12-04', '09:00', null)], { nowMin: 900 });
  assert.equal(d.missing, 1); assert.equal(d.open, false);
});
test('وردية بعد نص الليل: انصراف اليوم اللي بعده', () => {
  const c = cfg0, s = scheduleFor({}, { start_time: '20:00', end_time: '04:00', days: [1], break_minutes: 0 }, 1, c);
  const d = day('2026-11-02', [{ in: '2026-11-02 20:05:00', out: '2026-11-03 04:00:00' }], { sched: s });
  assert.equal(d.worked, 475); assert.equal(d.late, 0); assert.equal(d.early, 0);
  const e = day('2026-11-02', [{ in: '2026-11-02 20:00:00', out: '2026-11-03 03:30:00' }], { sched: s });
  assert.equal(e.early, 30);
});
test('الشغل يوم الإجازة الأسبوعية كله إضافي', () => {
  const d = day('2026-11-06', [R('2026-11-06', '10:00', '14:00')], { sched: scheduleFor({}, SHIFT, 5, cfg0) });
  assert.equal(d.status, 'off'); assert.equal(d.overtime, 240); assert.equal(d.absent, false);
});
test('عطلة رسمية مدفوعة على يوم عمل: مش غياب ومدفوعة لصاحب الأجر بالساعة', () => {
  const d = day('2026-11-02', [], { holiday: { name: 'عيد', paid: true } });
  assert.equal(d.absent, false); assert.equal(d.status, 'holiday'); assert.equal(d.paid, 480);
});
test('إجازة غير مدفوعة: مش غياب ومش مدفوعة', () => {
  const d = day('2026-11-02', [], { leave: { kind: 'unpaid', paid: false } });
  assert.equal(d.absent, false); assert.equal(d.status, 'leave'); assert.equal(d.paid, 0);
});

/* ---------------- الشهر وكشف الراتب ---------------- */
// نوفمبر 2026: 30 يوم، أول يوم أحد، الجمعة إجازة → 26 يوم عمل
const NOV = monthDays('2026-11');
const WD = NOV.filter((d) => dowOf(d) !== 5);
function scenario(profile, over) {
  const att = [];
  WD.forEach((d, i) => {
    if (i === 0 || i === 5 || i === 6 || i === 7) return;          // غياب، إجازة سنوية، إجازة بدون أجر، عطلة
    if (i === 1) att.push(Object.assign({ work_date: d }, R(d, '09:30', '17:00')));       // تأخير 30
    else if (i === 2) att.push(Object.assign({ work_date: d }, R(d, '09:00', '16:00')));  // انصراف مبكر 60
    else if (i === 3) att.push(Object.assign({ work_date: d }, R(d, '09:00', '19:00')));  // إضافي 120
    else if (i === 4) att.push(Object.assign({ work_date: d }, R(d, '09:00', null, true))); // نسيان انصراف
    else att.push(Object.assign({ work_date: d }, R(d, '09:00', '17:00')));
  });
  return computeMonth(Object.assign({
    cfg: cfg({ missing: { mode: 'fixed', value: 50, hours: 'zero' } }), month: '2026-11', today: '2026-12-05', nowMin: 600, profile, shift: SHIFT,
    holidays: { [WD[7]]: { name: 'عطلة', paid: true } },
    leaves: [{ kind: 'annual', paid: true, date_from: WD[5], date_to: WD[5] }, { kind: 'unpaid', paid: false, date_from: WD[6], date_to: WD[6] }],
    attendance: att,
    adjustments: [{ kind: 'bonus', amount: 300, reason: 'مكافأة', day: '2026-11-15' }, { kind: 'deduction', amount: 100, reason: 'كسر طبق', day: '2026-11-16' }],
    advances: [{ id: 'A1', amount: 1000, installment: 400, start_month: '2026-09', given_on: '2026-09-01', repaid_before: 800 }],
  }, over || {}));
}
test('الملخص الشهري', () => {
  const m = scenario({ pay_type: 'monthly', monthly_salary: 6000 });
  const S = m.summary;
  assert.equal(WD.length, 26);
  assert.equal(S.work_days, 23); assert.equal(S.present_days, 22); assert.equal(S.absent_days, 1);
  assert.equal(S.late_count, 1); assert.equal(S.late_minutes, 30); assert.equal(S.early_count, 1); assert.equal(S.early_minutes, 60);
  assert.equal(S.missing_count, 1); assert.equal(S.overtime_minutes, 120); assert.equal(S.worked_minutes, 18 * 480 + 450 + 420 + 600);
  assert.equal(S.leave_paid_days, 1); assert.equal(S.leave_unpaid_days, 1); assert.equal(S.holiday_days, 1); assert.equal(S.off_days, 4);
});
test('الراتب الشهري: كل البنود بالظبط', () => {
  const P = scenario({ pay_type: 'monthly', monthly_salary: 6000 }).payslip;
  // أجر اليوم = 6000 ÷ 30 = 200 ، أجر الساعة = 200 ÷ 8 = 25
  assert.equal(P.day_rate, 200); assert.equal(P.hour_rate, 25);
  const e = Object.fromEntries(P.earnings.map((x) => [x.code, x.amount]));
  assert.equal(e.base, 6000); assert.equal(e.overtime, 75); assert.equal(e.bonus, 300); // 2 ساعة × 25 × 1.5
  const d = Object.fromEntries(P.deductions.map((x) => [x.code, x.amount]));
  assert.equal(d.absence, 200); assert.equal(d.late, 12.5); assert.equal(d.early, 25); assert.equal(d.missing, 50); assert.equal(d.unpaid_leave, 200); assert.equal(d.manual, 100);
  assert.equal(P.deductions.find((x) => x.code === 'absence').date, WD[0]);
  assert.match(P.deductions.find((x) => x.code === 'late').reason, /تأخير 30 دقيقة/);
  assert.equal(P.gross, 6375); assert.equal(P.deductions_total, 587.5); assert.equal(P.advances_total, 200); assert.equal(P.net, 5587.5);
  assert.deepEqual(P.advances[0], { id: 'A1', date: '2026-09-01', reason: 'قسط سلفة (1000)', amount: 200, remaining_after: 0 });
});
test('الأجر بالساعة: الساعات الفعلية + الإجازات المدفوعة، ومفيش خصم وقت مكرر', () => {
  const P = scenario({ pay_type: 'hourly', hourly_rate: 30 }).payslip;
  const e = Object.fromEntries(P.earnings.map((x) => [x.code, x.amount]));
  // (18 × 480 + 450 + 420 + 480 + 480 إجازة + 480 عطلة) = 10950 دقيقة = 182.5 ساعة × 30
  assert.equal(P.earnings[0].minutes, 10950); assert.equal(e.base, 5475); assert.equal(e.overtime, 90); assert.equal(e.bonus, 300);
  const codes = P.deductions.map((x) => x.code).sort();
  assert.deepEqual(codes, ['manual', 'missing']); // الغياب والتأخير والانصراف المبكر أصلاً مش مدفوعين
  assert.equal(P.gross, 5865); assert.equal(P.deductions_total, 150); assert.equal(P.net, 5515);
});
test('الأجر بالساعة: خصم الغياب الثابت بيتطبق', () => {
  const m = scenario({ pay_type: 'hourly', hourly_rate: 30 }, { cfg: cfg({ absence: { mode: 'fixed', value: 120 }, missing: { mode: 'none' } }) });
  assert.equal(m.payslip.deductions.find((x) => x.code === 'absence').amount, 120);
});
test('أنواع خصم التأخير: ثابت / بالدقيقة / بدون', () => {
  const fixed = scenario({ pay_type: 'monthly', monthly_salary: 6000 }, { cfg: cfg({ late: { mode: 'fixed', value: 20 } }) }).payslip;
  assert.equal(fixed.deductions.find((x) => x.code === 'late').amount, 20);
  const perMin = scenario({ pay_type: 'monthly', monthly_salary: 6000 }, { cfg: cfg({ late: { mode: 'per_minute', value: 2 } }) }).payslip;
  assert.equal(perMin.deductions.find((x) => x.code === 'late').amount, 60);
  const none = scenario({ pay_type: 'monthly', monthly_salary: 6000 }, { cfg: cfg({ late: { mode: 'none', value: 0 } }) }).payslip;
  assert.equal(none.deductions.find((x) => x.code === 'late'), undefined);
});
test('خصم الغياب بعدد أيام (2 يوم لكل غياب)', () => {
  const P = scenario({ pay_type: 'monthly', monthly_salary: 6000 }, { cfg: cfg({ absence: { mode: 'days', value: 2 } }) }).payslip;
  assert.equal(P.deductions.find((x) => x.code === 'absence').amount, 400);
});
test('أساس حساب اليوم: أيام الشهر / 30 / أيام العمل', () => {
  const dec = (basis) => computeMonth({ cfg: cfg({ month_basis: basis }), month: '2026-12', today: '2027-01-10', nowMin: 0, profile: { pay_type: 'monthly', monthly_salary: 6200 },
    shift: SHIFT, holidays: {}, leaves: [], attendance: [], adjustments: [], advances: [] }).payslip;
  assert.equal(dec('calendar').day_rate, 200);  // 6200 ÷ 31
  assert.equal(dec('fixed30').day_rate, 206.67); // 6200 ÷ 30
  assert.equal(dec('workdays').basis_days, 27); assert.equal(dec('workdays').day_rate, 229.63); // 6200 ÷ 27
  // شهر كامل غياب بأساس أيام العمل = الراتب كله بالظبط
  assert.equal(dec('workdays').net, 0);
});
test('موظف بدأ في نص الشهر: الراتب بنسبة أيامه ومفيش غياب قبل بدايته', () => {
  const m = computeMonth({ cfg: cfg0, month: '2026-11', today: '2026-12-05', nowMin: 0, profile: { pay_type: 'monthly', monthly_salary: 6000, hire_date: '2026-11-16' },
    shift: SHIFT, holidays: {}, leaves: [], adjustments: [], advances: [],
    attendance: NOV.filter((d) => d >= '2026-11-16' && dowOf(d) !== 5).map((d) => Object.assign({ work_date: d }, R(d, '09:00', '17:00'))) });
  assert.equal(m.payslip.earnings[0].amount, 3000); assert.equal(m.summary.absent_days, 0); assert.equal(m.payslip.net, 3000);
});
test('الإضافي متقفل في الإعدادات العامة', () => {
  const P = scenario({ pay_type: 'monthly', monthly_salary: 6000 }, { cfg: cfg({ overtime: { enabled: false } }) }).payslip;
  assert.equal(P.earnings.find((x) => x.code === 'overtime'), undefined);
});
test('السلف: شهر البداية لسه مجاش / ملغية / متسددة كلها', () => {
  const base = { pay_type: 'monthly', monthly_salary: 6000 };
  const adv = (a) => scenario(base, { advances: [Object.assign({ id: 'X', amount: 900, installment: 300, start_month: '2026-11', given_on: '2026-11-01', repaid_before: 0 }, a)] }).payslip;
  assert.equal(adv({}).advances_total, 300);
  assert.equal(adv({ start_month: '2026-12' }).advances_total, 0);
  assert.equal(adv({ cancelled: true }).advances_total, 0);
  assert.equal(adv({ repaid_before: 900 }).advances_total, 0);
  assert.equal(adv({ repaid_before: 750 }).advances[0].amount, 150);
});
test('شهر لسه شغال: الأيام الجاية مش غياب', () => {
  const m = computeMonth({ cfg: cfg0, month: '2026-12', today: '2026-12-03', nowMin: 600, profile: { pay_type: 'monthly', monthly_salary: 6000 }, shift: SHIFT,
    holidays: {}, leaves: [], adjustments: [], advances: [], attendance: [Object.assign({ work_date: '2026-12-03' }, R('2026-12-03', '09:00', null))] });
  // 1 و 2 ديسمبر غياب، و3 لسه في الشغل
  assert.equal(m.summary.absent_days, 2); assert.equal(m.days.filter((d) => d.status === 'future').length, 28);
  assert.equal(m.days[2].status, 'in');
});
test('تعديل إداري بعد الاعتماد بيعيد حساب الإجماليات', () => {
  const P = scenario({ pay_type: 'monthly', monthly_salary: 6000 }).payslip;
  const a = amendPayslip(P, { id: 'J', kind: 'bonus', amount: 100, reason: 'تصحيح', day: '2026-12-05' });
  assert.equal(a.gross, 6475); assert.equal(a.net, 5687.5);
  const b = amendPayslip(a, { id: 'K', kind: 'deduction', amount: 87.5, reason: 'تصحيح', day: '2026-12-05' });
  assert.equal(b.deductions_total, 675); assert.equal(b.net, 5600);
  assert.match(b.deductions.slice(-1)[0].reason, /^تعديل إداري بعد الاعتماد/);
  assert.equal(P.net, 5587.5); // الأصل متغيرش
});
