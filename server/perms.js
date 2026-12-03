/**
 * Cake Shop Dessert Cafe — نظام صلاحيات الموظفين المتقدم (Advanced Staff Permissions).
 *
 * - كل صلاحية مفتاح مستقل (products.view, orders.status ...) وصاحب المحل (Owner) بيفعّل/يوقف كل واحدة لوحدها.
 * - صلاحيات كل موظف متخزنة في جدول mc_staff_perms (server/shop-perms.sql). صاحب المحل دايماً معاه كل الصلاحيات.
 * - الموظفين القدام اللي لسه ملهمش صف في الجدول: صلاحياتهم بتتحسب من صلاحياتهم القديمة (legacyToFine)
 *   بنفس اللي كانوا يقدروا يعملوه بالظبط، وبتتسجل في الجدول أول مرة (Migration safe).
 * - التطبيق الحقيقي من السيرفر: دالة الـ Edge بتسأل gate() قبل أي عملية إدارية، وأي عملية مش معروفة بتترفض للموظف.
 * - الصلاحيات القديمة (عمود permissions في mc_adminusers) بتتحسب تلقائياً من الجديدة (fineToLegacy)
 *   علشان الفحوصات القديمة جوه كود النظام تفضل شغالة، والفحص الدقيق بيحصل هنا قبلها.
 * - التغيير بيتطبق فوراً: الصلاحيات بتتقري من قاعدة البيانات مع كل طلب، من غير ما الموظف يعيد تسجيل الدخول.
 */

export const CATALOG = [
  { id: 'products', title: 'المنتجات (الكيك والحلويات)', icon: '🍰', items: [
    ['products.view', 'عرض المنتجات'],
    ['products.add', 'إضافة منتج جديد'],
    ['products.edit', 'تعديل بيانات المنتجات (الاسم، الصور، الوصف، الإظهار والإتاحة)'],
    ['products.delete', 'حذف المنتجات'],
    ['products.code', 'تكويد المنتجات (إضافة كود لمنتج)'],
    ['products.code_edit', 'تعديل أكواد المنتجات الحالية'],
    ['products.price', 'تحديد وتعديل الأسعار'],
    ['products.stock', 'تعديل المخزون وسجل حركاته'],
    ['products.categories', 'إدارة التصنيفات (الأقسام)'],
  ] },
  { id: 'orders', title: 'الطلبات والمبيعات والفواتير', icon: '🧾', items: [
    ['orders.view', 'عرض الطلبات الأونلاين وإشعاراتها'],
    ['orders.create', 'إنشاء عملية بيع (شاشة الكاشير)'],
    ['orders.edit', 'تعديل الطلبات (ملاحظات الإدارة)'],
    ['orders.cancel', 'إلغاء ورفض الطلبات'],
    ['orders.status', 'تغيير حالة الطلبات'],
    ['invoices.view', 'عرض الفواتير'],
    ['invoices.issue', 'إصدار الفواتير (إتمام الطلب وإعادة إصدار الفاتورة)'],
    ['invoices.edit', 'تعديل الفواتير (تسجيل مرتجع كمسودة)'],
    ['invoices.delete', 'حذف/إلغاء الفواتير واعتماد المرتجعات'],
  ] },
  { id: 'customers', title: 'العملاء وبرنامج الولاء', icon: '👥', items: [
    ['customers.view', 'عرض العملاء وملفاتهم'],
    ['customers.add', 'إضافة عميل'],
    ['customers.edit', 'تعديل بيانات العملاء'],
    ['customers.delete', 'إيقاف/حذف العملاء'],
    ['customers.card', 'إصدار كارت العميل (رابط الكارت والرقم السري)'],
    ['customers.redeem', 'استخدام نقاط الولاء (استبدال مكافأة في البيع)'],
    ['customers.points', 'إضافة أو خصم نقاط يدوياً'],
    ['customers.loyalty_rules', 'تعديل قواعد نقاط الولاء (قيمة النقطة والمكافأة والمستويات)'],
    ['customers.notify', 'إرسال إشعارات ورسائل واتساب وأعياد الميلاد'],
  ] },
  { id: 'offers', title: 'العروض وأكواد الخصم', icon: '🎁', items: [
    ['offers.view', 'عرض العروض وأكواد الخصم'],
    ['offers.add', 'إنشاء عرض أو كود خصم'],
    ['offers.edit', 'تعديل العروض وأكواد الخصم'],
    ['offers.delete', 'حذف العروض وأكواد الخصم'],
    ['offers.toggle', 'تفعيل أو إيقاف العروض والأكواد'],
    ['offers.discount', 'التحكم في نسب وقيم الخصم'],
  ] },
  { id: 'tables', title: 'الترابيزات (الصالة)', icon: '🍽️', items: [
    ['tables.view', 'عرض الترابيزات وحالتها'],
    ['tables.manage', 'إضافة وتعديل وحذف الترابيزات'],
    ['tables.qr', 'عرض وطباعة QR Codes الترابيزات'],
    ['tables.orders', 'استقبال طلبات الترابيزات وطلبات المساعدة'],
    ['tables.status', 'تغيير حالات طلبات الترابيزات'],
    ['tables.close', 'إغلاق الجلسات وقفل حساب الترابيزة'],
  ] },
  { id: 'reports', title: 'لوحة المؤشرات والتقارير', icon: '📈', items: [
    ['dashboard.view', 'لوحة المؤشرات'],
    ['reports.sales', 'تقارير المبيعات'],
    ['reports.products', 'تقارير المنتجات (المبيعات بالأصناف)'],
    ['reports.customers', 'تقارير العملاء والنقاط'],
    ['reports.staff', 'تقارير الموظفين (المبيعات حسب الموظف)'],
    ['reports.export', 'تصدير التقارير Excel'],
    ['reports.profit', 'الأرباح والتكاليف (سعر التكلفة)'],
  ] },
  { id: 'hr', title: 'الموظفين: الحضور والانصراف والرواتب (HR)', icon: '⏱️', items: [
    ['hr.view', 'عرض حضور وانصراف كل الموظفين ولوحة الحضور'],
    ['hr.attendance_edit', 'تعديل سجلات الحضور والانصراف (تعديل إداري موثق)'],
    ['hr.settings', 'إعدادات الدوام والورديات وقواعد الخصومات وجداول الموظفين'],
    ['hr.leaves', 'تسجيل الإجازات والعطلات الرسمية'],
    ['hr.advances', 'تسجيل السلف والمكافآت والخصومات اليدوية'],
    ['hr.salaries', 'عرض وتحديد رواتب وأجور الموظفين وكشوف المرتبات'],
    ['hr.payroll', 'اعتماد وإغلاق رواتب الشهر وتسجيل صرفها'],
    ['hr.reports', 'تقارير الموظفين وتصديرها Excel وPDF'],
  ] },
  { id: 'system', title: 'إعدادات النظام', icon: '⚙️', items: [
    ['settings.view', 'الوصول للإعدادات'],
    ['settings.edit', 'تعديل الإعدادات'],
    ['staff.manage', 'إدارة الموظفين (إضافة وتعديل وكلمات المرور)'],
    ['perms.manage', 'إدارة الصلاحيات والقوالب'],
    ['audit.view', 'سجل العمليات (Audit Log)'],
    ['data.backup', 'النسخ الاحتياطي والاسترجاع'],
    ['data.export', 'تصدير كل البيانات Excel'],
    ['data.wipe', 'حذف البيانات التشغيلية'],
  ] },
];
export const ALL = CATALOG.reduce((a, g) => a.concat(g.items.map((i) => i[0])), []);
const KNOWN = new Set(ALL);
export const clean = (list) => Array.from(new Set((Array.isArray(list) ? list : []).map((x) => String(x || '').trim()).filter((x) => KNOWN.has(x)))).sort();

