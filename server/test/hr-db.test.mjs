// اختبارات تكامل الموديول مع قاعدة البيانات: الصلاحيات، منع التلاعب، الاعتماد والقفل، السلف، التعديل الإداري.
// محتاج Postgres فيه schema cakeshop متطبق عليها server/schema.sql + shop-perms.sql + shop-hr.sql.
// التشغيل: HR_TEST_DB=postgres://... PG_MODULE=/path/to/node_modules/postgres/src/index.js node --test server/test/hr-db.test.mjs
// بيمسح ويعيد بيانات الـ HR وحسابات موظفين الاختبار في الخزنة دي، فمتشغلوش أبداً على قاعدة البيانات الحقيقية.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hrAdmin, hrError, HR_AUDIT } from '../hr.js';
import { gate, withPerms, storePerms, audit, deniedMsg } from '../perms.js';
import { computeMonth, normalizeConfig, monthDays, dowOf } from '../hr-calc.js';

const URL = process.env.HR_TEST_DB;
if (!URL || /supabase/.test(URL)) throw new Error('HR_TEST_DB لازم يكون قاعدة بيانات اختبار محلية');
const postgres = (await import(process.env.PG_MODULE || 'postgres')).default;
const sql = postgres(URL, { prepare: false, max: 4, onnotice: () => {} });
const SCHEMA = 'cakeshop';
const tx = (cb) => sql.begin(async (t) => { await t.unsafe(`set local search_path to ${SCHEMA}`); return cb((text, params) => t.unsafe(text, params || [])); });

// نفس اللي دالة الـ Edge بتعمله بالظبط: البوابة → العملية في transaction → سجل العمليات
async function call(st, action, p, meta) {
  const miss = gate(st, 'shopAdmin', action, p || {});
  if (miss) return { ok: false, denied: miss, error: deniedMsg(miss) };
  try {
    const data = await tx(async (q) => {
      const out = await hrAdmin(q, st, action, p || {}, meta || { ip: '10.0.0.5', agent: 'test' });
      if (HR_AUDIT[action]) { const a = (out && out.audit) || {}; await audit(q, st, HR_AUDIT[action], 'hr', a.user_id || (p && (p.user_id || p.id || p.month)) || '', Object.assign({ op: action }, a)); }
      return out;
    });
    if (data) delete data.audit;
    return { ok: true, data };
  } catch (e) { const m = hrError(e); if (!m) throw e; return { ok: false, error: m }; }
}
const okd = (r) => { assert.equal(r.ok, true, r.error || JSON.stringify(r)); return r.data; };
const bad = (r, re) => { assert.equal(r.ok, false, 'المفروض تترفض: ' + JSON.stringify(r).slice(0, 200)); if (re) assert.match(r.error, re); return r; };

const U = {};
async function mkUser(id, role, perms) {
  await tx(async (q) => {
    await q(`insert into mc_adminusers (user_id, username, display_name, role, permissions, active, created_at) values ($1, $1, $2, $3, '', true, now())`, [id, 'موظف ' + id, role]);
    if (role !== 'owner') await storePerms(q, id, perms, 'test');
  });
  U[id] = await tx(async (q) => withPerms(q, (await q('select * from mc_adminusers where user_id = $1', [id]))[0]));
}
const ym = (d) => d.toISOString().slice(0, 7);
let M1, M2, M3, CUR; // الشهور اللي فاتت (M1 = الشهر اللي فات على طول)

test('تجهيز البيانات', async () => {
  await sql.unsafe(`set search_path to ${SCHEMA}; delete from mc_hr_payouts; delete from mc_hr_runs; delete from mc_hr_adjustments; delete from mc_hr_advances; delete from mc_hr_leaves; delete from mc_hr_holidays;
    delete from mc_hr_profiles; delete from mc_hr_shifts; delete from mc_staff_perms where user_id like 't_%'; delete from mc_adminusers where user_id like 't_%';
    delete from mc_activitylogs where entity = 'hr'; update mc_hr_config set data = '{}'`);
  await sql.unsafe(`set search_path to ${SCHEMA}; set cs.hr_admin = '1'; set cs.hr_override = '1'; delete from mc_hr_payslips; delete from mc_hr_attendance; reset cs.hr_admin; reset cs.hr_override`);
  await mkUser('t_owner', 'owner', []);
  await mkUser('t_cash', 'cashier', ['orders.create']);
  await mkUser('t_cash2', 'cashier', ['orders.create']);
  await mkUser('t_view', 'cashier', ['hr.view']);
  await mkUser('t_sched', 'cashier', ['hr.settings', 'hr.view']);
  await mkUser('t_hr', 'cashier', ['hr.view', 'hr.attendance_edit', 'hr.leaves', 'hr.advances', 'hr.salaries', 'hr.payroll', 'hr.reports', 'hr.settings']);
  const r = await tx((q) => q("select to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM') m"));
  CUR = r[0].m;
  const d = new Date(Date.UTC(+CUR.slice(0, 4), +CUR.slice(5, 7) - 1, 15));
  const back = (n) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() - n); return ym(x); };
  M1 = back(1); M2 = back(2); M3 = back(3);
});

