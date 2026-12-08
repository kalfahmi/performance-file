// التسجيل الذاتي من شاشة الدخول: ينشئ حسابًا بالصفة المختارة معطّلًا (pending) حتى يقبله مسؤول النظام.
// الطلب: { name, username, password, ownerType }   الرد: { pending: true } أو { error }
// «مدير مدرسة» حسابه بدور principal (يرى المعلمين الذين يسندهم إليه مسؤول النظام فقط)، والبقية teacher.
// يُنشر بلا التحقق من الجلسة (Verify JWT = off)، لأن المسجّل لا يملك جلسة بعد.
// الدور لا يُقبل من الطلب، بل يُستنتج من الصفة. وعدد الحسابات محدود حتى لا يُستغل الرابط في إغراق النظام.
// ولا يُقبل تسجيل اسم موجود (بعد توحيد كتابته)، حتى لا يسجّل الشخص نفسه مرتين باسمي دخول مختلفين.
import { createAccount } from '../_shared/accounts.ts';
import { adminClient, handleError, HttpError, json, password, readBody, str } from '../_shared/common.ts';
import { normalizeName } from '../_shared/names.ts';

const MAX_ACCOUNTS = 300;
// طلبات التسجيل التي تنتظر موافقة مسؤول النظام: حد أعلى حتى لا يُغرق أحدٌ القائمة.
const MAX_PENDING = 30;
// مدة «غير محدودة» لإيقاف الحساب في Auth (نحو ١٠٠ سنة)، كما في admin-users.
const BAN_FOREVER = '876000h';
const DUP_MESSAGE = 'تعذّر إرسال الطلب. إن كان لك حساب فادخل به، وإلا فغيّر الاسم أو اسم الدخول، أو راجع مسؤول النظام.';
const OWNER_TYPES = ['معلم', 'وكيل مدرسة', 'موجه طلابي', 'رائد نشاط', 'موجه صحي', 'محضر مختبر', 'مدير مدرسة'];

// إشعار فوري على جوال مسؤول النظام (ntfy). اسم القناة سرّ في NTFY_TOPIC. لا يُرسل الاسم، والفشل لا يمنع التسجيل.
async function notifyAdmin(ownerType: string) {
  const topic = Deno.env.get('NTFY_TOPIC');
  if (!topic) return;
  try {
    await fetch('https://ntfy.sh/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, title: 'طلب تسجيل جديد', message: `صفة الطالب: ${ownerType}. افتح «الحسابات» للموافقة.`, click: 'https://kalfahmi.github.io/performance-file/' }),
      signal: AbortSignal.timeout(3000),
    });
  } catch { /* الإشعار اختياري */ }
}

Deno.serve(async (req) => {
  const body = await readBody(req);
  if (body instanceof Response) return body;
  try {
    const db = adminClient();
    const { data: users, error } = await db.from('users').select('name, pending');
    if (error) throw error;
    const count = users?.length ?? 0;
    if (count === 0) throw new HttpError(409, 'النظام لم يُعدّ بعد. يبدأ مسؤول النظام أولًا.');
    if (count >= MAX_ACCOUNTS) throw new HttpError(403, 'اكتمل عدد الحسابات. راجع مسؤول النظام.');

    if (users!.filter((u: { pending: boolean }) => u.pending).length >= MAX_PENDING) {
      throw new HttpError(429, 'طلبات التسجيل كثيرة الآن. راجع مسؤول النظام.');
    }

    const name = str(body.name, 'الاسم', 2, 120);
    if (name.split(/\s+/).filter(Boolean).length < 2) throw new HttpError(400, 'اكتب اسمك الكامل (الاسم الأول واسم العائلة على الأقل).');
    const key = normalizeName(name);
    if (users!.some((u: { name: string }) => normalizeName(u.name) === key)) {
      throw new HttpError(409, DUP_MESSAGE);
    }

    // بلا صفة (واجهة قديمة في ذاكرة المتصفح): معلم.
    const ownerType = body.ownerType === undefined || body.ownerType === '' ? 'معلم' : String(body.ownerType);
    if (!OWNER_TYPES.includes(ownerType)) throw new HttpError(400, 'اختر الصفة.');

    let created: { id: string };
    try {
      created = await createAccount(db, {
        name,
        username: str(body.username, 'اسم المستخدم', 3, 60),
        password: password(body.password),
        role: ownerType === 'مدير مدرسة' ? 'principal' : 'teacher',
        pending: true, // معطّل وموقوف من لحظة الإنشاء حتى يقبله مسؤول النظام
      });
    } catch (e) {
      // اسم الدخول المكرر وغيره يعطيان الرسالة العامة نفسها، فلا يُعرف وجود حساب.
      if (e instanceof HttpError && e.status === 409) throw new HttpError(409, DUP_MESSAGE);
      throw e;
    }
    const { error: e3 } = await db.from('profiles').update({ owner_type: ownerType }).eq('user_id', created.id);
    if (e3) {
      const { error: del } = await db.auth.admin.deleteUser(created.id);
      if (del) await db.auth.admin.updateUserById(created.id, { ban_duration: BAN_FOREVER });
      throw new HttpError(500, 'تعذر حفظ بيانات الحساب');
    }
    await notifyAdmin(ownerType);
    return json({ pending: true });
  } catch (e) {
    return handleError(e);
  }
});