// قوالب جاهزة (Permission Templates) مناسبة لمحل حلويات وكافيه. صاحب المحل يقدر يضيف قوالبه الخاصة كمان.
export const BUILTIN_TEMPLATES = [
  { id: 'cashier', name: 'كاشير (Cashier)', perms: ['orders.create', 'invoices.view', 'invoices.edit', 'customers.view', 'customers.add', 'customers.card', 'customers.redeem',
    'tables.view', 'tables.orders', 'tables.close', 'dashboard.view'] },
  { id: 'sales', name: 'موظف مبيعات / صالة (Sales Employee)', perms: ['orders.view', 'orders.create', 'orders.status', 'invoices.view', 'customers.view', 'customers.add',
    'customers.card', 'customers.redeem', 'offers.view', 'tables.view', 'tables.orders', 'tables.status', 'products.view'] },
  { id: 'kitchen', name: 'المطبخ / الشيف (Kitchen)', perms: ['orders.view', 'orders.status', 'tables.view', 'tables.orders', 'tables.status', 'products.view'] },
  { id: 'inventory', name: 'مسؤول المخزن والمنتجات (Inventory Employee)', perms: ['products.view', 'products.add', 'products.edit', 'products.code', 'products.stock',
    'products.categories', 'reports.products'] },
  { id: 'customer_service', name: 'خدمة العملاء (Customer Service)', perms: ['customers.view', 'customers.add', 'customers.edit', 'customers.card', 'customers.notify',
    'orders.view', 'orders.edit', 'invoices.view', 'offers.view', 'reports.customers'] },
  { id: 'hr_officer', name: 'مسؤول شؤون الموظفين (HR Officer)', perms: ['hr.view', 'hr.attendance_edit', 'hr.leaves', 'hr.advances', 'hr.reports'] },
  { id: 'manager', name: 'مدير الفرع (Store Manager)', perms: ALL.filter((k) => !['perms.manage', 'data.backup', 'data.export', 'data.wipe', 'reports.profit', 'customers.loyalty_rules',
    'hr.settings', 'hr.advances', 'hr.salaries', 'hr.payroll'].includes(k)) },
];

