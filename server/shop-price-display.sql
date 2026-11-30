-- Cake Shop Dessert Cafe — طريقة عرض السعر (Show Price / Ask Price) — آمن للتكرار
-- بيتطبق على cakeshop + cs_template + كل خزن المحلات المشتركة (t_*) زي ما platform.sql بيقول.
--
--   mc_shop_products.price_display   show = السعر ظاهر للعميل (الافتراضي، ونفس السلوك القديم لكل المنتجات)
--                                    ask  = السعر مخفي عن العميل في التصفح وصفحة المنتج، وبيظهر له زر «اسأل عن السعر» (واتساب)
-- ده إعداد عرض بس: السعر نفسه فاضل في عمود price، والإدارة شايفاه، والسلة والطلبات والمخزون والدفع شغالين بيه عادي.
-- التوفر بيتحكم فيه available / hidden / المخزون بس، ومفيش أي ربط بينهم وبين price_display.
do $mig$
declare s text;
begin
  for s in select 'cakeshop' union select 'cs_template' union select schema_name from csplatform.tenants loop
    if not exists (select 1 from information_schema.schemata where schema_name = s) then continue; end if;
    execute format($q$alter table %1$I.mc_shop_products add column if not exists price_display text not null default 'show'$q$, s);
    execute format($q$alter table %1$I.mc_shop_products drop constraint if exists mc_shop_products_price_display_check$q$, s);
    execute format($q$alter table %1$I.mc_shop_products add constraint mc_shop_products_price_display_check check (price_display in ('show', 'ask'))$q$, s);
  end loop;
end
$mig$;
