-- الوكيل يتابع معلمين مسندين إليه دون تغيير دوره: يبقى «معلمًا» بملفه، وتُعطيه سجلات الإسناد (access) صلاحية
-- رؤية المعلمين المسندين إليه وفتح ملفاتهم بعد الإرسال ومراسلتهم ووضع درجاتهم. ويُسنَد هو أيضًا إلى مدير.
-- الإسناد يكون من مدير مدرسة أو وكيل إلى معلم أو وكيل.

begin;

create or replace function public.check_access_roles() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.principal_id = new.teacher_id
     or not (
       (select role from public.users where id = new.principal_id) = 'principal'
       or exists (select 1 from public.users u join public.profiles p on p.user_id = u.id
                  where u.id = new.principal_id and u.role = 'teacher' and p.owner_type = 'وكيل مدرسة')
     )
     or (select role from public.users where id = new.teacher_id) is distinct from 'teacher' then
    raise exception 'الإسناد يكون من مدير أو وكيل إلى حساب معلم أو وكيل';
  end if;
  return new;
end $$;

create or replace function public.can_see_user(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.my_role()
    when 'admin' then true
    when 'teacher' then target = auth.uid() or exists (
      select 1 from public.access a where a.principal_id = auth.uid() and a.teacher_id = target)
    when 'principal' then target = auth.uid() or exists (
      select 1 from public.access a where a.principal_id = auth.uid() and a.teacher_id = target)
    else false
  end
$$;

create or replace function public.can_view_file(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.my_role()
    when 'admin' then true
    when 'teacher' then target = auth.uid() or exists (
      select 1 from public.access a
      join public.submissions s on s.user_id = a.teacher_id
      where a.principal_id = auth.uid() and a.teacher_id = target)
    when 'principal' then target = auth.uid() or exists (
      select 1 from public.access a
      join public.submissions s on s.user_id = a.teacher_id
      where a.principal_id = auth.uid() and a.teacher_id = target)
    else false
  end
$$;

create or replace function public.can_message(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.my_role() in ('principal', 'teacher') and exists (
    select 1 from public.access a where a.principal_id = auth.uid() and a.teacher_id = target))
$$;

drop policy access_select on public.access;
create policy access_select on public.access for select to authenticated
  using (public.is_admin() or (public.my_role() is not null and principal_id = auth.uid()));

-- إن كان وكيل قد رُقّي إلى «مدير» بالتجربة السابقة فيعود معلمًا (إسناداته تبقى سارية).
update public.users u set role = 'teacher'
where u.role = 'principal'
  and exists (select 1 from public.profiles p where p.user_id = u.id and p.owner_type = 'وكيل مدرسة');

commit;
