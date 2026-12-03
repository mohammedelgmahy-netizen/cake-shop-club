/**
 * Cake Shop Dessert Cafe — المرتجعات وخصم النقاط (Returns & Points Adjustment).
 * الجدول: cakeshop.mc_shop_returns (server/shop-returns.sql).
 *
 * - كل مرتجع مربوط بالفاتورة الأصلية (mc_transactions): فواتير الكاشير، فواتير الطلبات الأونلاين ON-<رقم الطلب>،
 *   وفواتير الترابيزات TB-<رقم الجلسة>. فواتير الأونلاين والترابيزات بيترجع منها منتجات بالكمية،
 *   وفاتورة الكاشير (مفيهاش منتجات متسجلة) بيترجع منها مبلغ مع اسم المنتج.
 * - المسودة (draft) مبتخصمش أي نقاط. الخصم بيحصل مرة واحدة بس عند الاعتماد (confirmed).
 * - النقاط المخصومة = نصيب المنتجات المرتجعة من النقاط اللي العميل أخدها فعلاً على الفاتورة
 *   (بالتناسب مع قيمة المنتجات اللي بتاخد نقاط). المرتجع الكلي بيلغي كل نقاط الفاتورة بالظبط.
 *   المنتجات المستثناة من النقاط مبيتخصمش عنها حاجة.
 * - منع التكرار: الكمية المرتجعة من كل سطر متقدرش تعدي الكمية الأصلية (محسوبة من كل المرتجعات المعتمدة)،
 *   والاعتماد بيقفل صف الفاتورة وصف المرتجع، وفهرس فريد على حركة النقاط (ref_id) بيمنع تسجيل نفس الخصم مرتين.
 * - كل خصم بيتسجل في سجل النقاط كحركة نوع RETURN، ومفيش أي حركة قديمة بتتمسح.
 */

const T = (s) => String(s === undefined || s === null ? '' : s).trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const money2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const EPS = 1e-6;

export const RETURN_ACTIONS = ['returns', 'returnInvoice', 'returnPreview', 'returnSave', 'returnConfirm', 'returnCancel', 'returnSettings'];
export const RETURN_MODES = {
  negative: 'اسمح برصيد سالب (يتسدد من نقاط مشترياته الجاية)',
  cap: 'اخصم المتاح في رصيده بس والباقي يتلغى',
  block: 'متعتمدش المرتجع لحد ما رصيده يكفي',
};
const SRC_AR = { cashier: 'فاتورة كاشير', online: 'طلب أونلاين', table: 'ترابيزة' };

/**
 * حساب المرتجع (من غير قاعدة بيانات، علشان يتختبر لوحده).
 * inv  = { cashier, net, points, lines: [{ key, name, qty, unit, eligible }] }
 * prev = { qty: { key: n }, amount, eligible, due }   (مجموع المرتجعات المعتمدة قبل كده على نفس الفاتورة)
 * req  = { full: true } أو { lines: [{ key, qty }] } (فاتورة بمنتجات) أو { lines: [{ name, amount }] } (فاتورة كاشير)
 */
