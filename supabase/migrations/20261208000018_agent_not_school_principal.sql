-- الوكيل الذي يتابع المعلمين يحمل دور «مدير»، فلا يُعدّ مديرًا للمدرسة في دليل المدارس.
begin;

create or replace function public.school_directory()
returns table (school text, principal_name text, edu_office text)
language sql stable security definer set search_path = public as $$
  select distinct on (left(btrim(p.school), 150)) left(btrim(p.school), 150), u.name, left(btrim(p.edu_office), 150)
  from public.profiles p
  join public.users u on u.id = p.user_id and u.role = 'principal' and u.active
  where public.my_role() is not null and btrim(p.school) <> '' and p.owner_type <> 'وكيل مدرسة'
  order by left(btrim(p.school), 150), p.updated_at desc
$$;

commit;