// صلاحيات النظام القديم → الجديدة (بنفس اللي الموظف كان يقدر يعمله بالظبط)
const LEGACY_MAP = {
  dashboard: ['dashboard.view', 'reports.sales', 'reports.products', 'reports.staff'],
  sales: ['orders.create', 'customers.redeem', 'invoices.view', 'invoices.edit', 'tables.view', 'tables.orders', 'tables.status', 'tables.close'],
  customers_view: ['customers.view', 'reports.customers'],
  customers_manage: ['customers.add', 'customers.edit', 'customers.delete', 'customers.card'],
  points_adjust: ['customers.points'],
  void: ['invoices.delete'],
  offers_manage: ['offers.view', 'offers.add', 'offers.edit', 'offers.toggle', 'offers.discount'],
  whatsapp: ['customers.notify'],
  settings: ['products.view', 'products.add', 'products.edit', 'products.delete', 'products.code', 'products.code_edit', 'products.price', 'products.stock', 'products.categories',
    'orders.view', 'orders.edit', 'orders.cancel', 'orders.status', 'invoices.issue', 'offers.view', 'offers.add', 'offers.edit', 'offers.toggle', 'offers.discount',
    'tables.view', 'tables.manage', 'tables.qr', 'tables.orders', 'tables.status', 'tables.close', 'settings.view', 'settings.edit', 'customers.loyalty_rules'],
  users_manage: ['staff.manage', 'perms.manage'],
  audit: ['audit.view'],
};
export function legacyToFine(legacy) {
  const out = [];
  String(Array.isArray(legacy) ? legacy.join(',') : legacy || '').split(',').map((x) => x.trim()).forEach((k) => { (LEGACY_MAP[k] || []).forEach((f) => out.push(f)); });
  return clean(out);
}
// الجديدة → القديمة (علشان الفحوصات القديمة جوه كود النظام متمنعش حاجة الصلاحية الجديدة سامحة بيها)
const TO_LEGACY = [
  ['dashboard', (h) => h('dashboard.view') || h('reports.sales') || h('reports.products') || h('reports.staff') || h('reports.profit')],
  // invoices.issue محتاج «sales» القديمة علشان فاتورة الطلب الأونلاين بتتعمل جوه كود النظام (checkout داخلي)
  ['sales', (h) => h('orders.create') || h('customers.redeem') || h('invoices.view') || h('invoices.edit') || h('invoices.issue') || ['tables.view', 'tables.orders', 'tables.status', 'tables.close', 'tables.qr'].some(h)],
  ['customers_view', (h) => h('customers.view') || h('customers.card') || h('reports.customers')],
  ['customers_manage', (h) => h('customers.add') || h('customers.edit') || h('customers.delete') || h('customers.card')],
  ['points_adjust', (h) => h('customers.points')],
  ['void', (h) => h('invoices.delete')],
  ['offers_manage', (h) => ['offers.view', 'offers.add', 'offers.edit', 'offers.delete', 'offers.toggle', 'offers.discount'].some(h)],
  ['whatsapp', (h) => h('customers.notify') || h('reports.customers')],
  ['settings', (h) => ALL.filter((k) => /^products\./.test(k)).some(h) || ['orders.view', 'orders.edit', 'orders.cancel', 'orders.status', 'invoices.issue', 'tables.manage',
    'settings.view', 'settings.edit', 'customers.loyalty_rules', 'offers.view', 'offers.add', 'offers.edit', 'offers.delete', 'offers.toggle', 'offers.discount', 'reports.profit'].some(h)],
  ['users_manage', (h) => h('staff.manage') || h('perms.manage')],
  ['audit', (h) => h('audit.view')],
];
export function fineToLegacy(fine) {
  const s = new Set(fine || []);
  const h = (k) => s.has(k);
  return TO_LEGACY.filter((x) => x[1](h)).map((x) => x[0]);
}

/* ---------------------------------------------------------------------------
 * قراءة الموظف من الجلسة (من قاعدة البيانات مع كل طلب → أي تعديل في الصلاحيات بيتطبق فوراً)
 * q = دالة استعلام جوه خزنة المحل: q(text, params) → rows
 * ------------------------------------------------------------------------- */