export function planReturn(inv, prev, req) {
  prev = prev || {};
  const prevQty = prev.qty || {};
  const P = Math.max(0, Math.round(Number(inv.points) || 0));
  let dueSoFar = Math.max(0, Math.round(Number(prev.due) || 0));
  let cum = Number(prev.eligible) || 0;
  const items = [];
  const target = (eligibleTotal, done) => (done ? P : Math.min(P, Math.round(P * cum / eligibleTotal)));

  if (inv.cashier) {
    const net = money2(inv.net);
    const remaining = money2(net - (Number(prev.amount) || 0));
    if (remaining <= 0) throw new Error('الفاتورة دي اترجعت بالكامل قبل كده');
    let lines;
    if (req.full) lines = [{ name: 'الفاتورة كاملة', amount: remaining }];
    else {
      lines = (Array.isArray(req.lines) ? req.lines : []).slice(0, 30).map((l) => ({ name: T(l && l.name).slice(0, 80), amount: money2(l && l.amount) }))
        .filter((l) => l.name || l.amount);
      if (!lines.length) throw new Error('اكتب المنتج المرتجع وقيمته');
      for (const l of lines) {
        if (!l.name) throw new Error('اكتب اسم المنتج المرتجع');
        if (!(l.amount > 0)) throw new Error('اكتب قيمة «' + l.name + '»');
      }
      const sum = money2(lines.reduce((s, l) => s + l.amount, 0));
      if (sum > remaining + 0.005) throw new Error('قيمة المرتجع (' + sum + ') أكبر من المتبقي في الفاتورة (' + remaining + ')');
    }
    let returned = Number(prev.amount) || 0;
    for (const l of lines) {
      returned += l.amount;
      const done = returned >= net - 0.005;
      let pts = 0;
      if (P > 0 && net > 0) { cum += l.amount; const t = target(net, done); pts = Math.max(0, t - dueSoFar); dueSoFar += pts; }
      items.push({ key: 'amt', name: l.name, qty: 1, value: l.amount, eligible: P > 0, points: pts });
    }
    const amount = money2(items.reduce((s, i) => s + i.value, 0));
    return { items, amount, points_due: items.reduce((s, i) => s + i.points, 0), kind: returned >= net - 0.005 ? 'full' : 'partial', eligible_value: cum };
  }

  const lines = inv.lines || [];
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const remainingOf = (l) => l.qty - (prevQty[l.key] || 0);
  let want;
  if (req.full) want = lines.filter((l) => remainingOf(l) > 0).map((l) => ({ key: l.key, qty: remainingOf(l) }));
  else {
    const m = new Map();
    for (const r of (Array.isArray(req.lines) ? req.lines : []).slice(0, 100)) {
      const k = T(r && r.key), q = Math.floor(Number(r && r.qty));
      if (!byKey.has(k) || !(q > 0)) continue;
      m.set(k, (m.get(k) || 0) + q);
    }
    want = lines.filter((l) => m.has(l.key)).map((l) => ({ key: l.key, qty: m.get(l.key) }));
  }
  if (!want.length) throw new Error(lines.some((l) => remainingOf(l) > 0) ? 'اختار المنتجات المرتجعة وكميتها' : 'الفاتورة دي اترجعت بالكامل قبل كده');
  for (const w of want) {
    const l = byKey.get(w.key), rem = remainingOf(l);
    if (w.qty > rem) throw new Error('«' + l.name + '»: ' + (rem > 0 ? 'المتاح للإرجاع ' + rem + ' بس' : 'اترجع بالكامل قبل كده'));
  }
  const eligibleTotal = lines.reduce((s, l) => s + (l.eligible ? l.qty * l.unit : 0), 0);
  const itemsTotal = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const after = Object.assign({}, prevQty);
  want.forEach((w) => { after[w.key] = (after[w.key] || 0) + w.qty; });
  const allDone = lines.every((l) => (after[l.key] || 0) >= l.qty);
  // آخر سطر بياخد نقاط في المرتجع ده: لو بعده كل المنتجات اللي بتاخد نقاط اترجعت، الإجمالي بيبقى نقاط الفاتورة بالظبط
  const eligDone = lines.every((l) => !l.eligible || (after[l.key] || 0) >= l.qty);
  const lastElig = want.map((w) => byKey.get(w.key).eligible).lastIndexOf(true);
  want.forEach((w, i) => {
    const l = byKey.get(w.key);
    const value = w.qty * l.unit;
    let pts = 0;
    if (l.eligible && P > 0 && eligibleTotal > EPS) {
      cum += value;
      const t = target(eligibleTotal, eligDone && i === lastElig);
      pts = Math.max(0, t - dueSoFar); dueSoFar += pts;
    }
    items.push({ key: l.key, name: l.name, qty: w.qty, value: money2(value), value_raw: value, eligible: !!l.eligible, points: pts });
  });
  // قيمة المرتجع بالفلوس: بنفس نسبة الخصومات اللي اتعملت على الفاتورة
  const factor = itemsTotal > EPS ? Math.min(1, Number(inv.net) / itemsTotal) : 1;
  let amount = money2(items.reduce((s, i) => s + i.value, 0) * factor);
  if (allDone) amount = money2(Number(inv.net) - (Number(prev.amount) || 0));
  return { items, amount: Math.max(0, amount), points_due: items.reduce((s, i) => s + i.points, 0), kind: allDone ? 'full' : 'partial', eligible_value: cum };
}

