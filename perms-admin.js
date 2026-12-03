/* Cake Shop — إدارة الصلاحيات (Permissions Management) في لوحة التحكم.
 *   - permsEditor: صلاحيات مقسمة مجموعات، لكل مجموعة «تحديد الكل / إلغاء الكل»، وتطبيق قالب جاهز، ونسخ صلاحيات موظف تاني.
 *     بيتستخدم في فورم إضافة/تعديل الموظف وفي صفحة «إدارة الصلاحيات».
 *   - viewPerms: صفحة «إدارة الصلاحيات»: الموظفين وصلاحياتهم، نسخ الصلاحيات من موظف لموظفين، والقوالب.
 * الفحص الحقيقي بيحصل في السيرفر (server/perms.js)؛ الصفحة دي بس بتعرض وبتحفظ. */
(function () {
  var CSS = [
    '.pe-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:6px 0 10px}.pe-tools>div{flex:1 1 200px}',
    '.pe-grp{border:1px solid var(--line);border-radius:14px;padding:10px 12px;margin-bottom:10px;background:#fff}',
    '.pe-grp .h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px}.pe-grp .h b{flex:1;font-size:15px}',
    '.pe-grp .h small{color:#937189;font-weight:700}',
    '.pe-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:0 12px}.pe-grid .check{margin:5px 0}',
    '.pe-grid .check.locked{opacity:.55}',
    '.pe-sum{display:flex;flex-wrap:wrap;gap:4px}.pe-sum .badge{font-size:11.5px}',
    '.pe-row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;border:1px solid var(--line);border-radius:14px;padding:10px 12px;margin-bottom:8px;background:#fff}',
    '.pe-row .n{flex:1;min-width:160px}'
  ].join('\n');
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  function sh(action, payload) {
    return api('shopAdmin', SESSION, action, payload || {}).catch(function (e) {
      if (e.code === 'SESSION_EXPIRED' || e.message === 'SESSION_EXPIRED') { SESSION = ''; store('mc_admin_sess', null); showLogin('انتهت الجلسة، سجّل الدخول مرة أخرى'); throw new Error('انتهت الجلسة'); }
      throw e;
    });
  }
  window.permsData = function () { return sh('permsData'); };
  function allKeys(cat) { var a = []; cat.forEach(function (g) { g.items.forEach(function (i) { a.push(i[0]); }); }); return a; }
  function labelOf(cat, k) { var x = k; cat.forEach(function (g) { g.items.forEach(function (i) { if (i[0] === k) x = i[1]; }); }); return x; }

  /**
   * opts: { data (من permsData), selected: [], exceptUser: user_id (ميتعرضش في «نسخ من») }
   * بيرجع { get: function () → [] }
   * اللي مش صاحب المحل: الصلاحيات اللي هو نفسه مش معاه بتظهر مقفولة (السيرفر كمان بيرفضها).
   */
  window.permsEditor = function (el, opts) {
    var D = opts.data, cat = D.catalog, SEL = {}, mine = {};
    (opts.selected || []).forEach(function (k) { SEL[k] = true; });
    (D.me.perms || []).forEach(function (k) { mine[k] = true; });
    var editable = function (k) { return D.me.owner || !!mine[k]; };
    var tpls = (D.builtin || []).map(function (t) { return { id: 'b:' + t.id, name: t.name + ' — جاهز', perms: t.perms }; })
      .concat((D.templates || []).map(function (t) { return { id: 'c:' + t.id, name: t.name, perms: t.perms }; }));
    var others = (D.users || []).filter(function (u) { return u.user_id !== opts.exceptUser; });
    function draw() {
      el.innerHTML = '<div class="pe-tools"><div><label>تطبيق قالب جاهز (Permission Template)</label><select id="peTpl"><option value="">— اختار قالب —</option>' +
        tpls.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
        '<div><label>نسخ الصلاحيات من موظف</label><select id="peCopy"><option value="">— اختار موظف —</option>' +
        others.map(function (u) { return '<option value="' + esc(u.user_id) + '">' + esc(u.display_name || u.username) + (u.role === 'owner' ? ' (صاحب المحل)' : '') + '</option>'; }).join('') + '</select></div>' +
        '<div style="flex:0 0 auto"><button class="btn ghost sm" type="button" id="peAll">تحديد الكل</button> <button class="btn ghost sm" type="button" id="peNone">إلغاء الكل</button></div></div>' +
        '<div class="small muted" id="peCount" style="margin-bottom:8px"></div>' +
        cat.map(function (g) {
          return '<div class="pe-grp" data-g="' + esc(g.id) + '"><div class="h"><b>' + esc(g.icon || '') + ' ' + esc(g.title) + '</b><small data-gc="' + esc(g.id) + '"></small>' +
            '<button class="btn ghost sm" type="button" data-ga="' + esc(g.id) + '">تحديد الكل</button><button class="btn ghost sm" type="button" data-gn="' + esc(g.id) + '">إلغاء الكل</button></div>' +
            '<div class="pe-grid">' + g.items.map(function (i) {
              var lock = !editable(i[0]);
              return '<label class="check' + (lock ? ' locked' : '') + '"' + (lock ? ' title="الصلاحية دي مش معاك فمتقدرش تديها أو تشيلها"' : '') + '><input type="checkbox" data-pk="' + esc(i[0]) + '"' + (SEL[i[0]] ? ' checked' : '') + (lock ? ' disabled' : '') + '><span>' + esc(i[1]) + '</span></label>';
            }).join('') + '</div></div>';
        }).join('');
      $all('[data-pk]', el).forEach(function (cb) { cb.onchange = function () { SEL[cb.dataset.pk] = cb.checked; count(); }; });
      var setGroup = function (gid, on) { cat.filter(function (g) { return !gid || g.id === gid; }).forEach(function (g) { g.items.forEach(function (i) { if (editable(i[0])) SEL[i[0]] = on; }); }); draw(); };
      $all('[data-ga]', el).forEach(function (b) { b.onclick = function () { setGroup(b.dataset.ga, true); }; });
      $all('[data-gn]', el).forEach(function (b) { b.onclick = function () { setGroup(b.dataset.gn, false); }; });
      $('#peAll', el).onclick = function () { setGroup('', true); };
      $('#peNone', el).onclick = function () { setGroup('', false); };
      var apply = function (list) {
        var want = {}; list.forEach(function (k) { want[k] = true; });
        allKeys(cat).forEach(function (k) { if (editable(k)) SEL[k] = !!want[k]; });
        draw();
      };
      $('#peTpl', el).onchange = function () { var t = tpls.filter(function (x) { return x.id === this.value; }, this)[0]; if (t) { apply(t.perms); toast('تم تطبيق القالب «' + t.name + '» — راجع واضغط حفظ'); } };
      $('#peCopy', el).onchange = function () { var u = others.filter(function (x) { return x.user_id === this.value; }, this)[0]; if (u) { apply(u.perms); toast('تم نسخ صلاحيات ' + (u.display_name || u.username) + ' — راجع واضغط حفظ'); } };
      count();
    }
    function count() {
      var n = 0, t = 0;
      cat.forEach(function (g) {
        var a = 0; g.items.forEach(function (i) { t++; if (SEL[i[0]]) { a++; n++; } });
        var c = $('[data-gc="' + g.id + '"]', el); if (c) c.textContent = a + ' / ' + g.items.length;
      });
      var e = $('#peCount', el); if (e) e.textContent = 'متفعّل ' + n + ' من ' + t + ' صلاحية';
    }
    draw();
    return { get: function () { return allKeys(cat).filter(function (k) { return SEL[k]; }); } };
  };

  function summary(cat, perms) {
    if (!perms.length) return '<span class="small muted">مفيش صلاحيات</span>';
    return '<div class="pe-sum">' + cat.map(function (g) {
      var n = g.items.filter(function (i) { return perms.indexOf(i[0]) >= 0; }).length;
      return n ? '<span class="badge' + (n === g.items.length ? ' green' : '') + '">' + esc(g.icon || '') + ' ' + esc(g.title.split(' (')[0]) + ' ' + n + '/' + g.items.length + '</span>' : '';
    }).join('') + '</div>';
  }

  window.editUserPerms = function (D, u, after) {
    var body = modal('🔐 صلاحيات ' + esc(u.display_name || u.username), '<p class="small muted">فعّل أو أوقف كل صلاحية لوحدها. التعديل بيتطبق فوراً على الموظف من غير ما يعيد تسجيل الدخول، والشاشات والأزرار اللي ملهوش صلاحيتها بتختفي عنده والسيرفر بيرفضها.</p>' +
      '<div id="peBox"></div><div id="peErr"></div><button class="btn" type="button" id="peSave">حفظ الصلاحيات</button>', true);
    var ed = permsEditor($('#peBox', body), { data: D, selected: u.perms, exceptUser: u.user_id });
    $('#peSave').onclick = function () {
      var btn = this; busy(btn, true);
      sh('permsSave', { user_id: u.user_id, perms: ed.get() }).then(function (x) {
        closeModal(); toast('تم حفظ الصلاحيات ✓' + (x.added.length || x.removed.length ? ' (+' + x.added.length + ' / −' + x.removed.length + ')' : ''));
        if (after) after();
      }).catch(function (e) { busy(btn, false); $('#peErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    };
  };

  function tplForm(D, t, after) {
    t = t || { name: '', perms: [] };
    var body = modal(t.id ? 'تعديل قالب صلاحيات' : 'قالب صلاحيات جديد', '<label>اسم القالب *</label><input id="tpName" maxlength="60" value="' + esc(t.name) + '" placeholder="مثلاً: باريستا">' +
      '<div id="tpBox" style="margin-top:8px"></div><div id="tpErr"></div><div class="row"><button class="btn" type="button" id="tpSave">حفظ القالب</button>' +
      (t.id ? '<button class="btn ghost" type="button" id="tpDel" style="flex:0 0 auto;color:#DC2626">حذف القالب</button>' : '') + '</div>', true);
    var ed = permsEditor($('#tpBox', body), { data: D, selected: t.perms });
    $('#tpSave').onclick = function () {
      var btn = this; busy(btn, true);
      sh('templateSave', { id: t.id || '', name: $('#tpName').value, perms: ed.get() }).then(function () { closeModal(); toast('تم حفظ القالب ✓'); after(); })
        .catch(function (e) { busy(btn, false); $('#tpErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    };
    if (t.id) $('#tpDel').onclick = function () {
      var btn = this; if (btn.dataset.ok !== '1') { btn.dataset.ok = '1'; btn.textContent = 'اضغط تاني للتأكيد'; return; }
      busy(btn, true);
      sh('templateDelete', { id: t.id }).then(function () { closeModal(); toast('تم حذف القالب'); after(); })
        .catch(function (e) { busy(btn, false); $('#tpErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    };
  }

  window.viewPerms = function (v) {
    var load = function () {
      sh('permsData').then(function (D) {
        var cat = D.catalog, staff = D.users.filter(function (u) { return u.role !== 'owner'; });
        v.innerHTML = '<div class="card"><h2>🔐 إدارة الصلاحيات (Permissions Management)</h2>' +
          '<p class="small muted">صاحب المحل معاه كل الصلاحيات دايماً ومحدش يقدر يعدّلها. محدش يقدر يعدّل صلاحياته هو بنفسه. أي تعديل بيتطبق فوراً، وبيتسجل في سجل العمليات باسم اللي عمله والتاريخ والوقت.</p>' +
          D.users.map(function (u) {
            var owner = u.role === 'owner';
            return '<div class="pe-row"><div class="n"><b>' + esc(u.display_name || u.username) + '</b> <span class="small muted" style="direction:ltr">' + esc(u.username) + '</span> ' +
              (owner ? badge('صاحب المحل — كل الصلاحيات', 'gold') : '') + (u.active ? '' : ' ' + badge('موقوف', 'red')) + (u.self ? ' ' + badge('انت', 'gray') : '') +
              (owner ? '' : '<div style="margin-top:6px">' + summary(cat, u.perms) + '</div>') + '</div>' +
              (owner || u.self ? '' : '<button class="btn ghost sm" type="button" data-pe="' + esc(u.user_id) + '">تعديل الصلاحيات</button>') + '</div>';
          }).join('') + '</div>' +
          (staff.length > 1 ? '<div class="card" style="margin-top:12px"><h2>📋 نسخ صلاحيات موظف لموظف تاني</h2><div class="row"><div><label>من الموظف</label><select id="cpFrom">' +
            D.users.map(function (u) { return '<option value="' + esc(u.user_id) + '">' + esc(u.display_name || u.username) + (u.role === 'owner' ? ' (صاحب المحل)' : '') + '</option>'; }).join('') + '</select></div></div>' +
            '<label>إلى</label><div class="pe-grid" id="cpTo">' + staff.filter(function (u) { return !u.self; }).map(function (u) { return '<label class="check"><input type="checkbox" value="' + esc(u.user_id) + '"><span>' + esc(u.display_name || u.username) + '</span></label>'; }).join('') + '</div>' +
            '<div id="cpErr"></div><button class="btn sm" type="button" id="cpGo">نسخ الصلاحيات</button></div>' : '') +
          '<div class="card" style="margin-top:12px"><div class="toolbar"><h2 style="margin:0;flex:1">🧩 قوالب الصلاحيات (Permission Templates)</h2><button class="btn sm" type="button" id="tpNew">+ قالب جديد</button></div>' +
          '<p class="small muted">القوالب الجاهزة بتتطبق من فورم الموظف أو من «تعديل الصلاحيات»، وتقدر تعدّل أي صلاحية بعد التطبيق.</p>' +
          D.builtin.map(function (t) { return '<div class="pe-row"><div class="n"><b>' + esc(t.name) + '</b> ' + badge('جاهز', 'gray') + '<div style="margin-top:6px">' + summary(cat, t.perms) + '</div></div></div>'; }).join('') +
          D.templates.map(function (t) { return '<div class="pe-row"><div class="n"><b>' + esc(t.name) + '</b><div style="margin-top:6px">' + summary(cat, t.perms) + '</div></div><button class="btn ghost sm" type="button" data-tp="' + esc(t.id) + '">تعديل</button></div>'; }).join('') + '</div>';
        $all('[data-pe]', v).forEach(function (b) { b.onclick = function () { editUserPerms(D, D.users.filter(function (u) { return u.user_id === b.dataset.pe; })[0], load); }; });
        $all('[data-tp]', v).forEach(function (b) { b.onclick = function () { tplForm(D, D.templates.filter(function (t) { return t.id === b.dataset.tp; })[0], load); }; });
        $('#tpNew').onclick = function () { tplForm(D, null, load); };
        if ($('#cpGo')) $('#cpGo').onclick = function () {
          var btn = this, to = $all('#cpTo input', v).filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
          if (!to.length) { $('#cpErr').innerHTML = '<div class="err">اختار موظف واحد على الأقل</div>'; return; }
          busy(btn, true);
          sh('permsCopy', { from_user_id: $('#cpFrom').value, to_user_ids: to }).then(function (x) { toast('تم نسخ الصلاحيات لـ ' + x.copied.length + ' موظف ✓'); load(); })
            .catch(function (e) { busy(btn, false); $('#cpErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
        };
      }).catch(function (e) { v.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    };
    load();
  };
  window.permLabel = function (k) { return labelOf(window.PERM_CATALOG || [], k); };
})();