test('موظف مش مسجل في الـ HR ميقدرش يسجل حضور', async () => {
  bad(await call(U.t_cash, 'hrCheckIn'), /مش مسجل في نظام الحضور/);
  const me = okd(await call(U.t_cash, 'hrMe'));
  assert.equal(me.enrolled, false);
});

let SHIFT_ID;
test('صاحب المحل بيعمل وردية ويسجل الموظفين الحاليين (من غير حسابات جديدة)', async () => {
  SHIFT_ID = okd(await call(U.t_owner, 'hrShiftSave', { name: 'صباحي', start_time: '09:00', end_time: '17:00', days: [0, 1, 2, 3, 4, 6] })).id;
  for (const id of ['t_cash', 't_cash2', 't_hr']) {
    okd(await call(U.t_owner, 'hrProfileSave', { user_id: id, enabled: true, shift_id: SHIFT_ID, pay_type: 'monthly', monthly_salary: 6000, hire_date: '2020-01-01' }));
  }
  const n = await tx((q) => q("select count(*)::int n from mc_adminusers where user_id like 't_%'"));
  assert.equal(n[0].n, 6);
  const logs = await tx((q) => q("select details from mc_activitylogs where entity = 'hr' and action = 'تعديل بيانات موظف (HR)'"));
  assert.equal(logs.length, 3);
  assert.equal(logs[0].details.changed.monthly_salary.to, 6000);
});