/**
 * توزيع الخصم الفعلي على السطور حسب إعداد الرصيد غير الكافي.
 * بيرجع { deducted, written_off, per: [نقاط مخصومة لكل سطر] } أو بيرمي خطأ لو الإعداد block والرصيد مش كفاية.
 */
export function applyMode(items, available, mode) {
  const due = items.reduce((s, i) => s + i.points, 0);
  const avail = Math.max(0, Math.floor(Number(available) || 0));
  if (mode === 'block' && due > avail) {
    throw new Error('رصيد العميل ' + avail + ' نقطة وده أقل من النقاط المطلوب خصمها (' + due + '). العميل صرف جزء من نقاط الفاتورة؛ '
      + 'المرتجع مش هيتعتمد لحد ما رصيده يكفي، أو صاحب المحل يغيّر إعداد «الرصيد غير الكافي» في صفحة المرتجعات.');
  }
  let left = mode === 'cap' ? Math.min(due, avail) : due;
  const per = items.map((i) => { const d = Math.min(i.points, left); left -= d; return d; });
  const deducted = per.reduce((s, x) => s + x, 0);
  return { due, deducted, written_off: due - deducted, per };
}

// ---------------- قاعدة البيانات ----------------
async function returnMode(q) {
  const r = await q.unsafe('select return_points_mode from cakeshop.mc_shop_settings where id = 1');
  const m = r.length ? r[0].return_points_mode : 'negative';
  return RETURN_MODES[m] ? m : 'negative';
}

function lineName(it) {
  return T(it.name) + (it.color ? ' (' + T(it.color) + ')' : '') + (it.variant ? ' – ' + T(it.variant) : '');
}
function orderLines(o, prefix) {
  const items = Array.isArray(o.items) ? o.items : [];
  const legacy = o.points_amount === null || o.points_amount === undefined; // طلبات قديمة: كل قيمة الطلب كانت بتاخد نقاط
  return items.map((it, i) => {
    const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
    return { key: prefix + i, name: lineName(it), qty, unit: Number(it.line_total || 0) / qty, eligible: legacy || it.points === undefined ? true : !!it.points };
  });
}

