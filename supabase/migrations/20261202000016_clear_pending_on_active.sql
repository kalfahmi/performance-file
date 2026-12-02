-- قبول طلب التسجيل = تفعيل الحساب. كان وسم الانتظار (pending) يُمسح بنداء ثانٍ من المتصفح فيبقى أحيانًا
-- «بانتظار الموافقة» رغم تفعيل الحساب. الآن يمسحه مشغّل في الخادم عند أي تحديث يجعل active = true.

create or replace function public.clear_pending_when_active() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.active then new.pending := false; end if;
  return new;
end $$;

drop trigger if exists users_clear_pending on public.users;
create trigger users_clear_pending before update on public.users
  for each row execute function public.clear_pending_when_active();

-- تصحيح الحسابات التي بقي وسمها بعد تفعيلها.
update public.users set pending = false where active and pending;
