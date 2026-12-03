/* Cake Shop — «المرتجعات» في لوحة التحكم (Returns & Points Adjustment).
 *   مرتجع كلي أو جزئي مربوط بالفاتورة الأصلية (كاشير / أونلاين ON- / ترابيزة TB-).
 *   المسودة مبتخصمش نقاط. الاعتماد بيخصم نقاط المنتجات المرتجعة بس ويسجلها في سجل النقاط (RETURN).
 *   كل البيانات من السيرفر (shopAdmin: returns, returnInvoice, returnPreview, returnSave, returnConfirm, returnCancel, returnSettings). */
(function () {
  var CSS = [
    '.rt-st{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.rt-st button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}.rt-st button.on{background:#211020;color:#fff;border-color:#211020}',
    '.rt-row{border:1px solid var(--line);border-radius:14px;padding:10px 12px;margin-bottom:8px;background:#fff}',
    '.rt-row .h{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}',
    '.rt-row .it{font-size:13px;color:#4B3A46;margin-top:4px}',
    '.rt-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
    '.rt-inv{background:#FFF7FB;border:1px solid var(--line);border-radius:14px;padding:10px 12px;margin:10px 0;font-size:14px}',
    '.rt-inv div{display:flex;justify-content:space-between;gap:10px;padding:3px 0}.rt-inv span:first-child{color:#937189;font-weight:700}',
    '.rt-ln{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;border-bottom:1px dashed var(--line);padding:8px 0}',
    '.rt-ln small{display:block;color:#937189}.rt-ln input{width:90px;text-align:center;direction:ltr}',
    '.rt-cash{display:grid;grid-template-columns:1fr 110px 34px;gap:6px;margin-bottom:6px}.rt-cash input:last-of-type{direction:ltr}',
    '.rt-prev{border:2px solid #EC5B9C;border-radius:14px;padding:10px 12px;margin:10px 0;background:#fff}',
    '.rt-prev .big{font-size:20px;font-weight:800}',
    '.rt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.rt-chips button{border:1px solid var(--line);background:#fff;border-radius:10px;padding:5px 9px;font:inherit;font-size:12.5px;cursor:pointer;text-align:start}'
  ].join('\n');
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var STA = { draft: ['مسودة', 'gold'], confirmed: ['معتمد', 'green'], cancelled: ['ملغي', 'gray'] };
  var DATA = null, F = '';

  function sh(action, payload) {
    return api('shopAdmin', SESSION, action, payload || {}).catch(function (e) {
      if (e.code === 'SESSION_EXPIRED' || e.message === 'SESSION_EXPIRED') { SESSION = ''; store('mc_admin_sess', null); showLogin('انتهت الجلسة، سجّل الدخول مرة أخرى'); throw new Error('انتهت الجلسة'); }
      throw e;
    });
  }
  function odt(iso) { var x = new Date(iso); return isNaN(x) ? '' : x.toLocaleString('ar-EG-u-nu-latn', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function stB(s) { var x = STA[s] || [s, 'gray']; return badge(x[0], x[1]); }
  function itemsTxt(r) {
    return (r.items || []).map(function (i) { return esc(i.name) + (i.key !== 'amt' ? ' × ' + i.qty : ' (' + money(i.value) + ')') + (i.points ? ' · <b class="neg">−' + (i.deducted !== undefined ? i.deducted : i.points) + '</b>' : ''); }).join('، ');
  }

  window.viewReturns = function (v) {
    sh('returns').then(function (d) { DATA = d; draw(v); if (GO_OPT.invoice) { var inv = GO_OPT.invoice; GO_OPT.invoice = ''; openNew(v, inv); } })
      .catch(function (e) { v.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
  };
  function reload(v) { return sh('returns').then(function (d) { DATA = d; if (CUR === 'returns') draw(v); }); }

  function draw(v) {
    var cnt = {}; DATA.returns.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; });
    var list = DATA.returns.filter(function (r) { return !F || r.status === F; });
    v.innerHTML = '<div class="card"><div class="row" style="align-items:center;margin-bottom:10px"><h2 style="flex:1;margin:0">↩️ المرتجعات وخصم النقاط</h2>' +
      (DATA.can_create !== false ? '<button class="btn sm" id="rtNew" type="button" style="flex:0 0 auto">+ مرتجع جديد</button>' : '') + '</div>' +
      '<p class="small muted" style="margin:0 0 10px">المرتجع بيتربط بالفاتورة الأصلية. «المسودة» مبتخصمش نقاط؛ النقاط بتتخصم بس لما المرتجع يتعتمد، وعلى المنتجات المرتجعة بس.' +
      (DATA.can_confirm ? '' : ' اعتماد المرتجع لصاحب المحل أو لموظف عنده صلاحية «إلغاء الفواتير».') + '</p>' +
      '<div class="rt-st"><button type="button" data-f=""' + (F ? '' : ' class="on"') + '>الكل (' + DATA.returns.length + ')</button>' +
      ['draft', 'confirmed', 'cancelled'].map(function (s) { return '<button type="button" data-f="' + s + '"' + (F === s ? ' class="on"' : '') + '>' + STA[s][0] + ' (' + (cnt[s] || 0) + ')</button>'; }).join('') + '</div>' +
      '<div id="rtList">' + (list.map(rowHtml).join('') || '<div class="empty">مفيش مرتجعات</div>') + '</div></div>' +
      (DATA.can_settings ? '<div class="card" style="margin-top:12px"><h2>⚙️ لو العميل صرف نقاط الفاتورة قبل ما يرجعها</h2>' +
        '<p class="small muted">بيحدد اللي يحصل لما النقاط المطلوب خصمها أكبر من رصيد العميل الحالي.</p>' +
        '<select id="rtMode">' + Object.keys(DATA.modes).map(function (k) { return '<option value="' + k + '"' + (k === DATA.mode ? ' selected' : '') + '>' + esc(DATA.modes[k]) + '</option>'; }).join('') + '</select>' +
        '<div style="height:8px"></div><button class="btn ghost sm" id="rtModeOk" type="button">حفظ</button></div>' : '');
    if ($('#rtNew')) $('#rtNew').onclick = function () { openNew(v, ''); };
    $all('[data-f]', v).forEach(function (b) { b.onclick = function () { F = b.dataset.f; draw(v); }; });
    var mo = $('#rtModeOk');
    if (mo) mo.onclick = function () { busy(mo, true); sh('returnSettings', { mode: $('#rtMode').value }).then(function (r) { DATA.mode = r.mode; toast('تم الحفظ ✓'); }).catch(function (e) { toast(e.message, true); }).then(function () { busy(mo, false); }); };
    bindRows($('#rtList'), v);
  }

  function rowHtml(r) {
    return '<div class="rt-row" data-id="' + esc(r.id) + '"><div class="h"><b>مرتجع #' + r.return_no + ' · ' + (r.kind === 'full' ? 'كلي' : 'جزئي') + '</b>' + stB(r.status) + '</div>' +
      '<div class="small muted">فاتورة <b>' + esc(r.invoice_no) + '</b> · ' + esc(r.source_ar) + ' · ' + esc(r.customer_name || 'من غير عميل') + (r.member_no ? ' (' + esc(r.member_no) + ')' : '') + ' · ' + esc(odt(r.created_at)) + '</div>' +
      '<div class="it">' + itemsTxt(r) + '</div>' +
      '<div class="small" style="margin-top:4px">قيمة المرتجع: <b>' + money(r.amount) + '</b> · ' +
      (r.status === 'confirmed'
        ? 'النقاط المخصومة: <b class="neg">−' + r.points_deducted + '</b>' + (r.points_written_off ? ' · اتلغى ' + r.points_written_off + ' نقطة لعدم كفاية الرصيد' : '') + (r.balance_after !== null ? ' · رصيد العميل بعدها: <b>' + fmtNum(r.balance_after) + '</b>' : '')
        : 'النقاط اللي هتتخصم عند الاعتماد: <b>' + r.points_due + '</b>') + '</div>' +
      '<div class="small muted">السبب: ' + esc(r.reason) + ' · سجّله ' + esc(r.created_by) + (r.confirmed_by ? ' · اعتمده ' + esc(r.confirmed_by) + ' ' + esc(odt(r.confirmed_at)) : '') + (r.status === 'cancelled' ? ' · ألغاه ' + esc(r.cancelled_by) + (r.cancel_reason ? ' (' + esc(r.cancel_reason) + ')' : '') : '') + '</div>' +
      (r.status === 'draft' ? '<div class="rt-acts">' + (DATA && DATA.can_confirm ? '<button type="button" class="btn sm" data-ok="' + esc(r.id) + '">✓ اعتماد وخصم النقاط</button>' : '') +
        '<button type="button" class="btn ghost sm" data-x="' + esc(r.id) + '" style="color:#B91C1C">إلغاء المسودة</button></div>' : '') + '</div>';
  }

  function bindRows(box, v) {
    $all('[data-ok]', box).forEach(function (b) {
      b.onclick = function () {
        twice(b, function () {
          b.innerHTML = b.dataset.orig; busy(b, true);
          sh('returnConfirm', { id: b.dataset.ok }).then(function (r) { toast(doneMsg(r)); return reload(v); }).catch(function (e) { toast(e.message, true); busy(b, false); });
        });
      };
    });
    $all('[data-x]', box).forEach(function (b) {
      b.onclick = function () {
        twice(b, function () {
          b.innerHTML = b.dataset.orig; busy(b, true);
          sh('returnCancel', { id: b.dataset.x }).then(function () { toast('اتلغت المسودة'); return reload(v); }).catch(function (e) { toast(e.message, true); busy(b, false); });
        });
      };
    });
  }
  // تأكيد من غير نوافذ المتصفح: أول ضغطة بتطلب ضغطة تانية خلال 5 ثواني
  function twice(btn, fn) {
    if (btn.dataset.armed) { delete btn.dataset.armed; clearTimeout(btn._t); fn(); return; }
    btn.dataset.armed = '1'; btn.dataset.orig = btn.innerHTML; btn.innerHTML = '⚠️ اضغط تاني للتأكيد';
    btn._t = setTimeout(function () { delete btn.dataset.armed; btn.innerHTML = btn.dataset.orig; }, 5000);
  }
  function doneMsg(r) {
    return 'تم اعتماد المرتجع #' + r.return_no + ' ✓' + (r.points_deducted ? ' · اتخصم ' + r.points_deducted + ' نقطة' : ' · مفيش نقاط اتخصمت') + (r.balance_after !== null && r.balance_after !== undefined ? ' · رصيد العميل ' + fmtNum(r.balance_after) : '');
  }

  /* ---------- مرتجع جديد ---------- */
  function openNew(v, invoiceNo) {
    var recent = (DATA && DATA.recent) || [];
    var body = modal('↩️ مرتجع جديد',
      '<label>رقم الفاتورة الأصلية</label><div class="row"><input id="rtInvNo" placeholder="مثلاً ON-1003 أو TB-1001 أو رقم فاتورة الكاشير" value="' + esc(invoiceNo || '') + '" style="direction:ltr">' +
      '<button class="btn sm" id="rtInvGo" type="button" style="flex:0 0 auto">عرض الفاتورة</button></div>' +
      (recent.length ? '<div class="small muted" style="margin-top:8px">آخر الفواتير:</div><div class="rt-chips">' + recent.slice(0, 12).map(function (x) { return '<button type="button" data-inv="' + esc(x.invoice_no) + '"><b>' + esc(x.invoice_no) + '</b> · ' + esc(x.customer_name || 'بدون عميل') + ' · ' + money(x.net_amount) + '</button>'; }).join('') + '</div>' : '') +
      '<div id="rtBox"></div>', true);
    var go = function () { loadInv(v, $('#rtInvNo').value); };
    $('#rtInvGo').onclick = go;
    $('#rtInvNo').onkeydown = function (e) { if (e.key === 'Enter') go(); };
    $all('[data-inv]', body).forEach(function (b) { b.onclick = function () { $('#rtInvNo').value = b.dataset.inv; go(); }; });
    if (invoiceNo) go();
  }

  function loadInv(v, no) {
    var box = $('#rtBox'); loading(box);
    sh('returnInvoice', { invoice_no: no }).then(function (d) { drawInv(v, d); }).catch(function (e) { box.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
  }

  function drawInv(v, d) {
    var inv = d.invoice, box = $('#rtBox'), bal = d.balance;
    var r = function (a, b) { return '<div><span>' + a + '</span><span>' + b + '</span></div>'; };
    var html = '<div class="rt-inv">' + r('الفاتورة', '<b>' + esc(inv.invoice_no) + '</b> · ' + esc(inv.source_ar) + (inv.ref ? ' · ' + esc(inv.ref) : '')) + r('التاريخ', esc(odt(inv.created_at))) +
      r('العميل', inv.customer_id ? esc(inv.customer_name) + ' · ' + esc(inv.member_no) : 'من غير عميل (مفيش نقاط)') + r('قيمة الفاتورة', money(inv.net)) +
      r('نقاط الفاتورة', '<b>' + inv.points + '</b>' + (inv.points_already_deducted ? ' (اتخصم منها ' + inv.points_already_deducted + ' في مرتجعات سابقة)' : '')) +
      (inv.returns_count ? r('المتبقي من قيمة الفاتورة', money(inv.remaining_amount)) : '') +
      (bal ? r('رصيد العميل الحالي', '<b>' + fmtNum(bal.net < 0 ? bal.net : bal.available) + '</b> نقطة') : '') + '</div>';
    var left = inv.cashier ? inv.remaining_amount > 0 : inv.lines.some(function (l) { return l.remaining > 0; });
    if (!left) html += '<div class="empty">الفاتورة دي اترجعت بالكامل.</div>';
    else {
      html += '<label class="switch-row" style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" id="rtFull"> <b>مرتجع كلي</b> <span class="small muted">(كل اللي فاضل في الفاتورة، وبيلغي كل نقاطها)</span></label>';
      if (inv.cashier) {
        html += '<p class="small muted" style="margin:4px 0">فاتورة كاشير: اكتب اسم كل منتج مرتجع وقيمته.</p><div id="rtCash"></div><button type="button" class="btn ghost sm" id="rtCashAdd">+ منتج تاني</button>';
      } else {
        html += '<div id="rtLines">' + inv.lines.map(function (l) {
          return '<div class="rt-ln"><div><b>' + esc(l.name) + '</b><small>اشترى ' + l.qty + (l.returned ? ' · اترجع ' + l.returned : '') + ' · ' + money(l.unit) + ' للواحدة' + (l.eligible ? '' : ' · مستثنى من النقاط') + '</small></div>' +
            (l.remaining > 0 ? '<input type="number" min="0" max="' + l.remaining + '" step="1" value="0" data-k="' + esc(l.key) + '" inputmode="numeric">' : '<span class="small muted">اترجع بالكامل</span>') + '</div>';
        }).join('') + '</div>';
      }
      html += '<label style="margin-top:10px">سبب المرتجع *</label><input id="rtReason" maxlength="300" placeholder="مثلاً: المنتج وصل تالف">' +
        '<div id="rtPrev"></div><div id="rtErr"></div><div class="rt-acts">' + (DATA.can_create !== false ? '<button type="button" class="btn ghost" id="rtDraft">حفظ كمسودة (من غير خصم)</button>' : '') +
        (DATA.can_confirm && DATA.can_create !== false ? '<button type="button" class="btn" id="rtSaveOk">حفظ واعتماد المرتجع</button>' : '') + '</div>';
    }
    if (d.history && d.history.length) html += '<h3 style="margin:16px 0 6px">مرتجعات الفاتورة دي</h3>' + d.history.map(rowHtml).join('');
    box.innerHTML = html;
    if (d.history && d.history.length) bindRows(box, v);
    if (!left) return;

    var cashRow = function () {
      var div = document.createElement('div'); div.className = 'rt-cash';
      div.innerHTML = '<input placeholder="اسم المنتج" maxlength="80" data-n><input placeholder="القيمة" inputmode="decimal" data-a><button type="button" class="btn ghost sm" title="شيل">×</button>';
      div.querySelector('button').onclick = function () { div.parentNode.removeChild(div); upd(); };
      $all('input', div).forEach(function (i) { i.oninput = upd; });
      $('#rtCash').appendChild(div);
    };
    var payload = function () {
      var p = { invoice_no: inv.invoice_no, full: $('#rtFull').checked, reason: $('#rtReason').value };
      if (inv.cashier) p.lines = $all('#rtCash .rt-cash').map(function (x) { return { name: $('[data-n]', x).value, amount: Number(String($('[data-a]', x).value).replace(',', '.')) || 0 }; });
      else p.lines = $all('#rtLines [data-k]').map(function (i) { return { key: i.dataset.k, qty: Math.floor(Number(i.value) || 0) }; }).filter(function (x) { return x.qty > 0; });
      return p;
    };
    var tmr = 0, seq = 0;
    var upd = function () {
      clearTimeout(tmr);
      var full = $('#rtFull').checked;
      $all('#rtLines input, #rtCash input, #rtCashAdd').forEach(function (i) { i.disabled = full; });
      tmr = setTimeout(function () {
        var p = payload(), my = ++seq;
        if (!p.full && !(p.lines || []).some(function (x) { return x.qty > 0 || x.amount > 0; })) { $('#rtPrev').innerHTML = ''; return; }
        sh('returnPreview', p).then(function (x) { if (my === seq) drawPrev(x); }).catch(function (e) { if (my === seq) $('#rtPrev').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
      }, 350);
    };
    if (inv.cashier) { cashRow(); $('#rtCashAdd').onclick = function () { cashRow(); }; }
    $all('#rtLines [data-k]').forEach(function (i) { i.oninput = upd; });
    $('#rtFull').onchange = upd;

    var save = function (btn, andConfirm) {
      $('#rtErr').innerHTML = ''; busy(btn, true);
      sh('returnSave', payload()).then(function (r) {
        if (!andConfirm) { toast('اتحفظ المرتجع #' + r.return_no + ' كمسودة (مفيش نقاط اتخصمت)'); return null; }
        return sh('returnConfirm', { id: r.id }).then(function (c) { toast(doneMsg(c)); }).catch(function (e) { toast('المرتجع اتحفظ كمسودة بس متعتمدش: ' + e.message, true); });
      }).then(function () { closeModal(); F = ''; return reload(v); })
        .catch(function (e) { $('#rtErr').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; busy(btn, false); });
    };
    if ($('#rtDraft')) $('#rtDraft').onclick = function () { save($('#rtDraft'), false); };
    var so = $('#rtSaveOk');
    if (so) so.onclick = function () { twice(so, function () { so.innerHTML = so.dataset.orig; save(so, true); }); };
  }

  function drawPrev(x) {
    var p = x.plan, e = x.effect, inv = x.invoice;
    var html = '<div class="rt-prev"><div class="small muted">' + (p.kind === 'full' ? 'مرتجع كلي' : 'مرتجع جزئي') + ' · قيمة المرتجع ' + money(p.amount) + '</div>' +
      '<div class="big">' + (inv.customer_id ? 'هيتخصم ' + p.points_due + ' نقطة عند الاعتماد' : 'فاتورة من غير عميل: مفيش نقاط تتخصم') + '</div>' +
      '<div class="small">' + p.items.map(function (i) { return esc(i.name) + (i.key !== 'amt' ? ' × ' + i.qty : '') + ': ' + (i.eligible ? '−' + i.points + ' نقطة' : 'مستثنى من النقاط (مفيش خصم)'); }).join('<br>') + '</div>';
    if (e && e.blocked) html += '<div class="err" style="margin-top:8px">' + esc(e.message) + '</div>';
    else if (e && e.written_off) html += '<div class="small" style="margin-top:6px;color:#B45309">رصيد العميل مش كفاية: هيتخصم ' + e.deducted + ' بس واللي فاضل (' + e.written_off + ') هيتلغى، حسب إعداد المرتجعات.</div>';
    else if (x.balance && p.points_due > x.balance.available) html += '<div class="small" style="margin-top:6px;color:#B45309">العميل صرف جزء من نقاط الفاتورة: رصيده هيبقى بالسالب (' + fmtNum((x.balance.net < 0 ? x.balance.net : x.balance.available) - p.points_due) + ') ويتسدد من نقاط مشترياته الجاية.</div>';
    html += '</div>';
    $('#rtPrev').innerHTML = html;
  }
})();