/** الفاتورة الأصلية + منتجاتها. q = sql أو transaction. lock = نقفل صف الفاتورة وقت الاعتماد */
async function loadInvoice(q, invoiceNo, lock) {
  const no = T(invoiceNo).slice(0, 60);
  if (!no) throw new Error('اكتب رقم الفاتورة');
  const rows = await q.unsafe(`select txn_id, invoice_no, customer_id, member_no, amount, net_amount, points_earned, status, branch_id, created_at
    from cakeshop.mc_transactions where upper(invoice_no) = upper($1) order by (status <> 'void') desc, created_at desc limit 1${lock ? ' for update' : ''}`, [no]);
  if (!rows.length) throw new Error('مفيش فاتورة بالرقم ده');
  const t = rows[0];
  if (t.status === 'void') throw new Error('الفاتورة دي ملغاة، مينفعش يتعمل عليها مرتجع');
  const inv = { txn_id: t.txn_id, invoice_no: t.invoice_no, customer_id: t.customer_id || '', member_no: t.member_no || '', branch_id: t.branch_id || '',
    net: money2(t.net_amount), points: Math.round(Number(t.points_earned) || 0), created_at: t.created_at, source: 'cashier', cashier: true, lines: [], ref: '' };
  const on = /^ON-(\d+)$/i.exec(t.invoice_no), tb = /^TB-(\d+)$/i.exec(t.invoice_no);
  if (on) {
    const o = await q.unsafe('select id, order_no, items, points_amount, customer_id from cakeshop.mc_shop_orders where order_no = $1', [Number(on[1])]);
    if (o.length && (!inv.customer_id || o[0].customer_id === inv.customer_id)) {
      inv.source = 'online'; inv.cashier = false; inv.ref = 'طلب #' + o[0].order_no; inv.lines = orderLines(o[0], 'i');
    }
  } else if (tb) {
    const s = await q.unsafe('select id, session_no, table_name from cakeshop.mc_shop_table_sessions where session_no = $1', [Number(tb[1])]);
    if (s.length) {
      const os = await q.unsafe(`select order_no, items, points_amount from cakeshop.mc_shop_orders where session_id = $1 and status not in ('cancelled', 'rejected') order by created_at`, [s[0].id]);
      inv.source = 'table'; inv.cashier = false; inv.ref = s[0].table_name + ' · جلسة #' + s[0].session_no;
      os.forEach((o) => { inv.lines = inv.lines.concat(orderLines(o, o.order_no + ':')); });
    }
  }
  if (!inv.cashier && !inv.lines.length) inv.cashier = true; // مفيش منتجات متسجلة: نرجع بالمبلغ زي فاتورة الكاشير
  if (!inv.cashier && inv.points > 0 && !inv.lines.some((l) => l.eligible)) inv.lines.forEach((l) => { l.eligible = true; });
  if (inv.customer_id) {
    const c = await q.unsafe('select name, phone, member_no from cakeshop.mc_customers where customer_id = $1', [inv.customer_id]);
    if (c.length) { inv.customer_name = c[0].name; inv.customer_phone = c[0].phone; inv.member_no = c[0].member_no || inv.member_no; }
  }
  return inv;
}

async function prevReturns(q, txnId) {
  const rows = await q.unsafe("select items, amount, points_due from cakeshop.mc_shop_returns where txn_id = $1 and status = 'confirmed'", [txnId]);
  const prev = { qty: {}, amount: 0, eligible: 0, due: 0, count: rows.length };
  rows.forEach((r) => {
    prev.amount += Number(r.amount) || 0; prev.due += Number(r.points_due) || 0;
    (Array.isArray(r.items) ? r.items : []).forEach((i) => {
      if (i.key !== 'amt') prev.qty[i.key] = (prev.qty[i.key] || 0) + (Number(i.qty) || 0);
      if (i.eligible) prev.eligible += Number(i.value_raw !== undefined ? i.value_raw : i.value) || 0;
    });
  });
  prev.amount = money2(prev.amount);
  return prev;
}

function publicInvoice(inv, prev) {
  return {
    txn_id: inv.txn_id, invoice_no: inv.invoice_no, source: inv.source, source_ar: SRC_AR[inv.source], ref: inv.ref, created_at: inv.created_at,
    customer_id: inv.customer_id, customer_name: inv.customer_name || '', customer_phone: inv.customer_phone || '', member_no: inv.member_no,
    net: inv.net, points: inv.points, cashier: inv.cashier,
    remaining_amount: money2(inv.net - prev.amount), points_already_deducted: prev.due, returns_count: prev.count,
    lines: inv.lines.map((l) => ({ key: l.key, name: l.name, qty: l.qty, returned: prev.qty[l.key] || 0, remaining: l.qty - (prev.qty[l.key] || 0), unit: money2(l.unit), eligible: l.eligible })),
  };
}