export async function staffFromToken(q, token) {
  const t = String(token || '');
  if (t.length < 32) return null;
  const c = await q('select value from mc_cache where key = $1 and expires_at > now()', ['sess_' + t]);
  if (!c.length) return null;
  let s; try { s = JSON.parse(c[0].value); } catch { return null; }
  if (!s || !s.uid || !(Number(s.exp) > Date.now())) return null;
  const u = await q('select user_id, username, display_name, role, permissions, active, must_change_password from mc_adminusers where user_id = $1', [String(s.uid)]);
  if (!u.length || !u[0].active) return null;
  return withPerms(q, u[0]);
}
export async function withPerms(q, u) {
  const owner = u.role === 'owner';
  let fine;
  if (owner) fine = ALL.slice();
  else {
    const r = await q('select perms from mc_staff_perms where user_id = $1', [u.user_id]);
    if (r.length) fine = clean(r[0].perms);
    else {
      // موظف قديم: صلاحياته الحالية زي ما هي بالظبط، وتتسجل في الجدول أول مرة
      fine = legacyToFine(u.permissions);
      await q(`insert into mc_staff_perms (user_id, perms, updated_by) values ($1, $2::text[], 'migration') on conflict (user_id) do nothing`, [u.user_id, fine]);
    }
  }
  return { user_id: u.user_id, username: u.username, name: u.display_name || u.username, role: u.role, owner, fine, must_change: !!u.must_change_password,
    can: (k) => owner || fine.indexOf(k) >= 0, any: (...ks) => owner || ks.some((k) => fine.indexOf(k) >= 0) };
}
// حفظ صلاحيات موظف + مزامنة العمود القديم
export async function storePerms(q, userId, fine, by) {
  const f = clean(fine);
  await q(`insert into mc_staff_perms (user_id, perms, updated_at, updated_by) values ($1, $2::text[], now(), $3)
    on conflict (user_id) do update set perms = excluded.perms, updated_at = now(), updated_by = excluded.updated_by`, [userId, f, by || '']);
  await q("update mc_adminusers set permissions = $2, updated_at = now() where user_id = $1 and role <> 'owner'", [userId, fineToLegacy(f).join(',')]);
  return f;
}

/* ---------------------------------------------------------------------------
 * البوابة: أي عملية إدارية لازم تعدي من هنا. بترجع '' لو مسموح، أو اسم الصلاحية الناقصة.
 * ------------------------------------------------------------------------- */
const OPEN_ADMIN = new Set(['me', 'logout', 'changePassword', 'links', 'login']);
const L = (k) => (CATALOG.reduce((a, g) => a.concat(g.items), []).filter((i) => i[0] === k)[0] || [k, k])[1];
export const label = L;
const one = (...ks) => (st) => (st.any(...ks) ? '' : ks[0]);
const all = (...ks) => (st) => { const miss = ks.filter((k) => !st.can(k)); return miss.length ? miss[0] : ''; };

// مفاتيح الإعدادات حسب نوعها
const PROGRAM_KEYS = ['amount_per_point', 'discount_categories', 'discount_percent', 'earn_categories', 'earn_on_net_amount', 'expiry_warning_days', 'max_discount_amount',
  'min_invoice_amount', 'points_enabled', 'points_expiry_days', 'product_categories', 'redeem_points_required', 'redemption_enabled', 'tiers_enabled', 'welcome_enabled', 'welcome_points'];
const DISCOUNT_KEYS = ['bday_value', 'bday_max_discount'];

