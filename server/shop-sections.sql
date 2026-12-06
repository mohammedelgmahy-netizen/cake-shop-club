-- Cake Shop Dessert Cafe — القسمين الرئيسيين للمنيو (Drink / Dessert) — آمن للتكرار
-- بيتطبق على cakeshop + cs_template + كل خزن المحلات المشتركة (t_*) زي ما platform.sql بيقول.
--
--   mc_shop_categories.section   'drink' | 'dessert' | null (= لسه متحددش، والتصنيف بيفضل ظاهر للعميل تحت «أصناف أخرى»)
-- ده عمود تجميع بس فوق التصنيفات الموجودة: مفيش تصنيف بيتمسح أو بيتنسخ، والاسم والصورة والترتيب
-- والمنتجات المربوطة (category_id) والأسعار والطلبات والفواتير القديمة كلها زي ما هي.
do $mig$
declare s text;
begin
  for s in select 'cakeshop' union select 'cs_template' union select schema_name from csplatform.tenants loop
    if not exists (select 1 from information_schema.schemata where schema_name = s) then continue; end if;
    execute format($q$alter table %1$I.mc_shop_categories add column if not exists section text$q$, s);
    execute format($q$alter table %1$I.mc_shop_categories drop constraint if exists mc_shop_categories_section_check$q$, s);
    execute format($q$alter table %1$I.mc_shop_categories add constraint mc_shop_categories_section_check check (section is null or section in ('drink', 'dessert'))$q$, s);
  end loop;
end
$mig$;

-- التوزيع المبدئي لتصنيفات Cake Shop نفسه (بالاسم، وبس للتصنيفات اللي لسه ملهاش قسم — مش بيغيّر أي اختيار عمله الـ Owner)
update cakeshop.mc_shop_categories set section = 'drink'
  where section is null and lower(name) in ('turkish coffee', 'espresso', 'hot drinks', 'hot chocolate', 'frappe', 'ice tea', 'mojito', 'ice coffee',
    'fresh cocktail', 'smoothie', 'milkshake', 'fresh juice', 'soft drink', 'coffee', 'drink extra');
update cakeshop.mc_shop_categories set section = 'dessert'
  where section is null and lower(name) in ('mini cake', 'bakery', 'cup cake', 'slice', 'a diverse selection', 'طواجن', 'ice cream cake', 'swiss roll',
    'dessert flavor', 'candy');