function cleanReq(p) {
  return { full: !!p.full, lines: Array.isArray(p.lines) ? p.lines.slice(0, 100) : [] };
}

async function custPoints(ctx, customerId, recalc) {
  if (!customerId || !ctx.publicApi) return null;
  const r = await ctx.publicApi('_custPoints', { customer_id: customerId, recalc: !!recalc });
  if (!r || !r.ok || !r.data) return null;
  return { available: Number(r.data.available) || 0, net: Number(r.data.net) || 0 };
}

function retRow(r) {
  return Object.assign({}, r, { return_no: Number(r.return_no), amount: Number(r.amount), balance_after: r.balance_after === null ? null : Number(r.balance_after),
    source_ar: SRC_AR[r.source] || r.source, items: Array.isArray(r.items) ? r.items : [] });
}

async function preview(ctx, p) {
  const { sql } = ctx;
  const inv = await loadInvoice(sql, p.invoice_no);
  const prev = await prevReturns(sql, inv.txn_id);
  const plan = planReturn(inv, prev, cleanReq(p));
  const mode = await returnMode(sql);
  const bal = await custPoints(ctx, inv.customer_id, false);
  let effect = null;
  if (inv.customer_id && plan.points_due > 0) {
    try { const a = applyMode(plan.items, bal ? bal.available : 0, mode); effect = { deducted: a.deducted, written_off: a.written_off, blocked: false }; }
    catch (e) { effect = { deducted: 0, written_off: 0, blocked: true, message: e.message }; }
  }
  return { invoice: publicInvoice(inv, prev), plan, mode, mode_ar: RETURN_MODES[mode], balance: bal, effect };
}

async function saveDraft(ctx, user, p) {
  const { sql } = ctx;
  const reason = T(p.reason).slice(0, 300);
  if (reason.length < 2) throw new Error('اكتب سبب المرتجع');
  const inv = await loadInvoice(sql, p.invoice_no);
  const prev = await prevReturns(sql, inv.txn_id);
  const req = cleanReq(p);
  const plan = planReturn(inv, prev, req);
  const [r] = await sql.unsafe(`insert into cakeshop.mc_shop_returns (return_no, txn_id, invoice_no, source, customer_id, customer_name, member_no, kind, status, items, amount, points_due, reason, created_by)
    values (nextval('cakeshop.mc_shop_return_no'), $1, $2, $3, $4, $5, $6, $7, 'draft', $8::text::jsonb, $9, $10, $11, $12) returning *`,
    [inv.txn_id, inv.invoice_no, inv.source, inv.customer_id, inv.customer_name || '', inv.member_no, plan.kind,
      JSON.stringify(plan.items.map((i) => Object.assign({}, i, { req_full: req.full || undefined }))), plan.amount, plan.points_due, reason, user.name || '']);
  return retRow(r);
}

