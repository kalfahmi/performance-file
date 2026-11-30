-- التسجيل الذاتي يحتاج موافقة مسؤول النظام: الحساب الجديد يُنشأ معطّلًا (active=false) وبعلامة pending،
-- ولا يدخل حتى يقبله مسؤول النظام من تبويب «الحسابات». الإيقاف العادي لا يضع هذه العلامة.
alter table public.users add column if not exists pending boolean not null default false;
