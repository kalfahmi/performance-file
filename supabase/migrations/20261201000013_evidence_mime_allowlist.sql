-- أمان: نوع ملف الشاهد يحدده من يرفعه، وقد يكون text/html أو image/svg+xml فيُنفَّذ كوده عند عرضه من حساب المدير.
-- يُقيَّد النوع هنا في الجدول وفي حاوية التخزين بقائمة أنواع غير تنفيذية (المستندات والصور).
-- القيد NOT VALID حتى لا يُفحص ما سبق (الموجود الآن: pdf وpng وjpeg فقط)؛ يسري على كل إضافة وتعديل بعده.

begin;

alter table public.evidence add constraint evidence_mime_check check (mime in (
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream'
)) not valid;

update storage.buckets set allowed_mime_types = array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream'
] where id = 'evidence';

commit;