/** اعتماد المرتجع: هنا بس بيتخصم من النقاط، ومرة واحدة بس */
async function confirmReturn(ctx, user, id) {
  const { sql } = ctx;
  if (!UUID.test(id)) throw new Error('المرتجع غير موجود');
  const r0 = await sql.unsafe('select status, customer_id from cakeshop.mc_shop_returns where id = $1', [id]);
  if (!r0.length) throw new Error('المرتجع غير موجود');
  if (r0[0].status !== 'draft') throw new Error(r0[0].status === 'confirmed' ? 'المرتجع ده اتعتمد قبل كده' : 'المرتجع ده ملغي');
  const mode = await returnMode(sql);
  const bal = await custPoints(ctx, r0[0].customer_id, false);
  const res = await sql.begin(async (tx) => {
    await tx.unsafe("select set_config('cakeshop.actor', $1, true)", [user.name || 'الإدارة']);
    const rr = await tx.unsafe('select * from cakeshop.mc_shop_returns where id = $1 for update', [id]);
    const r = rr[0];
    if (!r || r.status !== 'draft') throw new Error('المرتجع ده اتعتمد أو اتلغى بالفعل');
    // قفل الفاتورة: مرتجعين على نفس الفاتورة مبيتعتمدوش في نفس اللحظة
    const inv = await loadInvoice(tx, r.invoice_no, true);
    if (inv.txn_id !== r.txn_id) throw new Error('الفاتورة الأصلية للمرتجع ده اتلغت');
    const prev = await prevReturns(tx, r.txn_id);
    const items0 = Array.isArray(r.items) ? r.items : [];
    const req = items0.some((i) => i.req_full) ? { full: true }
      : { lines: items0.map((i) => (inv.cashier ? { name: i.name, amount: i.value } : { key: i.key, qty: i.qty })) };
    const plan = planReturn(inv, prev, req);
    let a = { due: plan.points_due, deducted: 0, written_off: 0, per: plan.items.map(() => 0) };
    if (inv.customer_id && plan.points_due > 0) a = applyMode(plan.items, bal ? bal.available : 0, mode);
    const retNo = Number(r.return_no);
    for (let i = 0; i < plan.items.length; i++) {
      const it = plan.items[i], d = a.per[i];
      it.deducted = d;
      if (!(d > 0)) continue;
      let reason = 'Return – ' + it.name + (it.key !== 'amt' ? ' × ' + it.qty : '') + ' – فاتورة ' + inv.invoice_no + ' – مرتجع #' + retNo;
      if (d < it.points) reason += ' (اتلغى ' + (it.points - d) + ' نقطة لعدم كفاية الرصيد)';
      await tx.unsafe(`insert into cakeshop.mc_pointsledger (entry_id, customer_id, type, points, ref_type, ref_id, invoice_no, reason, expires_at, balance_after, employee_id, employee_name, branch_id, created_at)
        values ('P-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), $1, 'RETURN', $2, 'return', $3, $4, $5, null, 0, $6, $7, $8, now())`,
        [inv.customer_id, -d, 'R' + retNo + ':' + i, inv.invoice_no, reason.slice(0, 300), T(user.employee_id || user.user_id || ''), user.name || '', inv.branch_id || 'MAIN']);
    }
    // النقاط اللي اتلغت لعدم كفاية الرصيد (إعداد cap) بتتسجل على كل سطر
    plan.items.forEach((it, i) => { if (it.points > a.per[i]) it.written_off = it.points - a.per[i]; });
    const upd = await tx.unsafe(`update cakeshop.mc_shop_returns set status = 'confirmed', items = $2::text::jsonb, amount = $3, kind = $4, points_due = $5,
        points_deducted = $6, points_written_off = $7, points_mode = $8, confirmed_by = $9, confirmed_at = now()
      where id = $1 and status = 'draft' returning *`,
      [id, JSON.stringify(plan.items.map((i) => { const o = Object.assign({}, i); delete o.req_full; return o; })), plan.amount, plan.kind, a.due, a.deducted, a.written_off,
        inv.customer_id && a.due > 0 ? mode : '', user.name || '']);
    if (!upd.length) throw new Error('المرتجع ده اتعتمد أو اتلغى بالفعل');
    return { row: upd[0], customer_id: inv.customer_id, deducted: a.deducted };
  });
  // تحديث رصيد العميل وإجمالي نقاطه في الداشبورد فوراً (بنفس حسبة نظام الولاء)
  let balance = null;
  if (res.customer_id) {
    try {
      const b = await custPoints(ctx, res.customer_id, true);
      if (b) {
        balance = b.net < 0 ? b.net : b.available;
        await sql.unsafe("update cakeshop.mc_pointsledger set balance_after = $2 where ref_type = 'return' and ref_id like $1", ['R' + Number(res.row.return_no) + ':%', balance]);
        await sql.unsafe('update cakeshop.mc_shop_returns set balance_after = $2 where id = $1', [id, balance]);
      }
    } catch (e) { console.error(e); }
  }
  return Object.assign(retRow(res.row), { balance_after: balance });
}

