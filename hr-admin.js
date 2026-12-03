/* Cake Shop — الموظفين: الحضور والانصراف والرواتب (HR & Attendance & Payroll) في لوحة التحكم.
 *   - viewMyTime: شاشة الموظف (أي موظف داخل بحسابه): Check In / Check Out، سجله، إحصائيات الشهر، وكشف راتبه هو بس.
 *   - viewHR: شاشة الإدارة: لوحة الحضور، سجل الحضور، الموظفين والجداول، الإجازات، السلف والإضافات، الرواتب، التقارير، الإعدادات.
 * كل الحسابات والأوقات والصلاحيات من السيرفر (server/hr.js + server/hr-calc.js). الصفحة دي بتعرض وبتبعت طلبات بس،
 * والموظف مبيبعتش أي وقت خالص: وقت الحضور والانصراف بيتسجل من ساعة السيرفر. */
(function () {
  var CSS = [
    '.hr-clock{font-family:Inter,system-ui,sans-serif;font-size:44px;font-weight:800;letter-spacing:1px;text-align:center;direction:ltr;margin:4px 0}',
    '.hr-date{text-align:center;color:var(--muted);font-weight:700}',
    '.hr-state{text-align:center;margin:10px 0 14px;font-weight:700}',
    '.hr-big{display:block;width:100%;max-width:420px;margin:0 auto;border:0;border-radius:22px;padding:22px 16px;font:inherit;font-size:24px;font-weight:800;color:#fff;cursor:pointer;box-shadow:0 14px 30px -14px rgba(0,0,0,.45)}',
    '.hr-big.in{background:linear-gradient(135deg,#10B981,#059669)}.hr-big.out{background:linear-gradient(135deg,#EC5B9C,#BE185D)}.hr-big:disabled{opacity:.6;cursor:default}',
    '.hr-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.hr-tabs button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:7px 13px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;color:var(--text)}',
    '.hr-tabs button.on{background:#211020;color:#fff;border-color:#211020}',
    '.hr-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:10px}.hr-bar>div{flex:1 1 150px}.hr-bar .btn{flex:0 0 auto}',
    '.hr-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin-bottom:12px}',
    '.hr-kpis .k{background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 12px}.hr-kpis .k span{display:block;font-size:12.5px;color:var(--muted);font-weight:700}.hr-kpis .k b{font-size:20px}',
    '.hr-kpis .k.red b{color:#DC2626}.hr-kpis .k.green b{color:#059669}.hr-kpis .k.gold b{color:#B45309}',
    '.hr-slip{border:1px solid var(--line);border-radius:14px;background:#fff;padding:10px 12px}',
    '.hr-slip h3{margin:10px 0 4px;font-size:15px}.hr-slip .ln{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px dashed var(--line);font-size:14px}',
    '.hr-slip .ln small{display:block;color:var(--muted)}.hr-slip .tot{display:flex;justify-content:space-between;font-weight:800;font-size:18px;padding-top:8px}',
    '.hr-days{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:8px 0}.hr-days div{border-radius:8px;padding:4px 2px;text-align:center;font-size:11.5px;background:#F1F5F9;color:#334155;min-height:38px}',
    '.hr-days .absent{background:#FEE2E2;color:#B91C1C}.hr-days .late{background:#FEF3C7;color:#92400E}.hr-days .present{background:#D1FAE5;color:#047857}.hr-days .missing{background:#FFE4E6;color:#BE123C}',
    '.hr-days .leave,.hr-days .holiday{background:#E0E7FF;color:#3730A3}.hr-days .in{background:#CCFBF1;color:#0F766E}.hr-days .off,.hr-days .future,.hr-days .not_employed{opacity:.55}',
    '.hr-sched{display:grid;grid-template-columns:70px 70px 1fr 1fr 80px;gap:6px;align-items:center;font-size:13px;margin-bottom:6px}.hr-sched input{padding:8px;direction:ltr}',
    '.hr-days7{display:flex;flex-wrap:wrap;gap:6px}.hr-days7 label{border:1px solid var(--line);border-radius:10px;padding:5px 9px;display:flex;gap:5px;align-items:center;font-size:13px;cursor:pointer}',
    '.hr-days7 input{width:auto}',
    '.hr-note{font-size:12.5px;color:var(--muted);margin:2px 0 8px}',
    '.tbl td.l, .tbl th.l{direction:ltr;text-align:right;white-space:nowrap}',
    '@media print{.hr-noprint{display:none!important}}'
  ].join('\n');
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var DOW = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  var STATUS = { present: ['حاضر', 'green'], late: ['متأخر', 'gold'], absent: ['غياب', 'red'], missing: ['نسي الانصراف', 'red'], 'in': ['في الشغل دلوقتي', 'green'],
    pending: ['لسه', 'gray'], leave: ['إجازة', ''], holiday: ['عطلة', ''], off: ['راحة', 'gray'], flex: ['دوام مرن', 'gray'], future: ['—', 'gray'], not_employed: ['قبل التعيين', 'gray'] };
  var KIND = { annual: 'سنوية', sick: 'مرضية', official: 'رسمية', unpaid: 'بدون أجر', other: 'أخرى' };
  var METHOD = { cash: 'كاش', vodafone_cash: 'فودافون كاش', instapay: 'إنستاباي', bank: 'تحويل بنكي', other: 'أخرى' };

  function sh(action, payload) {
    return api('shopAdmin', SESSION, action, payload || {}).catch(function (e) {
      if (e.code === 'SESSION_EXPIRED' || e.message === 'SESSION_EXPIRED') { SESSION = ''; store('mc_admin_sess', null); showLogin('انتهت الجلسة، سجّل الدخول مرة أخرى'); throw new Error('انتهت الجلسة'); }
      throw e;
    });
  }
  function hmTxt(min) { min = Math.round(min || 0); var h = Math.floor(min / 60), m = min % 60; return h ? h + 'س' + (m ? ' ' + m + 'د' : '') : m + 'د'; }
  function tm(local) { return local ? String(local).slice(11, 16) : ''; }
  function dshort(ymd) { if (!ymd) return ''; var x = new Date(ymd.slice(0, 10) + 'T12:00:00Z'); return isNaN(x) ? ymd : x.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function monthName(m) { var x = new Date(m + '-15T12:00:00Z'); return isNaN(x) ? m : x.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' }); }
  function stB(s) { var x = STATUS[s] || [s, 'gray']; return badge(x[0], x[1]); }
  function m2(n) { return money(Math.round((Number(n) || 0) * 100) / 100); }
  function kpis(list) { return '<div class="hr-kpis">' + list.map(function (k) { return '<div class="k ' + (k[2] || '') + '"><span>' + k[0] + '</span><b>' + k[1] + '</b></div>'; }).join('') + '</div>'; }
  function opt(v, t, sel) { return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(t) + '</option>'; }
  function monthInput(id, val) { return '<input type="month" id="' + id + '" value="' + esc(val) + '" style="direction:ltr">'; }
  function errBox(v, e) { v.innerHTML = '<div class="err">' + esc(e.message || e) + '</div>'; }
  function twice(btn, fn) {
    if (btn.dataset.armed) { delete btn.dataset.armed; clearTimeout(btn._t); btn.innerHTML = btn.dataset.orig; fn(); return; }
    btn.dataset.armed = '1'; btn.dataset.orig = btn.innerHTML; btn.innerHTML = '⚠️ اضغط تاني للتأكيد';
    btn._t = setTimeout(function () { delete btn.dataset.armed; btn.innerHTML = btn.dataset.orig; }, 5000);
  }
  function curMonth() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

  /* ---------- كشف الراتب (مشترك بين الموظف والإدارة والتقارير) ---------- */
  function slipHtml(P, paid, remaining, final) {
    if (!P) return '<div class="empty">مفيش كشف راتب</div>';
    var ln = function (a, b, c, cls) { return '<div class="ln"><div>' + a + (c ? '<small>' + c + '</small>' : '') + '</div><b class="' + (cls || '') + '">' + b + '</b></div>'; };
    return '<div class="hr-slip">' +
      '<div class="small muted">' + (P.pay_type === 'hourly' ? 'أجر بالساعة: ' + m2(P.hour_rate) + ' للساعة' : 'راتب شهري: ' + m2(P.monthly_salary) + ' · أجر اليوم ' + m2(P.day_rate) + ' · أجر الساعة ' + m2(P.hour_rate)) +
      (final ? ' · ' + badge('معتمد ومقفول', 'green') : ' · ' + badge('تقديري لحد النهارده', 'gold')) + '</div>' +
      '<h3>المستحقات</h3>' + P.earnings.map(function (e) { return ln(esc(e.label), m2(e.amount), e.date ? dshort(e.date) : '', 'pos'); }).join('') +
      '<h3>الخصومات</h3>' + (P.deductions.length ? P.deductions.map(function (e) { return ln(esc(e.reason), '−' + m2(e.amount), dshort(e.date), 'neg'); }).join('') : '<div class="small muted">مفيش خصومات 👏</div>') +
      (P.advances.length ? '<h3>أقساط السلف</h3>' + P.advances.map(function (e) { return ln(esc(e.reason), '−' + m2(e.amount), 'المتبقي بعد القسط: ' + m2(e.remaining_after), 'neg'); }).join('') : '') +
      '<div class="ln" style="border:0;padding-top:8px"><span>إجمالي المستحقات</span><b>' + m2(P.gross) + '</b></div>' +
      '<div class="ln" style="border:0"><span>إجمالي الخصومات</span><b class="neg">−' + m2(P.deductions_total) + '</b></div>' +
      (P.advances_total ? '<div class="ln" style="border:0"><span>السلف</span><b class="neg">−' + m2(P.advances_total) + '</b></div>' : '') +
      '<div class="tot"><span>صافي الراتب</span><span>' + m2(P.net) + '</span></div>' +
      (paid !== undefined ? '<div class="small" style="margin-top:4px">المصروف: <b>' + m2(paid) + '</b> · المتبقي: <b>' + m2(remaining) + '</b></div>' : '') + '</div>';
  }
  function calendarHtml(days, month) {
    if (!days || !days.length) return '';
    var first = new Date(month + '-01T12:00:00Z').getUTCDay();
    var cells = '';
    DOW.forEach(function (d) { cells += '<div style="background:transparent;min-height:0;font-weight:800">' + d.slice(0, 3) + '</div>'; });
    for (var i = 0; i < first; i++) cells += '<div style="background:transparent"></div>';
    days.forEach(function (d) {
      var t = d.status === 'present' || d.status === 'late' ? (d.first_in ? tm(d.first_in) : '') : (STATUS[d.status] || [''])[0];
      cells += '<div class="' + esc(d.status) + '" title="' + esc(d.date) + '"><b>' + Number(d.date.slice(8)) + '</b><br>' + esc(t) + '</div>';
    });
    return '<div class="hr-days">' + cells + '</div>';
  }
  function summaryKpis(S) {
    return kpis([['أيام الحضور', fmtNum(S.present_days), 'green'], ['أيام الغياب', fmtNum(S.absent_days), S.absent_days ? 'red' : ''],
      ['مرات التأخير', fmtNum(S.late_count) + (S.late_minutes ? ' <small>(' + hmTxt(S.late_minutes) + ')</small>' : ''), S.late_count ? 'gold' : ''],
      ['انصراف مبكر', fmtNum(S.early_count), S.early_count ? 'gold' : ''], ['نسيان الانصراف', fmtNum(S.missing_count), S.missing_count ? 'red' : ''],
      ['ساعات العمل', hmTxt(S.worked_minutes)], ['الإضافي', hmTxt(S.overtime_minutes)], ['إجازات', fmtNum(S.leave_paid_days + S.leave_unpaid_days)]]);
  }

  /* ================= شاشة الموظف ================= */
  var clockT = null;
  window.viewMyTime = function (v, month) {
    sh('hrMe', { month: month || '' }).then(function (d) { drawMe(v, d); }).catch(function (e) { errBox(v, e); });
  };
  function startClock(el, server) {
    if (clockT) clearInterval(clockT);
    var p = server.time.split(':').map(Number), base = p[0] * 3600 + p[1] * 60 + p[2], t0 = Date.now();
    var tick = function () {
      if (!document.body.contains(el)) { clearInterval(clockT); return; }
      var s = (base + Math.floor((Date.now() - t0) / 1000)) % 86400;
      el.textContent = String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    };
    tick(); clockT = setInterval(tick, 1000);
  }
  function drawMe(v, d) {
    var top = '<div class="card" style="text-align:center"><h2 style="margin:0 0 4px">⏱️ حضوري وانصرافي</h2><div class="hr-date">' + esc(d.name) + ' · ' + esc(dshort(d.server.date)) + '</div>' +
      '<div class="hr-clock" id="hrClock"></div><div class="small muted">الوقت ده من ساعة السيرفر، وهو اللي بيتسجل.</div>';
    if (!d.enrolled) {
      v.innerHTML = top + '<div class="empty" style="margin-top:12px">حسابك لسه مش مسجل في نظام الحضور. كلّم صاحب المحل يفعّله ليك.</div></div>';
      startClock($('#hrClock'), d.server); return;
    }
    var today = d.today;
    var state = d.open ? '✅ مسجّل حضور من الساعة <b style="direction:ltr;unicode-bidi:isolate">' + esc(tm(d.open.in)) + '</b>'
      : today && today.records ? 'سجّلت انصراف النهارده ' + (today.last_out ? 'الساعة <b>' + esc(tm(today.last_out)) + '</b>' : '') : 'لسه مسجّلتش حضور النهارده';
    v.innerHTML = top + '<div class="hr-state">' + state + (d.shift ? '<div class="small muted">دوامك: ' + esc(d.shift) + '</div>' : '') + '</div>' +
      '<button type="button" class="hr-big ' + (d.open ? 'out' : 'in') + '" id="hrPunch">' + (d.open ? '👋 تسجيل انصراف (Check Out)' : '👆 تسجيل حضور (Check In)') + '</button>' +
      (d.ip_locked ? '<div class="small muted" style="margin-top:8px">التسجيل بيشتغل من شبكة الواي فاي بتاعة المحل بس.</div>' : '') + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="hr-bar"><div><label>الشهر</label>' + monthInput('hrMeMonth', d.month) + '</div></div>' +
      (d.summary ? summaryKpis(d.summary) : '') + calendarHtml(d.days, d.month) +
      '<h3 style="margin:14px 0 6px">سجلي</h3>' + recTable(d.records) + '</div>' +
      '<div class="card" style="margin-top:12px"><h2 style="margin:0 0 8px">💰 كشف راتبي — ' + esc(monthName(d.month)) + '</h2>' + slipHtml(d.payslip, d.paid, d.remaining, d.payslip_final) +
      '<p class="hr-note">الخصومات والإضافات بيسجلها صاحب المحل، وأي تعديل بيتسجل بالسبب والتاريخ. لو عندك استفسار كلّم صاحب المحل.</p></div>';
    startClock($('#hrClock'), d.server);
    $('#hrMeMonth').onchange = function () { var x = this.value; if (x) { loading(v); viewMyTime(v, x); } };
    var b = $('#hrPunch');
    b.onclick = function () {
      busy(b, true);
      sh(d.open ? 'hrCheckOut' : 'hrCheckIn', {}).then(function (r) {
        toast(r.stale ? r.message : d.open ? 'تم تسجيل الانصراف ✓ ' + tm(r.out) + (r.worked ? ' · اشتغلت ' + r.worked : '') : 'تم تسجيل الحضور ✓ ' + tm(r.in), !!r.stale);
        viewMyTime(v, d.month);
      }).catch(function (e) { toast(e.message, true); busy(b, false); });
    };
  }
  function recTable(rows) {
    if (!rows || !rows.length) return '<div class="empty">مفيش تسجيلات في الشهر ده</div>';
    return '<div class="tblwrap"><table class="tbl"><tr><th>اليوم</th><th>حضور</th><th>انصراف</th><th>ملاحظة</th></tr>' + rows.slice().reverse().map(function (r) {
      return '<tr><td>' + esc(dshort(r.work_date)) + '</td><td class="l">' + esc(tm(r['in'])) + '</td><td class="l">' + (r.out ? esc(tm(r.out)) + (r.out.slice(0, 10) !== r['in'].slice(0, 10) ? ' <small>(+1)</small>' : '') : r.missing ? badge('نسي الانصراف', 'red') : badge('مفتوح', 'green')) + '</td>' +
        '<td class="small"' + (r.reason ? ' title="' + esc(r.reason) + '"' : '') + '>' + (r.edited ? '✏️ معدّل' : r.source === 'admin' ? 'إداري' : '') + '</td></tr>';
    }).join('') + '</table></div>';
  }

  /* ================= شاشة الإدارة ================= */
  var SETUP = null, TAB = '', HRM = '';
  var TABS = [
    ['board', '📊 لوحة الحضور', function (c) { return c.view; }],
    ['records', '🕘 سجل الحضور', function (c) { return c.view || c.edit; }],
    ['staff', '👥 الموظفين والجداول', function (c) { return c.settings || c.salaries; }],
    ['leaves', '🌴 الإجازات والعطلات', function (c) { return c.leaves || c.view; }],
    ['money', '💵 السلف والإضافات', function (c) { return c.advances || c.salaries; }],
    ['payroll', '🧾 الرواتب', function (c) { return c.salaries || c.payroll; }],
    ['reports', '📑 التقارير', function (c) { return c.reports; }],
    ['settings', '⚙️ الإعدادات', function (c) { return c.settings; }]
  ];
  window.viewHR = function (v) {
    sh('hrSetup').then(function (s) {
      SETUP = s; HRM = HRM || curMonth();
      var tabs = TABS.filter(function (t) { return t[2](s.can); });
      if (GO_OPT.tab) { TAB = GO_OPT.tab; GO_OPT.tab = ''; }
      if (!tabs.some(function (t) { return t[0] === TAB; })) TAB = tabs.length ? tabs[0][0] : '';
      v.innerHTML = '<div class="hr-tabs hr-noprint">' + tabs.map(function (t) { return '<button type="button" data-t="' + t[0] + '"' + (t[0] === TAB ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div><div id="hrBody"></div>';
      $all('[data-t]', v).forEach(function (b) { b.onclick = function () { TAB = b.dataset.t; $all('[data-t]', v).forEach(function (x) { x.classList.toggle('on', x === b); }); tab(); }; });
      tab();
    }).catch(function (e) { errBox(v, e); });
  };
  function tab() {
    var b = $('#hrBody'); if (!b) return; loading(b);
    ({ board: tBoard, records: tRecords, staff: tStaff, leaves: tLeaves, money: tMoney, payroll: tPayroll, reports: tReports, settings: tSettings }[TAB] || function (x) { x.innerHTML = '<div class="empty">ملكش صلاحية على أي جزء هنا</div>'; })(b);
  }
  function reloadSetup() { return sh('hrSetup').then(function (s) { SETUP = s; }); }
  function staffOpts(sel, onlyEnrolled, withAll) {
    return (withAll ? '<option value="">كل الموظفين</option>' : '<option value="">— اختار الموظف —</option>') + SETUP.staff.filter(function (u) { return !onlyEnrolled || (u.has_profile && u.enabled); })
      .map(function (u) { return opt(u.user_id, u.name + (u.user_id === SETUP.me ? ' (انت)' : '') + (u.active ? '' : ' — موقوف'), sel); }).join('');
  }

  /* ---------- لوحة الحضور ---------- */
  function tBoard(b, date) {
    sh('hrBoard', { date: date || '', month: HRM }).then(function (d) {
      var D = d.daily, M = d.monthly, T = M.totals;
      b.innerHTML = '<div class="card"><div class="hr-bar"><div><label>اليوم</label><input type="date" id="hbDate" value="' + esc(D.date) + '" style="direction:ltr"></div>' +
        '<div style="flex:0 0 auto"><button class="btn ghost sm" id="hbRef" type="button">🔄 تحديث</button></div></div>' +
        '<h2 style="margin:0 0 8px">ملخص يوم ' + esc(dshort(D.date)) + (D.date === d.today ? ' <span class="small muted">(دلوقتي ' + esc(d.time.slice(0, 5)) + ')</span>' : '') + '</h2>' +
        kpis([['عدد الموظفين', fmtNum(D.employees)], ['حضروا', fmtNum(D.present), 'green'], ['في الشغل دلوقتي', fmtNum(D.in_now), 'green'], ['متأخرين', fmtNum(D.late), D.late ? 'gold' : ''],
          ['غياب', fmtNum(D.absent), D.absent ? 'red' : ''], ['نسيوا الانصراف', fmtNum(D.missing), D.missing ? 'red' : ''], ['إجازة / عطلة', fmtNum(D.leave)], ['لسه مجوش', fmtNum(D.pending)]]) +
        (D.rows.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>الدوام</th><th>الحالة</th><th>حضور</th><th>انصراف</th><th>تأخير</th><th>ساعات</th></tr>' + D.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td class="small">' + esc(r.shift) + '</td><td>' + stB(r.status) + (r.leave ? ' <span class="small">' + esc(KIND[r.leave.kind] || '') + '</span>' : '') + (r.holiday ? ' <span class="small">' + esc(r.holiday.name) + '</span>' : '') + '</td>' +
            '<td class="l">' + esc(tm(r.first_in)) + '</td><td class="l">' + esc(tm(r.last_out)) + '</td><td>' + (r.late ? '<b class="neg">' + hmTxt(r.late) + '</b>' : '') + '</td><td>' + (r.worked ? hmTxt(r.worked) : '') + '</td></tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش موظفين مفعّلين في نظام الحضور. فعّلهم من «الموظفين والجداول».</div>') + '</div>' +
        '<div class="card" style="margin-top:12px"><div class="hr-bar"><div><label>الشهر</label>' + monthInput('hbMonth', M.month) + '</div></div>' +
        '<h2 style="margin:0 0 8px">ملخص شهر ' + esc(monthName(M.month)) + ' ' + (M.closed ? badge('الرواتب معتمدة', 'green') : badge('مفتوح', 'gold')) + '</h2>' +
        kpis([['عدد الموظفين', fmtNum(M.employees)], ['أيام حضور', fmtNum(T.present_days), 'green'], ['أيام غياب', fmtNum(T.absent_days), T.absent_days ? 'red' : ''],
          ['مرات تأخير', fmtNum(T.late_count), T.late_count ? 'gold' : ''], ['نسيان انصراف', fmtNum(T.missing_count), T.missing_count ? 'red' : ''], ['ساعات العمل', hmTxt(T.worked_minutes)], ['الإضافي', hmTxt(T.overtime_minutes)]].concat(d.money ? [
          ['إجمالي الأجور', m2(T.gross)], ['إجمالي الخصومات', m2(T.deductions), 'red'], ['السلف', m2(T.advances)], ['صافي المستحق', m2(T.net), 'green'], ['تم صرفه', m2(T.paid)], ['المتبقي', m2(T.remaining), T.remaining > 0 ? 'gold' : '']] : [])) +
        (M.rows.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>حضور</th><th>غياب</th><th>تأخير</th><th>نسيان</th><th>ساعات</th><th>إضافي</th>' + (d.money ? '<th>الصافي</th><th>المصروف</th><th>المتبقي</th>' : '') + '</tr>' +
          M.rows.map(function (r) {
            var S = r.summary;
            return '<tr><td>' + esc(r.name) + '</td><td>' + S.present_days + '</td><td class="' + (S.absent_days ? 'neg' : '') + '">' + S.absent_days + '</td><td>' + S.late_count + '</td><td>' + S.missing_count + '</td><td>' + hmTxt(S.worked_minutes) + '</td><td>' + hmTxt(S.overtime_minutes) + '</td>' +
              (d.money ? '<td><b>' + (r.net !== undefined ? m2(r.net) : '') + '</b></td><td>' + (r.paid !== undefined ? m2(r.paid) : '') + '</td><td>' + (r.remaining !== undefined ? m2(r.remaining) : '') + '</td>' : '') + '</tr>';
          }).join('') + '</table></div>' : '') + '</div>';
      $('#hbDate').onchange = function () { if (this.value) { loading(b); tBoard(b, this.value); } };
      $('#hbMonth').onchange = function () { if (this.value) { HRM = this.value; loading(b); tBoard(b, D.date); } };
      $('#hbRef').onclick = function () { loading(b); tBoard(b, D.date); };
    }).catch(function (e) { errBox(b, e); });
  }

  /* ---------- سجل الحضور ---------- */
  var RECU = '';
  function tRecords(b) {
    sh('hrRecords', { month: HRM, user_id: RECU }).then(function (d) {
      var canEdit = d.can_edit && !d.closed;
      b.innerHTML = '<div class="card"><div class="hr-bar"><div><label>الشهر</label>' + monthInput('hrMonth', d.month) + '</div><div><label>الموظف</label><select id="hrU">' + staffOpts(RECU, false, true) + '</select></div>' +
        (canEdit ? '<button class="btn sm" id="hrAdd" type="button">+ تسجيل يدوي</button>' : '') + '</div>' +
        (d.closed ? '<div class="okmsg" style="margin-bottom:8px">🔒 رواتب الشهر ده معتمدة، فالسجلات مقفولة. أي تعديل لازم «إعادة فتح الشهر» من صاحب المحل.</div>' : '') +
        '<p class="hr-note">الأوقات متسجلة من ساعة السيرفر. أي تعديل إداري لازم سبب، وبيتسجل في «سجل العمليات» بالقيمة قبل وبعد واسم اللي عدّل.</p>' +
        (d.records.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>اليوم</th><th>حضور</th><th>انصراف</th><th>المدة</th><th>ملاحظات</th>' + (canEdit ? '<th></th>' : '') + '</tr>' +
          d.records.map(function (r) {
            var dur = r.out ? hmTxt((new Date(r.out.replace(' ', 'T')) - new Date(r['in'].replace(' ', 'T'))) / 60000) : '';
            return '<tr><td>' + esc(r.name) + '</td><td>' + esc(dshort(r.work_date)) + '</td><td class="l">' + esc(tm(r['in'])) + '</td><td class="l">' + (r.out ? esc(tm(r.out)) + (r.out.slice(0, 10) !== r['in'].slice(0, 10) ? ' <small>(+1)</small>' : '') : r.missing ? badge('نسي الانصراف', 'red') : badge('مفتوح', 'green')) + '</td>' +
              '<td>' + dur + '</td><td class="small">' + (r.source === 'admin' ? 'تسجيل إداري · ' : '') + (r.edited_by ? '✏️ ' + esc(r.edited_by) + ' ' + esc(r.edited_at || '') + (r.edit_reason ? ': ' + esc(r.edit_reason) : '') : '') + (r.in_ip ? ' <span class="muted">IP ' + esc(r.in_ip) + '</span>' : '') + '</td>' +
              (canEdit ? '<td style="white-space:nowrap"><button class="btn ghost sm" type="button" data-e="' + esc(r.id) + '">تعديل</button></td>' : '') + '</tr>';
          }).join('') + '</table></div>' : '<div class="empty">مفيش تسجيلات</div>') + '</div>';
      $('#hrMonth').onchange = function () { if (this.value) { HRM = this.value; loading(b); tRecords(b); } };
      $('#hrU').onchange = function () { RECU = this.value; loading(b); tRecords(b); };
      if ($('#hrAdd')) $('#hrAdd').onclick = function () { recEdit(b, null); };
      $all('[data-e]', b).forEach(function (x) { x.onclick = function () { recEdit(b, d.records.filter(function (r) { return r.id === x.dataset.e; })[0]); }; });
    }).catch(function (e) { errBox(b, e); });
  }
  function recEdit(b, r) {
    var loc = function (s) { return s ? s.slice(0, 16).replace(' ', 'T') : ''; };
    var body = modal(r ? '✏️ تعديل تسجيل حضور' : '+ تسجيل حضور يدوي',
      (r ? '<p><b>' + esc(r.name) + '</b></p>' : '<label>الموظف</label><select id="reU">' + staffOpts(RECU, true) + '</select>') +
      '<div class="row"><div><label>وقت الحضور</label><input type="datetime-local" id="reIn" value="' + esc(loc(r && r['in'])) + '" style="direction:ltr"></div>' +
      '<div><label>وقت الانصراف (فاضي = لسه مسجلش)</label><input type="datetime-local" id="reOut" value="' + esc(loc(r && r.out)) + '" style="direction:ltr"></div></div>' +
      '<label>سبب التعديل (إجباري)</label><input id="reWhy" maxlength="300" placeholder="مثلاً: نسي يسجل انصراف، كلّمني الساعة 5">' +
      '<div id="reErr"></div><div class="row" style="margin-top:12px"><button class="btn" id="reOk" type="button">حفظ</button>' + (r ? '<button class="btn ghost" id="reDel" type="button" style="color:#B91C1C">حذف التسجيل</button>' : '') + '</div>');
    var done = function () { closeModal(); toast('تم الحفظ ✓ واتسجل في سجل العمليات'); tRecords(b); };
    var fail = function (btn) { return function (e) { $('#reErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }; };
    $('#reOk').onclick = function () {
      var btn = this; busy(btn, true);
      sh('hrRecordSave', { id: r ? r.id : '', user_id: r ? r.user_id : $('#reU').value, check_in: $('#reIn').value, check_out: $('#reOut').value, reason: $('#reWhy').value }).then(done).catch(fail(btn));
    };
    if ($('#reDel')) $('#reDel').onclick = function () {
      var btn = this;
      twice(btn, function () { busy(btn, true); sh('hrRecordDelete', { id: r.id, reason: $('#reWhy').value }).then(done).catch(fail(btn)); });
    };
  }

  /* ---------- الموظفين والجداول + الورديات ---------- */
  function tStaff(b) {
    var c = SETUP.can;
    var shiftName = function (id) { var s = SETUP.shifts.filter(function (x) { return x.id === id; })[0]; return s ? s.name : ''; };
    var def = SETUP.config.default_shift_id;
    b.innerHTML = '<div class="card"><h2 style="margin:0 0 6px">👥 الموظفين في نظام الحضور</h2><p class="hr-note">دي نفس حسابات الموظفين اللي في «الموظفون»، مفيش حسابات جديدة. فعّل الموظف في الحضور وحدد دوامه ونظام أجره.</p>' +
      '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>الحضور</th><th>الدوام</th>' + (c.salaries ? '<th>الأجر</th>' : '') + '<th></th></tr>' +
      SETUP.staff.map(function (u) {
        var sched = u.custom_schedule && u.custom_schedule.enabled ? 'جدول خاص' : u.shift_id ? shiftName(u.shift_id) : def ? shiftName(def) + ' (افتراضي)' : 'دوام مرن';
        return '<tr><td>' + esc(u.name) + (u.role === 'owner' ? ' ' + badge('صاحب المحل', 'gold') : '') + (u.active ? '' : ' ' + badge('موقوف', 'gray')) + '</td>' +
          '<td>' + (u.has_profile && u.enabled ? badge('مفعّل', 'green') : badge('مش مفعّل', 'gray')) + '</td><td class="small">' + (u.has_profile ? esc(sched) : '') + '</td>' +
          (c.salaries ? '<td class="small">' + (u.has_profile ? (u.pay_type === 'hourly' ? m2(u.hourly_rate) + ' / ساعة' : m2(u.monthly_salary) + ' / شهر') : '') + '</td>' : '') +
          '<td>' + (u.user_id === SETUP.me && !c.owner ? '' : '<button class="btn ghost sm" type="button" data-p="' + esc(u.user_id) + '">' + (u.has_profile ? 'تعديل' : 'تفعيل') + '</button>') + '</td></tr>';
      }).join('') + '</table></div></div>' +
      '<div class="card" style="margin-top:12px"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">🕘 الورديات</h2>' + (c.settings ? '<button class="btn sm" id="shAdd" type="button" style="flex:0 0 auto">+ وردية</button>' : '') + '</div>' +
      (SETUP.shifts.length ? '<div class="tblwrap" style="margin-top:8px"><table class="tbl"><tr><th>الوردية</th><th>المواعيد</th><th>أيام العمل</th><th>راحة</th><th></th></tr>' + SETUP.shifts.map(function (s) {
        return '<tr><td>' + esc(s.name) + (s.id === def ? ' ' + badge('الافتراضية', 'green') : '') + '</td><td class="l">' + esc(s.start_time) + ' → ' + esc(s.end_time) + '</td><td class="small">' + (s.days || []).map(function (x) { return DOW[x]; }).join('، ') + '</td><td>' + (s.break_minutes ? s.break_minutes + 'د' : '') + '</td>' +
          '<td>' + (c.settings ? '<button class="btn ghost sm" type="button" data-s="' + esc(s.id) + '">تعديل</button>' : '') + '</td></tr>';
      }).join('') + '</table></div>' : '<div class="empty">مفيش ورديات لسه. اعمل وردية (مثلاً صباحي 9 لـ 5، مسائي 5 لـ 1) وبعدين اختارها لكل موظف.</div>') + '</div>';
    $all('[data-p]', b).forEach(function (x) { x.onclick = function () { profEdit(b, SETUP.staff.filter(function (u) { return u.user_id === x.dataset.p; })[0]); }; });
    $all('[data-s]', b).forEach(function (x) { x.onclick = function () { shiftEdit(b, SETUP.shifts.filter(function (s) { return s.id === x.dataset.s; })[0]); }; });
    if ($('#shAdd')) $('#shAdd').onclick = function () { shiftEdit(b, null); };
  }
  function daysPick(sel) {
    return '<div class="hr-days7">' + DOW.map(function (d, i) { return '<label><input type="checkbox" data-dw="' + i + '"' + (sel.indexOf(i) >= 0 ? ' checked' : '') + '>' + d + '</label>'; }).join('') + '</div>';
  }
  function shiftEdit(b, s) {
    s = s || { name: '', start_time: '09:00', end_time: '17:00', days: [0, 1, 2, 3, 4, 6], break_minutes: 0 };
    modal(s.id ? 'تعديل وردية' : 'وردية جديدة',
      '<label>اسم الوردية</label><input id="sfN" value="' + esc(s.name) + '" placeholder="مثلاً: صباحي">' +
      '<div class="row"><div><label>بداية الدوام</label><input type="time" id="sfA" value="' + esc(s.start_time) + '" style="direction:ltr"></div><div><label>نهاية الدوام</label><input type="time" id="sfB" value="' + esc(s.end_time) + '" style="direction:ltr"></div>' +
      '<div><label>راحة (دقايق)</label><input type="number" min="0" id="sfK" value="' + esc(s.break_minutes) + '" style="direction:ltr"></div></div>' +
      '<p class="hr-note">لو النهاية قبل البداية (مثلاً 5 مساءً لـ 1 بالليل) الوردية بتكمل لليوم اللي بعده.</p><label>أيام العمل</label>' + daysPick((s.days || []).map(Number)) +
      '<div id="sfErr"></div><div class="row" style="margin-top:12px"><button class="btn" id="sfOk" type="button">حفظ</button>' + (s.id ? '<button class="btn ghost" id="sfDel" type="button" style="color:#B91C1C">حذف</button>' : '') + '</div>');
    var fail = function (btn) { return function (e) { $('#sfErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }; };
    var after = function () { closeModal(); toast('تم الحفظ ✓'); reloadSetup().then(function () { tStaff(b); }); };
    $('#sfOk').onclick = function () {
      var btn = this; busy(btn, true);
      sh('hrShiftSave', { id: s.id || '', name: $('#sfN').value, start_time: $('#sfA').value, end_time: $('#sfB').value, break_minutes: $('#sfK').value,
        days: $all('[data-dw]').filter(function (x) { return x.checked; }).map(function (x) { return Number(x.dataset.dw); }) }).then(after).catch(fail(btn));
    };
    if ($('#sfDel')) $('#sfDel').onclick = function () { var btn = this; twice(btn, function () { busy(btn, true); sh('hrShiftDelete', { id: s.id }).then(after).catch(fail(btn)); }); };
  }
  function profEdit(b, u) {
    var c = SETUP.can, cs = (u.custom_schedule && u.custom_schedule.enabled) ? u.custom_schedule : null;
    var schedRows = DOW.map(function (d, i) {
      var x = cs && cs.days ? cs.days[i] || cs.days[String(i)] || { off: true } : { start: '09:00', end: '17:00', brk: 0, off: i === 5 };
      return '<div class="hr-sched"><b>' + d + '</b><label class="check" style="margin:0"><input type="checkbox" data-off="' + i + '"' + (x.off ? ' checked' : '') + '> إجازة</label>' +
        '<input type="time" data-a="' + i + '" value="' + esc(x.start || '09:00') + '"><input type="time" data-b="' + i + '" value="' + esc(x.end || '17:00') + '"><input type="number" min="0" data-k="' + i + '" value="' + esc(x.brk || 0) + '" title="راحة بالدقايق"></div>';
    }).join('');
    modal('⏱️ ' + esc(u.name) + ' — الحضور والأجر',
      '<label class="check"><input type="checkbox" id="pfOn"' + (!u.has_profile || u.enabled ? ' checked' : '') + (c.settings ? '' : ' disabled') + '> مفعّل في نظام الحضور (يقدر يسجل حضور وانصراف ويتحسب له راتب)</label>' +
      (c.settings ? '<div class="row"><div><label>الوردية</label><select id="pfShift"><option value="">' + (SETUP.config.default_shift_id ? 'الوردية الافتراضية' : 'دوام مرن (من غير مواعيد)') + '</option>' +
        SETUP.shifts.map(function (s) { return opt(s.id, s.name + ' (' + s.start_time + ' → ' + s.end_time + ')', u.shift_id); }).join('') + '</select></div>' +
        '<div><label>تاريخ بداية الشغل</label><input type="date" id="pfHire" value="' + esc(u.hire_date || '') + '" style="direction:ltr"></div><div><label>رصيد الإجازة السنوية (يوم)</label><input type="number" min="0" id="pfAnn" value="' + esc(u.annual_leave_days === undefined || u.annual_leave_days === null ? 21 : u.annual_leave_days) + '" style="direction:ltr"></div></div>' +
        '<label class="check"><input type="checkbox" id="pfCs"' + (cs ? ' checked' : '') + '> جدول دوام خاص بالموظف ده (بدل الوردية)</label><div id="pfCsBox" style="' + (cs ? '' : 'display:none') + '"><div class="hr-sched small muted"><span>اليوم</span><span></span><span>من</span><span>لحد</span><span>راحة</span></div>' + schedRows + '</div>' : '') +
      (c.salaries ? '<h3 style="margin:12px 0 4px">نظام الأجر</h3><div class="row"><div><label>النوع</label><select id="pfPay">' + opt('monthly', 'راتب شهري ثابت (Monthly)', u.pay_type || 'monthly') + opt('hourly', 'أجر بالساعة (Hourly)', u.pay_type) + '</select></div>' +
        '<div id="pfMon"><label>الراتب الشهري</label><input type="number" min="0" step="0.01" id="pfSal" value="' + esc(u.monthly_salary || '') + '" style="direction:ltr"></div>' +
        '<div id="pfHr"><label>أجر الساعة</label><input type="number" min="0" step="0.01" id="pfRate" value="' + esc(u.hourly_rate || '') + '" style="direction:ltr"></div></div>' +
        '<label class="check"><input type="checkbox" id="pfOt"' + (u.overtime_enabled === false ? '' : ' checked') + '> يتحسب له إضافي (Overtime)</label>' : '') +
      (c.settings ? '<label>ملاحظات</label><input id="pfNotes" value="' + esc(u.notes || '') + '" maxlength="500">' : '') +
      '<div id="pfErr"></div><div class="row" style="margin-top:12px"><button class="btn" id="pfOk" type="button">حفظ</button></div>', true);
    var payT = function () { if (!$('#pfPay')) return; var h = $('#pfPay').value === 'hourly'; $('#pfMon').style.display = h ? 'none' : ''; $('#pfHr').style.display = h ? '' : 'none'; };
    if ($('#pfPay')) { $('#pfPay').onchange = payT; payT(); }
    if ($('#pfCs')) $('#pfCs').onchange = function () { $('#pfCsBox').style.display = this.checked ? '' : 'none'; };
    $('#pfOk').onclick = function () {
      var btn = this, p = { user_id: u.user_id };
      if (c.settings) {
        p.enabled = $('#pfOn').checked; p.shift_id = $('#pfShift').value; p.hire_date = $('#pfHire').value; p.annual_leave_days = $('#pfAnn').value; p.notes = $('#pfNotes').value;
        if ($('#pfCs').checked) { var days = {}; for (var i = 0; i < 7; i++) days[i] = $('[data-off="' + i + '"]').checked ? { off: true } : { start: $('[data-a="' + i + '"]').value, end: $('[data-b="' + i + '"]').value, brk: $('[data-k="' + i + '"]').value }; p.custom_schedule = { enabled: true, days: days }; }
        else p.custom_schedule = null;
      } else if (!u.has_profile) p.enabled = true;
      if (c.salaries) { p.pay_type = $('#pfPay').value; p.monthly_salary = $('#pfSal').value; p.hourly_rate = $('#pfRate').value; p.overtime_enabled = $('#pfOt').checked; }
      busy(btn, true);
      sh('hrProfileSave', p).then(function () { closeModal(); toast('تم الحفظ ✓'); return reloadSetup().then(function () { tStaff(b); }); })
        .catch(function (e) { $('#pfErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
    };
  }

  /* ---------- الإجازات والعطلات ---------- */
  var LY = '';
  function tLeaves(b) {
    sh('hrLeaves', { year: LY }).then(function (d) {
      LY = d.year;
      b.innerHTML = '<div class="card"><div class="hr-bar"><div><label>السنة</label><input type="number" id="lvY" value="' + esc(d.year) + '" style="direction:ltr"></div>' + (d.can_edit ? '<button class="btn sm" id="lvAdd" type="button">+ إجازة موظف</button>' : '') + '</div>' +
        '<h2 style="margin:0 0 6px">🌴 إجازات الموظفين</h2>' +
        (d.leaves.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>النوع</th><th>من</th><th>لحد</th><th>أيام</th><th>مدفوعة؟</th><th>ملاحظة</th>' + (d.can_edit ? '<th></th>' : '') + '</tr>' + d.leaves.map(function (l) {
          return '<tr><td>' + esc(l.name) + '</td><td>' + esc(KIND[l.kind] || l.kind) + '</td><td>' + esc(dshort(l.date_from)) + '</td><td>' + esc(dshort(l.date_to)) + '</td><td>' + l.days + '</td><td>' + (l.paid ? badge('مدفوعة', 'green') : badge('غير مدفوعة', 'red')) + '</td>' +
            '<td class="small">' + esc(l.note) + ' <span class="muted">' + esc(l.created_by) + '</span></td>' + (d.can_edit ? '<td><button class="btn ghost sm" type="button" data-lv="' + esc(l.id) + '">تعديل</button></td>' : '') + '</tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش إجازات متسجلة في السنة دي</div>') +
        (d.balances.length ? '<h3 style="margin:14px 0 6px">رصيد الإجازة السنوية ' + esc(d.year) + '</h3><div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>الرصيد</th><th>المستخدم</th><th>المتبقي</th></tr>' + d.balances.map(function (x) {
          var rem = x.annual_leave_days - x.used;
          return '<tr><td>' + esc(x.name) + '</td><td>' + x.annual_leave_days + '</td><td>' + x.used + '</td><td class="' + (rem < 0 ? 'neg' : '') + '"><b>' + rem + '</b></td></tr>';
        }).join('') + '</table></div>' : '') + '</div>' +
        '<div class="card" style="margin-top:12px"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">🎉 العطلات الرسمية للمحل</h2>' + (d.can_edit ? '<button class="btn sm" id="hoAdd" type="button" style="flex:0 0 auto">+ عطلة</button>' : '') + '</div>' +
        '<p class="hr-note">العطلة الرسمية بتسري على كل الموظفين: مش بتتحسب غياب، والشغل فيها بيتحسب إضافي.</p>' +
        (d.holidays.length ? '<div class="tblwrap"><table class="tbl"><tr><th>اليوم</th><th>المناسبة</th><th>مدفوعة؟</th>' + (d.can_edit ? '<th></th>' : '') + '</tr>' + d.holidays.map(function (h) {
          return '<tr><td>' + esc(dshort(h.day)) + '</td><td>' + esc(h.name) + '</td><td>' + (h.paid ? badge('مدفوعة', 'green') : badge('غير مدفوعة', 'red')) + '</td>' + (d.can_edit ? '<td><button class="btn ghost sm" type="button" data-ho="' + esc(h.day) + '" style="color:#B91C1C">حذف</button></td>' : '') + '</tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش عطلات</div>') + '</div>';
      $('#lvY').onchange = function () { LY = this.value; loading(b); tLeaves(b); };
      if ($('#lvAdd')) $('#lvAdd').onclick = function () { leaveEdit(b, null); };
      $all('[data-lv]', b).forEach(function (x) { x.onclick = function () { leaveEdit(b, d.leaves.filter(function (l) { return l.id === x.dataset.lv; })[0]); }; });
      if ($('#hoAdd')) $('#hoAdd').onclick = function () {
        modal('🎉 عطلة رسمية', '<div class="row"><div><label>اليوم</label><input type="date" id="hoD" style="direction:ltr"></div><div><label>المناسبة</label><input id="hoN" placeholder="مثلاً: عيد الفطر"></div></div>' +
          '<label class="check"><input type="checkbox" id="hoP" checked> مدفوعة (مبتتخصمش من الراتب)</label><div id="hoErr"></div><button class="btn" id="hoOk" type="button" style="margin-top:10px">حفظ</button>');
        $('#hoOk').onclick = function () {
          var btn = this; busy(btn, true);
          sh('hrHolidaySave', { day: $('#hoD').value, name: $('#hoN').value, paid: $('#hoP').checked }).then(function () { closeModal(); toast('تم الحفظ ✓'); tLeaves(b); })
            .catch(function (e) { $('#hoErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
        };
      };
      $all('[data-ho]', b).forEach(function (x) { x.onclick = function () { twice(x, function () { sh('hrHolidayDelete', { day: x.dataset.ho }).then(function () { toast('اتحذفت'); tLeaves(b); }).catch(function (e) { toast(e.message, true); }); }); }; });
    }).catch(function (e) { errBox(b, e); });
  }
  function leaveEdit(b, l) {
    l = l || { kind: 'annual', paid: true };
    modal(l.id ? 'تعديل إجازة' : '🌴 إجازة موظف',
      (l.id ? '<p><b>' + esc(l.name) + '</b></p>' : '<label>الموظف</label><select id="lfU">' + staffOpts('', true) + '</select>') +
      '<div class="row"><div><label>النوع</label><select id="lfK">' + Object.keys(KIND).map(function (k) { return opt(k, KIND[k], l.kind); }).join('') + '</select></div>' +
      '<div><label>من</label><input type="date" id="lfA" value="' + esc(l.date_from || '') + '" style="direction:ltr"></div><div><label>لحد</label><input type="date" id="lfB" value="' + esc(l.date_to || '') + '" style="direction:ltr"></div></div>' +
      '<label class="check"><input type="checkbox" id="lfP"' + (l.paid ? ' checked' : '') + '> مدفوعة (مبتتخصمش من الراتب)</label><label>ملاحظة</label><input id="lfN" value="' + esc(l.note || '') + '" maxlength="300">' +
      '<div id="lfErr"></div><div class="row" style="margin-top:12px"><button class="btn" id="lfOk" type="button">حفظ</button>' + (l.id ? '<button class="btn ghost" id="lfDel" type="button" style="color:#B91C1C">حذف</button>' : '') + '</div>');
    $('#lfK').onchange = function () { if (this.value === 'unpaid') $('#lfP').checked = false; };
    var fail = function (btn) { return function (e) { $('#lfErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }; };
    var after = function () { closeModal(); toast('تم الحفظ ✓'); tLeaves(b); };
    $('#lfOk').onclick = function () {
      var btn = this; busy(btn, true);
      sh('hrLeaveSave', { id: l.id || '', user_id: l.id ? l.user_id : $('#lfU').value, kind: $('#lfK').value, date_from: $('#lfA').value, date_to: $('#lfB').value || $('#lfA').value, paid: $('#lfP').checked, note: $('#lfN').value }).then(after).catch(fail(btn));
    };
    if ($('#lfDel')) $('#lfDel').onclick = function () { var btn = this; twice(btn, function () { busy(btn, true); sh('hrLeaveDelete', { id: l.id }).then(after).catch(fail(btn)); }); };
  }

  /* ---------- السلف والمكافآت والخصومات اليدوية ---------- */
  function tMoney(b) {
    sh('hrMoney', { month: HRM }).then(function (d) {
      var ce = d.can_edit;
      b.innerHTML = '<div class="card"><div class="row" style="align-items:center"><h2 style="margin:0;flex:1">💵 السلف</h2>' + (ce ? '<button class="btn sm" id="avAdd" type="button" style="flex:0 0 auto">+ سلفة</button>' : '') + '</div>' +
        '<p class="hr-note">السلفة بتتخصم أقساط من الراتب من أول الشهر اللي تختاره لحد ما تخلص، وكل قسط بيظهر في كشف راتب الموظف.</p>' +
        (d.advances.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>التاريخ</th><th>المبلغ</th><th>القسط الشهري</th><th>من شهر</th><th>اتسدد</th><th>المتبقي</th>' + (ce ? '<th></th>' : '') + '</tr>' + d.advances.map(function (a) {
          return '<tr><td>' + esc(a.name) + '</td><td>' + esc(dshort(a.given_on)) + '</td><td>' + m2(a.amount) + '</td><td>' + m2(a.installment) + '</td><td class="l">' + esc(a.start_month) + '</td><td>' + m2(a.repaid) + '</td>' +
            '<td>' + (a.cancelled ? badge('ملغية', 'gray') : '<b>' + m2(a.remaining) + '</b>') + '<div class="small muted">' + esc(a.note) + '</div></td>' +
            (ce ? '<td>' + (a.cancelled || a.remaining <= 0 ? '' : '<button class="btn ghost sm" type="button" data-avx="' + esc(a.id) + '" style="color:#B91C1C">إلغاء</button>') + '</td>' : '') + '</tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش سلف</div>') + '</div>' +
        '<div class="card" style="margin-top:12px"><div class="hr-bar"><div><label>الشهر</label>' + monthInput('mjM', d.month) + '</div>' + (ce && !d.closed ? '<button class="btn sm" id="mjAdd" type="button">+ مكافأة / خصم</button>' : '') + '</div>' +
        '<h2 style="margin:0 0 6px">🎁 المكافآت والخصومات اليدوية — ' + esc(monthName(d.month)) + (d.closed ? ' ' + badge('معتمد', 'green') : '') + '</h2>' +
        '<p class="hr-note">بتظهر في كشف راتب الموظف بالسبب والتاريخ والقيمة، والموظف ميقدرش يعدّلها.</p>' +
        (d.adjustments.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>اليوم</th><th>النوع</th><th>المبلغ</th><th>السبب</th>' + (ce ? '<th></th>' : '') + '</tr>' + d.adjustments.map(function (a) {
          return '<tr><td>' + esc(a.name) + '</td><td>' + esc(dshort(a.day)) + '</td><td>' + (a.kind === 'bonus' ? badge('مكافأة', 'green') : badge('خصم', 'red')) + (a.after_close ? ' ' + badge('تعديل بعد الاعتماد', 'gold') : '') + '</td>' +
            '<td class="' + (a.kind === 'bonus' ? 'pos' : 'neg') + '"><b>' + m2(a.amount) + '</b></td><td class="small">' + esc(a.reason) + ' <span class="muted">' + esc(a.created_by) + '</span></td>' +
            (ce ? '<td>' + (a.after_close || d.closed ? '' : '<button class="btn ghost sm" type="button" data-mjx="' + esc(a.id) + '" style="color:#B91C1C">حذف</button>') + '</td>' : '') + '</tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش</div>') + '</div>';
      $('#mjM').onchange = function () { if (this.value) { HRM = this.value; loading(b); tMoney(b); } };
      if ($('#avAdd')) $('#avAdd').onclick = function () {
        modal('💵 سلفة جديدة', '<label>الموظف</label><select id="avU">' + staffOpts('', true) + '</select>' +
          '<div class="row"><div><label>المبلغ</label><input type="number" min="0" step="0.01" id="avA" style="direction:ltr"></div><div><label>القسط الشهري</label><input type="number" min="0" step="0.01" id="avI" placeholder="فاضي = مرة واحدة" style="direction:ltr"></div></div>' +
          '<div class="row"><div><label>تاريخ السلفة</label><input type="date" id="avG" style="direction:ltr"></div><div><label>أول شهر يتخصم فيه</label>' + monthInput('avS', d.month) + '</div></div>' +
          '<label>ملاحظة</label><input id="avN" maxlength="300"><div id="avErr"></div><button class="btn" id="avOk" type="button" style="margin-top:10px">حفظ</button>');
        $('#avOk').onclick = function () {
          var btn = this; busy(btn, true);
          sh('hrAdvanceSave', { user_id: $('#avU').value, amount: $('#avA').value, installment: $('#avI').value, given_on: $('#avG').value, start_month: $('#avS').value, note: $('#avN').value })
            .then(function () { closeModal(); toast('تم تسجيل السلفة ✓'); tMoney(b); }).catch(function (e) { $('#avErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
        };
      };
      if ($('#mjAdd')) $('#mjAdd').onclick = function () {
        modal('🎁 مكافأة أو خصم', '<label>الموظف</label><select id="mjU">' + staffOpts('', true) + '</select>' +
          '<div class="row"><div><label>النوع</label><select id="mjK">' + opt('bonus', 'مكافأة (+)', '') + opt('deduction', 'خصم (−)', '') + '</select></div><div><label>المبلغ</label><input type="number" min="0" step="0.01" id="mjA" style="direction:ltr"></div>' +
          '<div><label>اليوم</label><input type="date" id="mjD" value="' + esc(d.month) + '-01" style="direction:ltr"></div></div><label>السبب (بيظهر للموظف)</label><input id="mjR" maxlength="300">' +
          '<div id="mjErr"></div><button class="btn" id="mjOk" type="button" style="margin-top:10px">حفظ</button>');
        $('#mjOk').onclick = function () {
          var btn = this; busy(btn, true);
          sh('hrAdjustSave', { user_id: $('#mjU').value, kind: $('#mjK').value, amount: $('#mjA').value, day: $('#mjD').value, reason: $('#mjR').value })
            .then(function () { closeModal(); toast('تم الحفظ ✓'); tMoney(b); }).catch(function (e) { $('#mjErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
        };
      };
      $all('[data-avx]', b).forEach(function (x) {
        x.onclick = function () {
          modal('إلغاء السلفة', '<label>سبب الإلغاء (إجباري)</label><input id="axR" maxlength="300"><div id="axErr"></div><button class="btn" id="axOk" type="button" style="margin-top:10px">إلغاء السلفة</button>');
          $('#axOk').onclick = function () { var btn = this; busy(btn, true); sh('hrAdvanceCancel', { id: x.dataset.avx, reason: $('#axR').value }).then(function () { closeModal(); toast('اتلغت'); tMoney(b); }).catch(function (e) { $('#axErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }); };
        };
      });
      $all('[data-mjx]', b).forEach(function (x) { x.onclick = function () { twice(x, function () { sh('hrAdjustDelete', { id: x.dataset.mjx }).then(function () { toast('اتحذف'); tMoney(b); }).catch(function (e) { toast(e.message, true); }); }); }; });
    }).catch(function (e) { errBox(b, e); });
  }

  /* ---------- الرواتب وإغلاق الشهر ---------- */
  function tPayroll(b) {
    sh('hrPayroll', { month: HRM }).then(function (d) {
      var T = d.totals;
      b.innerHTML = '<div class="card"><div class="hr-bar"><div><label>الشهر</label>' + monthInput('prM', d.month) + '</div>' +
        '<button class="btn ghost sm" id="prX" type="button">📗 Excel</button>' +
        (d.can_approve ? '<button class="btn sm" id="prOk" type="button">✓ مراجعة واعتماد الرواتب</button>' : '') + (d.closed && d.owner ? '<button class="btn ghost sm" id="prRe" type="button" style="color:#B91C1C">إعادة فتح الشهر</button>' : '') + '</div>' +
        '<h2 style="margin:0 0 6px">🧾 رواتب ' + esc(monthName(d.month)) + ' ' + (d.closed ? badge('معتمدة ومقفولة', 'green') : badge('مفتوحة — الأرقام تقديرية', 'gold')) + '</h2>' +
        (d.closed ? '<p class="hr-note">اعتمدها ' + esc(d.run.approved_by) + ' · ' + esc(fmtDate(d.run.approved_at, 'ar', 1)) + '. كشف كل موظف متثبت ومش هيتغير، وأي تعديل بيبقى «تعديل إداري» من صاحب المحل ويظهر في الكشف بسببه.</p>'
          : '<p class="hr-note">' + (d.month_ended || d.last_day === d.today ? 'راجع الأرقام وبعدين اعتمدها. بعد الاعتماد الحضور والإجازات والإضافات بتاعة الشهر ده بتتقفل.' : 'الشهر لسه مخلصش؛ الاعتماد بيبقى متاح من آخر يوم فيه (' + esc(d.last_day) + ').') +
            (d.run && d.run.status === 'reopened' ? ' <b>اتفتح تاني</b> بواسطة ' + esc(d.run.reopened_by) + ': ' + esc(d.run.reopen_reason) : '') + '</p>') +
        kpis([['عدد الموظفين', fmtNum(d.rows.length)], ['إجمالي المستحقات', m2(T.gross)], ['إجمالي الخصومات', m2(T.deductions), 'red'], ['السلف', m2(T.advances)], ['صافي الرواتب', m2(T.net), 'green'], ['تم صرفه', m2(T.paid)], ['المتبقي', m2(T.remaining), T.remaining > 0 ? 'gold' : '']]) +
        (d.rows.length ? '<div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>النظام</th><th>المستحقات</th><th>الخصومات</th><th>السلف</th><th>الصافي</th><th>المصروف</th><th>المتبقي</th><th></th></tr>' + d.rows.map(function (r) {
          var P = r.payslip;
          return '<tr><td>' + esc(r.name) + (P.amended_at ? ' ' + badge('معدّل', 'gold') : '') + '</td><td class="small">' + (P.pay_type === 'hourly' ? 'بالساعة' : 'شهري') + '</td><td>' + m2(P.gross) + '</td><td class="neg">' + m2(P.deductions_total) + '</td><td>' + m2(P.advances_total) + '</td>' +
            '<td><b>' + m2(P.net) + '</b></td><td>' + m2(r.paid) + '</td><td>' + m2(r.remaining) + '</td><td style="white-space:nowrap"><button class="btn ghost sm" type="button" data-v="' + esc(r.user_id) + '">الكشف</button>' +
            (d.can_pay && r.remaining > 0 && r.user_id !== SETUP.me ? ' <button class="btn sm" type="button" data-pay="' + esc(r.user_id) + '">صرف</button>' : '') +
            (d.closed && d.owner ? ' <button class="btn ghost sm" type="button" data-am="' + esc(r.user_id) + '">تعديل إداري</button>' : '') + '</td></tr>';
        }).join('') + '</table></div>' : '<div class="empty">مفيش موظفين في نظام الحضور للشهر ده</div>') +
        (d.payouts.length ? '<h3 style="margin:14px 0 6px">سجل الصرف</h3><div class="tblwrap"><table class="tbl"><tr><th>الموظف</th><th>اليوم</th><th>المبلغ</th><th>الطريقة</th><th>بواسطة</th></tr>' + d.payouts.map(function (o) {
          return '<tr><td>' + esc(o.name) + '</td><td>' + esc(dshort(o.paid_on)) + '</td><td><b>' + m2(o.amount) + '</b></td><td>' + esc(METHOD[o.method] || o.method) + (o.note ? ' <span class="small muted">' + esc(o.note) + '</span>' : '') + '</td><td class="small">' + esc(o.created_by) + '</td></tr>';
        }).join('') + '</table></div>' : '') + '</div>';
      $('#prM').onchange = function () { if (this.value) { HRM = this.value; loading(b); tPayroll(b); } };
      $('#prX').onclick = function () { payrollExcel(d); };
      if ($('#prOk')) $('#prOk').onclick = function () {
        var btn = this;
        twice(btn, function () { busy(btn, true); sh('hrApprove', { month: d.month }).then(function (r) { toast('تم اعتماد رواتب الشهر ✓ صافي ' + m2(r.totals.net)); tPayroll(b); }).catch(function (e) { toast(e.message, true); busy(btn, false); }); });
      };
      if ($('#prRe')) $('#prRe').onclick = function () {
        modal('إعادة فتح رواتب ' + esc(monthName(d.month)), '<div class="err" style="margin-bottom:8px">كشوف الرواتب المعتمدة هتتلغي، والشهر هيتفتح للتعديل تاني لحد ما يتعتمد من جديد. الصرف اللي اتسجل بيفضل زي ما هو.</div>' +
          '<label>السبب (إجباري وبيتسجل)</label><input id="rrR" maxlength="300"><div id="rrErr"></div><button class="btn" id="rrOk" type="button" style="margin-top:10px">إعادة فتح الشهر</button>');
        $('#rrOk').onclick = function () { var btn = this; busy(btn, true); sh('hrReopen', { month: d.month, reason: $('#rrR').value }).then(function () { closeModal(); toast('اتفتح الشهر'); tPayroll(b); }).catch(function (e) { $('#rrErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }); };
      };
      var rowOf = function (id) { return d.rows.filter(function (r) { return r.user_id === id; })[0]; };
      $all('[data-v]', b).forEach(function (x) { x.onclick = function () { var r = rowOf(x.dataset.v); modal('🧾 ' + esc(r.name) + ' — ' + esc(monthName(d.month)), summaryKpis(r.summary) + slipHtml(r.payslip, r.paid, r.remaining, d.closed), true); }; });
      $all('[data-pay]', b).forEach(function (x) {
        x.onclick = function () {
          var r = rowOf(x.dataset.pay);
          modal('💵 صرف راتب ' + esc(r.name), '<p>المتبقي: <b>' + m2(r.remaining) + '</b></p><div class="row"><div><label>المبلغ</label><input type="number" min="0" step="0.01" id="pyA" value="' + esc(r.remaining) + '" style="direction:ltr"></div>' +
            '<div><label>الطريقة</label><select id="pyM">' + Object.keys(METHOD).map(function (k) { return opt(k, METHOD[k], 'cash'); }).join('') + '</select></div><div><label>اليوم</label><input type="date" id="pyD" style="direction:ltr"></div></div>' +
            '<label>ملاحظة</label><input id="pyN" maxlength="300"><div id="pyErr"></div><button class="btn" id="pyOk" type="button" style="margin-top:10px">تسجيل الصرف</button>');
          $('#pyOk').onclick = function () { var btn = this; busy(btn, true); sh('hrPayout', { month: d.month, user_id: r.user_id, amount: $('#pyA').value, method: $('#pyM').value, paid_on: $('#pyD').value, note: $('#pyN').value }).then(function () { closeModal(); toast('تم تسجيل الصرف ✓'); tPayroll(b); }).catch(function (e) { $('#pyErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }); };
        };
      });
      $all('[data-am]', b).forEach(function (x) {
        x.onclick = function () {
          var r = rowOf(x.dataset.am);
          modal('✏️ تعديل إداري على راتب ' + esc(r.name), '<p class="hr-note">الراتب معتمد. التعديل بيتضاف كسطر جديد في الكشف بالسبب والتاريخ، وبيتسجل في سجل العمليات. صافي الراتب الحالي: <b>' + m2(r.payslip.net) + '</b></p>' +
            '<div class="row"><div><label>النوع</label><select id="amK">' + opt('bonus', 'إضافة (+)', '') + opt('deduction', 'خصم (−)', '') + '</select></div><div><label>المبلغ</label><input type="number" min="0" step="0.01" id="amA" style="direction:ltr"></div></div>' +
            '<label>السبب (إجباري)</label><input id="amR" maxlength="300"><div id="amErr"></div><button class="btn" id="amOk" type="button" style="margin-top:10px">حفظ التعديل</button>');
          $('#amOk').onclick = function () { var btn = this; busy(btn, true); sh('hrAmend', { month: d.month, user_id: r.user_id, kind: $('#amK').value, amount: $('#amA').value, reason: $('#amR').value }).then(function (z) { closeModal(); toast('تم التعديل ✓ الصافي الجديد ' + m2(z.net)); tPayroll(b); }).catch(function (e) { $('#amErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); }); };
        };
      });
    }).catch(function (e) { errBox(b, e); });
  }

  /* ---------- Excel + PDF ---------- */
  var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', xlsxP = null;
  function xlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxP) return xlsxP;
    xlsxP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = XLSX_URL; s.async = true;
      s.onload = function () { window.XLSX ? res(window.XLSX) : rej(new Error('تعذر تحميل أداة Excel')); };
      s.onerror = function () { xlsxP = null; rej(new Error('تعذر تحميل أداة Excel، اتأكد من النت')); };
      document.head.appendChild(s);
    });
    return xlsxP;
  }
  function saveBook(sheets, name) {
    return xlsx().then(function (X) {
      var wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
      sheets.forEach(function (s) { var ws = X.utils.aoa_to_sheet(s[1]); ws['!cols'] = s[1][0].map(function () { return { wch: 18 }; }); X.utils.book_append_sheet(wb, ws, s[0].slice(0, 31)); });
      X.writeFile(wb, name);
    }).catch(function (e) { toast(e.message, true); });
  }
  function payrollExcel(d) {
    var rows = [['الموظف', 'النظام', 'أيام الحضور', 'الغياب', 'التأخير (مرات)', 'التأخير (دقايق)', 'نسيان الانصراف', 'ساعات العمل', 'الإضافي (ساعات)', 'المستحقات', 'الخصومات', 'السلف', 'الصافي', 'المصروف', 'المتبقي']];
    d.rows.forEach(function (r) {
      var S = r.summary || {}, P = r.payslip;
      rows.push([r.name, P.pay_type === 'hourly' ? 'بالساعة' : 'شهري', S.present_days, S.absent_days, S.late_count, S.late_minutes, S.missing_count, Math.round(S.worked_minutes / 6) / 10, Math.round(S.overtime_minutes / 6) / 10,
        P.gross, P.deductions_total, P.advances_total, P.net, r.paid, r.remaining]);
    });
    var lines = [['الموظف', 'النوع', 'التاريخ', 'البند / السبب', 'القيمة']];
    d.rows.forEach(function (r) {
      var P = r.payslip;
      P.earnings.forEach(function (e) { lines.push([r.name, 'مستحقات', e.date || '', e.label, e.amount]); });
      P.deductions.forEach(function (e) { lines.push([r.name, 'خصم', e.date, e.reason, -e.amount]); });
      P.advances.forEach(function (e) { lines.push([r.name, 'سلفة', e.date, e.reason, -e.amount]); });
    });
    saveBook([['الرواتب', rows], ['البنود بالتفصيل', lines]], 'payroll-' + d.month + '.xlsx');
  }

  /* ---------- التقارير ---------- */
  var REPU = '';
  function tReports(b) {
    b.innerHTML = '<div class="card"><div class="hr-bar hr-noprint"><div><label>الموظف</label><select id="rpU">' + staffOpts(REPU, true) + '</select></div><div><label>الشهر</label>' + monthInput('rpM', HRM) + '</div>' +
      '<button class="btn ghost sm" id="rpX" type="button" disabled>📗 Excel</button><button class="btn ghost sm" id="rpP" type="button" disabled>📄 PDF</button></div><div id="rpBox"><div class="empty">اختار الموظف</div></div></div>';
    var data = null;
    var load = function () {
      REPU = $('#rpU').value; HRM = $('#rpM').value || HRM;
      if (!REPU) return;
      var box = $('#rpBox'); loading(box);
      sh('hrReport', { user_id: REPU, month: HRM }).then(function (r) { data = r; $('#rpX').disabled = false; $('#rpP').disabled = false; box.innerHTML = reportHtml(r); })
        .catch(function (e) { data = null; $('#rpX').disabled = true; $('#rpP').disabled = true; errBox(box, e); });
    };
    $('#rpU').onchange = load; $('#rpM').onchange = load;
    $('#rpX').onclick = function () { if (data) reportExcel(data); };
    $('#rpP').onclick = function () { if (data) reportPdf(data); };
    if (REPU) load();
  }
  function reportHtml(r) {
    var u = r.user;
    return '<h2 style="margin:6px 0">' + esc(u.name) + ' — ' + esc(monthName(r.month)) + ' ' + (r.closed ? badge('معتمد', 'green') : badge('مفتوح', 'gold')) + '</h2>' +
      '<div class="small muted">الدوام: ' + esc(u.shift) + ' · نظام الأجر: ' + (u.pay_type === 'hourly' ? 'بالساعة' : 'شهري') + '</div>' + summaryKpis(r.summary) + calendarHtml(r.days, r.month) +
      '<h3>الحضور والانصراف يوم بيوم</h3><div class="tblwrap"><table class="tbl"><tr><th>اليوم</th><th>الحالة</th><th>حضور</th><th>انصراف</th><th>ساعات</th><th>تأخير</th><th>انصراف مبكر</th><th>إضافي</th></tr>' +
      r.days.filter(function (x) { return x.status !== 'not_employed'; }).map(function (x) {
        return '<tr><td>' + esc(dshort(x.date)) + '</td><td>' + stB(x.status) + (x.leave ? ' <span class="small">' + esc(KIND[x.leave.kind] || '') + (x.leave.paid ? '' : ' (غير مدفوعة)') + '</span>' : '') + (x.holiday ? ' <span class="small">' + esc(x.holiday.name) + '</span>' : '') + '</td>' +
          '<td class="l">' + esc(tm(x.first_in)) + '</td><td class="l">' + esc(tm(x.last_out)) + '</td><td>' + (x.worked ? hmTxt(x.worked) : '') + '</td><td class="neg">' + (x.late ? hmTxt(x.late) : '') + '</td><td class="neg">' + (x.early ? hmTxt(x.early) : '') + '</td><td class="pos">' + (x.overtime ? hmTxt(x.overtime) : '') + '</td></tr>';
      }).join('') + '</table></div>' +
      (r.leaves.length ? '<h3>الإجازات</h3><div class="tblwrap"><table class="tbl"><tr><th>النوع</th><th>من</th><th>لحد</th><th>مدفوعة؟</th></tr>' + r.leaves.map(function (l) { return '<tr><td>' + esc(KIND[l.kind] || l.kind) + '</td><td>' + esc(dshort(l.date_from)) + '</td><td>' + esc(dshort(l.date_to)) + '</td><td>' + (l.paid ? 'نعم' : 'لا') + '</td></tr>'; }).join('') + '</table></div>' : '') +
      (r.payslip ? '<h3>كشف الراتب</h3>' + slipHtml(r.payslip, r.paid, r.remaining, r.closed) +
        (r.advances && r.advances.length ? '<h3>السلف</h3><div class="tblwrap"><table class="tbl"><tr><th>التاريخ</th><th>المبلغ</th><th>القسط</th><th>اتسدد قبل الشهر ده</th></tr>' + r.advances.map(function (a) { return '<tr><td>' + esc(dshort(a.given_on)) + '</td><td>' + m2(a.amount) + '</td><td>' + m2(a.installment) + '</td><td>' + m2(a.repaid_before) + '</td></tr>'; }).join('') + '</table></div>' : '') : '');
  }
  function reportExcel(r) {
    var S = r.summary, u = r.user;
    var sum = [['البند', 'القيمة'], ['الموظف', u.name], ['الشهر', r.month], ['الدوام', u.shift], ['نظام الأجر', u.pay_type === 'hourly' ? 'بالساعة' : 'شهري'], ['أيام العمل', S.work_days], ['أيام الحضور', S.present_days],
      ['أيام الغياب', S.absent_days], ['مرات التأخير', S.late_count], ['دقايق التأخير', S.late_minutes], ['مرات الانصراف المبكر', S.early_count], ['نسيان الانصراف', S.missing_count],
      ['ساعات العمل', Math.round(S.worked_minutes / 6) / 10], ['ساعات الإضافي', Math.round(S.overtime_minutes / 6) / 10], ['إجازات مدفوعة', S.leave_paid_days], ['إجازات بدون أجر', S.leave_unpaid_days]];
    if (r.payslip) sum.push(['الراتب الأساسي', r.payslip.earnings[0].amount], ['الإضافي', (r.payslip.earnings.filter(function (e) { return e.code === 'overtime'; })[0] || { amount: 0 }).amount],
      ['إجمالي المستحقات', r.payslip.gross], ['إجمالي الخصومات', r.payslip.deductions_total], ['السلف', r.payslip.advances_total], ['صافي الراتب', r.payslip.net], ['المصروف', r.paid], ['المتبقي', r.remaining]);
    var days = [['اليوم', 'الحالة', 'حضور', 'انصراف', 'ساعات العمل (دقايق)', 'تأخير (دقايق)', 'انصراف مبكر (دقايق)', 'إضافي (دقايق)', 'ملاحظة']];
    r.days.forEach(function (x) { if (x.status === 'not_employed') return; days.push([x.date, (STATUS[x.status] || [x.status])[0], tm(x.first_in), tm(x.last_out), x.worked, x.late, x.early, x.overtime, x.leave ? 'إجازة ' + (KIND[x.leave.kind] || '') : x.holiday ? x.holiday.name : '']); });
    var recs = [['اليوم', 'حضور', 'انصراف', 'المصدر', 'تعديل إداري', 'السبب']];
    r.records.forEach(function (x) { recs.push([x.work_date, x['in'], x.out || (x.missing ? 'نسي الانصراف' : ''), x.source === 'admin' ? 'إداري' : 'الموظف', x.edited_by || '', x.edit_reason || '']); });
    var sheets = [['الملخص', sum], ['الحضور يوم بيوم', days], ['التسجيلات', recs]];
    if (r.payslip) {
      var P = r.payslip, lines = [['النوع', 'التاريخ', 'البند / السبب', 'القيمة']];
      P.earnings.forEach(function (e) { lines.push(['مستحقات', e.date || '', e.label, e.amount]); });
      P.deductions.forEach(function (e) { lines.push(['خصم', e.date, e.reason, -e.amount]); });
      P.advances.forEach(function (e) { lines.push(['قسط سلفة', e.date, e.reason, -e.amount]); });
      lines.push(['', '', 'صافي الراتب', P.net]);
      sheets.push(['كشف الراتب', lines]);
    }
    saveBook(sheets, 'hr-' + (u.username || u.user_id) + '-' + r.month + '.xlsx');
  }
  // PDF: صفحة جاهزة للطباعة بالعربي، ومن نافذة الطباعة «حفظ كـ PDF» (أدق من أي مكتبة PDF مع الخط العربي)
  function reportPdf(r) {
    var w = window.open('', '_blank');
    if (!w) { toast('المتصفح منع فتح الصفحة. اسمح بالنوافذ المنبثقة وجرب تاني', true); return; }
    var css = Array.prototype.map.call(document.querySelectorAll('style'), function (s) { return s.textContent; }).join('\n');
    w.document.open();
    w.document.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير ' + esc(r.user.name) + ' ' + esc(r.month) + '</title><style>' + css +
      '\nbody{background:#fff!important;background-image:none!important;padding:18px;color:#211020}.tblwrap{overflow:visible}.tbl{font-size:12px}@page{size:A4;margin:12mm}</style></head><body class="admin">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #211020;padding-bottom:8px;margin-bottom:10px"><div><b style="font-size:18px">' + esc((PS && (PS.shop_name_ar || PS.shop_name)) || 'Cake Shop') + '</b><div class="small">تقرير موظف — الحضور والانصراف والراتب</div></div>' +
      '<div class="small" style="text-align:left">اتعمل: ' + esc(r.generated_at) + '</div></div>' + reportHtml(r) + '<script>setTimeout(function(){window.print()},400)<\/script></body></html>');
    w.document.close();
  }

  /* ---------- الإعدادات ---------- */
  function tSettings(b) {
    var c = SETUP.config;
    var ruleSel = function (id, r, modes) { return '<select id="' + id + 'M">' + modes.map(function (m) { return opt(m[0], m[1], r.mode); }).join('') + '</select>'; };
    var TIME = [['none', 'من غير خصم'], ['fixed', 'مبلغ ثابت لكل مرة'], ['per_minute', 'مبلغ لكل دقيقة'], ['time', 'الوقت الضايع × أجر الساعة × القيمة']];
    b.innerHTML = '<div class="card"><h2 style="margin:0 0 6px">⚙️ إعدادات الحضور والخصومات</h2><p class="hr-note">أي تغيير هنا بيتسجل في سجل العمليات، وبيتطبق على حساب الشهور المفتوحة بس (الشهور المعتمدة متثبتة).</p>' +
      '<h3>المواعيد</h3><div class="row"><div><label>فترة السماح للتأخير (دقايق)</label><input type="number" min="0" id="cfGL" value="' + c.grace_late + '" style="direction:ltr"></div>' +
      '<div><label>فترة السماح للانصراف المبكر (دقايق)</label><input type="number" min="0" id="cfGE" value="' + c.grace_early + '" style="direction:ltr"></div>' +
      '<div><label>ساعات العمل اليومية</label><input type="number" min="1" max="24" step="0.5" id="cfDH" value="' + c.daily_hours + '" style="direction:ltr"></div></div>' +
      '<div class="row"><div><label>الوردية الافتراضية</label><select id="cfDS"><option value="">من غير (دوام مرن)</option>' + SETUP.shifts.map(function (s) { return opt(s.id, s.name, c.default_shift_id); }).join('') + '</select></div>' +
      '<div><label>يعتبر «نسي الانصراف» بعد (ساعات)</label><input type="number" min="2" max="48" id="cfST" value="' + c.stale_hours + '" style="direction:ltr"></div>' +
      '<div><label>المنطقة الزمنية</label><input id="cfTZ" value="' + esc(c.tz) + '" style="direction:ltr"></div></div>' +
      '<h3>حساب أجر اليوم للراتب الشهري</h3><select id="cfMB">' + opt('calendar', 'الراتب ÷ عدد أيام الشهر', c.month_basis) + opt('fixed30', 'الراتب ÷ 30 يوم ثابت', c.month_basis) + opt('workdays', 'الراتب ÷ أيام العمل الفعلية في الشهر', c.month_basis) + '</select>' +
      '<p class="hr-note">أجر الساعة = أجر اليوم ÷ ساعات العمل اليومية. ولو الموظف بدأ في نص الشهر، الراتب بيتحسب بنسبة أيامه.</p>' +
      '<h3>قواعد الخصومات</h3>' +
      '<div class="row"><div><label>التأخير</label>' + ruleSel('cfL', c.late, TIME) + '</div><div><label>القيمة</label><input type="number" min="0" step="0.01" id="cfLV" value="' + c.late.value + '" style="direction:ltr"></div></div>' +
      '<div class="row"><div><label>الانصراف المبكر</label>' + ruleSel('cfE', c.early, TIME) + '</div><div><label>القيمة</label><input type="number" min="0" step="0.01" id="cfEV" value="' + c.early.value + '" style="direction:ltr"></div></div>' +
      '<div class="row"><div><label>الغياب بدون إذن</label>' + ruleSel('cfA', c.absence, [['none', 'من غير خصم'], ['days', 'عدد أيام من الأجر (القيمة = عدد الأيام)'], ['fixed', 'مبلغ ثابت لكل يوم']]) + '</div><div><label>القيمة</label><input type="number" min="0" step="0.01" id="cfAV" value="' + c.absence.value + '" style="direction:ltr"></div></div>' +
      '<div class="row"><div><label>عدم تسجيل الانصراف (نسيان البصمة)</label>' + ruleSel('cfX', c.missing, [['none', 'من غير خصم'], ['fixed', 'مبلغ ثابت لكل مرة']]) + '</div><div><label>القيمة</label><input type="number" min="0" step="0.01" id="cfXV" value="' + c.missing.value + '" style="direction:ltr"></div>' +
      '<div><label>ساعات يوم النسيان</label><select id="cfXH">' + opt('zero', 'متتحسبش', c.missing.hours) + opt('shift_end', 'تتحسب لحد نهاية الدوام', c.missing.hours) + '</select></div></div>' +
      '<p class="hr-note">للموظف بالساعة: الوقت الضايع بالتأخير أو الغياب أصلاً مش مدفوع، فخصم «الوقت» و«عدد الأيام» مبيتكررش عليه، والمبالغ الثابتة بس هي اللي بتتطبق.</p>' +
      '<h3>الإضافي (Overtime)</h3><label class="check"><input type="checkbox" id="cfOE"' + (c.overtime.enabled ? ' checked' : '') + '> حساب الإضافي</label>' +
      '<div class="row"><div><label>سعر ساعة الإضافي (× أجر الساعة)</label><input type="number" min="0" step="0.05" id="cfOR" value="' + c.overtime.rate + '" style="direction:ltr"></div>' +
      '<div><label>أقل مدة تتحسب إضافي (دقايق)</label><input type="number" min="0" id="cfOM" value="' + c.overtime.min_minutes + '" style="direction:ltr"></div></div>' +
      '<p class="hr-note">الإضافي = الشغل الزيادة عن ساعات الدوام في اليوم، وكل الشغل في يوم الإجازة أو العطلة.</p>' +
      '<h3>منع التسجيل من بره المحل (اختياري)</h3><label>عناوين IP المسموح منها (افصل بينها بفاصلة، وفاضي = من أي مكان)</label><input id="cfIP" value="' + esc(c.allowed_ips) + '" style="direction:ltr" placeholder="مثلاً 41.33.12.7">' +
      '<p class="hr-note">لو حطيت IP الواي فاي بتاع المحل، الموظف مش هيقدر يسجل حضور أو انصراف غير وهو متصل بيه. ' + (SETUP.your_ip ? 'الـ IP بتاعك دلوقتي: <b style="direction:ltr;unicode-bidi:isolate">' + esc(SETUP.your_ip) + '</b>' : '') + '</p>' +
      '<div id="cfErr"></div><button class="btn" id="cfOk" type="button" style="margin-top:8px">حفظ الإعدادات</button></div>';
    $('#cfOk').onclick = function () {
      var btn = this, V = function (id) { return $('#' + id).value; };
      busy(btn, true);
      sh('hrConfigSave', { config: { grace_late: V('cfGL'), grace_early: V('cfGE'), daily_hours: V('cfDH'), default_shift_id: V('cfDS'), stale_hours: V('cfST'), tz: V('cfTZ'), month_basis: V('cfMB'),
        late: { mode: V('cfLM'), value: V('cfLV') }, early: { mode: V('cfEM'), value: V('cfEV') }, absence: { mode: V('cfAM'), value: V('cfAV') },
        missing: { mode: V('cfXM'), value: V('cfXV'), hours: V('cfXH') }, overtime: { enabled: $('#cfOE').checked, rate: V('cfOR'), min_minutes: V('cfOM') }, allowed_ips: V('cfIP') } })
        .then(function (r) { SETUP.config = r.config; toast('تم حفظ الإعدادات ✓'); tSettings(b); })
        .catch(function (e) { $('#cfErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
    };
  }
})();
