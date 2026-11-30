-- تقوية أمنية (مراجعة المهارة run-1). كل القيود NOT VALID: تسري على الإضافة والتعديل بعدها ولا تفحص الصفوف القديمة.

begin;

-- ١) كتابة الصور: يُثبَّت اسم الكائن كاملًا (لا الجزء الثاني فقط)، فلا يُنشأ مفتاح بجزء ثالث يتحكم فيه صاحبه.
create or replace function public.can_write_image(object_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or (public.my_role() = 'teacher' and public.path_owner(object_name) = auth.uid()
        and object_name ~ '^[0-9a-f-]{36}/owner_sig\.(png|jpe?g|webp)$')
    or (public.my_role() = 'principal' and public.path_owner(object_name) = auth.uid()
        and object_name ~ '^[0-9a-f-]{36}/(owner_sig|stamp)\.(png|jpe?g|webp)$')
$$;

-- ٢) أعمدة مسارات الصور في الملف الشخصي: الشكل الكامل لا المقطع الأول فقط.
alter table public.profiles add constraint profiles_image_path_shape check (
  (owner_sig_path is null or owner_sig_path ~ '^[0-9a-f-]{36}/(owner_sig|principal_sig|stamp)\.(png|jpe?g|webp)$')
  and (principal_sig_path is null or principal_sig_path ~ '^[0-9a-f-]{36}/(owner_sig|principal_sig|stamp)\.(png|jpe?g|webp)$')
  and (stamp_path is null or stamp_path ~ '^[0-9a-f-]{36}/(owner_sig|principal_sig|stamp)\.(png|jpe?g|webp)$')
) not valid;

-- ٣) حذف ملفات الشواهد من التخزين: قفل الأرشيف نفسه المطبّق على جدول evidence (لا يحذف غير المسؤول ملفًا مؤرشفًا).
drop policy evidence_files_delete on storage.objects;
create policy evidence_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'evidence' and public.can_edit_file(public.path_owner(name))
    and (public.is_admin() or not exists (
      select 1 from public.evidence e where e.file_path = name and e.archive_id is not null)));

-- ٤) حدود الطول في الخادم (كانت في المتصفح فقط).
alter table public.profiles add constraint profiles_text_len check (
  char_length(owner_name) <= 150 and char_length(stage) <= 150 and char_length(subject) <= 150
  and char_length(school) <= 150 and char_length(principal_name) <= 150 and char_length(edu_office) <= 150
  and char_length(job_no) <= 150 and char_length(year) <= 150 and char_length(term) <= 150
) not valid;
alter table public.evidence add constraint evidence_file_name_len check (char_length(file_name) <= 255) not valid;

-- القوائم المنسدلة لا تعيد أكثر من ١٥٠ حرفًا للقيمة.
create or replace function public.school_names() returns setof text
language sql stable security definer set search_path = public as $$
  select distinct left(btrim(p.school), 150)
  from public.profiles p
  join public.users u on u.id = p.user_id and u.active
  where public.my_role() is not null and btrim(p.school) <> ''
  order by 1
$$;

create or replace function public.school_directory()
returns table (school text, principal_name text, edu_office text)
language sql stable security definer set search_path = public as $$
  select distinct on (left(btrim(p.school), 150)) left(btrim(p.school), 150), u.name, left(btrim(p.edu_office), 150)
  from public.profiles p
  join public.users u on u.id = p.user_id and u.role = 'principal' and u.active
  where public.my_role() is not null and btrim(p.school) <> ''
  order by left(btrim(p.school), 150), p.updated_at desc
$$;

commit;