const ADMIN_RULES = {
  dashboard: one('dashboard.view'),
  reports: (st, p) => (p && p.kind === 'redemptions' ? one('reports.customers', 'reports.sales')(st) : one('reports.sales')(st)),
  searchCustomers: one('customers.view', 'reports.customers'),
  getCustomer: one('customers.view'),
  lookup: one('orders.create', 'customers.view'),
  createCustomer: one('customers.add'),
  updateCustomer: one('customers.edit'),
  setConsent: one('customers.edit'),
  setCustomerStatus: one('customers.delete'),
  regenerateToken: one('customers.card'),
  setCustomerPin: one('customers.card'),
  waCardSent: one('customers.card', 'customers.view'),
  commJoined: one('customers.notify'),
  quote: one('orders.create'),
  checkout: (st, p) => (!st.can('orders.create') ? 'orders.create' : p && p.redeem && !st.can('customers.redeem') ? 'customers.redeem' : ''),
  recentSales: one('invoices.view'),
  voidTransaction: one('invoices.delete'),
  adjustPoints: one('customers.points'),
  ledger: one('customers.view', 'reports.customers'),
  listOffers: one('offers.view'),
  saveOffer: (st, p) => (p && p.offer_id ? one('offers.edit', 'offers.toggle')(st) : one('offers.add')(st)), // التفاصيل في refine
  uploadImage: one('offers.add', 'offers.edit'),
  bdayList: one('customers.notify', 'customers.view', 'dashboard.view'),
  bdayMark: one('customers.notify'),
  waOffers: one('customers.notify'), waPrepare: one('customers.notify'), waCommunity: one('customers.notify'), waMark: one('customers.notify'),
  waLog: one('customers.notify', 'reports.customers'),
  getSettings: one('settings.view', 'settings.edit', 'customers.loyalty_rules'),
  saveSettings: (st, p) => {
    const keys = Object.keys((p && p.values) || {});
    if (keys.some((k) => PROGRAM_KEYS.includes(k)) && !st.can('customers.loyalty_rules')) return 'customers.loyalty_rules';
    if (keys.some((k) => DISCOUNT_KEYS.includes(k)) && !st.can('offers.discount')) return 'offers.discount';
    if (keys.some((k) => !PROGRAM_KEYS.includes(k)) && !st.can('settings.edit')) return 'settings.edit';
    return '';
  },
  saveTiers: one('customers.loyalty_rules'),
  recalc: one('customers.loyalty_rules'),
  saveBranch: one('settings.edit'),
  listUsers: one('staff.manage', 'perms.manage'),
  saveUser: (st, p) => (!st.can('staff.manage') ? 'staff.manage' : p && Array.isArray(p.fine_perms) && !st.can('perms.manage') ? 'perms.manage' : ''),
  resetPassword: one('staff.manage'),
  activity: one('audit.view'),
};

const SHOP_RULES = {
  myPerms: () => '',
  list: one('products.view', 'products.categories', 'offers.view', 'offers.add', 'offers.edit', 'orders.view'),
  orders: one('orders.view'),
  notifications: one('orders.view'), readNotifications: one('orders.view'),
  saveOrderNotes: one('orders.edit'),
  retryInvoice: one('invoices.issue'),
  setOrderStatus: () => '', // الفحص الدقيق جوه (طلب ترابيزة ولا أونلاين) — shopGateOrder
  promos: one('offers.view'),
  savePromo: (st, p) => (p && p.id ? one('offers.edit', 'offers.toggle', 'offers.discount')(st) : one('offers.add')(st)), // التفاصيل بتتفحص جوه
  setPromo: one('offers.toggle'),
  deletePromo: one('offers.delete'),
  deleteOffer: one('offers.delete'),
  shopSettings: one('settings.view', 'settings.edit', 'orders.view'),
  saveShopSettings: one('settings.edit'),
  saveCategory: one('products.categories'), orderCategories: one('products.categories'), deleteCategory: one('products.categories'),
  saveProduct: (st, p) => (p && p.id ? one('products.edit', 'products.price', 'products.stock', 'products.code', 'products.code_edit')(st) : one('products.add')(st)), // التفاصيل جوه
  setProduct: one('products.edit'),
  deleteProduct: one('products.delete'),
  upload: one('products.add', 'products.edit'),
  stockMoves: one('products.stock'),
  tables: one('tables.view', 'tables.orders', 'tables.manage', 'tables.qr'), tableSession: one('tables.view', 'tables.orders'), tableHistory: one('tables.view'),
  tableOrders: one('tables.orders'), tableHelpDone: one('tables.orders'), tableLinkCustomer: one('tables.orders', 'tables.close'),
  tableClose: one('tables.close'), tableRetryInvoice: one('tables.close'),
  saveTable: one('tables.manage'), deleteTable: one('tables.manage'),
  dashShop: one('dashboard.view'),
  salesItems: one('reports.products', 'reports.sales'),
  exportData: one('data.export'),
  backupInfo: one('data.backup'), backupCreate: one('data.backup'), backupRestore: one('data.backup'),
  wipeData: one('data.wipe'),
  returns: one('invoices.view', 'invoices.edit', 'invoices.delete'), returnInvoice: one('invoices.edit', 'invoices.delete'), returnPreview: one('invoices.edit', 'invoices.delete'),
  returnSave: one('invoices.edit'), returnCancel: one('invoices.edit', 'invoices.delete'), returnConfirm: one('invoices.delete'),
  returnSettings: one('settings.edit'),
  permsData: one('perms.manage', 'staff.manage'), permsSave: one('perms.manage'), permsCopy: one('perms.manage'),
  templateSave: one('perms.manage'), templateDelete: one('perms.manage'),
  // الحضور والانصراف والرواتب (server/hr.js). شاشة الموظف نفسه مفتوحة لأي موظف داخل بحسابه، وبتشوف بياناته هو بس.
  hrMe: () => '', hrCheckIn: () => '', hrCheckOut: () => '',
  hrBoard: one('hr.view'),
  hrRecords: one('hr.view', 'hr.attendance_edit'), hrRecordSave: one('hr.attendance_edit'), hrRecordDelete: one('hr.attendance_edit'),
  hrSetup: one('hr.view', 'hr.settings', 'hr.salaries', 'hr.leaves', 'hr.advances', 'hr.payroll', 'hr.reports', 'hr.attendance_edit'),
  hrConfigSave: one('hr.settings'), hrShiftSave: one('hr.settings'), hrShiftDelete: one('hr.settings'),
  hrProfileSave: one('hr.settings', 'hr.salaries'), // التفاصيل جوه: الراتب محتاج hr.salaries والجدول محتاج hr.settings
  hrLeaves: one('hr.leaves', 'hr.view'), hrLeaveSave: one('hr.leaves'), hrLeaveDelete: one('hr.leaves'), hrHolidaySave: one('hr.leaves'), hrHolidayDelete: one('hr.leaves'),
  hrMoney: one('hr.advances', 'hr.salaries'), hrAdvanceSave: one('hr.advances'), hrAdvanceCancel: one('hr.advances'), hrAdjustSave: one('hr.advances'), hrAdjustDelete: one('hr.advances'),
  hrPayroll: one('hr.salaries', 'hr.payroll'), hrApprove: one('hr.payroll'), hrPayout: one('hr.payroll'),
  hrAmend: () => 'owner', hrReopen: () => 'owner', // تعديل راتب معتمد أو إعادة فتح الشهر: صاحب المحل بس
  hrReport: one('hr.reports'),
};
export const SHOP_PERM_ACTIONS = ['myPerms', 'permsData', 'permsSave', 'permsCopy', 'templateSave', 'templateDelete', 'deletePromo', 'deleteOffer'];