test('Check In / Check Out بوقت السيرفر، ومينفعش مرتين', async () => {
  const a = okd(await call(U.t_cash, 'hrCheckIn'));
  assert.match(a.in, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  bad(await call(U.t_cash, 'hrCheckIn'), /مسجّل حضور بالفعل/);
  bad(await call(U.t_cash, 'hrCheckOut'), /استنى دقيقة/);
  // الطلب مبيقبلش أي وقت من الموظف أصلاً: حتى لو بعت check_in بيتجاهل
  const me = okd(await call(U.t_cash, 'hrMe', { check_in: '2020-01-01 08:00' }));
  assert.equal(me.enrolled, true); assert.ok(me.open); assert.equal(me.open.in, a.in);
});

test('طلبين حضور في نفس اللحظة: واحد بس بيتسجل', async () => {
  const rs = await Promise.all([call(U.t_cash2, 'hrCheckIn'), call(U.t_cash2, 'hrCheckIn'), call(U.t_cash2, 'hrCheckIn')]);
  assert.equal(rs.filter((r) => r.ok).length, 1);
  const n = await tx((q) => q("select count(*)::int n from mc_hr_attendance where user_id = 't_cash2'"));
  assert.equal(n[0].n, 1);
});

test('منع التلاعب من قاعدة البيانات نفسها (حتى لو حد وصل للـ API بطريقة تانية)', async () => {
  const tryQ = async (text) => { try { await tx((q) => q(text)); return 'ok'; } catch (e) { return String(e.message); } };
  assert.match(await tryQ("insert into mc_hr_attendance (user_id, work_date, check_in) values ('t_cash2', current_date, now() - interval '3 hours')"), /HR_TAMPER/);
  assert.match(await tryQ("insert into mc_hr_attendance (user_id, work_date, check_in, source) values ('t_view', current_date, now(), 'admin')"), /HR_TAMPER/);
  assert.match(await tryQ("update mc_hr_attendance set check_in = check_in - interval '1 hour' where user_id = 't_cash'"), /HR_TAMPER/);
  assert.match(await tryQ("update mc_hr_attendance set check_out = now() - interval '2 hours' where user_id = 't_cash'"), /HR_TAMPER|check/);
  assert.match(await tryQ("delete from mc_hr_attendance where user_id = 't_cash'"), /HR_TAMPER/);
  assert.match(await tryQ("update mc_hr_attendance set work_date = work_date - 1 where user_id = 't_cash'"), /HR_TAMPER/);
  const n = await tx((q) => q("select count(*)::int n from mc_hr_attendance where user_id = 't_cash' and check_out is null"));
  assert.equal(n[0].n, 1);
});

test('الموظف العادي ميقدرش يوصل لأي بيانات أو عمليات إدارية', async () => {
  for (const a of ['hrBoard', 'hrRecords', 'hrRecordSave', 'hrRecordDelete', 'hrSetup', 'hrConfigSave', 'hrProfileSave', 'hrPayroll', 'hrApprove', 'hrPayout', 'hrReport',
    'hrLeaves', 'hrLeaveSave', 'hrMoney', 'hrAdvanceSave', 'hrAdjustSave', 'hrAmend', 'hrReopen', 'hrShiftSave']) {
    const r = await call(U.t_cash, a, { user_id: 't_cash', month: M1, amount: 1 });
    assert.equal(r.ok, false, a); assert.ok(r.denied, a);
  }
  // hrMe بيرجع بياناته هو بس حتى لو طلب موظف تاني
  const me = okd(await call(U.t_cash, 'hrMe', { user_id: 't_cash2' }));
  assert.ok(me.records.length >= 1);
  const mine = await tx((q) => q("select count(*)::int n from mc_hr_attendance where user_id = 't_cash' and work_date >= date_trunc('month', current_date)"));
  assert.equal(me.records.length, mine[0].n);
  assert.equal(me.name, 'موظف t_cash');
});

test('صلاحية عرض الحضور من غير الرواتب: مفيش أي أرقام فلوس', async () => {
  const b = okd(await call(U.t_view, 'hrBoard'));
  assert.equal(b.money, false);
  assert.ok(b.daily.rows.length >= 3);
  assert.equal(JSON.stringify(b.monthly).match(/"net"|"gross"|"paid"/), null);
  const s = okd(await call(U.t_view, 'hrSetup'));
  assert.ok(s.staff.every((x) => x.monthly_salary === undefined && x.hourly_rate === undefined));
  bad(await call(U.t_view, 'hrPayroll', { month: M1 }));
});

test('صلاحية إعدادات الدوام بس: ميقدرش يغير راتب', async () => {
  bad(await call(U.t_sched, 'hrProfileSave', { user_id: 't_cash', monthly_salary: 9000 }), /رواتب/);
  okd(await call(U.t_sched, 'hrProfileSave', { user_id: 't_cash', hire_date: '2020-01-01', notes: 'كاشير صباحي' }));
});

test('محدش (غير صاحب المحل) يعدّل حاجة تخصه هو', async () => {
  bad(await call(U.t_hr, 'hrProfileSave', { user_id: 't_hr', monthly_salary: 99999 }), /بنفسك/);
  bad(await call(U.t_hr, 'hrRecordSave', { user_id: 't_hr', check_in: M1 + '-02T09:00', check_out: M1 + '-02T17:00', reason: 'تجربة' }), /بنفسك/);
  bad(await call(U.t_hr, 'hrAdjustSave', { user_id: 't_hr', kind: 'bonus', amount: 500, reason: 'مكافأة لنفسي' }), /بنفسك/);
  bad(await call(U.t_hr, 'hrLeaveSave', { user_id: 't_hr', kind: 'annual', date_from: M1 + '-02' }), /بنفسك/);
  bad(await call(U.t_hr, 'hrAdvanceSave', { user_id: 't_hr', amount: 500 }), /بنفسك/);
});

test('التعديل الإداري: سبب إجباري، مفيش أوقات في المستقبل، وبيتسجل قبل/بعد', async () => {
  bad(await call(U.t_hr, 'hrRecordSave', { user_id: 't_cash', check_in: M1 + '-02T09:00', check_out: M1 + '-02T17:00' }), /سبب/);
  bad(await call(U.t_hr, 'hrRecordSave', { user_id: 't_cash', check_in: '2099-01-01T09:00', reason: 'غلط' }), /لسه مجاش/);
  bad(await call(U.t_hr, 'hrRecordSave', { user_id: 't_cash', check_in: M1 + '-02T17:00', check_out: M1 + '-02T09:00', reason: 'غلط' }), /بعد وقت الحضور/);
  const r = okd(await call(U.t_hr, 'hrRecordSave', { user_id: 't_cash', check_in: M1 + '-02T09:00', check_out: M1 + '-02T17:00', reason: 'نسي يسجل' }));
  const e = okd(await call(U.t_hr, 'hrRecordSave', { id: r.record.id, check_in: M1 + '-02T09:20', check_out: M1 + '-02T17:00', reason: 'تصحيح ميعاد الحضور' }));
  assert.equal(e.record.in, M1 + '-02 09:20');
  const log = await tx((q) => q("select details from mc_activitylogs where entity = 'hr' and details->>'op' = 'hrRecordSave' order by created_at desc, log_id desc limit 1"));
  assert.equal(log[0].details.before.in, M1 + '-02 09:00'); assert.equal(log[0].details.after.in, M1 + '-02 09:20');
  assert.equal(log[0].details.reason, 'تصحيح ميعاد الحضور'); assert.equal(log[0].details.by, 'موظف t_hr');
  const del = okd(await call(U.t_hr, 'hrRecordDelete', { id: r.record.id, reason: 'تسجيل متكرر' }));
  assert.equal(del.done, true);
});

// شهر كامل في الماضي: حضور كل أيام العمل 9-5 ما عدا أول يوم عمل (غياب) وتاني يوم (تأخير 30 دقيقة)
async function fillMonth(month, uid) {
  const days = monthDays(month).filter((d) => dowOf(d) !== 5);
  for (let i = 1; i < days.length; i++) {
    okd(await call(U.t_owner, 'hrRecordSave', { user_id: uid, check_in: days[i] + 'T' + (i === 1 ? '09:30' : '09:00'), check_out: days[i] + 'T17:00', reason: 'بيانات اختبار' }));
  }
  return days;
}

test('الرواتب: الحساب مطابق للمعادلات، والسلفة بتتقسط على الشهور', async () => {
  okd(await call(U.t_hr, 'hrAdvanceSave', { user_id: 't_cash', amount: 1000, installment: 400, start_month: M3, given_on: M3 + '-01', note: 'سلفة' }));
  okd(await call(U.t_hr, 'hrConfigSave', { config: { late: { mode: 'per_minute', value: 2 }, absence: { mode: 'days', value: 1 } } }));
  for (const m of [M3, M2, M1]) await fillMonth(m, 't_cash');
  okd(await call(U.t_hr, 'hrAdjustSave', { user_id: 't_cash', kind: 'bonus', amount: 250, reason: 'مكافأة تميز', day: M1 + '-10' }));
  // حساب يدوي بنفس المحرك للمقارنة
  const p3 = okd(await call(U.t_hr, 'hrPayroll', { month: M3 }));
  const row3 = p3.rows.find((r) => r.user_id === 't_cash');
  const days = monthDays(M3).length;
  assert.equal(row3.payslip.day_rate, Math.round(6000 / days * 100) / 100);
  assert.equal(row3.summary.absent_days, 1); assert.equal(row3.summary.late_minutes, 30);
  assert.equal(row3.payslip.deductions.find((x) => x.code === 'late').amount, 60);
  assert.equal(row3.payslip.advances_total, 400);
  const expNet = Math.round((6000 - 6000 / days - 60 - 400) * 100) / 100;
  assert.equal(row3.payslip.net, expNet);
  okd(await call(U.t_hr, 'hrApprove', { month: M3 }));
  okd(await call(U.t_hr, 'hrApprove', { month: M2 }));
  const p1 = okd(await call(U.t_hr, 'hrPayroll', { month: M1 }));
  const row1 = p1.rows.find((r) => r.user_id === 't_cash');
  assert.equal(row1.payslip.advances_total, 200); // 1000 − 400 − 400
  assert.equal(row1.payslip.earnings.find((x) => x.code === 'bonus').amount, 250);
});

test('الشهر الحالي مينفعش يتعتمد قبل ما يخلص', async () => {
  bad(await call(U.t_hr, 'hrApprove', { month: CUR }), /لسه مخلصش/);
});

test('بعد الاعتماد: الشهر مقفول وكشف الراتب ثابت', async () => {
  okd(await call(U.t_hr, 'hrApprove', { month: M1 }));
  bad(await call(U.t_hr, 'hrApprove', { month: M1 }), /معتمدة بالفعل/);
  bad(await call(U.t_owner, 'hrRecordSave', { user_id: 't_cash', check_in: M1 + '-03T08:00', check_out: M1 + '-03T09:00', reason: 'تعديل بعد القفل' }), /مقفولة/);
  bad(await call(U.t_hr, 'hrAdjustSave', { user_id: 't_cash', kind: 'deduction', amount: 50, reason: 'بعد القفل', day: M1 + '-20' }), /مقفولة/);
  bad(await call(U.t_hr, 'hrLeaveSave', { user_id: 't_cash', kind: 'sick', date_from: M1 + '-20' }), /مقفولة/);
  bad(await call(U.t_hr, 'hrHolidaySave', { day: M1 + '-21', name: 'عطلة' }), /مقفولة/);
  const tryQ = async (text) => { try { await tx((q) => q(text)); return 'ok'; } catch (e) { return String(e.message); } };
  assert.match(await tryQ(`update mc_hr_payslips set net = net + 1000 where month = '${M1}'`), /HR_PAYSLIP_LOCKED/);
  assert.match(await tryQ(`delete from mc_hr_payslips where month = '${M1}'`), /HR_PAYSLIP_LOCKED/);
  assert.match(await tryQ(`select set_config('cs.hr_admin', '1', true); delete from mc_hr_attendance where work_date between '${M1}-01' and '${M1}-28'`), /HR_MONTH_CLOSED/);
  // الموظف بيشوف كشفه المعتمد
  const me = okd(await call(U.t_cash, 'hrMe', { month: M1 }));
  assert.equal(me.payslip_final, true); assert.ok(me.payslip.net > 0);
  assert.ok(me.payslip.deductions.every((x) => x.date && x.reason && x.amount > 0));
});

test('الصرف: مينفعش يعدي المتبقي، ومينفعش تصرف لنفسك', async () => {
  const p = okd(await call(U.t_hr, 'hrPayroll', { month: M1 }));
  const net = p.rows.find((r) => r.user_id === 't_cash').payslip.net;
  bad(await call(U.t_hr, 'hrPayout', { month: M1, user_id: 't_cash', amount: net + 1 }), /أكبر من المتبقي/);
  const a = okd(await call(U.t_hr, 'hrPayout', { month: M1, user_id: 't_cash', amount: 1000 }));
  assert.equal(a.remaining, Math.round((net - 1000) * 100) / 100);
  bad(await call(U.t_hr, 'hrPayout', { month: M1, user_id: 't_hr', amount: 10 }), /بنفسك/);
  bad(await call(U.t_hr, 'hrPayout', { month: CUR, user_id: 't_cash', amount: 10 }), /اعتمد/);
  const b = okd(await call(U.t_view, 'hrBoard', { month: M1 }));
  assert.equal(b.money, false);
  const b2 = okd(await call(U.t_hr, 'hrBoard', { month: M1 }));
  assert.equal(b2.monthly.totals.paid, 1000); assert.equal(b2.monthly.closed, true);
});

test('التعديل الإداري بعد الاعتماد وإعادة الفتح: صاحب المحل بس، وبسبب', async () => {
  assert.equal((await call(U.t_hr, 'hrAmend', { month: M1, user_id: 't_cash', kind: 'bonus', amount: 100, reason: 'تصحيح' })).denied, 'owner');
  assert.equal((await call(U.t_hr, 'hrReopen', { month: M1, reason: 'غلط' })).denied, 'owner');
  bad(await call(U.t_owner, 'hrAmend', { month: M1, user_id: 't_cash', kind: 'bonus', amount: 100 }), /سبب/);
  const before = okd(await call(U.t_owner, 'hrPayroll', { month: M1 })).rows.find((r) => r.user_id === 't_cash').payslip.net;
  const a = okd(await call(U.t_owner, 'hrAmend', { month: M1, user_id: 't_cash', kind: 'deduction', amount: 75.5, reason: 'عجز في الخزنة' }));
  assert.equal(a.net, Math.round((before - 75.5) * 100) / 100);
  const slip = okd(await call(U.t_cash, 'hrMe', { month: M1 })).payslip;
  assert.match(slip.deductions.slice(-1)[0].reason, /تعديل إداري بعد الاعتماد: عجز في الخزنة/);
  const money = okd(await call(U.t_hr, 'hrMoney', { month: M1 }));
  const amendRow = money.adjustments.find((x) => x.after_close);
  bad(await call(U.t_hr, 'hrAdjustDelete', { id: amendRow.id }), /مقفولة|متتمسحش|مينفعش/);
  bad(await call(U.t_owner, 'hrReopen', { month: M1 }), /سبب/);
  okd(await call(U.t_owner, 'hrReopen', { month: M1, reason: 'مراجعة الحسابات' }));
  okd(await call(U.t_owner, 'hrRecordSave', { user_id: 't_cash', check_in: M1 + '-03T08:00', check_out: M1 + '-03T08:30', reason: 'بعد إعادة الفتح' }));
  const log = await tx((q) => q("select action, details from mc_activitylogs where entity = 'hr' and details->>'op' in ('hrAmend', 'hrReopen') order by created_at"));
  assert.deepEqual(log.map((l) => l.action), ['تعديل إداري على راتب معتمد', 'إعادة فتح رواتب شهر']);
  assert.equal(log[1].details.reason, 'مراجعة الحسابات');
});

test('تسجيل مفتوح قديم في شهر معتمد مبيمنعش الموظف يسجل حضور (بيتقفل «نسيان انصراف» بس)', async () => {
  await tx(async (q) => {
    await q("select set_config('cs.hr_admin', '1', true), set_config('cs.hr_override', '1', true)");
    await q(`insert into mc_hr_attendance (user_id, work_date, check_in, source) values ('t_hr', $1::date, ($1 || ' 09:00')::timestamp at time zone 'Africa/Cairo', 'admin')`, [M2 + '-10']);
  });
  const a = okd(await call(U.t_hr, 'hrCheckIn'));
  assert.ok(a.in);
  const r = await tx((q) => q(`select missing_out, check_out from mc_hr_attendance where user_id = 't_hr' and work_date = $1::date`, [M2 + '-10']));
  assert.equal(r[0].missing_out, true); assert.equal(r[0].check_out, null);
  // ومع ذلك أي تعديل تاني على الشهر المقفول لسه ممنوع
  const tryQ = async (text) => { try { await tx((q) => q(text)); return 'ok'; } catch (e) { return String(e.message); } };
  assert.match(await tryQ(`update mc_hr_attendance set missing_out = false where user_id = 't_hr' and work_date = '${M2}-10'`), /HR_MONTH_CLOSED|HR_TAMPER/);
});

test('لوحة الحضور اليومية: الموجودين دلوقتي والغياب', async () => {
  const b = okd(await call(U.t_owner, 'hrBoard'));
  assert.equal(b.daily.employees, 3);
  assert.ok(b.daily.in_now >= 3); // t_cash و t_cash2 و t_hr سجلوا حضور ولسه مسجلوش انصراف
  const t = b.daily.rows.find((r) => r.user_id === 't_cash');
  assert.equal(t.open, true);
});

test('تقرير الموظف: الرواتب بتظهر بس لصلاحية الرواتب', async () => {
  await sql.unsafe(`set search_path to ${SCHEMA}`);
  await tx((q) => storePerms(q, 't_view', ['hr.view', 'hr.reports'], 'test'));
  U.t_view = await tx(async (q) => withPerms(q, (await q("select * from mc_adminusers where user_id = 't_view'"))[0]));
  const r = okd(await call(U.t_view, 'hrReport', { user_id: 't_cash', month: M2 }));
  assert.equal(r.payslip, undefined); assert.ok(r.days.length > 20); assert.equal(r.summary.absent_days, 1);
  const r2 = okd(await call(U.t_hr, 'hrReport', { user_id: 't_cash', month: M2 }));
  assert.ok(r2.payslip.net > 0); assert.equal(r2.closed, true);
});

test('الإجازات: تداخل الفترات ممنوع، والإجازة المدفوعة مش غياب', async () => {
  const d = monthDays(CUR).filter((x) => dowOf(x) !== 5);
  okd(await call(U.t_hr, 'hrLeaveSave', { user_id: 't_cash2', kind: 'annual', date_from: d[0], date_to: d[0] }));
  bad(await call(U.t_hr, 'hrLeaveSave', { user_id: 't_cash2', kind: 'sick', date_from: d[0], date_to: d[0] }), /نفس الفترة/);
  const l = okd(await call(U.t_hr, 'hrLeaves', {}));
  assert.ok(l.balances.find((b) => b.user_id === 't_cash2').used >= 1);
});

test('الموظف ميقدرش يسجل من بره شبكة المحل لو صاحب المحل قفلها', async () => {
  okd(await call(U.t_owner, 'hrConfigSave', { config: { allowed_ips: '41.1.1.1' } }));
  bad(await call(U.t_cash, 'hrCheckOut', {}, { ip: '10.0.0.5' }), /شبكة المحل/);
  okd(await call(U.t_owner, 'hrConfigSave', { config: { allowed_ips: '' } }));
});

test('قفل الاتصال', async () => { await sql.end(); });
