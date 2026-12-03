-- اطلاع المعلم على درجته («توقيع المعلم بالعلم» الرقمي).
-- الدرجة تبقى مخفية عن المعلم بالجدول نفسه (grades)، ولا يصل إليها إلا بدالة my_grade_status لدرجته هو.
-- الاطلاع يُسجَّل بدالة acknowledge_my_grade فقط (لا إدراج مباشر في الجدول)، ويحفظ الدرجة التي اطّلع عليها؛
-- فإن غيّر المدير الدرجة بعد ذلك لا يُحسب الاطلاع القديم ويُطلب اطلاع جديد.

begin;

create table public.acknowledgements (
  teacher_id      uuid primary key references public.users (id) on delete cascade,
  grade           numeric(3, 2) not null check (grade >= 0 and grade <= 5),
  acknowledged_at timestamptz not null default now()
);

alter table public.acknowledgements enable row level security;

-- يقرأ المعلم سجله هو، والمدير المسنَد إليه المعلم، ومسؤول النظام.
create policy ack_select on public.acknowledgements for select to authenticated
  using ((teacher_id = auth.uid() and public.my_role() is not null) or public.can_message(teacher_id));

revoke all on public.acknowledgements from authenticated, anon;
grant select on public.acknowledgements to authenticated;
grant select, insert, update, delete on public.acknowledgements to service_role;

-- درجة المعلم الحالية وحالة اطلاعه (له وحده).
create function public.my_grade_status()
returns table (grade numeric, acknowledged_at timestamptz, acked_grade numeric)
language sql stable security definer set search_path = public as $$
  select g.grade, a.acknowledged_at, a.grade
  from public.grades g
  left join public.acknowledgements a on a.teacher_id = g.teacher_id
  where g.teacher_id = auth.uid() and public.my_role() = 'teacher'
$$;

-- تسجيل اطلاع المعلم على درجته الحالية.
create function public.acknowledge_my_grade() returns void
language plpgsql security definer set search_path = public as $$
declare g numeric;
begin
  if public.my_role() is distinct from 'teacher' then
    raise exception 'هذه العملية للمعلم فقط';
  end if;
  select grade into g from public.grades where teacher_id = auth.uid();
  if g is null then
    raise exception 'لم تُسجَّل لك درجة بعد';
  end if;
  insert into public.acknowledgements (teacher_id, grade) values (auth.uid(), g)
  on conflict (teacher_id) do update set grade = excluded.grade, acknowledged_at = now();
end $$;

revoke all on function public.my_grade_status(), public.acknowledge_my_grade() from public, anon;
grant execute on function public.my_grade_status(), public.acknowledge_my_grade() to authenticated;

commit;