/**
 * فحص أدق قبل البوابة للعمليات اللي بتبعت الحاجة كلها مرة واحدة:
 *  - saveSettings: بيشيل من الطلب الإعدادات اللي متغيرتش، فالصلاحية بتتفحص على اللي اتغير بس.
 *  - saveOffer (تعديل): تغيير «مفعّل» بس → تفعيل/إيقاف، وأي تغيير تاني → تعديل العروض.
 * بترجع '' أو مفتاح الصلاحية الناقصة.
 */
export async function refine(q, st, fn, action, p) {
  if (!st || st.owner || fn !== 'adminApi') return '';
  if (action === 'saveSettings' && p && p.values && typeof p.values === 'object') {
    const rows = await q('select key, value from mc_settings');
    const cur = {}; rows.forEach((r) => { cur[r.key] = r.value; });
    Object.keys(p.values).forEach((k) => { if (Object.prototype.hasOwnProperty.call(cur, k) && String(cur[k]) === String(p.values[k])) delete p.values[k]; });
    return '';
  }
  if (action === 'saveOffer' && p && p.offer_id) {
    const r = await q(`select title, description, image_url, offer_type, target_type, target_value, active,
      to_char(start_date at time zone 'UTC', 'YYYY-MM-DD') sd, to_char(end_date at time zone 'UTC', 'YYYY-MM-DD') ed from mc_offers where offer_id = $1`, [String(p.offer_id)]);
    if (!r.length) return '';
    const o = r[0], S = (x) => String(x === undefined || x === null ? '' : x).trim();
    const toggled = !!o.active !== (p.active !== false && p.active !== 'false');
    const edited = S(o.title) !== S(p.title) || S(o.description) !== S(p.description) || S(o.image_url) !== S(p.image_url) || S(o.offer_type) !== S(p.offer_type)
      || S(o.target_type) !== S(p.target_type) || S(o.target_value) !== S(p.target_value) || S(o.sd) !== S(p.start_date) || S(o.ed) !== S(p.end_date);
    if (toggled && !st.can('offers.toggle')) return 'offers.toggle';
    if (edited && !st.can('offers.edit')) return 'offers.edit';
  }
  return '';
}

/** '' = مسموح، غير كده = مفتاح الصلاحية الناقصة. أي عملية مش متعرّفة هنا بتترفض للموظف (الآمن افتراضياً). */
export function gate(st, fn, action, payload) {
  if (fn === 'adminApi' && OPEN_ADMIN.has(action)) return '';
  if (!st) return ''; // من غير جلسة: كود النظام نفسه بيرجع «انتهت الجلسة»
  if (st.owner) return '';
  const rules = fn === 'adminApi' ? ADMIN_RULES : fn === 'shopAdmin' ? SHOP_RULES : null;
  const r = rules && Object.prototype.hasOwnProperty.call(rules, action) ? rules[action] : null;
  if (!r) return 'owner';
  return r(st, payload || {}) || '';
}
export function deniedMsg(key) {
  return key === 'owner' ? 'العملية دي لصاحب المحل بس' : 'ليس لديك صلاحية: ' + L(key);
}

