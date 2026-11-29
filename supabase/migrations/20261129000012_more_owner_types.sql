-- صفات جديدة: رائد نشاط (١٥ عنصرًا)، موجه صحي (١٤)، محضر مختبر (١٣). القوائم نفسها في lists.js.
-- الدالة تُستبدل بالتعريف نفسه مع الصفات الجديدة؛ الملخصات (file_summaries) تستدعيها ولا تتغير.

create or replace function public.element_count(owner_type text) returns int
language sql immutable as $$
  select case owner_type
    when 'وكيل مدرسة' then 19
    when 'مدير مدرسة' then 19
    when 'رائد نشاط' then 15
    when 'موجه صحي' then 14
    when 'موجه طلابي' then 13
    when 'محضر مختبر' then 13
    else 11
  end
$$;