async function cancelDraft(sql, user, id, reason) {
  if (!UUID.test(id)) throw new Error('المرتجع غير موجود');
  const r = await sql.unsafe(`update cakeshop.mc_shop_returns set status = 'cancelled', cancelled_by = $2, cancelled_at = now(), cancel_reason = $3
    where id = $1 and status = 'draft' returning *`, [id, user.name || '', T(reason).slice(0, 300)]);
  if (!r.length) throw new Error('المسودة بس هي اللي تتلغي؛ المرتجع المعتمد بيفضل في السجل');
  return retRow(r[0]);
}

export async function returnsAdmin(ctx, user, action, p) {
  const { sql } = ctx;
  const perms = user.permissions || [];
  // الصلاحيات التفصيلية (server/perms.js) لو موجودة، وإلا الصلاحيات القديمة
  const can = typeof user.can === 'function' ? user.can : (k) => user.role === 'owner' || perms.indexOf({ 'invoices.delete': 'void', 'settings.edit': 'settings' }[k]) >= 0;
  const canConfirm = can('invoices.delete');
  if (action === 'returns') {
    const st = ['draft', 'confirmed', 'cancelled'].indexOf(T(p.status)) >= 0 ? T(p.status) : '';
    const rows = await sql.unsafe(`select * from cakeshop.mc_shop_returns ${st ? 'where status = $1' : ''} order by created_at desc limit 500`, st ? [st] : []);
    const recent = await sql.unsafe(`select t.invoice_no, t.net_amount, t.points_earned, t.created_at, coalesce(c.name, '') as customer_name
      from cakeshop.mc_transactions t left join cakeshop.mc_customers c on c.customer_id = t.customer_id
      where t.status <> 'void' order by t.created_at desc limit 30`);
    return { returns: rows.map(retRow), recent: recent.map((x) => Object.assign(x, { net_amount: Number(x.net_amount), points_earned: Number(x.points_earned) })),
      mode: await returnMode(sql), modes: RETURN_MODES, can_confirm: canConfirm, can_settings: can('settings.edit'), can_create: can('invoices.edit') };
  }
  if (action === 'returnInvoice') {
    const inv = await loadInvoice(sql, p.invoice_no);
    const prev = await prevReturns(sql, inv.txn_id);
    const bal = await custPoints(ctx, inv.customer_id, false);
    const hist = await sql.unsafe('select * from cakeshop.mc_shop_returns where txn_id = $1 order by created_at desc', [inv.txn_id]);
    return { invoice: publicInvoice(inv, prev), balance: bal, history: hist.map(retRow), mode: await returnMode(sql) };
  }
  if (action === 'returnPreview') return preview(ctx, p);
  if (action === 'returnSave') {
    if (!can('invoices.edit')) throw new Error('ليس لديك صلاحية: تعديل الفواتير (تسجيل مرتجع)');
    return saveDraft(ctx, user, p);
  }
  if (action === 'returnConfirm') {
    if (!canConfirm) throw new Error('اعتماد المرتجع محتاج صلاحية «إلغاء الفواتير» أو صاحب المحل');
    return confirmReturn(ctx, user, T(p.id));
  }
  if (action === 'returnCancel') return cancelDraft(sql, user, T(p.id), p.reason);
  if (action === 'returnSettings') {
    if (!can('settings.edit')) throw new Error('ليس لديك صلاحية: الإعدادات');
    const m = T(p.mode);
    if (!RETURN_MODES[m]) throw new Error('اختيار غير معروف');
    await sql.unsafe('update cakeshop.mc_shop_settings set return_points_mode = $1, updated_at = now() where id = 1', [m]);
    return { mode: m };
  }
  throw new Error('طلب غير معروف');
}