// العمليات الحساسة اللي بتتسجل في سجل العمليات (Audit Log) باسم الموظف والتاريخ والوقت.
// عمليات كود النظام القديم (العملاء، البيع، النقاط، العروض، الموظفين...) بتتسجل لوحدها من جوه.
export const AUDIT_SHOP = {
  setOrderStatus: 'تغيير حالة طلب', retryInvoice: 'إصدار فاتورة طلب', saveOrderNotes: 'تعديل ملاحظات طلب',
  saveProduct: 'حفظ منتج', setProduct: 'تعديل سريع لمنتج', deleteProduct: 'حذف منتج',
  saveCategory: 'حفظ تصنيف', deleteCategory: 'حذف تصنيف', orderCategories: 'ترتيب التصنيفات',
  savePromo: 'حفظ كود خصم', setPromo: 'تفعيل/إيقاف كود خصم', deletePromo: 'حذف كود خصم', deleteOffer: 'حذف عرض',
  saveShopSettings: 'تعديل إعدادات الاستلام والتوصيل', saveTable: 'حفظ ترابيزة', deleteTable: 'حذف ترابيزة',
  tableClose: 'قفل حساب ترابيزة', tableRetryInvoice: 'إصدار فاتورة ترابيزة',
  returnSave: 'تسجيل مرتجع', returnConfirm: 'اعتماد مرتجع', returnCancel: 'إلغاء مسودة مرتجع', returnSettings: 'إعدادات المرتجعات',
  exportData: 'تصدير البيانات', backupCreate: 'نسخة احتياطية', backupRestore: 'استرجاع نسخة احتياطية', wipeData: 'حذف بيانات تشغيلية',
  permsSave: 'تعديل صلاحيات موظف', permsCopy: 'نسخ صلاحيات موظف', templateSave: 'حفظ قالب صلاحيات', templateDelete: 'حذف قالب صلاحيات',
};
export async function audit(q, st, action, entity, entityId, details) {
  const id = 'L' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 8).toUpperCase();
  await q(`insert into mc_activitylogs (log_id, created_at, user_id, username, action, entity, entity_id, details) values ($1, now(), $2, $3, $4, $5, $6, $7::text::jsonb)`,
    [id, st ? st.user_id : '', st ? st.username : '', action, entity || '', String(entityId || '').slice(0, 120), JSON.stringify(Object.assign({ by: st ? st.name : '' }, details || {}))]);
}

/* ---------------------------------------------------------------------------
 * شاشة إدارة الصلاحيات (permsData / permsSave / permsCopy / templateSave / templateDelete)
 * ------------------------------------------------------------------------- */
function mustNotEscalate(st, target, wanted) {
  if (!st.owner) {
    if (target.user_id === st.user_id) throw new Error('مينفعش تعدّل صلاحياتك انت بنفسك');
    if (target.role === 'owner') throw new Error('صلاحيات صاحب المحل ثابتة ومحدش يقدر يعدّلها');
    const extra = wanted.filter((k) => !st.can(k));
    if (extra.length) throw new Error('مينفعش تدّي صلاحية انت نفسك مش معاك: ' + L(extra[0]));
  } else if (target.role === 'owner') throw new Error('صاحب المحل معاه كل الصلاحيات دايماً');
}
async function targetUser(q, id) {
  const r = await q('select user_id, username, display_name, role, permissions, active from mc_adminusers where user_id = $1', [String(id || '')]);
  if (!r.length) throw new Error('الموظف غير موجود');
  return r[0];
}
export async function permsAdmin(q, st, action, p) {
  if (action === 'permsData') {
    const users = await q('select user_id, username, display_name, role, permissions, active from mc_adminusers order by created_at nulls first, username');
    const out = [];
    for (const u of users) { const w = await withPerms(q, u); out.push({ user_id: u.user_id, username: u.username, display_name: u.display_name, role: u.role, active: u.active, perms: w.fine, self: u.user_id === st.user_id }); }
    const tpl = await q('select id, name, perms, updated_at from mc_perm_templates order by name');
    return { catalog: CATALOG, users: out, builtin: BUILTIN_TEMPLATES, templates: tpl.map((t) => ({ id: t.id, name: t.name, perms: clean(t.perms) })),
      me: { user_id: st.user_id, owner: st.owner, perms: st.fine }, can_manage: st.can('perms.manage') };
  }
  if (action === 'permsSave') {
    const target = await targetUser(q, p.user_id);
    const wanted = clean(p.perms);
    mustNotEscalate(st, target, wanted);
    if (!st.owner) { // الموظف اللي بيدير الصلاحيات ميقدرش يشيل من غيره صلاحية هو نفسه مش معاه (عشان ميتلاعبش بيها)
      const before = (await withPerms(q, target)).fine;
      const removed = before.filter((k) => wanted.indexOf(k) < 0 && !st.can(k));
      if (removed.length) throw new Error('مينفعش تشيل صلاحية انت نفسك مش معاك: ' + L(removed[0]));
    }
    const before = (await withPerms(q, target)).fine;
    const saved = await storePerms(q, target.user_id, wanted, st.name);
    return { user_id: target.user_id, perms: saved, added: saved.filter((k) => before.indexOf(k) < 0), removed: before.filter((k) => saved.indexOf(k) < 0) };
  }
  if (action === 'permsCopy') {
    const from = await targetUser(q, p.from_user_id);
    const src = (await withPerms(q, from)).fine;
    const ids = (Array.isArray(p.to_user_ids) ? p.to_user_ids : [p.to_user_id]).map((x) => String(x || '')).filter(Boolean).slice(0, 100);
    if (!ids.length) throw new Error('اختار الموظف اللي هتنسخله الصلاحيات');
    const done = [];
    for (const id of ids) {
      const target = await targetUser(q, id);
      if (target.user_id === from.user_id) continue;
      mustNotEscalate(st, target, src);
      await storePerms(q, target.user_id, src, st.name);
      done.push(target.user_id);
    }
    return { copied: done, perms: src };
  }
  if (action === 'templateSave') {
    const name = String(p.name || '').trim().slice(0, 60);
    if (name.length < 2) throw new Error('اكتب اسم القالب');
    const perms = clean(p.perms);
    if (!perms.length) throw new Error('اختار صلاحية واحدة على الأقل للقالب');
    if (!st.owner) { const extra = perms.filter((k) => !st.can(k)); if (extra.length) throw new Error('مينفعش تحط في القالب صلاحية انت نفسك مش معاك: ' + L(extra[0])); }
    const dup = await q('select id from mc_perm_templates where lower(name) = lower($1) and id::text <> $2', [name, String(p.id || '')]);
    if (dup.length) throw new Error('فيه قالب تاني بنفس الاسم');
    if (p.id) {
      const r = await q('update mc_perm_templates set name = $2, perms = $3::text[], updated_at = now(), updated_by = $4 where id::text = $1 returning id', [String(p.id), name, perms, st.name]);
      if (!r.length) throw new Error('القالب غير موجود');
      return { id: r[0].id };
    }
    const r = await q('insert into mc_perm_templates (name, perms, updated_by) values ($1, $2::text[], $3) returning id', [name, perms, st.name]);
    return { id: r[0].id };
  }
  if (action === 'templateDelete') {
    const r = await q('delete from mc_perm_templates where id::text = $1 returning id', [String(p.id || '')]);
    if (!r.length) throw new Error('القالب غير موجود');
    return { done: true };
  }
  throw new Error('طلب غير معروف');
}

/* ---------------------------------------------------------------------------
 * حماية حساب الموظفين في saveUser / resetPassword (قبل ما توصل لكود النظام)
 * ------------------------------------------------------------------------- */
export async function guardUserWrite(q, st, action, p) {
  if (st.owner) {
    if (action === 'saveUser' && p.user_id === st.user_id && p.role && p.role !== 'owner') throw new Error('مينفعش تشيل صلاحيات المالك من حسابك');
    if (action === 'saveUser' && Array.isArray(p.fine_perms) && p.user_id === st.user_id) throw new Error('صاحب المحل معاه كل الصلاحيات دايماً');
    return;
  }
  if (p.user_id === st.user_id) throw new Error(action === 'saveUser' ? 'مينفعش تعدّل حسابك أو صلاحياتك انت بنفسك. اطلب من صاحب المحل' : 'غيّر كلمة المرور بتاعتك من «تغيير كلمة المرور»');
  if (action === 'saveUser' && p.role === 'owner') throw new Error('صاحب المحل بس اللي يقدر يعمل حساب مالك');
  if (p.user_id) {
    const t = await q('select role from mc_adminusers where user_id = $1', [String(p.user_id)]);
    if (t.length && t[0].role === 'owner') throw new Error('حساب صاحب المحل محدش يقدر يعدّله غيره');
  }
  if (action === 'saveUser' && Array.isArray(p.fine_perms)) {
    const extra = clean(p.fine_perms).filter((k) => !st.can(k));
    if (extra.length) throw new Error('مينفعش تدّي صلاحية انت نفسك مش معاك: ' + L(extra[0]));
  }
}
