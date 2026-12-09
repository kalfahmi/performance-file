/* مشروع الاداء الوظيفي — واجهة التطبيق (PWA).
 * الاتصال بالخادم (Supabase) في api.js عبر الدالة call(fn, args). */

var SCHOOL = 'ابتدائية عروة بن الزبير';
var EDU = 'الإدارة العامة للتعليم بمحافظة جدة';
var MAX_BYTES = 4 * 1024 * 1024;
var MAX_IMG_BYTES = 1024 * 1024;
var ROLE_LABEL = { teacher: 'معلم', principal: 'مدير', admin: 'مسؤول النظام' };
var RATING_LABEL = ['لم يُقيَّم', 'ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز'];
var MIME = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
var OWNER_TYPES = ['معلم', 'وكيل مدرسة', 'موجه طلابي', 'رائد نشاط', 'موجه صحي', 'محضر مختبر', 'مدير مدرسة'];
/* ترتيب الصفات في تقرير الدرجات للمدير: الوكلاء، الموجهون الطلابيون، رائد النشاط، ثم المعلمون (والموجه الصحي ومحضر المختبر قبلهم). */
var GRADE_REPORT_ORDER = ['وكيل مدرسة', 'موجه طلابي', 'رائد نشاط', 'موجه صحي', 'محضر مختبر', 'معلم'];
var TERMS = ['الفصل الدراسي الأول', 'الفصل الدراسي الثاني'];
/* صور كل حساب في ملفه هو: المعلم توقيعه، والمدير توقيعه وختمه. يرفعها صاحبها أو مسؤول النظام.
   توقيع المدير وختمه يظهران في ملف المعلم لمسؤول النظام والمدير فقط، لا للمعلم. */
var IMAGES_BY_ROLE = {
  teacher: [{ key: 'ownerSig', label: 'توقيع صاحب الملف', sign: true }],
  principal: [{ key: 'ownerSig', label: 'توقيع المدير', sign: true }, { key: 'stamp', label: 'ختم المدرسة', sign: false }],
  admin: [{ key: 'ownerSig', label: 'التوقيع', sign: true }]
};
function imagesFor(role) { return IMAGES_BY_ROLE[role] || IMAGES_BY_ROLE.teacher; }
function imageLabel(slot) {
  return slot === 'stamp' ? 'ختم المدرسة' : 'التوقيع';
}
var S = { token: null, me: null, view: null, inFile: false, targetId: null, file: null, profile: null, users: [], sig: null, fileCache: {}, pending: {}, cache: { img: {}, ev: {}, pdf: {}, evurl: {} } };

/* ---------- أدوات ---------- */

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function d(v) {
  return String(v).replace(/[0-9]/g, function (n) { return '٠١٢٣٤٥٦٧٨٩'[n]; });
}

function pct(n) { return d(n) + '٪'; }

function fmtDate(iso) {
  var dt = new Date(iso);
  return isNaN(dt) ? '' : dt.toLocaleDateString('ar-SA-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' });
}

function fmtSize(bytes) {
  return bytes < 1048576 ? d(Math.max(1, Math.round(bytes / 1024))) + ' ك.ب' : d((bytes / 1048576).toFixed(1)) + ' م.ب';
}

function ext(name) { return String(name).split('.').pop().toLowerCase(); }

function main() { return document.getElementById('main'); }

function toast(msg, kind) {
  var el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (kind === 'err' ? ' err' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(function () { el.className = 'toast'; }, 3800);
}

function openModal(html, cls) {
  var m = document.getElementById('modal');
  m.innerHTML = '<div class="' + (cls || (html.indexOf('modal-head') !== -1 ? 'sheet wide' : 'sheet')) + '" role="dialog" aria-modal="true">' + html + '</div>';
  m.hidden = false;
  var first = m.querySelector('input');
  if (first) first.focus();
}

function closeModal() {
  var m = document.getElementById('modal');
  if (m) m.hidden = true;
  S.sig = null;
  S.onConfirm = null;
  S.onCancel = null;
}

/** نافذة تأكيد داخل التطبيق بدل confirm() الذي تمنعه بعض المتصفحات والتطبيقات المثبتة.
 *  onCancel (اختياري): ما يُفتح عند «إلغاء»، مثل العودة إلى صفحة العنصر. */
function askConfirm(message, yesLabel, onYes, danger, onCancel) {
  openModal('<h2>تأكيد</h2><p>' + esc(message) + '</p>' +
    '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button>' +
    '<button class="btn ' + (danger ? 'danger' : 'primary') + '" type="button" data-act="confirm-yes">' + esc(yesLabel) + '</button></div>');
  S.onConfirm = onYes;
  S.onCancel = onCancel || null;
  var yes = document.querySelector('#modal [data-act="confirm-yes"]');
  if (yes) yes.focus();
}

function handleErr(err) {
  var msg = (err && err.message) || 'حدث خطأ غير متوقع.';
  if (msg.indexOf('انتهت الجلسة') !== -1) {
    sessionStorage.removeItem('ptoken');
    S.token = null;
    S.me = null;
    renderLogin();
  }
  toast(msg, 'err');
  var m = main();
  if (m && m.querySelector('[aria-busy="true"]')) {
    m.innerHTML = '<div class="error-box">' + esc(msg) + '</div>' +
      '<p><button class="btn small" type="button" data-act="tab" data-view="' + esc(S.view || 'elements') + '">إعادة المحاولة</button></p>';
  }
}

function readBase64(file) {
  return new Promise(function (resolve, reject) {
    var fr = new FileReader();
    fr.onload = function () { resolve(String(fr.result).split(',')[1]); };
    fr.onerror = function () { reject(new Error('تعذّرت قراءة الملف.')); };
    fr.readAsDataURL(file);
  });
}

/**
 * يضغط صورة في المتصفح حتى لا يتجاوز حجمها maxBytes: يصغّر الأبعاد إلى maxDim ثم يخفض الجودة تدريجيًا.
 * keepAlpha: صيغة WebP تحفظ الخلفية الشفافة (للتوقيع والختم)، وإلا JPEG (لصور الشواهد).
 * يعيد { base64, mime, size }.
 */
function compressImage(file, maxBytes, maxDim, keepAlpha) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      var mime = keepAlpha ? 'image/webp' : 'image/jpeg';
      var quality = 0.88;
      var attempt = function () {
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var ctx = c.getContext('2d');
        if (!keepAlpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        var dataUrl = c.toDataURL(mime, quality);
        var b64 = dataUrl.split(',')[1];
        var size = Math.floor(b64.length * 3 / 4);
        if (size <= maxBytes || (quality <= 0.5 && scale < 0.2)) {
          if (size > maxBytes) return reject(new Error('تعذّر تصغير الصورة إلى الحجم المسموح.'));
          return resolve({ base64: b64, mime: dataUrl.slice(5, dataUrl.indexOf(';')), size: size });
        }
        if (quality > 0.55) quality -= 0.1; else scale *= 0.8;
        attempt();
      };
      attempt();
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('تعذّرت قراءة الصورة.')); };
    img.src = url;
  });
}

/** يقرأ الصورة كما هي إن كانت ضمن الحد، وإلا يضغطها. */
function prepareImage(file, maxBytes, maxDim, keepAlpha) {
  if (file.size <= maxBytes) {
    return readBase64(file).then(function (b64) { return { base64: b64, mime: file.type, size: file.size }; });
  }
  return compressImage(file, maxBytes, maxDim, keepAlpha);
}

function statusOf(c) {
  return c >= 2 ? ['pill-done', 'مكتمل'] : (c === 1 ? ['pill-partial', 'ناقص شاهد'] : ['pill-none', 'بلا شواهد']);
}

function downloadBlob(blob, name) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

/* ---------- الدخول والإعداد ---------- */

function boot() {
  document.getElementById('app').innerHTML = '<div class="notice">جارٍ التحميل…</div>';
  return call('resume').then(function (r) {
    S.token = r.token;
    S.me = r.user;
    S.prefetch = r.file;
    enter();
  }).catch(function () {
    sessionStorage.removeItem('ptoken');
    S.token = null;
    return showLoginOrSetup();
  });
}

/** تظهر شاشة الدخول فورًا، ثم يُتحقق في الخلفية إن كان النظام يحتاج إعدادًا أولًا. */
function showLoginOrSetup() {
  renderLogin();
  return call('getState').then(function (st) {
    if (st.setupNeeded) renderSetup();
  }).catch(function () {});
}

function renderSetup() {
  document.getElementById('app').innerHTML =
    '<section class="card auth">' + '<div class="auth-tools"><button class="btn small" type="button" data-theme-btn>🎨 المظهر</button></div>' +
    '<div class="brand"><h1>ملف الأداء الوظيفي</h1><span class="muted">' + esc(SCHOOL) + '</span></div>' +
    '<p class="muted">أول تشغيل للنظام: أنشئ حساب مسؤول النظام. يُنشأ هذا الحساب مرة واحدة فقط، ومنه تُضاف حسابات المعلمين والمديرين.</p>' +
    '<form class="col" data-action="setup">' +
    '<label>الاسم الكامل<input name="name" required></label>' +
    '<label>اسم الدخول<input name="username" dir="ltr" required></label>' +
    '<label>كلمة المرور<input name="password" type="password" minlength="8" required></label>' +
    '<label>تأكيد كلمة المرور<input name="confirm" type="password" minlength="8" required></label>' +
    '<button class="btn primary block" type="submit">إنشاء الحساب</button>' +
    '</form></section>';
}

function renderLogin() {
  document.getElementById('app').innerHTML =
    '<section class="card auth">' + '<div class="auth-tools"><button class="btn small" type="button" data-theme-btn>🎨 المظهر</button></div>' +
    '<div class="brand"><h1>ملف الأداء الوظيفي</h1><span class="muted">' + esc(SCHOOL) + '</span></div>' +
    '<form class="col" data-action="login">' +
    '<label>اسم الدخول<input name="username" dir="ltr" autocomplete="username" required></label>' +
    '<label>كلمة المرور<input name="password" type="password" autocomplete="current-password" required></label>' +
    '<button class="btn primary block" type="submit">دخول</button>' +
    '</form>' +
    '<p class="muted">إذا نسيت كلمة المرور فاطلبها من مسؤول النظام.</p>' +
    '<p class="auth-switch">ليس لديك حساب؟ <button class="link" type="button" data-act="show-register">تسجيل جديد</button></p>' +
    '</section>';
}

function renderRegister() {
  document.getElementById('app').innerHTML =
    '<section class="card auth">' + '<div class="auth-tools"><button class="btn small" type="button" data-theme-btn>🎨 المظهر</button></div>' +
    '<div class="brand"><h1>تسجيل جديد</h1><span class="muted">' + esc(SCHOOL) + '</span></div>' +
    '<p class="muted">يُرسل طلبك بالصفة التي تختارها إلى مسؤول النظام، وتدخل بعد أن يقبله.</p>' +
    '<form class="col" data-action="register">' +
    '<label>الاسم الكامل<input name="name" minlength="2" maxlength="120" autocomplete="name" required></label>' +
    '<label>الصفة<select name="ownerType" required><option value="">اختر…</option>' +
    OWNER_TYPES.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join('') + '</select></label>' +
    '<p class="muted reg-note">الصفة تحدد عناصر الأداء في ملفك، ولا يغيّرها بعد التسجيل إلا مسؤول النظام.</p>' +
    '<label>اسم الدخول<input name="username" dir="ltr" minlength="3" maxlength="60" pattern="\\S+" title="بلا مسافات" autocomplete="username" required></label>' +
    '<label>كلمة المرور<input name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
    '<label>تأكيد كلمة المرور<input name="confirm" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
    '<button class="btn primary block" type="submit">إرسال طلب التسجيل</button>' +
    '</form>' +
    '<p class="auth-switch">لديك حساب؟ <button class="link" type="button" data-act="show-login">تسجيل الدخول</button></p>' +
    '</section>';
}

function enter() {
  S.cache = { img: {}, ev: {}, pdf: {}, evurl: {} };
  S.fileCache = {};
  S.pending = {};
  shell();
  S.targetId = S.me.id;
  S.unread = 0;
  go(S.me.role === 'teacher' ? 'elements' : 'teachers', S.me.id);
  if (S.me.role === 'teacher') {
    refreshUnread();
    S.follows = [];
    // الوكيل المسند إليه معلمون يرى تبويب «المعلمون» بجانب ملفه.
    call('myFollowed').then(function (ids) { S.follows = ids; renderNav(); }).catch(function () {});
  }
}

/** من يتابع معلمين: المدير، أو الوكيل المسند إليه معلمون. */
function isFollower() { return S.me.role === 'principal' || (S.me.role === 'teacher' && !!(S.follows && S.follows.length)); }

/** عدد رسائل المدير غير المقروءة، ويظهر بجوار تبويب «رسائل المدير». */
function refreshUnread() {
  call('myGradeStatus').then(function (g) { S.gradeStatus = g; renderNav(); }).catch(function () {});
  return call('unreadCount').then(function (n) {
    S.unread = n;
    renderNav();
  }).catch(function () {});
}

/** هل في درجة المعلم ما لم يطّلع عليه بعد (لا درجة مطّلَع عليها مطابقة للحالية)؟ */
function gradeNeedsAck(g) { return !!g && (g.ackedGrade === null || g.ackedGrade !== g.grade); }

function shell() {
  document.getElementById('app').innerHTML =
    '<header class="topbar no-print"><div class="topbar-row"><div class="brand"><span class="logo" aria-hidden="true">أ</span><div><h1>ملف الأداء الوظيفي</h1><span class="brand-sub">' + esc(SCHOOL) + '</span></div></div>' +
    '<div class="who"><span>' + esc(S.me.name) + ' · ' + ROLE_LABEL[S.me.role] + '</span>' +
    '<button class="btn ghost small" type="button" data-theme-btn>🎨 المظهر</button>' +
    '<button class="btn ghost small" type="button" data-act="pwd">تغيير كلمة المرور</button>' +
    '<button class="btn ghost small" type="button" data-act="logout">خروج</button></div></div>' +
    '<nav class="nav" id="nav" aria-label="التنقل"></nav></header>' +
    '<main id="main" class="pad"></main><div id="modal" class="modal" hidden></div>';
}

function pendingRequests() { return (S.users || []).filter(function (u) { return u.pending; }).length; }

function navItems() {
  if (!S.inFile) {
    if (S.me.role === 'admin') return [['teachers', 'المعلمون'], ['accounts', 'الحسابات' + (pendingRequests() ? ' <span class="badge">' + d(pendingRequests()) + '</span>' : '')], ['backup', 'النسخ الاحتياطي']];
    // المدير: يتابع معلميه، وله ملف أدائه (عناصر «مدير مدرسة»).
    return [['teachers', 'المعلمون'], ['elements', 'عناصر الأداء'], ['profile', 'بيانات الملف'], ['preview', 'معاينة الملف']];
  }
  var own = S.targetId === S.me.id;
  var list = [];
  if (!own) list.push(['teachers', 'رجوع إلى ' + (S.me.role === 'admin' ? 'القوائم' : 'المعلمين')]);
  else if (isFollower()) list.push(['teachers', 'المعلمون']);
  list.push(['elements', 'عناصر الأداء'], ['profile', 'بيانات الملف'], ['preview', 'معاينة الملف']);
  if (own && S.me.role === 'teacher') {
    list.push(['messages', 'رسائل المدير' + (gradeNeedsAck(S.gradeStatus) ? ' <span class="badge" aria-label="درجة تنتظر اطلاعك">!</span>' : '') + (S.unread ? ' <span class="badge" aria-label="' + S.unread + ' غير مقروءة">' + d(S.unread) + '</span>' : '')]);
    list.push(['submit', 'إرسال الملف إلى المدير']);
  }
  if (own) list.push(['backup', 'النسخ الاحتياطي']);
  return list;
}

function renderNav() {
  var nav = document.getElementById('nav');
  if (!nav) return;
  nav.innerHTML = navItems().map(function (it) {
    var current = it[0] === S.view || (it[0] === 'teachers' && S.view === 'teachers');
    return '<button class="tab" type="button" data-act="tab" data-view="' + it[0] + '" aria-current="' + (current ? 'true' : 'false') + '">' + it[1] + '</button>';
  }).join('');
}

/** التنقل الرئيسي. id اختياري لفتح ملف معلم محدد. */
function go(view, id) {
  if (view === 'submit') return submitPrincipal();
  S.archiveId = view === 'preview' ? (S.pendingArchive || null) : null;
  S.pendingArchive = null;
  S.view = view;
  if (main()) main().innerHTML = skeleton(view);
  if (view === 'teachers') { S.inFile = false; renderNav(); return loadTeachers(); }
  if (view === 'accounts') { S.inFile = false; renderNav(); return loadAccounts(); }
  if (view === 'myfile') { S.inFile = false; S.targetId = S.me.id; renderNav(); return loadProfileView(); }
  if (view === 'messages') { S.inFile = true; S.targetId = S.me.id; renderNav(); return loadMessages(); }
  if (view === 'backup') {
    S.inFile = S.me.role === 'teacher';
    S.targetId = S.me.id;
    renderNav();
    return renderBackup();
  }
  S.inFile = true;
  if (id) S.targetId = String(id);
  if (!S.targetId) S.targetId = S.me.id;
  renderNav();
  if (view === 'profile') return loadProfileView();
  if (view === 'preview') return loadPreview();
  return loadElements();
}

/* ---------- عناصر الأداء ---------- */

/** هيكل تحميل بنفس تخطيط الصفحة، يظهر فورًا بدل نص «جارٍ التحميل». */
function skeleton(view) {
  var cards = '';
  for (var i = 0; i < (view === 'elements' ? 11 : 4); i++) cards += '<div class="skel skel-card"></div>';
  return '<div class="skel-wrap" aria-busy="true"><span class="sr-only">جارٍ التحميل</span>' +
    '<div class="skel skel-title"></div><div class="skel skel-line"></div>' +
    '<div class="skel-grid">' + cards + '</div></div>';
}

/** يطابق sbSummary في api.js: الجاهزية موزونة (شاهد نصف، شاهدان كاملًا)، والتقدير الذاتي من ٥ موزونًا. */
function recomputeSummary(f) {
  var counts = [], ready = 0, self = 0, total = 0;
  f.elements.forEach(function (el) {
    var c = el.evidence.length;
    counts.push(c);
    total += c;
    ready += el.weight * Math.min(c, 2) / 2;
    self += el.weight * (el.rating || 0) / 5;
  });
  f.summary = { counts: counts, readiness: Math.round(ready), evidenceTotal: total, selfScore: Math.round(self) };
}

function saveLocal() {
  if (S.file && S.targetId) S.fileCache[S.targetId] = S.file;
}

/** يجلب الملف من الخادم ويحفظه، ويعرضه إن كان المستخدم ما زال في صفحة العناصر. */
function refreshFile(showErrors) {
  var target = S.targetId;
  return call('getFile', [S.token, target]).then(function (f) {
    S.fileCache[target] = f;
    if (S.view === 'elements' && S.inFile && S.targetId === target) {
      S.file = f;
      renderElements();
    }
  }).catch(function (err) { if (showErrors) handleErr(err); });
}

/** يعرض الملف المحفوظ فورًا، ثم يحدّثه من الخادم في الخلفية. */
function loadElements() {
  if (S.prefetch && S.targetId === S.me.id) {
    S.file = S.prefetch;
    S.prefetch = null;
    saveLocal();
    renderElements();
    return Promise.resolve();
  }
  var cachedFile = S.fileCache[S.targetId];
  if (cachedFile) {
    S.file = cachedFile;
    renderElements();
    refreshFile(false);
    return Promise.resolve();
  }
  return refreshFile(true);
}

function renderElements() {
  var f = S.file, s = f.summary, mine = f.editable;
  var complete = s.counts.filter(function (c) { return c >= 2; }).length;
  var cards = f.elements.map(function (el, i) { return renderElementCard(el, s.counts[i]); }).join('');
  main().innerHTML =
    '<div class="page-head"><h2>' + esc(mine ? 'عناصر الأداء والشواهد' : 'ملف ' + f.owner.name) + '</h2></div>' +
    '<div class="notice">' + (mine ? 'اضغط على أي عنصر لرفع شواهده وتقييم نفسك فيه.' : 'تعرض هذه الصفحة ملف المعلم للقراءة فقط.') + '</div>' +
    '<div class="stats">' +
    '<div class="card stat"><span class="muted">جاهزية الشواهد</span><span class="stat-num">' + pct(s.readiness) + '</span><div class="meter"><span style="width:' + s.readiness + '%"></span></div></div>' +
    '<div class="card stat"><span class="muted">عناصر مكتملة</span><span class="stat-num">' + d(complete) + ' / ' + d(f.elements.length) + '</span><span class="muted">شاهدان فأكثر لكل عنصر</span></div>' +
    '<div class="card stat"><span class="muted">الشواهد المضافة</span><span class="stat-num">' + d(s.evidenceTotal) + '</span><span class="muted">التقدير الذاتي الاسترشادي: ' + pct(s.selfScore) + '</span></div>' +
    '</div>' +
    '<div class="grid">' + cards + '</div>';
}

function renderElementCard(el, count) {
  var st = statusOf(count);
  return '<button class="el-card" type="button" data-act="elem" data-element="' + el.no + '">' +
    '<span class="el-top"><span class="no">' + d(el.no) + '</span><span class="el-name">' + esc(el.name) + '</span></span>' +
    '<span class="el-foot"><span class="pill ' + st[0] + '">' + st[1] + '</span><span class="muted">الوزن ' + d(el.weight) + '٪</span></span>' +
    '</button>';
}

/** يحدّث الملف ويعيد فتح صفحة العنصر في موضعها، فلا يخرج المستخدم منها بعد الإضافة أو الحذف أو الحفظ. */
/** يعيد حساب الملخص ويعرض الصفحة وصفحة العنصر محليا، مع الحفاظ على موضع التمرير. الاستدعاءات تحدّث الحالة أولا. */
function refreshElement(no) {
  var sheet = document.querySelector('#modal .sheet');
  var top = sheet ? sheet.scrollTop : 0;
  recomputeSummary(S.file);
  saveLocal();
  renderElements();
  openElement(no);
  var again = document.querySelector('#modal .sheet');
  if (again) again.scrollTop = top;
  return Promise.resolve();
}

function hijriDate(iso) {
  var dt = new Date(iso);
  if (isNaN(dt)) return '';
  try { return dt.toLocaleDateString('ar-SA-u-ca-islamic-umalqura', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch (e) { return fmtDate(iso); }
}

function evidenceCardHTML(x, mine) {
  var isImg = /^image\//.test(x.mime);
  var kind = x.mime === 'application/pdf' ? 'PDF' : (ext(x.fileName) || 'ملف').toUpperCase();
  var thumb = isImg
    ? '<button class="ep-thumb" type="button" data-act="view" data-id="' + esc(x.id) + '" aria-label="عرض الصورة"><img alt="" data-ev-thumb="' + esc(x.id) + '"></button>'
    : '<button class="ep-thumb ep-file" type="button" data-act="view" data-id="' + esc(x.id) + '"><span>' + esc(kind) + '</span></button>';
  return '<article class="ep-card">' +
    '<div class="ep-head"><strong>' + esc(x.title) + '</strong><span class="muted">' + esc(hijriDate(x.uploadedAt)) + '</span></div>' +
    (x.description ? '<p class="ep-desc">' + esc(x.description) + '</p>' : '') +
    '<div class="ep-body">' + thumb + '<span class="muted ep-meta">' + esc(x.fileName) + '<br>' + fmtSize(x.size) + '</span></div>' +
    '<div class="ep-actions"><button class="btn small" type="button" data-act="view" data-id="' + esc(x.id) + '">عرض</button>' +
    (mine ? '<button class="btn small" type="button" data-act="edit-ev" data-id="' + esc(x.id) + '">تعديل</button>' +
      '<button class="btn small danger" type="button" data-act="del" data-id="' + esc(x.id) + '">حذف</button>' : '') +
    '</div></article>';
}

function openElement(no) {
  var f = S.file, el = f.elements[no - 1], mine = f.editable;
  if (!el) return;
  var cards = el.evidence.length
    ? '<div class="ep-cards">' + el.evidence.map(function (x) { return evidenceCardHTML(x, mine); }).join('') + '</div>'
    : '<p class="muted ep-empty">لا توجد شواهد لهذا العنصر بعد.</p>';
  var addForm = mine
    ? '<form class="ev-add" data-action="upload" data-element="' + no + '">' +
      '<label>عنوان الشاهد<input name="title" maxlength="120" required placeholder="اكتب العنوان أو اختر من الشواهد المقترحة"></label>' +
      '<label>وصف مختصر<input name="description" maxlength="300" placeholder="ماذا نُفِّذ؟ ومع من؟ وما الأثر؟"></label>' +
      '<div class="ev-file-row"><span class="ev-file-label">صورة أو ملف الشاهد</span>' +
      '<label class="file-pick"><input class="vh" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.ppt,.pptx">' +
      '<span class="btn">إرفاق صورة أو ملف</span><span class="muted file-name">صور، PDF، Word، Excel، PowerPoint</span></label></div>' +
      '<div class="ev-add-foot"><button class="btn primary" type="submit">إضافة الشاهد</button>' +
      '<span class="muted">الحد الأقصى ٤ ميغابايت. الصور الأكبر من ١ ميغابايت تُضغط تلقائيًا.</span></div></form>'
    : '';
  var titles = el.evidence.map(function (x) { return x.title.trim(); });
  var ideas = ideasFor(f.ownerType, no);
  var ideaBox = mine && ideas.length
    ? '<section class="side-box"><h3>شواهد مقترحة لهذا العنصر</h3><div class="idea-list">' + ideas.map(function (t) {
        var done = titles.indexOf(t) !== -1;
        return '<button class="idea' + (done ? ' done' : '') + '" type="button" data-act="idea" data-idea="' + esc(t) + '">' +
          '<span class="tick" aria-hidden="true">' + (done ? '✓' : '') + '</span><span>' + esc(t) + '</span>' +
          (done ? '<span class="vh">(مضاف)</span>' : '') + '</button>';
      }).join('') + '</div><p class="muted side-hint">اضغط على الشاهد لتعبئة عنوانه، والعلامة تعني أنه مضاف.</p></section>'
    : '';
  var linkBox = mine
    ? '<section class="side-box"><h3>رابط مجلد الشواهد (اختياري)</h3>' +
      '<p class="muted side-hint">ضع رابط مجلد Google Drive لهذا العنصر، فيظهر في الملف المطبوع رمز QR يفتح الشواهد كاملة.</p>' +
      '<form class="col" data-action="link" data-element="' + no + '">' +
      '<input name="url" type="url" dir="ltr" maxlength="300" value="' + esc(el.link || '') + '" placeholder="https://drive.google.com/..." aria-label="رابط مجلد Google Drive">' +
      '<div class="side-btns"><button class="btn primary small" type="submit">حفظ الرابط</button>' +
      (el.link ? '<button class="btn small danger" type="button" data-act="clear-link" data-element="' + no + '">حذف الرابط</button>' : '') + '</div></form>' +
      (el.link ? '<div class="qr-row"><img class="qr-img" alt="رمز QR لمجلد الشواهد" data-qr="' + esc(el.link) + '"><span class="muted side-hint">يظهر في صفحة العنصر عند الطباعة.</span></div>' : '') +
      '</section>'
    : (el.link ? '<section class="side-box"><h3>مجلد الشواهد</h3><a href="' + esc(el.link) + '" target="_blank" rel="noopener">فتح مجلد الشواهد</a></section>' : '');
  var ratings = mine
    ? '<section class="side-box"><h3>التقدير الذاتي</h3><div class="ratings" role="group" aria-label="التقدير الذاتي">' +
      [1, 2, 3, 4, 5].map(function (v) {
        return '<button type="button" data-act="rate" data-element="' + no + '" data-value="' + v + '" aria-pressed="' +
          (el.rating === v ? 'true' : 'false') + '" title="' + RATING_LABEL[v] + '">' + d(v) + '</button>';
      }).join('') + '</div><span class="muted side-hint">' + RATING_LABEL[el.rating] + '</span></section>'
    : '<section class="side-box"><h3>التقدير الذاتي</h3><span class="muted">' + RATING_LABEL[el.rating] + '</span></section>';
  openModal('<div class="modal-head el-head"><div class="el-title"><span class="no big">' + d(no) + '</span><div><h2>' + esc(el.name) + '</h2>' +
    '<span class="muted">الوزن النسبي ' + d(el.weight) + '٪ · عدد الشواهد ' + d(el.evidence.length) + '</span></div></div>' +
    '<button class="btn small" type="button" data-act="close">إغلاق</button></div>' +
    '<div class="el-layout"><div class="el-main"><h3>الشواهد المضافة</h3>' + cards + addForm + '</div>' +
    '<aside class="el-side">' + ideaBox + linkBox + ratings + '</aside></div>', 'sheet wide xl');
  S.onCancel = null;
  loadEvidenceThumbs();
  loadQrImages();
}

/** صور الشواهد المصغرة في صفحة العنصر (تُحفظ مؤقتًا فلا تُنزَّل مرتين). */
function loadEvidenceThumbs() {
  document.querySelectorAll('#modal [data-ev-thumb]').forEach(function (img) {
    var id = img.dataset.evThumb;
    cached('evurl', id, 'getEvidenceUrl', [S.token, id]).then(function (fx) {
      if (fx && /^image\//.test(fx.mime)) img.src = fx.url;
    }).catch(function () {});
  });
}

function loadQrImages() {
  var imgs = document.querySelectorAll('#modal [data-qr]');
  if (!imgs.length) return;
  loadQr().then(function () {
    imgs.forEach(function (img) { img.src = qrDataUrl(img.dataset.qr); });
  }).catch(function () {
    imgs.forEach(function (img) { img.parentNode.removeChild(img); });
  });
}

function readRatingAndSave(no, value) {
  var cur = S.file.elements[no - 1].rating;
  var next = cur === value ? 0 : value;
  return call('setRating', [S.token, no, next]).then(function () {
    S.file.elements[no - 1].rating = next;
    return refreshElement(no);
  }).catch(handleErr);
}

function upload(form) {
  var file = form.file.files[0];
  var title = form.title.value.trim();
  if (!file) return toast('اختر ملفًا أولًا.', 'err');
  var mime = file.type === 'image/jpg' ? 'image/jpeg' : (file.type || MIME[ext(file.name)] || '');
  // صور الشواهد فوق ١ ميغابايت تُضغط قبل الرفع (توفيرًا للمساحة)، وما سواها يبقى حدّه ٤ ميغابايت.
  var squeeze = /^image\/(jpeg|png|webp)$/.test(mime) && file.size > MAX_IMG_BYTES;
  if (!squeeze && file.size > MAX_BYTES) return toast('حجم الملف أكبر من ٤ ميغابايت.', 'err');
  var btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = squeeze ? 'جارٍ ضغط الصورة…' : 'جارٍ الرفع…';
  var name = squeeze ? file.name.replace(/\.[^.]+$/, '') + '.jpg' : file.name;
  var ready = squeeze
    ? compressImage(file, MAX_IMG_BYTES, 2000, false)
    : readBase64(file).then(function (b64) { return { base64: b64, mime: mime }; });
  return ready.then(function (im) {
    btn.textContent = 'جارٍ الرفع…';
    var desc = String(form.querySelector('[name="description"]').value || '').trim();
    return call('uploadEvidence', [S.token, Number(form.dataset.element), title, name, im.mime, im.base64, desc]);
  }).then(function (rec) {
    var no = Number(form.dataset.element);
    S.file.elements[no - 1].evidence.push(rec);
    toast(squeeze ? 'ضُغطت الصورة ورُفع الشاهد.' : 'تمت إضافة الشاهد.');
    return refreshElement(no);
  }).catch(function (err) {
    btn.disabled = false;
    btn.textContent = 'إضافة الشاهد';
    handleErr(err);
  });
}

/** رقم العنصر الذي فيه الشاهد. */
function elementOf(id) {
  var no = 0;
  S.file.elements.forEach(function (el) {
    el.evidence.forEach(function (e) { if (e.id === id) no = el.no; });
  });
  return no;
}

function openEvidenceEdit(id) {
  var x = null, no = elementOf(id);
  S.file.elements.forEach(function (el) {
    el.evidence.forEach(function (e) { if (e.id === id) x = e; });
  });
  if (!x) return;
  openModal('<div class="modal-head"><div><h2>تعديل الشاهد</h2></div>' +
    '<button class="btn small" type="button" data-act="close">إغلاق</button></div>' +
    '<form class="col" data-action="edit-ev" data-id="' + esc(id) + '">' +
    '<label>عنوان الشاهد<input name="title" maxlength="120" required value="' + esc(x.title) + '"></label>' +
    '<label>نبذة عن الشاهد (اختياري)<textarea name="description" maxlength="300" rows="3">' + esc(x.description || '') + '</textarea></label>' +
    '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div></form>');
  S.onCancel = function () { openElement(no); };
}

var SAFE_VIEW_MIME = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function viewEvidence(id) {
  return call('getEvidenceFile', [S.token, id]).then(function (r) {
    var bytes = Uint8Array.from(atob(r.base64), function (c) { return c.charCodeAt(0); });
    // أمان: نوع الملف يحدده من رفعه، فلا يُفتح في صفحة التطبيق إلا PDF والصور. غيرها (HTML وSVG ونحوهما) يُنزَّل كملف خام.
    var safe = SAFE_VIEW_MIME.indexOf(r.mime) !== -1;
    var url = URL.createObjectURL(new Blob([bytes], { type: safe ? r.mime : 'application/octet-stream' }));
    if (!safe || !window.open(url, '_blank')) {
      var a = document.createElement('a');
      a.href = url;
      a.download = r.fileName;
      a.click();
    }
  }).catch(handleErr);
}

function deleteEvidence(id) {
  var no = elementOf(id);
  askConfirm('حذف هذا الشاهد نهائيًا؟ لا يمكن التراجع عن الحذف.', 'حذف الشاهد', function () {
    return call('deleteEvidence', [S.token, id]).then(function () {
      toast('تم حذف الشاهد.');
      delete S.cache.ev[id];
      S.file.elements.forEach(function (el) { el.evidence = el.evidence.filter(function (x) { return x.id !== id; }); });
      return refreshElement(no);
    }).catch(handleErr);
  }, true, function () { openElement(no); });
}

/* ---------- بيانات الملف ---------- */

/* select: قائمة ثابتة. other: يضاف خيار «أخرى» لكتابة قيمة غير موجودة. القوائم في lists.js. */
var OTHER = '__other__';
var PROFILE_FIELDS = [
  { key: 'ownerType', label: 'صفة صاحب الملف', select: function () { return OWNER_TYPES; }, adminOnly: true },
  { key: 'term', label: 'الفصل الدراسي', select: function () { return TERMS; } },
  { key: 'ownerName', label: 'اسم صاحب الملف' },
  { key: 'subject', label: 'المادة أو التخصص', select: function () { return LIST_SUBJECTS; }, other: true },
  { key: 'stage', label: 'المرحلة', select: function () { return LIST_STAGES; } },
  { key: 'school', label: 'المدرسة', select: function () { return S.schools || [SCHOOL]; }, other: true },
  { key: 'eduOffice', label: 'إدارة التعليم', select: function () { return LIST_EDU_OFFICES; }, other: true },
  // في ملف المدير: المسؤول المباشر (صفته واسمه) بدل «مدير المدرسة».
  { key: 'reviewerTitle', label: 'المسؤول المباشر (الصفة)', principalOnly: true, placeholder: 'مثل: مدير مكتب التعليم' },
  { key: 'principalName', label: 'اسم مدير المدرسة أو مديرتها', principalLabel: 'اسم المسؤول المباشر' },
  { key: 'jobNo', label: 'الرقم الوظيفي / الهوية الوطنية (اختياري)' },
  { key: 'year', label: 'العام الدراسي (هـ)', select: function () { return LIST_YEARS; } }
];

/** حقل قائمة منسدلة، ومعه حقل نصي يظهر عند اختيار «أخرى». القيمة القديمة غير الموجودة في القائمة لا تضيع. */
function selectFieldHTML(f, value, dis) {
  var opts = f.select();
  var known = !value || opts.indexOf(value) !== -1;
  var isOther = !known && f.other;
  var list = known || f.other ? opts : opts.concat([value]);
  var html = '<select name="' + f.key + '" data-other="' + (f.other ? '1' : '0') + '"' + dis + '>' +
    '<option value=""' + (value ? '' : ' selected') + '>اختر…</option>' +
    list.map(function (o) { return '<option value="' + esc(o) + '"' + (o === value ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') +
    (f.other ? '<option value="' + OTHER + '"' + (isOther ? ' selected' : '') + '>أخرى (أكتبها)</option>' : '') +
    '</select>';
  if (f.other) {
    html += '<input class="other-input" name="' + f.key + '__other" maxlength="150" placeholder="اكتب ' + esc(f.label) + '" value="' + (isOther ? esc(value) : '') + '"' + (isOther ? '' : ' hidden') + dis + '>';
  }
  return html;
}

function loadProfileView() {
  // توقيع صاحب الملف يُطلب مع البيانات مباشرة. لغير المعلم تُطلب الصور الأخرى أيضًا، فتصل جاهزة عند الرسم.
  var warm = S.me.role === 'teacher' ? ['ownerSig'] : ['ownerSig', 'principalSig', 'stamp'];
  warm.forEach(function (k) { cached('img', S.targetId + ':' + k, 'getProfileImage', [S.token, S.targetId, k]).catch(function () {}); });
  return Promise.all([
    call('getProfile', [S.token, S.targetId]),
    call('schoolNames').catch(function () { return []; }),
    call('schoolDirectory').catch(function () { return []; })
  ]).then(function (r) {
    S.profile = r[0];
    S.directory = r[2] || [];
    var schools = (r[1] || []).slice();
    S.directory.forEach(function (x) { if (schools.indexOf(x.school) === -1) schools.push(x.school); });
    if (schools.indexOf(SCHOOL) === -1) schools.unshift(SCHOOL);
    S.schools = schools.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
    renderProfile();
    loadThumbs();
  }).catch(handleErr);
}

/** المدرسة المسجلة في دليل المديرين (اسم مديرها وإدارة تعليمها)، أو null. */
function schoolEntry(name) {
  return (S.directory || []).filter(function (x) { return x.school === name; })[0] || null;
}

/**
 * عند اختيار مدرسة لها مدير مسجل: يُكتب اسم المدير ولا يُعدَّل، وتُكتب إدارة التعليم.
 * يُستدعى عند تغيير المدرسة وبعد عرض النموذج.
 */
function applySchool(form) {
  if (!form || !form.principalName || form.dataset.owner === 'principal') return;
  var sel = form.querySelector('select[name="school"]');
  var school = sel && sel.value === OTHER ? '' : (sel ? sel.value : '');
  var entry = schoolEntry(school);
  var pn = form.principalName;
  if (entry) {
    pn.value = entry.principalName;
    pn.readOnly = true;
    pn.title = 'اسم مدير هذه المدرسة كما سجّله في النظام';
    var eo = form.querySelector('select[name="eduOffice"]');
    if (eo && entry.eduOffice) {
      var known = Array.prototype.some.call(eo.options, function (o) { return o.value === entry.eduOffice; });
      eo.value = known ? entry.eduOffice : OTHER;
      var other = form.querySelector('[name="eduOffice__other"]');
      if (other) { other.hidden = known; if (!known) other.value = entry.eduOffice; }
    }
  } else {
    pn.readOnly = false;
    pn.title = '';
  }
}

function imgCardsHTML(role, userId, images, canEdit) {
  return imagesFor(role).map(function (im) {
    var has = images[im.key];
    var actions = canEdit
      ? '<button class="btn small" type="button" data-act="pick-img" data-slot="' + im.key + '" data-id="' + esc(userId) + '">رفع صورة</button>' +
        (im.sign ? '<button class="btn small" type="button" data-act="sign" data-slot="' + im.key + '" data-id="' + esc(userId) + '">رسم توقيع</button>' : '')
      : '';
    return '<div class="img-card"><span class="img-name">' + esc(im.label) + '</span>' +
      (has ? '<img class="img-thumb" data-thumb="' + im.key + '" data-user="' + esc(userId) + '" alt="' + esc(im.label) + '">' : '<span class="muted">لم يُرفع بعد</span>') +
      '<div class="img-actions">' + actions + '</div></div>';
  }).join('');
}

function renderProfile() {
  var p = S.profile, pr = p.profile;
  var own = p.owner.id === S.me.id;
  // مسؤول النظام يعدّل بيانات ملف أي حساب.
  var can = p.editable || S.me.role === 'admin';
  var canImg = can;
  var isPrincipal = p.owner.role === 'principal';
  var dis = can ? '' : ' disabled';
  var fields = PROFILE_FIELDS.filter(function (f) { return !f.principalOnly || isPrincipal; }).map(function (f) {
    // الصفة يغيّرها مسؤول النظام فقط.
    var fdis = f.adminOnly && S.me.role !== 'admin' ? ' disabled' : dis;
    var input = f.select
      ? selectFieldHTML(f, pr[f.key] || '', fdis)
      : '<input name="' + f.key + '" value="' + esc(pr[f.key]) + '" maxlength="150"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + fdis + '>';
    return '<label>' + esc(isPrincipal && f.principalLabel ? f.principalLabel : f.label) + input +
      (f.adminOnly && S.me.role !== 'admin' && can ? '<span class="field-note">يغيّرها مسؤول النظام فقط.</span>' : '') + '</label>';
  }).join('');
  var msg = '<label class="wide">رسالة صاحب الملف<textarea name="message" rows="4" maxlength="1000"' + dis + '>' + esc(pr.message) + '</textarea></label>';
  var form = '<form class="pform" data-action="profile" data-owner="' + (isPrincipal ? 'principal' : '') + '">' + fields + msg +
    (can ? '<div class="form-actions"><button class="btn primary" type="submit">حفظ بيانات الملف</button></div>' : '') + '</form>';
  var imgs = imgCardsHTML(isPrincipal ? 'principal' : 'teacher', p.owner.id, p.images, canImg);
  var submit = (can && S.me.role === 'teacher')
    ? '<section class="card"><h3>إرسال الملف إلى المدير</h3>' +
      '<p class="muted" style="margin:0">' + (p.sentAt
        ? 'أُرسل الملف إلى المدير في ' + esc(fmtDate(p.sentAt)) + '. يمكنك إعادة الإرسال من القائمة العلوية بعد أي تعديل.'
        : 'لن يظهر ملفك لحساب المدير قبل أن ترسله. الإرسال من القائمة العلوية.') + '</p></section>'
    : '';
  main().innerHTML =
    '<div class="page-head"><h2>' + esc(own ? 'بيانات الملف' : 'بيانات ملف ' + p.owner.name) + '</h2></div>' +
    (!own && S.me.role === 'admin' ? '<div class="notice">تعدّل بيانات ملف ' + esc(p.owner.name) + ' بصفتك مسؤول النظام.</div>' : '') +
    '<section class="card"><h3>المعلومات الأساسية</h3>' + form +
    '<p class="muted" style="margin:6px 0 0">«صفة صاحب الملف» تحدد عناصر الأداء: المعلم ١١ عنصرًا، ومحضر المختبر والموجه الطلابي ١٣، والموجه الصحي ١٤، ورائد النشاط ١٥، والوكيل والمدير ١٩، ويغيّرها مسؤول النظام فقط. تغييرها لا يحذف الشواهد، لكن شواهد العناصر غير الموجودة في الصفة الجديدة لا تظهر حتى تعود إليها. إذا كانت المدرسة مسجلة باسم مديرها، يُكتب اسم المدير تلقائيًا ولا يُعدَّل.</p></section>' +
    (isPrincipal
      ? '<section class="card"><h3>توقيع المدير وختم المدرسة</h3><div class="img-grid">' + imgs + '</div>' +
        '<p class="muted" style="margin:0">يظهران في معاينة ملفك وطباعته، وفي ملفات المعلمين المسندين إليك عند معاينتها من حسابك أو من حساب مسؤول النظام، ولا يظهران للمعلم. ومدرستك المحددة أعلاه: من يختارها من المعلمين يُكتب اسمك مديرًا له تلقائيًا.</p></section>'
      : '<section class="card"><h3>التوقيع</h3><div class="img-grid">' + imgs + '</div>' +
        '<p class="muted" style="margin:0">توقيعك يضيفه أنت أو مسؤول النظام، ويظهر في معاينة الملف وطباعته. توقيع المدير والختم يضيفهما المدير في ملفه أو مسؤول النظام.</p></section>') +
    submit + '<div id="archives-card"></div>';
  applySchool(main().querySelector('form[data-action="profile"]'));
  loadArchivesCard();
}

/** يحفظ بيانات الملف ثم يعيد عرضها. */
function saveProfileData(data) {
  return call('saveProfile', [S.token, data, S.targetId]).then(function () {
    toast('تم حفظ بيانات الملف.');
    return loadProfileView();
  }).catch(handleErr);
}

/**
 * مسؤول النظام يغيّر الصفة (مثل ترقية معلم إلى وكيل): إن كان في الملف شواهد أو تقديرات أو روابط
 * يُعرض خيار حفظه في «ملفات سابقة» وبدء ملف جديد بعناصر الصفة الجديدة.
 */
function askTypeChange(data, oldType) {
  return call('getFile', [S.token, S.targetId]).then(function (f) {
    var evs = f.summary.evidenceTotal;
    var used = evs || f.elements.some(function (el) { return el.rating || el.link; });
    if (!used) return saveProfileData(data);
    S.pendingProfile = data;
    openModal('<h2>تغيير الصفة من «' + esc(oldType) + '» إلى «' + esc(data.ownerType) + '»</h2>' +
      '<p>في الملف الحالي ' + d(evs) + ' شاهد. عناصر الصفة الجديدة تختلف، فالشواهد المحفوظة برقم العنصر قد تظهر تحت عناصر لا تخصها.</p>' +
      '<div class="choice"><button class="btn primary" type="button" data-act="type-archive">حفظ الملف في «ملفات سابقة» وبدء ملف جديد</button>' +
      '<span class="muted">يُحفظ الملف الحالي بشواهده وتقديراته وروابطه للعرض والطباعة، ويبدأ ملف فارغ بعناصر «' + esc(data.ownerType) + '».</span></div>' +
      '<div class="choice"><button class="btn" type="button" data-act="type-only">تغيير الصفة فقط</button>' +
      '<span class="muted">تبقى الشواهد في الملف الحالي بأرقام عناصرها.</span></div>' +
      '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button></div>');
    // الإلغاء يعيد عرض البيانات المحفوظة (لا تبقى الصفة المختارة في النموذج بلا حفظ).
    S.onCancel = function () { S.pendingProfile = null; loadProfileView(); };
  }).catch(handleErr);
}

function applyTypeChange(archive, btn) {
  var data = S.pendingProfile;
  if (!data) return closeModal();
  S.pendingProfile = null;
  if (btn) { btn.disabled = true; btn.textContent = 'جارٍ الحفظ…'; }
  var first = archive ? call('archiveFile', [S.token, S.targetId, data.ownerType]) : Promise.resolve();
  return first.then(function () {
    closeModal();
    if (archive) toast('حُفظ الملف السابق، وبدأ ملف جديد.');
    S.cache.ev = {};
    return saveProfileData(data);
  }).catch(function (err) { closeModal(); handleErr(err); });
}

/** بطاقة «ملفات سابقة» في بيانات الملف (تظهر إن وُجدت). */
function loadArchivesCard() {
  var box = document.getElementById('archives-card');
  if (!box) return;
  call('listArchives', [S.token, S.targetId]).then(function (list) {
    if (!list.length) return;
    var admin = S.me.role === 'admin';
    box.innerHTML = '<section class="card"><h3>ملفات سابقة</h3>' +
      '<p class="muted" style="margin:0">ملفات حُفظت عند تغيير الصفة، للعرض والطباعة فقط.</p>' +
      '<ul class="arch-list">' + list.map(function (a) {
        var when = [a.term, a.year ? d(a.year) + 'هـ' : ''].filter(Boolean).join(' · ');
        return '<li><span><strong>' + esc(a.ownerType) + '</strong>' + (when ? ' — ' + esc(when) : '') +
          '<br><span class="muted">' + d(a.evidenceCount) + ' شاهد · حُفظ في ' + esc(fmtDate(a.createdAt)) + '</span></span>' +
          '<span class="arch-btns"><button class="btn small" type="button" data-act="arch-view" data-id="' + esc(a.id) + '">معاينة وطباعة</button>' +
          (admin ? '<button class="btn small danger" type="button" data-act="arch-del" data-id="' + esc(a.id) + '">حذف</button>' : '') + '</span></li>';
      }).join('') + '</ul></section>';
  }).catch(function () {});
}

function deleteArchive(id) {
  askConfirm('حذف هذا الملف السابق نهائيًا بشواهده وملفاتها؟ لا يمكن التراجع.', 'حذف نهائي', function () {
    var btn = document.querySelector('#modal [data-act="confirm-yes"]');
    if (btn) { btn.disabled = true; btn.textContent = 'جارٍ الحذف…'; }
    return call('deleteArchive', [S.token, id]).then(function () {
      closeModal();
      toast('حُذف الملف السابق.');
      return loadProfileView();
    }).catch(function (err) { closeModal(); handleErr(err); });
  }, true);
}

/** بعد رفع صورة أو رسم توقيع: تحديث الشاشة التي جاء منها (الحسابات أو بيانات الملف). */
function afterImageSaved() {
  S.cache.img = {};
  return S.view === 'accounts' ? loadAccounts() : loadProfileView();
}

function pickImage(slot, userId) {
  var target = userId || S.targetId;
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/png,image/jpeg,image/webp';
  inp.onchange = function () {
    var file = inp.files[0];
    if (!file) return;
    var big = file.size > MAX_IMG_BYTES;
    if (big) toast('الصورة أكبر من ١ ميغابايت، جارٍ ضغطها…');
    prepareImage(file, MAX_IMG_BYTES, 1600, true).then(function (im) {
      return call('uploadProfileImage', [S.token, target, slot, im.mime, im.base64]);
    }).then(function () {
      toast(big ? 'ضُغطت الصورة ورُفعت.' : 'تم رفع الصورة.');
      return afterImageSaved();
    }).catch(handleErr);
  };
  inp.click();
}

function openSignature(slot, userId) {
  S.sigTarget = userId || S.targetId;
  var who = S.users && S.users.filter(function (u) { return u.id === S.sigTarget; })[0];
  var label = imageLabel(slot) + (who && S.view === 'accounts' ? ' — ' + who.name : '');
  openModal('<div class="modal-head"><div><h2>رسم التوقيع</h2><span class="muted">' + esc(label) + '</span></div>' +
    '<button class="btn small" type="button" data-act="close">إغلاق</button></div>' +
    '<canvas id="sigpad" class="sigpad" width="600" height="240" aria-label="لوحة التوقيع"></canvas>' +
    '<div class="form-actions"><button class="btn" type="button" data-act="sig-clear">مسح</button>' +
    '<button class="btn primary" type="button" data-act="sig-save" data-slot="' + slot + '">حفظ التوقيع</button></div>');
  initSigPad(document.getElementById('sigpad'));
}

function initSigPad(c) {
  var ctx = c.getContext('2d');
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#172B39';
  c.style.touchAction = 'none';
  var drawing = false;
  var pos = function (e) {
    var r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height };
  };
  c.addEventListener('pointerdown', function (e) {
    drawing = true;
    var p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', function (e) {
    if (!drawing) return;
    var p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  });
  var stop = function () { drawing = false; };
  c.addEventListener('pointerup', stop);
  c.addEventListener('pointercancel', stop);
  S.sig = c;
}

function saveSignature(slot) {
  var c = S.sig;
  if (!c) return;
  var b64 = c.toDataURL('image/png').split(',')[1];
  var target = S.sigTarget || S.targetId;
  return call('uploadProfileImage', [S.token, target, slot, 'image/png', b64]).then(function () {
    toast('تم حفظ التوقيع.');
    closeModal();
    return afterImageSaved();
  }).catch(handleErr);
}

/* ---------- معاينة الملف للطباعة ---------- */

/* ---------- إجراءات الملف ---------- */

function clearLink(no) {
  askConfirm('حذف رابط مجلد الشواهد لهذا العنصر؟', 'حذف الرابط', function () {
    return call('setElementLink', [S.token, no, '']).then(function () {
      toast('تم حذف الرابط.');
      S.file.elements[no - 1].link = '';
      return refreshElement(no);
    }).catch(handleErr);
  }, true, function () { openElement(no); });
}

function submitPrincipal() {
  askConfirm('إرسال الملف إلى المدير؟ يظهر الملف لحساب المدير بعد الإرسال.', 'إرسال الملف', function () {
    var btn = document.querySelector('#modal [data-act="confirm-yes"]');
    if (btn) { btn.disabled = true; btn.textContent = 'جارٍ الإرسال…'; }
    return call('submitToPrincipal', [S.token]).then(function () {
      closeModal();
      toast('تم إرسال الملف إلى المدير.');
      return go('profile', S.targetId);
    }).catch(function (err) {
      closeModal();
      handleErr(err);
    });
  });
}

/** يعرض صور التواقيع والختم الموجودة في بطاقاتها. */
function loadThumbs() {
  document.querySelectorAll('[data-thumb]').forEach(function (img) {
    var key = img.dataset.thumb, user = img.dataset.user || S.targetId;
    cached('img', user + ':' + key, 'getProfileImage', [S.token, user, key]).then(function (r) {
      if (r) img.src = 'data:' + r.mime + ';base64,' + r.base64;
    }).catch(function () {});
  });
}

/* ---------- تحميل مع ذاكرة مؤقتة للجلسة ---------- */

/** يحفظ النتيجة، ويشارك الطلب الجاري إن طُلب المفتاح نفسه مرة أخرى (فلا يتكرر الطلب). */
function cached(store, key, fn, args) {
  var c = S.cache[store];
  if (c[key]) return Promise.resolve(c[key]);
  var pk = store + ':' + key;
  if (S.pending[pk]) return S.pending[pk];
  var p = call(fn, args).then(function (v) {
    if (v) c[key] = v;
    delete S.pending[pk];
    return v;
  }, function (err) {
    delete S.pending[pk];
    throw err;
  });
  S.pending[pk] = p;
  return p;
}

/* ---------- عرض صفحات PDF كصور (pdf.js) ---------- */

var PDFJS_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
var PDFJS_SRI = 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e';
var PDF_MAX_PAGES = 20;

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve();
  return new Promise(function (resolve, reject) {
    var sc = document.createElement('script');
    sc.src = PDFJS_LIB;
    sc.integrity = PDFJS_SRI;
    sc.crossOrigin = 'anonymous';
    sc.onload = resolve;
    sc.onerror = reject;
    document.head.appendChild(sc);
  }).then(function () {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_LIB.replace('pdf.min.js', 'pdf.worker.min.js');
  });
}

function renderPdfPages(base64) {
  var bytes = Uint8Array.from(atob(base64), function (c) { return c.charCodeAt(0); });
  return window.pdfjsLib.getDocument({ data: bytes, disableFontFace: true, isEvalSupported: false }).promise.then(function (pdf) {
    var last = Math.min(pdf.numPages, PDF_MAX_PAGES);
    var out = [];
    var next = function (i) {
      if (i > last) return Promise.resolve({ pages: out, total: pdf.numPages });
      return pdf.getPage(i).then(function (page) {
        var vp = page.getViewport({ scale: 1.6 });
        var cv = document.createElement('canvas');
        cv.width = Math.floor(vp.width);
        cv.height = Math.floor(vp.height);
        return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
          out.push(cv.toDataURL('image/jpeg', 0.85));
          cv.width = 0;
          cv.height = 0;
          return next(i + 1);
        });
      });
    };
    return next(1);
  });
}

/** يعيد صفحات الملف كصور، أو null إذا تعذّر العرض (فيُذكر اسم الملف فقط). */
function pdfPages(id, base64) {
  var c = S.cache.pdf;
  if (c[id]) return Promise.resolve(c[id]);
  return loadPdfJs().then(function () {
    return renderPdfPages(base64);
  }).then(function (pdf) {
    c[id] = pdf;
    return pdf;
  }).catch(function () { return null; });
}

/* ---------- ذاكرة دائمة لصفحات PDF المحوّلة (IndexedDB) ---------- */
var PDF_DB = 'ada-pdf-pages';
function pdfDb() {
  return new Promise(function (resolve, reject) {
    var r = indexedDB.open(PDF_DB, 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('pages'); };
    r.onsuccess = function () { resolve(r.result); };
    r.onerror = function () { reject(r.error); };
  });
}
function pdfCacheGet(id) {
  return pdfDb().then(function (db) {
    return new Promise(function (resolve) {
      var q = db.transaction('pages').objectStore('pages').get(id);
      q.onsuccess = function () { db.close(); resolve(q.result || null); };
      q.onerror = function () { db.close(); resolve(null); };
    });
  }).catch(function () { return null; });
}
function pdfCachePut(id, value) {
  return pdfDb().then(function (db) {
    return new Promise(function (resolve) {
      var tx = db.transaction('pages', 'readwrite');
      tx.objectStore('pages').put(value, id);
      tx.oncomplete = function () { db.close(); resolve(); };
      tx.onerror = function () { db.close(); resolve(); };
    });
  }).catch(function () {});
}

/** صفحات PDF لشاهد: من الذاكرة المؤقتة إن وُجدت، وإلا تُنزَّل وتُحوَّل ثم تُحفظ للزيارات القادمة. */
function loadPdfPagesFor(x) {
  if (S.cache.pdf[x.id]) return Promise.resolve(S.cache.pdf[x.id]);
  return pdfCacheGet(x.id).then(function (hit) {
    if (hit) { S.cache.pdf[x.id] = hit; return hit; }
    return cached('ev', x.id, 'getEvidenceFile', [S.token, x.id]).then(function (f) {
      return pdfPages(x.id, f.base64);
    }).then(function (pdf) {
      if (pdf) pdfCachePut(x.id, pdf);
      return pdf;
    });
  });
}

function setPreviewProgress(n, total) {
  var el = document.getElementById('prev-progress');
  if (!el) return;
  el.textContent = total ? 'جارٍ تجهيز ملفات PDF: ' + d(Math.min(n + 1, total)) + ' من ' + d(total) : 'جارٍ تجهيز المعاينة…';
}

function loadPreview() {
  var arch = S.archiveId;
  var fileAndProfile = arch
    ? call('getArchiveFile', [S.token, arch]).then(function (x) { S.archiveInfo = x.archive; return [x.file, x.profile]; })
    : Promise.all([
      S.fileCache[S.targetId] ? Promise.resolve(S.fileCache[S.targetId]) : call('getFile', [S.token, S.targetId]),
      call('getProfile', [S.token, S.targetId])
    ]);
  return fileAndProfile.then(function (fp) {
    return Promise.all([
    fp[0],
    fp[1],
    cached('img', S.targetId + ':ownerSig', 'getProfileImage', [S.token, S.targetId, 'ownerSig']),
    // توقيع المدير وختمه: لمسؤول النظام والمدير فقط، ولا يُطلبان أصلًا في حساب المعلم.
    S.me.role === 'teacher' && S.targetId === S.me.id ? Promise.resolve({}) : call('getPrincipalImages', [S.token, S.targetId]).catch(function () { return {}; })
  ]);
  }).then(function (r) {
    // ملف المدير نفسه: مسؤوله المباشر خارج المدرسة، فلا ختم ولا توقيع مدير مدرسة.
    if (r[1].owner.role === 'principal') r[3] = {};
    var src = function (x) { return x ? 'data:' + x.mime + ';base64,' + x.base64 : ''; };
    var imgs = { ownerSig: src(r[2]), principalSig: src(r[3].sig), stamp: src(r[3].stamp) };
    var evs = [];
    r[0].elements.forEach(function (el) {
      el.evidence.forEach(function (x) {
        if (/^image\//.test(x.mime) || x.mime === 'application/pdf') evs.push(x);
      });
    });
    // الصور تُعرض بروابط مؤقتة مباشرة (بالتوازي). ملفات PDF تُحوَّل صفحاتها واحدًا تلو الآخر، لئلا تُثقل المتصفح دفعة واحدة.
    main().innerHTML = '<div class="notice" id="prev-progress" aria-live="polite">جارٍ تجهيز المعاينة…</div>';
    var imgList = evs.filter(function (x) { return /^image\//.test(x.mime); });
    var pdfList = evs.filter(function (x) { return !/^image\//.test(x.mime); });
    var imgJobs = imgList.map(function (x) {
      return cached('evurl', x.id, 'getEvidenceUrl', [S.token, x.id]).then(function (u) {
        if (u) imgs['ev:' + x.id] = u.url;
      });
    });
    setPreviewProgress(0, pdfList.length);
    var pdfQueue = pdfList.reduce(function (p, x, i) {
      return p.then(function () {
        setPreviewProgress(i, pdfList.length);
        return loadPdfPagesFor(x).then(function (pdf) {
          if (pdf) imgs['pdf:' + x.id] = pdf;
          delete imgs['pending:' + x.id];
        });
      });
    }, Promise.resolve());
    var draw = function () {
      main().innerHTML =
        '<div class="page-head no-print"><h2>' + (arch ? 'ملف سابق: ' + esc(S.archiveInfo.ownerType) : 'معاينة الملف للطباعة') + '</h2>' +
        '<span class="head-btns">' + (arch ? '<button class="btn" type="button" data-act="tab" data-view="profile">رجوع إلى بيانات الملف</button>' : '') +
        '<button class="btn primary" type="button" data-act="print">طباعة / حفظ PDF</button></span></div>' +
        (arch ? '<div class="notice no-print">هذا ملف سابق حُفظ في ' + esc(fmtDate(S.archiveInfo.createdAt)) + ' عند تغيير الصفة، ويُعرض للقراءة والطباعة فقط.</div>' : '') +
        (pdfList.some(function (x) { return !imgs['pdf:' + x.id]; }) ? '<div class="notice no-print" id="prev-progress">جارٍ تجهيز ملفات PDF…</div>' : '') + '<div class="notice no-print">تُعرض الصفحة بالهوية البصرية للمدرسة، ومعها الشواهد. الصور تظهر كاملة، وصفحات ملفات PDF تظهر كصور (حتى ٢٠ صفحة لكل ملف). ملفات Word وExcel يُذكر اسمها فقط.</div>' +
        docHTML(r[0], r[1], imgs);
      return paginateDoc(document.getElementById('print-area'));
    };
    // تظهر الصفحة فورا بالصور والبيانات، وتُكمَل صفحات PDF عند اكتمال تحويلها ثم تُعاد الطباعة مرة واحدة.
    return Promise.all([loadQrFor(r[0].elements, imgs), Promise.all(imgJobs)]).then(function () {
      pdfList.forEach(function (x) { if (!imgs['pdf:' + x.id]) imgs['pending:' + x.id] = true; });
      draw();
      return pdfQueue.then(function () { return draw(); });
    });
  }).catch(handleErr);
}

function docHTML(f, p, imgs) {
  var s = f.summary, pr = p.profile;
  var complete = s.counts.filter(function (c) { return c >= 2; }).length;
  var rows = f.elements.map(function (el, i) {
    return '<tr><td>' + d(el.no) + '</td><td>' + esc(el.name) + '</td><td>' + d(el.weight) + '٪</td><td>' + d(s.counts[i]) +
      '</td><td>' + statusOf(s.counts[i])[1] + '</td><td>' + RATING_LABEL[el.rating] + '</td></tr>';
  }).join('');
  var isPrincipal = p.owner && p.owner.role === 'principal';
  var cover = coverHTML(f, pr, isPrincipal);
  // المستند أوراق A4 ثابتة: الغلاف، ثم ورقة الملخص وجدول العناصر، ثم أوراق العناصر (تُبنى بالقياس في paginateDoc)، ثم الورقة الختامية.
  return '<div class="doc-wrap"><div class="doc" id="print-area">' + cover +
    '<section class="a4 a4-first">' +
    '<header class="doc-head" style="background-image:url(assets/header.png)"><div class="doc-head-text"><strong>' + esc(pr.eduOffice || EDU) + '</strong></div><div class="doc-head-tab">' + esc(pr.school || SCHOOL) + '</div></header>' +
    '<div class="doc-title">' +
    '<div><h1>ملف الأداء الوظيفي</h1><p>' + esc(pr.ownerName) + ' · ' + esc(pr.term) + ' · ' + esc(pr.year) + '</p></div></div>' +
    '<section class="doc-sec"><h3>ملخص الأداء</h3><table class="kv kv-sum"><tr><th>جاهزية الشواهد</th><td>' + pct(s.readiness) +
    '</td><th>عناصر مكتملة</th><td>' + d(complete) + ' / ' + d(f.elements.length) + '</td></tr><tr><th>الشواهد المضافة</th><td>' + d(s.evidenceTotal) +
    '</td><th>التقدير الذاتي الاسترشادي</th><td>' + pct(s.selfScore) + '</td></tr></table></section>' +
    '<section class="doc-sec doc-elements"><h3>عناصر الأداء</h3><table class="dt"><thead><tr><th>#</th><th>العنصر</th><th>الوزن</th><th>الشواهد</th><th>الحالة</th><th>التقدير الذاتي</th></tr></thead><tbody>' + rows + '</tbody></table></section>' +
    '</section>' +
    '<div class="doc-flow">' + evidenceHTML(f, imgs) + '</div>' +
    '<section class="a4 a4-last">' +
    '<div class="a4-body">' + (pr.message ? '<h3 class="a4-title">رسالة صاحب الملف</h3><p class="doc-msg">' + esc(pr.message) + '</p>' : '') + '</div>' +
    '<div class="doc-end"><section class="doc-sign' + (isPrincipal ? ' two' : '') + '"><div><span class="muted">توقيع صاحب الملف</span>' + (imgs.ownerSig ? '<img src="' + esc(imgs.ownerSig) + '" alt="">' : '<div class="sig-empty"></div>') + '<strong>' + esc(pr.ownerName) + '</strong></div>' +
    (isPrincipal
      // ملف المدير: توقيع مسؤوله المباشر، بلا ختم.
      ? '<div><span class="muted">توقيع ' + esc(pr.reviewerTitle || 'المسؤول المباشر') + '</span><div class="sig-empty"></div><strong>' + esc(pr.principalName) + '</strong></div></section>'
      // الختم في المنتصف بين التوقيعين، وفوقه كلمة «الختم».
      : '<div class="doc-stamp-col"><span class="muted">الختم</span>' + (imgs.stamp ? '<img class="doc-stamp" src="' + esc(imgs.stamp) + '" alt="ختم المدرسة">' : '<div class="stamp-empty"></div>') + '</div>' +
        '<div><span class="muted">توقيع مدير المدرسة</span>' + (imgs.principalSig ? '<img src="' + esc(imgs.principalSig) + '" alt="">' : '<div class="sig-empty"></div>') + '<strong>' + esc(pr.principalName) + '</strong></div></section>') +
    '<footer class="doc-foot" style="background-image:url(assets/footer.png)"></footer></div>' +
    '</section>' +
    '</div></div>';
}

/* ---------- غلاف السجل ---------- */

var COUNT_WORDS = { 11: 'أحد عشر عنصرًا', 13: 'ثلاثة عشر عنصرًا', 14: 'أربعة عشر عنصرًا', 15: 'خمسة عشر عنصرًا', 19: 'تسعة عشر عنصرًا' };

/** نقطة على دائرة: الزاوية بالدرجات من اليمين عكس عقارب الساعة. */
function cvPt(cx, cy, r, deg) {
  var t = deg * Math.PI / 180;
  return [cx + r * Math.cos(t), cy - r * Math.sin(t)];
}

function cvArc(cx, cy, r1, r2, a0, a1) {
  var p = function (r, a) { var q = cvPt(cx, cy, r, a); return q[0].toFixed(1) + ' ' + q[1].toFixed(1); };
  return 'M' + p(r2, a0) + ' A' + r2 + ' ' + r2 + ' 0 0 1 ' + p(r2, a1) + ' L' + p(r1, a1) + ' A' + r1 + ' ' + r1 + ' 0 0 0 ' + p(r1, a0) + 'Z';
}

/** عدّاد الأداء: قطعة لكل عنصر، وآخر قطعتين ذهبيتان، والمؤشر نحو ما قبل الأخيرة. */
function gaugeSVG(n) {
  var W = 760, H = 400, cx = 380, cy = 330, R = 232, r = 160, step = 180 / n, gap = Math.min(1.4, step * 0.12);
  var light = ['#3F9488', '#79C8BA'];
  var mix = function (i) {
    var k = n > 3 ? i / (n - 3) : 0;
    var c = function (j) { return Math.round(parseInt(light[0].substr(j, 2), 16) * (1 - k) + parseInt(light[1].substr(j, 2), 16) * k); };
    return 'rgb(' + c(1) + ',' + c(3) + ',' + c(5) + ')';
  };
  var segs = '', nums = '', ticks = '';
  for (var i = 0; i < n; i++) {
    var a0 = 180 - i * step - gap / 2, a1 = 180 - (i + 1) * step + gap / 2, mid = 180 - (i + 0.5) * step;
    var gold = i >= n - 2;
    segs += '<path d="' + cvArc(cx, cy, r, R, a0, a1) + '" fill="' + (gold ? '#E2A532' : mix(i)) + '"/>';
    var tp = cvPt(cx, cy, (R + r) / 2, mid);
    nums += '<text x="' + tp[0].toFixed(1) + '" y="' + tp[1].toFixed(1) + '" fill="' + (gold ? '#1E3C45' : '#fff') + '">' + d(i + 1) + '</text>';
    var t1 = cvPt(cx, cy, r - 10, mid), t2 = cvPt(cx, cy, r - 22, mid);
    ticks += '<line x1="' + t1[0].toFixed(1) + '" y1="' + t1[1].toFixed(1) + '" x2="' + t2[0].toFixed(1) + '" y2="' + t2[1].toFixed(1) + '" stroke="' + (i % 3 === 1 || gold ? '#E2A532' : 'rgba(255,255,255,.35)') + '" stroke-width="3" stroke-linecap="round"/>';
  }
  var minor = '';
  for (var m = 0; m <= 60; m++) {
    var q1 = cvPt(cx, cy, r - 30, m * 3), q2 = cvPt(cx, cy, r - 36, m * 3);
    minor += '<line x1="' + q1[0].toFixed(1) + '" y1="' + q1[1].toFixed(1) + '" x2="' + q2[0].toFixed(1) + '" y2="' + q2[1].toFixed(1) + '" stroke="rgba(255,255,255,.22)" stroke-width="1.5"/>';
  }
  var na = 180 - (n - 1.5) * step, tip = cvPt(cx, cy, r - 8, na), b1 = cvPt(cx, cy, 16, na + 90), b2 = cvPt(cx, cy, 16, na - 90);
  var star = function (x, y, s) {
    return '<path d="M' + x + ' ' + (y - s) + ' Q' + x + ' ' + y + ' ' + (x + s) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y + s) + ' Q' + x + ' ' + y + ' ' + (x - s) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y - s) + 'Z" fill="#E2A532"/>';
  };
  return '<svg class="cv-gauge" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' +
    '<defs><pattern id="cvgrid" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1"/></pattern></defs>' +
    '<rect width="' + W + '" height="' + H + '" fill="url(#cvgrid)"/>' +
    '<polyline points="20,330 150,300 260,250 420,240 520,190 620,120 740,60" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="4"/>' +
    '<path d="' + (function () { var p0 = cvPt(cx, cy, R + 22, 180), p1 = cvPt(cx, cy, R + 22, 0); return 'M' + p0[0] + ' ' + p0[1] + ' A' + (R + 22) + ' ' + (R + 22) + ' 0 0 1 ' + p1[0] + ' ' + p1[1]; })() + '" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-dasharray="2 7"/>' +
    '<line x1="' + (cx - R - 70) + '" y1="' + cy + '" x2="' + (cx + R + 70) + '" y2="' + cy + '" stroke="rgba(255,255,255,.25)" stroke-width="2"/>' +
    segs + minor + ticks +
    '<g class="cv-nums" font-size="' + (n > 13 ? 17 : 22) + '">' + nums + '</g>' +
    '<polygon points="' + b1[0].toFixed(1) + ',' + b1[1].toFixed(1) + ' ' + tip[0].toFixed(1) + ',' + tip[1].toFixed(1) + ' ' + b2[0].toFixed(1) + ',' + b2[1].toFixed(1) + '" fill="#E2A532"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="64" fill="#fff"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="54" fill="none" stroke="#2E7D74" stroke-width="2" stroke-dasharray="4 5"/>' +
    '<circle cx="' + cx + '" cy="' + (cy - 14) + '" r="15" fill="#1E3C45"/>' +
    '<path d="M' + (cx - 28) + ' ' + (cy + 26) + ' Q' + (cx - 28) + ' ' + (cy + 2) + ' ' + cx + ' ' + (cy + 4) + ' Q' + (cx + 28) + ' ' + (cy + 2) + ' ' + (cx + 28) + ' ' + (cy + 26) + 'Z" fill="#1E3C45"/>' +
    '<circle cx="' + (cx + 46) + '" cy="' + (cy + 46) + '" r="15" fill="#E2A532" stroke="#fff" stroke-width="3"/>' +
    '<path d="' + (function () { var pts = []; for (var k = 0; k < 10; k++) { var rr = k % 2 ? 4 : 9, an = -90 + k * 36; pts.push((cx + 46 + rr * Math.cos(an * Math.PI / 180)).toFixed(1) + ' ' + (cy + 46 + rr * Math.sin(an * Math.PI / 180)).toFixed(1)); } return 'M' + pts.join(' L') + 'Z'; })() + '" fill="#fff"/>' +
    star(655, 80, 13) + star(700, 125, 8) + star(610, 130, 6) +
    '</svg>';
}

/** الورقة الأولى: غلاف السجل. */
function coverHTML(f, pr, isPrincipal) {
  var n = f.elements.length;
  var year = pr.year ? d(pr.year) + 'هـ' : '';
  var period = [pr.term, year].filter(Boolean).join(' – ');
  var school = pr.school || SCHOOL;
  var schoolLine = /^(مدرسة|ابتدائية|متوسطة|ثانوية|روضة|مجمع)/.test(school) ? school : 'مدرسة ' + school;
  var box = function (k, v) { return '<div class="cv-box"><span>' + esc(k) + '</span><strong>' + (v ? esc(v) : '') + '</strong></div>'; };
  var blank = function (k) { return '<div class="cv-box"><span>' + esc(k) + '</span><i class="cv-blank"></i></div>'; };
  return '<section class="a4 a4-cover">' +
    '<header class="cv-head"><div class="cv-h-right">المملكة العربية السعودية<br>وزارة التعليم</div>' +
    '<img class="cv-logo" src="assets/moe-logo.png" alt="وزارة التعليم">' +
    '<div class="cv-h-left">' + esc(pr.eduOffice || EDU) + '<br>' + esc(schoolLine) + '</div></header>' +
    '<div class="cv-rule"><i></i></div>' +
    '<div class="cv-hero"><span class="cv-tag">الأداء الوظيفي</span>' + gaugeSVG(n) +
    '<span class="cv-caption">' + esc((COUNT_WORDS[n] || d(n) + ' عنصرًا') + '... وأداءٌ يرتقي عامًا بعد عام') + '</span></div>' +
    '<div class="cv-titles"><span class="cv-pre">سجل</span><h1>الأداء الوظيفي</h1>' +
    (period ? '<span class="cv-period">' + esc(period) + '</span>' : '') +
    '<span class="cv-pre">صاحب السجل</span><strong class="cv-owner">' + esc(pr.ownerName || f.owner.name) + '</strong></div>' +
    '<div class="cv-grid">' +
    box('الصفة', pr.ownerType) + box('المادة / التخصص', pr.subject) +
    box('المرحلة', pr.stage) + box('المدرسة', pr.school) +
    box('إدارة التعليم', pr.eduOffice) +
    (isPrincipal ? box(pr.reviewerTitle || 'المسؤول المباشر', pr.principalName) : box('مدير المدرسة', pr.principalName)) +
    (pr.jobNo ? box('الرقم الوظيفي / الهوية الوطنية', pr.jobNo) : blank('الرقم الوظيفي / الهوية الوطنية')) +
    blank('التقدير العام') +
    '</div>' +
    '<footer class="cv-foot"><div class="cv-stripe"><i></i></div><div class="cv-band"><span>نتعلّم معًا... <b>لينجح كل طالب</b></span><span>سجل الأداء الوظيفي' + (year ? ' – ' + esc(year) : '') + '</span></div></footer>' +
    '</section>';
}

/** أقل ارتفاع لصفحة PDF مصغَّرة (١٠٥ ملم ≈ نصف صفحة) حتى تبقى مقروءة. */
var MIN_PDF_PX = 105 * 96 / 25.4;

/** يوزّع شواهد كل عنصر على أوراق A4: كل عنصر يبدأ في ورقة جديدة، وإن لم تتسع الورقة لصف شواهد انتقل إلى ورقة تالية. */
function paginateDoc(root) {
  if (!root) return Promise.resolve();
  var flow = root.querySelector('.doc-flow');
  var last = root.querySelector('.a4-last');
  if (!flow || !last) return Promise.resolve();
  // انتظار تحميل الصور حتى تُعرف أبعادها (decode() قد لا يكتمل لصور داخل عنصر مخفي، فنعتمد على load مع مهلة).
  var images = Array.prototype.slice.call(root.querySelectorAll('img'));
  return Promise.all(images.map(function (im) {
    if (im.complete && im.naturalWidth) return Promise.resolve();
    return new Promise(function (resolve) {
      im.addEventListener('load', resolve, { once: true });
      im.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 5000);
    });
  })).then(function () {
    var sheet, body;
    var newSheet = function () {
      sheet = document.createElement('section');
      sheet.className = 'a4 a4-el';
      body = document.createElement('div');
      body.className = 'a4-body';
      sheet.appendChild(body);
      root.insertBefore(sheet, last);
      return body;
    };
    var fits = function () { return sheet.scrollHeight <= sheet.clientHeight + 1; };
    var newGrid = function (multi) {
      var g = document.createElement('div');
      g.className = 'ev-grid' + (multi ? ' multi' : '');
      body.appendChild(g);
      return g;
    };
    // ورقة البيانات: إن لم يتسع جدول العناصر (١٩ عنصرًا للوكيل والمدير) انتقل إلى ورقة خاصة بعدها.
    var first = root.querySelector('.a4-first');
    var table = first && first.querySelector('.doc-elements');
    // يبقى من الجدول ما يتسع في ورقة الملخص، ويُكمَل الباقي في الورقة التالية بعنوان «(تابع)» ورأس الجدول نفسه.
    // أولًا: جدول أصغر قليلًا (١٩ عنصرًا للوكيل والمدير) حتى يتسع كله مع الملخص.
    if (table && first.scrollHeight > first.clientHeight + 1) table.querySelector('table').classList.add('compact');
    if (table && first.scrollHeight > first.clientHeight + 1) {
      var tSheet = document.createElement('section');
      tSheet.className = 'a4 a4-el';
      first.parentNode.insertBefore(tSheet, first.nextSibling);
      var rest = table.cloneNode(true);
      var h3 = rest.querySelector('h3');
      if (h3) h3.insertAdjacentHTML('beforeend', ' <span class="muted cont">(تابع)</span>');
      var src = table.querySelector('tbody'), dst = rest.querySelector('tbody');
      dst.innerHTML = '';
      while (first.scrollHeight > first.clientHeight + 1 && src.rows.length) {
        dst.insertBefore(src.rows[src.rows.length - 1], dst.firstChild);
      }
      // إن لم يتسع إلا صفان أو أقل، ينتقل الجدول كله إلى الورقة التالية.
      if (src.rows.length <= 2) {
        while (src.rows.length) dst.insertBefore(src.rows[src.rows.length - 1], dst.firstChild);
        table.remove();
        if (h3) h3.querySelector('.cont').remove();
      }
      tSheet.appendChild(rest);
    }
    Array.prototype.slice.call(flow.children).forEach(function (el, i) {
      newSheet();
      if (i === 0) {
        var t = document.createElement('h3');
        t.className = 'a4-title';
        t.textContent = 'الشواهد';
        body.appendChild(t);
      }
      var head = el.querySelector('.doc-el-head');
      body.appendChild(head);
      var qr = el.querySelector('.doc-qr');
      if (qr) body.appendChild(qr);
      var src = el.querySelector('.ev-src');
      if (!src) {
        body.appendChild(el.querySelector('.doc-none'));
        return;
      }
      var multi = el.dataset.multi === '1';
      var grid = newGrid(multi);
      Array.prototype.slice.call(src.children).forEach(function (row) {
        grid.appendChild(row);
        if (fits() || grid.children.length === 1) return;
        // صفحة PDF لا تتسع: تُصغَّر لتملأ المتبقي من الورقة ما دام لا يقل عن نصف صفحة تقريبًا.
        var page = row.querySelector('.ev-img.page');
        if (page) {
          var room = page.getBoundingClientRect().height - (sheet.scrollHeight - sheet.clientHeight) - 2;
          if (room >= MIN_PDF_PX) {
            page.style.maxHeight = Math.floor(room) + 'px';
            if (fits()) return;
            page.style.maxHeight = '';
          }
        }
        grid.removeChild(row);
        newSheet();
        var cont = head.cloneNode(true);
        var h4 = cont.querySelector('h4');
        if (h4) h4.insertAdjacentHTML('beforeend', ' <span class="muted cont">(تابع)</span>');
        body.appendChild(cont);
        grid = newGrid(multi);
        grid.appendChild(row);
      });
    });
    flow.remove();
  });
}

var QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
var QR_SRI = 'sha384-mZT2gIty7ZDdOGkxfP6joZcYdMW1Jvj9dRlfpTmaJAKKXTqzygtB22k7FLe+KZC1';

function loadQr() {
  if (window.qrcode) return Promise.resolve();
  return new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = QR_LIB;
    s.integrity = QR_SRI;
    s.crossOrigin = 'anonymous';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

function qrDataUrl(text) {
  var q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createDataURL(4, 0);
}

/** يولّد رموز QR لكل عنصر له رابط مجلد؛ إن تعذر تحميل المكتبة تُطبع الصفحة بدونها. */
function loadQrFor(elements, imgs) {
  var withLink = elements.filter(function (el) { return el.link; });
  if (!withLink.length) return Promise.resolve();
  return loadQr().then(function () {
    withLink.forEach(function (el) { imgs['qr:' + el.no] = qrDataUrl(el.link); });
  }).catch(function () {});
}

function evidenceHTML(f, imgs) {
  return f.elements.map(function (el) {
    var cards = [];
    // إن كان في العنصر ملفا PDF فأكثر وكلها صفحة واحدة، تأخذ كل صفحة نصف ورقة فيجتمع كل ملفين في ورقة.
    var pdfs = el.evidence.map(function (x) { return imgs['pdf:' + x.id]; }).filter(function (p) { return p && p.pages.length; });
    var half = pdfs.length >= 2 && pdfs.every(function (p) { return p.total === 1; });
    el.evidence.forEach(function (x) {
      var desc = x.description ? '<p class="ev-desc">' + esc(x.description) + '</p>' : '';
      var head = function (note) {
        return '<div class="ev-meta"><strong>' + esc(x.title) + '</strong>' +
          '<span class="ev-date">' + fmtDate(x.uploadedAt) + '</span>' +
          '<span class="muted">' + esc(x.fileName) + (note ? ' · ' + note : '') + '</span></div>';
      };
      var pdf = imgs['pdf:' + x.id];
      if (pdf && pdf.pages.length) {
        pdf.pages.forEach(function (src, i) {
          var note = pdf.total > 1 ? 'صفحة ' + d(i + 1) + ' من ' + d(pdf.total) : '';
          cards.push({ pdf: true, html: '<div class="ev-card ev-pdf">' + head(note) + (i === 0 ? desc : '') +
            '<img class="ev-img page' + (half ? ' half' : '') + '" src="' + esc(src) + '" alt="' + esc(x.title) + '"></div>' });
        });
        return;
      }
      var src = imgs['ev:' + x.id];
      var body = src
        ? '<img class="ev-img" src="' + esc(src) + '" alt="' + esc(x.title) + '">'
        : imgs['pending:' + x.id] ? '<div class="ev-file">جارٍ تجهيز صفحات الملف…</div>' : '<div class="ev-file">مرفق: ' + esc(x.fileName) + ' (' + fmtSize(x.size) + ')</div>';
      cards.push({ pdf: false, html: '<div class="ev-card">' + head('') + desc + body + '</div>' });
    });
    // الصور والملفات الأخرى أولًا ثم صفحات PDF، حتى تجتمع الصور في الورقة الأولى للعنصر.
    cards = cards.filter(function (c) { return !c.pdf; }).concat(cards.filter(function (c) { return c.pdf; }));
    // صفوف الشواهد: كل صفحة PDF في صف، والصور والملفات الأخرى اثنتين في كل صف.
    var rows = [], pair = [];
    var flush = function () {
      if (pair.length) rows.push('<div class="ev-row pair">' + pair.join('') + '</div>');
      pair = [];
    };
    cards.forEach(function (c) {
      if (c.pdf) { flush(); rows.push('<div class="ev-row">' + c.html + '</div>'); return; }
      pair.push(c.html);
      if (pair.length === 2) flush();
    });
    flush();
    if (cards.length === 1 && !cards[0].pdf) rows = ['<div class="ev-row">' + cards[0].html + '</div>'];
    var qr = imgs['qr:' + el.no]
      ? '<div class="doc-qr"><img src="' + esc(imgs['qr:' + el.no]) + '" alt=""><span>امسح لعرض كل الشواهد</span></div>'
      : '';
    var head = '<div class="doc-el-head"><span class="doc-el-no">' + d(el.no) + '</span>' +
      '<h4>' + esc(el.name) + '</h4><span class="muted">الوزن ' + d(el.weight) + '٪</span></div>';
    return '<div class="doc-el" data-multi="' + (cards.length > 1 ? '1' : '0') + '">' + head + qr +
      (rows.length ? '<div class="ev-src">' + rows.join('') + '</div>' : '<p class="doc-none">لا توجد شواهد لهذا العنصر.</p>') + '</div>';
  }).join('');
}

/* ---------- النسخ الاحتياطي ---------- */

function renderBackup() {
  if (S.me.role !== 'admin') {
    main().innerHTML =
      '<div class="page-head"><h2>النسخ الاحتياطي</h2></div>' +
      '<div class="bk-grid">' +
      '<section class="card bk-card"><h3>تصدير نسخة احتياطية</h3>' +
      '<p class="muted">ملف مضغوط (ZIP) واحد يضم شواهدك في مجلد لكل عنصر، وبيانات ملفك وتوقيعك' + (S.me.role === 'principal' ? ' وختم المدرسة' : '') + '.</p>' +
      '<div class="bk-actions"><button class="btn primary" type="button" data-act="archive">تنزيل النسخة الاحتياطية</button></div>' +
      '<span id="archive-status" class="muted" aria-live="polite"></span></section>' +
      '<section class="card bk-card"><h3>استعادة نسخة</h3>' +
      '<p class="muted">تُضاف من النسخة الشواهد والروابط والتقديرات الناقصة فقط، ولا يُحذف شيء موجود.</p>' +
      '<form class="col" data-action="zip-read"><label class="file-pick bk-pick"><input class="vh" name="file" type="file" accept=".zip,application/zip">' +
      '<span class="btn">اختيار ملف النسخة</span><span class="muted file-name">لم يُختر ملف (ZIP)</span></label>' +
      '<div class="bk-actions"><button class="btn" type="submit">قراءة النسخة</button></div></form>' +
      '<div id="zip-box" aria-live="polite"></div></section>' +
      '<section class="card bk-card"><h3>مسح كل البيانات</h3>' +
      '<p class="muted">يحذف كل شواهدك وروابط المجلدات وتقديراتك نهائيًا. يبقى حسابك وبيانات الملف وتوقيعك. نزّل نسخة احتياطية قبل المسح.</p>' +
      '<div class="bk-actions"><button class="btn danger" type="button" data-act="wipe">مسح الملف</button></div></section>' +
      '</div>';
    return;
  }
  main().innerHTML =
    '<div class="page-head"><h2>النسخ الاحتياطي</h2></div>' +
    '<div class="bk-grid two">' +
    '<section class="card bk-card"><h3>تصدير نسخة احتياطية</h3>' +
    '<p class="muted">ملف واحد (JSON) يضم جميع الحسابات والملفات: بيانات الملفات والتقديرات وسجلات الشواهد والرسائل والدرجات. لا يحتوي كلمات المرور، وملفات الشواهد نفسها محفوظة في مخزن النظام.</p>' +
    '<div class="bk-actions"><button class="btn primary" type="button" data-act="backup">تنزيل النسخة الاحتياطية</button></div></section>' +
    '<section class="card bk-card"><h3>استعادة نسخة</h3>' +
    '<ul class="restore-rules">' +
    '<li>تُضاف البيانات الناقصة فقط، ولا يُعدَّل الموجود ولا يُحذف. وفي بيانات الملفات تُملأ الحقول الفارغة فقط.</li>' +
    '<li>الحساب المحذوف يُعاد باسمه واسم دخوله، وبكلمة مرور مؤقتة جديدة تظهر لك بعد الاستعادة.</li>' +
    '<li>الشاهد والتوقيع لا يُعادان إلا إن كان ملفهما ما زال محفوظًا، لأن النسخة لا تحوي الملفات نفسها.</li>' +
    '</ul>' +
    '<form class="col" data-action="restore-read"><label class="file-pick bk-pick"><input class="vh" name="file" type="file" accept=".json,application/json">' +
    '<span class="btn">اختيار ملف النسخة</span><span class="muted file-name">لم يُختر ملف (backup-….json)</span></label>' +
    '<div class="bk-actions"><button class="btn" type="submit">قراءة الملف ومقارنته</button></div></form>' +
    '</section></div>' +
    '<div id="restore-box"></div>';
}

/* ---------- استعادة صاحب الملف من نسخته (ZIP) ومسح ملفه ---------- */

function groupBy(list, key) {
  var out = {};
  list.forEach(function (x) { (out[x[key]] = out[x[key]] || []).push(x); });
  return out;
}

/**
 * يقرأ ملف ZIP الذي نزّله صاحب الملف من «تنزيل النسخة الاحتياطية» ويقارنه بملفه الحالي.
 * مجلدات العناصر «NN - اسم العنصر» فيها الشواهد، و«نسخة احتياطية.json» فيه عناوينها وأوصافها وروابط المجلدات والتقديرات.
 */
function readMyZip(file) {
  var zip;
  return loadJsZip().then(function () {
    return window.JSZip.loadAsync(file);
  }).catch(function (err) {
    if (err && /أداة الضغط/.test(err.message)) throw err;
    throw new Error('الملف ليس نسخة احتياطية صالحة (ZIP).');
  }).then(function (z) {
    zip = z;
    var paths = [];
    zip.forEach(function (p, entry) { if (!entry.dir) paths.push(p); });
    var files = paths.map(function (p) {
      var parts = p.split('/');
      if (parts.length < 2) return null;
      var m = /^(\d{1,2}) - /.exec(parts[parts.length - 2]);
      return m ? { path: p, element: Number(m[1]), name: parts[parts.length - 1], dir: parts.slice(0, -1).join('/') } : null;
    }).filter(Boolean);
    var jsonPath = paths.filter(function (p) { return /نسخة احتياطية\.json$/.test(p); })[0];
    return Promise.all([
      jsonPath ? zip.file(jsonPath).async('string').then(JSON.parse).catch(function () { return null; }) : null,
      call('getFile', [S.token, S.me.id])
    ]).then(function (r) { return buildZipPlan(zip, files, r[0], r[1]); });
  });
}

function buildZipPlan(zip, files, backup, current) {
  var meta = {}, owner = null;
  if (backup && backup.evidence) {
    // صاحب النسخة: من تطابقت سجلات شواهده مع ملفات المجلدات أكثر (قد يختلف معرّفه إن أُعيد إنشاء حسابه).
    var best = -1;
    var byUser = groupBy(backup.evidence, 'user_id');
    Object.keys(byUser).forEach(function (uid) {
      var map = {}, hits = 0;
      var byEl = groupBy(byUser[uid], 'element');
      Object.keys(byEl).forEach(function (no) {
        var inFolder = files.filter(function (f) { return f.element === Number(no); })[0];
        if (!inFolder) return;
        // الأسماء كما بُنيت عند التنزيل: بترتيب الرفع، والمكرر يأخذ رقمًا.
        var rows = byEl[no].slice().sort(function (a, b) { return a.uploaded_at < b.uploaded_at ? -1 : a.uploaded_at > b.uploaded_at ? 1 : 0; });
        var used = {};
        rows.forEach(function (x) {
          var base = safeName(x.file_name, 'شاهد'), name = base, n = 2;
          while (used[name]) { name = base.replace(/(\.[^.]*)?$/, ' (' + n++ + ')$1'); }
          used[name] = true;
          var p = inFolder.dir + '/' + name;
          if (zip.file(p)) { map[p] = x; hits++; }
        });
      });
      if (hits > best) { best = hits; owner = uid; meta = map; }
    });
  }
  var els = current.elements;
  var plan = { zip: zip, add: [], links: [], ratings: [], existing: 0, outside: 0 };
  files.forEach(function (f) {
    var el = els[f.element - 1];
    if (!el) { plan.outside++; return; }
    var m = meta[f.path];
    var fileName = m ? m.file_name : f.name;
    var title = m ? m.title : f.name.replace(/\.[^.]*$/, '');
    var dup = el.evidence.some(function (x) { return x.fileName === fileName && x.title === title; });
    if (dup) { plan.existing++; return; }
    plan.add.push({ path: f.path, element: f.element, title: title, fileName: fileName, description: m ? (m.description || '') : '', mime: m ? m.mime : '' });
  });
  if (owner && backup) {
    (backup.links || []).forEach(function (x) {
      var el = els[x.element - 1];
      if (x.user_id === owner && el && !el.link && x.url) plan.links.push({ element: x.element, url: x.url });
    });
    (backup.ratings || []).forEach(function (x) {
      var el = els[x.element - 1];
      if (x.user_id === owner && el && !el.rating && x.rating > 0) plan.ratings.push({ element: x.element, rating: x.rating });
    });
  }
  return plan;
}

function renderZipPlan(plan) {
  S.zipPlan = plan;
  var box = document.getElementById('zip-box');
  if (!box) return;
  var total = plan.add.length + plan.links.length + plan.ratings.length;
  box.innerHTML = '<div class="bk-plan">' +
    '<p><strong>ستُضاف:</strong> ' + d(plan.add.length) + ' شاهد، و' + d(plan.links.length) + ' رابط مجلد، و' + d(plan.ratings.length) + ' تقدير ذاتي.</p>' +
    (plan.existing ? '<p class="muted">موجود في ملفك مسبقًا: ' + d(plan.existing) + ' شاهد.</p>' : '') +
    (plan.outside ? '<p class="muted">لا يقابلها عنصر في ملفك الحالي (تغيّرت صفة صاحب الملف): ' + d(plan.outside) + ' شاهد.</p>' : '') +
    (total
      ? '<div class="bk-actions"><button class="btn primary" type="button" data-act="zip-apply">استعادة الناقص</button></div>'
      : '<p class="muted">لا يوجد ما يُستعاد، فملفك يحوي كل ما في النسخة.</p>') +
    '<span id="zip-status" class="muted" aria-live="polite"></span></div>';
}

function applyZipPlan(btn) {
  var plan = S.zipPlan;
  if (!plan) return;
  var status = document.getElementById('zip-status');
  var say = function (m) { if (status) status.textContent = m; };
  btn.disabled = true;
  var done = 0, failed = 0;
  return plan.add.reduce(function (p, x, i) {
    return p.then(function () {
      say('جارٍ رفع الشاهد ' + d(i + 1) + ' من ' + d(plan.add.length) + '…');
      return plan.zip.file(x.path).async('base64').then(function (b64) {
        var mime = x.mime || MIME[ext(x.fileName)] || 'application/octet-stream';
        if (b64.length * 0.75 > MAX_BYTES) throw new Error('كبير');
        return call('uploadEvidence', [S.token, x.element, x.title, x.fileName, mime, b64, x.description]);
      }).then(function () { done++; }, function () { failed++; });
    });
  }, Promise.resolve()).then(function () {
    say('جارٍ استعادة الروابط والتقديرات…');
    return Promise.all(plan.links.map(function (l) { return call('setElementLink', [S.token, l.element, l.url]).catch(function () { failed++; }); })
      .concat(plan.ratings.map(function (r) { return call('setRating', [S.token, r.element, r.rating]).catch(function () { failed++; }); })));
  }).then(function () {
    S.zipPlan = null;
    S.prefetch = null;
    say('');
    var box = document.getElementById('zip-box');
    if (box) box.innerHTML = '<div class="bk-plan"><p><strong>تمت الاستعادة:</strong> ' + d(done) + ' شاهد، و' + d(plan.links.length) + ' رابط، و' + d(plan.ratings.length) + ' تقدير.' +
      (failed ? ' وتعذّر ' + d(failed) + ' منها.' : '') + '</p></div>';
    toast('تمت الاستعادة.');
  });
}

function openWipe() {
  openModal('<h2>مسح كل بيانات ملفك</h2>' +
    '<p>سيُحذف نهائيًا: كل الشواهد وملفاتها، وروابط مجلدات العناصر، والتقدير الذاتي. يبقى حسابك وبيانات الملف وتوقيعك. لا يمكن التراجع، فنزّل نسخة احتياطية قبل المسح.</p>' +
    '<form class="col" data-action="wipe"><label>للتأكيد اكتب كلمة «مسح»<input name="confirm" autocomplete="off" required></label>' +
    '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button><button class="btn danger" type="submit">مسح نهائي</button></div></form>');
}

function wipeMyFile(form) {
  if (String(form.confirm.value).trim() !== 'مسح') return toast('اكتب كلمة «مسح» للتأكيد.', 'err');
  var btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  var failed = 0;
  return call('getFile', [S.token, S.me.id]).then(function (f) {
    var evs = [];
    f.elements.forEach(function (el) { el.evidence.forEach(function (x) { evs.push(x.id); }); });
    return evs.reduce(function (p, id, i) {
      return p.then(function () {
        btn.textContent = 'جارٍ حذف الشاهد ' + d(i + 1) + ' من ' + d(evs.length) + '…';
        return call('deleteEvidence', [S.token, id]).then(function () { delete S.cache.ev[id]; }, function () { failed++; });
      });
    }, Promise.resolve()).then(function () {
      btn.textContent = 'جارٍ المسح…';
      return Promise.all(f.elements.filter(function (el) { return el.link; }).map(function (el) {
        return call('setElementLink', [S.token, el.no, '']).catch(function () { failed++; });
      }).concat(f.elements.filter(function (el) { return el.rating; }).map(function (el) {
        return call('setRating', [S.token, el.no, 0]).catch(function () { failed++; });
      })));
    });
  }).then(function () {
    closeModal();
    S.prefetch = null;
    toast(failed ? 'اكتمل المسح، وتعذّر حذف ' + d(failed) + ' عنصر. أعد المحاولة.' : 'تم مسح بيانات ملفك.', failed ? 'err' : undefined);
  }).catch(function (err) {
    closeModal();
    handleErr(err);
  });
}

/* ---------- الاستعادة (مسؤول النظام) ---------- */

function renderRestorePlan(plan) {
  var box = document.getElementById('restore-box');
  if (!box) return;
  S.restorePlan = plan;
  var order = ['users', 'profiles', 'evidence', 'ratings', 'links', 'access', 'submissions', 'messages', 'grades'];
  var totalMissing = order.reduce(function (n, t) { return n + (plan.tables[t] ? plan.tables[t].missing : 0); }, 0);
  var rows = order.map(function (t) {
    var x = plan.tables[t] || { total: 0, present: 0, missing: 0 };
    return '<tr><td>' + esc(RESTORE_LABELS[t]) + '</td><td>' + d(x.total) + '</td><td>' + d(x.present) + '</td><td>' +
      (x.note ? '<span class="muted">' + esc(x.note) + '</span>' : (x.missing ? '<strong>' + d(x.missing) + '</strong>' : '٠')) + '</td></tr>';
  }).join('');
  box.innerHTML =
    '<div class="notice">' + (fmtDate(plan.exportedAt) ? 'نسخة بتاريخ ' + esc(fmtDate(plan.exportedAt)) + '. ' : '') + 'هذه مقارنة فقط، ولم يتغير شيء بعد.</div>' +
    '<div class="table-wrap"><table><thead><tr><th>البيانات</th><th>في النسخة</th><th>موجود الآن</th><th>ناقص سيُستعاد</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    (plan.missingUsers.length ? '<p style="margin:0"><strong>حسابات ستُعاد:</strong> ' + plan.missingUsers.map(function (u) { return esc(u.name) + ' (<span dir="ltr">' + esc(u.username) + '</span>)'; }).join('، ') + '</p>' : '') +
    (plan.relinked.length ? '<p class="muted" style="margin:0">حسابات أُعيد إنشاؤها سابقًا بالاسم نفسه للدخول، وستُربط بها بياناتها: ' + plan.relinked.map(function (u) { return esc(u.name); }).join('، ') + '</p>' : '') +
    (totalMissing
      ? '<div class="form-actions"><button class="btn primary" type="button" data-act="restore-apply">استعادة الناقص</button></div>'
      : '<div class="notice">لا يوجد شيء ناقص: كل ما في النسخة موجود الآن.</div>');
}

function applyRestore() {
  var plan = S.restorePlan;
  if (!plan) return;
  askConfirm('استعادة البيانات الناقصة من النسخة؟ لا يُعدَّل الموجود ولا يُحذف، والحسابات المعادة تأخذ كلمات مرور مؤقتة جديدة.', 'استعادة', function () {
    closeModal();
    var box = document.getElementById('restore-box');
    box.innerHTML = '<div class="notice" id="restore-progress" aria-live="polite">جارٍ الاستعادة…</div>';
    var progress = function (msg) { var el = document.getElementById('restore-progress'); if (el) el.textContent = msg; };
    // مباشرة دون مهلة الثلاثين ثانية في call، فالاستعادة الكبيرة قد تطول.
    return API.restoreApply(S.token, plan, progress).then(function (rep) {
      S.restorePlan = null;
      S.restoreReport = rep;
      var order = ['profiles', 'evidence', 'ratings', 'links', 'access', 'submissions', 'messages', 'grades'];
      var rows = '<tr><td>' + esc(RESTORE_LABELS.users) + '</td><td>' + d(rep.users.ok) + '</td><td>' + d(rep.users.failed) + '</td><td>٠</td></tr>' +
        order.map(function (t) {
          var x = rep.tables[t] || { ok: 0, failed: 0, skipped: 0 };
          return '<tr><td>' + esc(RESTORE_LABELS[t]) + '</td><td>' + d(x.ok) + '</td><td>' + d(x.failed) + '</td><td>' + d(x.skipped) + '</td></tr>';
        }).join('');
      var pw = rep.passwords.length
        ? '<h4 style="margin:12px 0 6px">كلمات المرور المؤقتة للحسابات المعادة</h4>' +
          '<p class="muted" style="margin:0 0 6px">احفظها الآن، فلن تظهر مرة أخرى. سلّم كل شخص كلمته، ويغيّرها بعد دخوله من «تغيير كلمة المرور».</p>' +
          '<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>اسم الدخول</th><th>كلمة المرور المؤقتة</th></tr></thead><tbody>' +
          rep.passwords.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td dir="ltr">' + esc(p.username) + '</td><td dir="ltr"><code>' + esc(p.password) + '</code></td></tr>'; }).join('') +
          '</tbody></table></div><div class="form-actions"><button class="btn" type="button" data-act="restore-csv">تنزيل كلمات المرور (CSV)</button></div>'
        : '';
      box.innerHTML = '<div class="notice">اكتملت الاستعادة.</div>' +
        '<div class="table-wrap"><table><thead><tr><th>البيانات</th><th>استُعيد</th><th>تعذّر</th><th>تُخطّي</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="muted" style="margin:0">«تُخطّي»: شاهد ملفه غير محفوظ، أو سجل يخص حسابًا لم يُعَد.</p>' + pw;
      toast('اكتملت الاستعادة.');
    }).catch(handleErr);
  });
}

/** يمنع تنفيذ الخلية كصيغة في الجداول: الخلية التي تبدأ بـ = + - @ أو تبويب أو CR تُسبق بفاصلة عليا. */
function csvSafe(c) {
  var s = String(c);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function downloadRestorePasswords() {
  var rep = S.restoreReport;
  if (!rep || !rep.passwords.length) return;
  var lines = [['الاسم', 'اسم الدخول', 'الصلاحية', 'كلمة المرور المؤقتة']].concat(rep.passwords.map(function (p) {
    return [p.name, p.username, ROLE_LABEL[p.role] || p.role, p.password];
  })).map(function (r) { return r.map(function (c) { return '"' + csvSafe(c).replace(/"/g, '""') + '"'; }).join(','); });
  downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'restored-passwords.csv');
}

function downloadBackup() {
  return call('exportBackup', [S.token]).then(function (b) {
    var day = new Date().toISOString().slice(0, 10);
    downloadBlob(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }), 'backup-' + day + '.json');
    toast('تم تجهيز النسخة الاحتياطية.');
  }).catch(handleErr);
}

/* ---------- تنزيل ملفي كاملًا (ZIP) ---------- */

var JSZIP_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
var JSZIP_SRI = 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG';

function loadJsZip() {
  if (window.JSZip) return Promise.resolve();
  return new Promise(function (resolve, reject) {
    var sc = document.createElement('script');
    sc.src = JSZIP_LIB;
    sc.integrity = JSZIP_SRI;
    sc.crossOrigin = 'anonymous';
    sc.onload = resolve;
    sc.onerror = function () { reject(new Error('تعذّر تحميل أداة الضغط. تحقق من الإنترنت ثم أعد المحاولة.')); };
    document.head.appendChild(sc);
  });
}

/** اسم صالح لملف أو مجلد في كل الأنظمة. */
function safeName(name, fallback) {
  var s = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  return s || fallback;
}

/** ملخص مقروء لمحتوى الملف. */
function archiveSummary(f, p) {
  var pr = p.profile, s = f.summary;
  var lines = [
    'ملف الأداء الوظيفي',
    '==================',
    '',
    'صاحب الملف: ' + (pr.ownerName || f.owner.name),
    'الصفة: ' + (pr.ownerType || ''),
    'المادة أو التخصص: ' + (pr.subject || ''),
    'المرحلة: ' + (pr.stage || ''),
    'المدرسة: ' + (pr.school || ''),
    'إدارة التعليم: ' + (pr.eduOffice || ''),
    (p.owner.role === 'principal' ? 'المسؤول المباشر: ' + [pr.reviewerTitle, pr.principalName].filter(Boolean).join(': ') : 'مدير المدرسة: ' + (pr.principalName || '')),
    'العام الدراسي: ' + (pr.year || '') + 'هـ    الفصل: ' + (pr.term || ''),
    '',
    'جاهزية الشواهد: ' + s.readiness + '٪    التقدير الذاتي الاسترشادي: ' + s.selfScore + '٪    عدد الشواهد: ' + s.evidenceTotal,
    ''
  ];
  f.elements.forEach(function (el) {
    lines.push('');
    lines.push(el.no + ') ' + el.name + '  (الوزن ' + el.weight + '٪، التقدير الذاتي: ' + RATING_LABEL[el.rating] + ')');
    if (el.link) lines.push('   رابط المجلد: ' + el.link);
    if (!el.evidence.length) lines.push('   لا توجد شواهد.');
    el.evidence.forEach(function (x, i) {
      lines.push('   ' + (i + 1) + '. ' + x.title + ' — ' + x.fileName + (x.description ? ' — ' + x.description : ''));
    });
  });
  if (pr.message) { lines.push('', 'رسالة صاحب الملف:', pr.message); }
  lines.push('', 'تاريخ التنزيل: ' + fmtDate(new Date().toISOString()));
  return lines.join('\r\n');
}

/**
 * يبني ملفًا مضغوطًا فيه: مجلد لكل عنصر بشواهده بأسمائها الأصلية، وملخص مقروء، والتوقيع (والختم للمدير)،
 * وملف البيانات الذي يستعيد منه مسؤول النظام.
 */
function downloadMyArchive(btn) {
  var status = document.getElementById('archive-status');
  var say = function (msg) { if (status) status.textContent = msg; };
  if (btn) btn.disabled = true;
  say('جارٍ التجهيز…');
  var me = S.me.id, file, profile;
  return loadJsZip().then(function () {
    return Promise.all([call('getFile', [S.token, me]), call('getProfile', [S.token, me])]);
  }).then(function (r) {
    file = r[0]; profile = r[1];
    var zip = new window.JSZip();
    var root = zip.folder(safeName('ملف الأداء - ' + (profile.profile.ownerName || file.owner.name), 'ملف الأداء'));
    root.file('بيانات الملف.txt', '﻿' + archiveSummary(file, profile));
    var all = [];
    file.elements.forEach(function (el) {
      var folder = root.folder((el.no < 10 ? '0' : '') + el.no + ' - ' + safeName(el.name, 'العنصر ' + el.no));
      var used = {};
      el.evidence.forEach(function (x) {
        var base = safeName(x.fileName, 'شاهد');
        var name = base, n = 2;
        while (used[name]) { name = base.replace(/(\.[^.]*)?$/, ' (' + n++ + ')$1'); }
        used[name] = true;
        all.push({ folder: folder, name: name, id: x.id });
      });
    });
    // الشواهد واحدًا واحدًا (حتى لا تُستهلك الذاكرة)، مع عرض التقدم.
    var done = 0, missing = 0;
    return all.reduce(function (p, item) {
      return p.then(function () {
        say('جارٍ تنزيل الشاهد ' + d(done + 1) + ' من ' + d(all.length) + '…');
        return call('getEvidenceFile', [S.token, item.id]).then(function (fx) {
          item.folder.file(item.name, fx.base64, { base64: true });
        }).catch(function () { missing++; }).then(function () { done++; });
      });
    }, Promise.resolve()).then(function () {
      var slots = profile.owner.role === 'principal' ? ['ownerSig', 'stamp'] : ['ownerSig'];
      return Promise.all(slots.map(function (slot) {
        return call('getProfileImage', [S.token, me, slot]).then(function (im) {
          if (!im) return;
          var ext = im.mime === 'image/jpeg' ? 'jpg' : im.mime.split('/')[1];
          root.file((slot === 'stamp' ? 'الختم' : 'التوقيع') + '.' + ext, im.base64, { base64: true });
        }).catch(function () {});
      }));
    }).then(function () {
      return call('exportBackup', [S.token]).then(function (b) {
        root.file('نسخة احتياطية.json', JSON.stringify(b, null, 2));
      }).catch(function () {});
    }).then(function () {
      say('جارٍ ضغط الملف…');
      return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    }).then(function (blob) {
      var day = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, safeName('ملف الأداء - ' + (profile.profile.ownerName || file.owner.name), 'ملف الأداء') + ' - ' + day + '.zip');
      say('تم التنزيل. عدد الشواهد: ' + d(done - missing) + (missing ? '، وتعذّر تنزيل ' + d(missing) + ' منها' : '') + '. الحجم: ' + fmtSize(blob.size) + '.');
      toast('تم تجهيز ملفك.');
    });
  }).catch(function (err) {
    say('');
    handleErr(err);
  }).then(function () { if (btn) btn.disabled = false; });
}

/* ---------- المدير ومسؤول النظام ---------- */

function loadTeachers() {
  return call('listUsers', [S.token]).then(function (users) {
    S.users = users;
    renderNav();
    renderTeachers();
  }).catch(handleErr);
}

/** خلية «توقيع المعلم بالعلم»: اطلاع رقمي مطابق للدرجة الحالية، وإلا فارغة (للتوقيع بالقلم في الطباعة). */
function ackCellHTML(u, forPrint) {
  if (u.ack) return '<span class="ack-yes">✓ اطّلع رقميًا</span><br><span class="muted">' + esc(fmtDate(u.ack.at)) + '</span>';
  return forPrint ? '' : '<span class="muted">—</span>';
}

function renderTeachers() {
  var admin = S.me.role === 'admin';
  var list = S.users.filter(function (u) { return u.role === 'teacher' && !u.pending && (admin || u.id !== S.me.id); });
  var rows = list.map(function (u) {
    var s = u.summary;
    return '<tr><td>' + esc(u.name) + '<br><span class="muted">' + (u.submitted ? 'أرسل ملفه إلى المدير' : 'لم يرسل ملفه بعد') + '</span></td><td>' + esc(u.ownerType || 'معلم') + '</td><td dir="ltr">' + esc(u.username) + '</td>' +
      '<td><div class="meter"><span style="width:' + s.readiness + '%"></span></div><span class="muted">' + pct(s.readiness) + '</span></td>' +
      '<td>' + d(s.evidenceTotal) + '</td><td>' + (u.active ? 'فعّال' : 'موقوف') + '</td>' +
      (admin ? '<td>' + (u.missing.length ? '<span class="pill pill-partial">ناقصة</span><br><span class="muted">' + esc(u.missing.join('، ')) + '</span>' : '<span class="ack-yes">✓ مكتملة</span>') + '</td>' : '') +
      '<td class="ack-cell">' + ackCellHTML(u, false) + '</td>' +
      '<td><div class="grade-cell"><input class="grade-input" type="number" inputmode="decimal" min="0" max="5" step="0.5" dir="ltr" data-id="' + esc(u.id) + '" value="' + (u.grade === null ? '' : u.grade) + '" aria-label="الدرجة المستحقة من ٥ للمعلم ' + esc(u.name) + '"><span class="grade-state muted" data-for="' + esc(u.id) + '"></span>' +
      (u.grade === null ? '' : '<button class="btn small danger" type="button" data-act="del-grade" data-id="' + esc(u.id) + '" data-name="' + esc(u.name) + '">حذف</button>') + '</div></td>' +
      '<td><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" type="button" data-act="open" data-id="' + esc(u.id) + '"' +
      (!admin && !u.submitted ? ' disabled title="يفتح بعد إرسال المعلم ملفه"' : '') + '>فتح الملف</button>' +
      '<button class="btn small" type="button" data-act="note" data-id="' + esc(u.id) + '" data-name="' + esc(u.name) + '">ملاحظة</button></div></td></tr>';
  }).join('');
  main().innerHTML = '<section class="card"><div class="page-head" style="margin:0"><h2>المعلمون</h2>' +
    (list.length ? '<button class="btn" type="button" data-act="grades-report">طباعة درجات الأداء</button>' : '') + '</div>' +
    (list.length
      ? '<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الصفة</th><th>اسم الدخول</th><th>الجاهزية</th><th>الشواهد</th><th>الحالة</th>' + (admin ? '<th>بيانات الملف</th>' : '') + '<th>توقيع المعلم بالعلم</th><th>الدرجة المستحقة (من ٥)</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="muted" style="margin:0">الدرجة تُحفظ تلقائيًا عند كتابتها، ويمكنك تغييرها أو حذفها (زر «حذف»)، ولا يراها المعلم. «ملاحظة» ترسل رسالة تظهر للمعلم في تبويب «رسائل المدير».</p>'
      : '<div class="empty">' + (!admin ? 'لم يُسنَد إليك معلمون بعد. يحدد مسؤول النظام المعلمين الذين تتابعهم.' : 'لا توجد حسابات معلمين بعد. أضفها من تبويب الحسابات.') + '</div>') +
    '</section>';
}


/* ---------- تقرير درجات الأداء للطباعة: ورقة A4 طولية واحدة ---------- */

var GRADE_GROUP_LABEL = {
  'وكيل مدرسة': 'الوكلاء', 'موجه طلابي': 'الموجهون الطلابيون', 'رائد نشاط': 'رائد النشاط',
  'موجه صحي': 'الموجه الصحي', 'محضر مختبر': 'محضر المختبر', 'معلم': 'المعلمون'
};

/** المستخدمون الفعّالون مرتبين حسب الصفة (GRADE_REPORT_ORDER) ثم الاسم. الصفة المجهولة تُعدّ معلمًا. */
function gradeReportGroups(users) {
  var groups = GRADE_REPORT_ORDER.map(function (t) { return { type: t, rows: [] }; });
  users.filter(function (u) { return u.role === 'teacher' && u.active !== false; }).forEach(function (u) {
    var g = groups.filter(function (x) { return x.type === u.ownerType; })[0] || groups[groups.length - 1];
    g.rows.push(u);
  });
  groups.forEach(function (g) { g.rows.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); }); });
  return groups.filter(function (g) { return g.rows.length; });
}

function gradesReportHTML(pr) {
  var n = 0;
  var rows = gradeReportGroups(S.users).map(function (g) {
    return '<tr class="gr-group"><td colspan="7">' + esc(GRADE_GROUP_LABEL[g.type]) + '</td></tr>' + g.rows.map(function (u) {
      n++;
      return '<tr><td>' + d(n) + '</td><td class="gr-name">' + esc(u.name) + '</td><td dir="ltr">' + (u.jobNo ? d(esc(u.jobNo)) : '—') + '</td>' +
        '<td>' + pct(u.summary.readiness) + '</td><td>' + d(u.summary.evidenceTotal) + '</td>' +
        '<td>' + (u.grade === null || u.grade === undefined ? '' : d(u.grade)) + '</td>' +
        '<td class="gr-sign">' + ackCellHTML(u, true) + '</td></tr>';
    }).join('');
  }).join('');
  var year = pr.year ? d(esc(pr.year)) + 'هـ' : '..........هـ';
  return '<div class="page-head no-print"><h2>طباعة درجات الأداء</h2><span>' +
    '<button class="btn" type="button" data-act="grades-back">رجوع</button> ' +
    '<button class="btn primary" type="button" data-act="print">طباعة / حفظ PDF</button></span></div>' +
    '<div class="notice no-print">تُطبع الورقة A4 طولية واحدة، وتصغّر الأسطر تلقائيًا إن زاد العدد. الدرجة من ٥.</div>' +
    '<div class="doc-wrap"><div class="doc" id="print-area"><section class="a4 gr-sheet">' +
    '<header class="doc-head" style="background-image:url(assets/header.png)"><div class="doc-head-text"><strong>' + esc(pr.eduOffice || EDU) + '</strong></div><div class="doc-head-tab">' + esc(pr.school || SCHOOL) + '</div></header>' +
    '<h1 class="gr-title">تقييم الأداء الوظيفي للعام الدراسي ' + year + '</h1>' +
    '<div class="gr-body"><table class="dt gr-table"><thead><tr><th>م</th><th>اسم المعلم</th><th>رقم الهوية</th><th>الجاهزية</th><th>الشواهد</th><th>الدرجة (من ٥)</th><th>توقيع المعلم بالعلم</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<footer class="doc-foot" style="background-image:url(assets/footer.png)"></footer></section></div></div>';
}

/** يصغّر خط الجدول وحشوه حتى يتسع في الورقة الواحدة. */
function fitGradesSheet() {
  var body = document.querySelector('.gr-body');
  var table = document.querySelector('.gr-table');
  if (!body || !table) return;
  var fs = 14;
  for (; fs >= 5; fs -= 0.5) {
    table.style.fontSize = fs + 'px';
    table.style.setProperty('--gr-pad', Math.max(2, fs * 0.75) + 'px');
    if (table.offsetHeight <= body.clientHeight) break;
  }
}

function openGradesReport() {
  call('getProfile', [S.token, S.me.id]).catch(function () { return null; }).then(function (p) {
    main().innerHTML = gradesReportHTML((p && p.profile) || {});
    fitGradesSheet();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitGradesSheet);
  });
}

/** حفظ الدرجة تلقائيًا بعد توقف الكتابة قليلًا. */
var gradeTimers = {};
function scheduleGrade(input) {
  var id = input.dataset.id;
  var state = document.querySelector('.grade-state[data-for="' + id + '"]');
  clearTimeout(gradeTimers[id]);
  var raw = String(input.value).trim();
  var val = raw === '' ? null : Number(raw);
  if (val !== null && (isNaN(val) || val < 0 || val > 5 || Math.round(val * 2) !== val * 2)) {
    if (state) { state.textContent = 'من ٠ إلى ٥ بخطوة نصف'; state.className = 'grade-state err'; }
    return;
  }
  if (state) { state.textContent = '…'; state.className = 'grade-state muted'; }
  gradeTimers[id] = setTimeout(function () {
    call('setGrade', [S.token, id, val]).then(function () {
      var u = S.users.filter(function (x) { return x.id === id; })[0];
      if (u) u.grade = val;
      if (state) { state.textContent = 'حُفظت ✓'; state.className = 'grade-state ok'; }
    }).catch(function (err) {
      if (state) { state.textContent = 'لم تُحفظ'; state.className = 'grade-state err'; }
      handleErr(err);
    });
  }, 700);
}

/** نافذة ملاحظات المدير لمعلم: الملاحظات السابقة مرقّمة مع حالة القراءة، ونموذج لإرسال ملاحظة جديدة. */
function openNote(teacherId, name) {
  openModal('<div class="modal-head"><div><h2>ملاحظة للمعلم</h2><span class="muted">' + esc(name) + '</span></div>' +
    '<button class="btn small" type="button" data-act="close">إغلاق</button></div>' +
    '<div id="note-history" class="notice">جارٍ التحميل…</div>' +
    '<form class="col" data-action="note" data-id="' + esc(teacherId) + '" data-name="' + esc(name) + '">' +
    '<label>نص الملاحظة<textarea name="body" rows="4" maxlength="2000" required></textarea></label>' +
    '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button><button class="btn primary" type="submit">إرسال</button></div></form>');
  // مسؤول النظام يرى كل الرسائل الواردة للمعلم (من أي مدير) ويستطيع حذفها. المدير يرى ما أرسله هو.
  var admin = S.me.role === 'admin';
  call(admin ? 'messagesTo' : 'sentMessages', [S.token, teacherId]).then(function (list) {
    var box = document.getElementById('note-history');
    if (!box) return;
    box.className = 'msg-list';
    box.innerHTML = list.length
      ? list.slice().reverse().map(function (m) {
          return '<div class="msg"><div class="msg-head"><strong>' + (admin ? 'رسالة' : 'ملاحظة') + ' رقم ' + d(m.no) + '</strong><span class="muted">' +
            (admin && m.from ? esc(m.from) + ' · ' : '') + esc(fmtDate(m.createdAt)) + ' · ' + (m.read ? 'قُرئت' : 'لم تُقرأ بعد') + '</span></div><p>' + esc(m.body) + '</p>' +
            (admin ? '<div class="form-actions"><button class="btn small danger" type="button" data-act="del-msg" data-id="' + esc(m.id) + '" data-teacher="' + esc(teacherId) + '" data-name="' + esc(name) + '">حذف الرسالة</button></div>' : '') + '</div>';
        }).join('')
      : '<p class="muted" style="margin:0">' + (admin ? 'لا توجد رسائل لهذا المعلم.' : 'لم ترسل لهذا المعلم ملاحظات بعد.') + '</p>';
  }).catch(handleErr);
}

/* ---------- رسائل المدير (عند المعلم) ---------- */

function gradeAckCardHTML(g) {
  if (!g) return '';
  var done = !gradeNeedsAck(g);
  return '<section class="card ack-card"><h3>درجتك من المدير</h3>' +
    '<p style="margin:0 0 8px"><strong>' + d(g.grade) + '</strong> من ٥</p>' +
    (done
      ? '<p class="muted" style="margin:0">✓ سجّلتَ اطلاعك على درجتك بتاريخ ' + esc(fmtDate(g.acknowledgedAt)) + '.</p>'
      : '<p class="muted" style="margin:0 0 10px">اطلعتَ على درجتك؟ اضغط الزر ليُسجَّل «توقيعك بالعلم» ويظهر للمدير.</p>' +
        '<button class="btn primary" type="button" data-act="ack-grade">اطلعت على درجتي</button>') +
    '</section>';
}

function loadMessages() {
  return Promise.all([call('listMessages'), call('myGradeStatus').catch(function () { return null; })]).then(function (res) {
    var list = res[0];
    S.gradeStatus = res[1];
    var unread = list.filter(function (m) { return !m.read; }).length;
    main().innerHTML = gradeAckCardHTML(S.gradeStatus) + '<div class="page-head"><h2>رسائل المدير</h2></div>' +
      (list.length
        ? '<div class="msg-list">' + list.slice().reverse().map(function (m) {
            return '<article class="msg' + (m.read ? '' : ' unread') + '"><div class="msg-head"><strong>رسالة رقم ' + d(m.no) + (m.read ? '' : ' <span class="badge">جديدة</span>') + '</strong>' +
              '<span class="muted">' + esc(m.from) + ' · ' + esc(fmtDate(m.createdAt)) + '</span></div><p>' + esc(m.body) + '</p></article>';
          }).join('') + '</div>'
        : '<div class="empty">لا توجد رسائل من المدير بعد.</div>');
    if (unread) {
      return call('markMessagesRead').then(function () { S.unread = 0; renderNav(); });
    }
  }).catch(handleErr);
}

function loadAccounts() {
  return call('listUsers', [S.token]).then(function (users) {
    S.users = users;
    renderAccounts();
  }).catch(handleErr);
}

function renderAccounts() {
  var users = S.users.slice().sort(function (a, b) { return (b.pending ? 1 : 0) - (a.pending ? 1 : 0); });
  var pendingCount = users.filter(function (u) { return u.pending; }).length;
  var rows = users.map(function (u) {
    var self = u.id === S.me.id;
    var assign = u.role === 'principal' || (u.role === 'teacher' && u.ownerType === 'وكيل مدرسة')
      ? '<button class="btn small" type="button" data-act="assign" data-id="' + esc(u.id) + '">المعلمون المسندون (' + d(u.teacherIds.length) + ')</button>' : '';
    var imgCell = function (slot, has, label) {
      return '<div class="sig-slot"><span class="muted">' + label + '</span>' +
        (has ? '<img class="sig-mini" data-thumb="' + slot + '" data-user="' + esc(u.id) + '" alt="' + label + ' ' + esc(u.name) + '">' : '<span class="sig-none">—</span>') +
        '<span class="sig-btns"><button class="btn small" type="button" data-act="pick-img" data-slot="' + slot + '" data-id="' + esc(u.id) + '">رفع</button>' +
        (slot === 'ownerSig' ? '<button class="btn small" type="button" data-act="sign" data-slot="' + slot + '" data-id="' + esc(u.id) + '">رسم</button>' : '') + '</span></div>';
    };
    var sigs = '<div class="sig-cell">' + imgCell('ownerSig', u.hasSig, 'التوقيع') + (u.role === 'principal' ? imgCell('stamp', u.hasStamp, 'الختم') : '') + '</div>';
    var roleText = u.role === 'teacher' && u.ownerType && u.ownerType !== 'معلم' ? u.ownerType : ROLE_LABEL[u.role];
    return '<tr><td>' + esc(u.name) + '</td><td dir="ltr">' + esc(u.username) + '</td><td>' + esc(roleText) + '</td>' +
      '<td>' + sigs + '</td>' +
      '<td>' + (u.pending ? '<strong>بانتظار الموافقة</strong>' : (u.active ? 'فعّال' : 'موقوف')) + '</td><td><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn small" type="button" data-act="reset" data-id="' + esc(u.id) + '" data-name="' + esc(u.name) + '">تعيين كلمة مرور</button>' +
      assign +
      (self ? '' : '<button class="btn small" type="button" data-act="toggle" data-id="' + esc(u.id) + '" data-active="' + (u.active ? '1' : '0') + '">' + (u.active ? 'إيقاف' : (u.pending ? 'قبول' : 'تفعيل')) + '</button>') +
      (u.role !== 'admin' ? '<button class="btn small" type="button" data-act="open" data-id="' + esc(u.id) + '">فتح الملف</button>' : '') +
      (self ? '' : '<button class="btn small danger" type="button" data-act="del-user" data-id="' + esc(u.id) + '" data-name="' + esc(u.name) + '">حذف</button>') +
      '</div></td></tr>';
  }).join('');
  main().innerHTML =
    (pendingCount ? '<div class="notice">' + d(pendingCount) + ' طلب تسجيل بانتظار موافقتك. «قبول» يفعّل الحساب، و«حذف» يرفض الطلب.</div>' : '') +
    '<section class="card"><h2>إضافة حساب</h2>' +
    '<form class="row" data-action="account">' +
    '<label>الاسم الكامل<input name="name" required></label>' +
    '<label>اسم الدخول<input name="username" dir="ltr" required></label>' +
    '<label>كلمة المرور الأولية<input name="password" type="password" minlength="8" required></label>' +
    '<label>الصلاحية<select name="role">' +
      '<option value="teacher|معلم">معلم</option><option value="teacher|وكيل مدرسة">وكيل مدرسة</option><option value="teacher|موجه طلابي">موجه طلابي</option>' +
      '<option value="teacher|رائد نشاط">رائد نشاط</option><option value="teacher|موجه صحي">موجه صحي</option><option value="teacher|محضر مختبر">محضر مختبر</option>' +
      '<option value="principal|مدير مدرسة">مدير مدرسة</option><option value="admin|">مسؤول النظام</option></select></label>' +
    '<button class="btn primary" type="submit">إنشاء الحساب</button></form>' +
    '<p class="muted">المعلم والوكيل والموجه الطلابي: كلٌّ يرى ملفه فقط، وعناصر أدائه حسب صفته. المدير: له ملف أدائه، ويتابع من تسندهم إليه أنت. مسؤول النظام يرى الجميع.</p></section>' +
    '<section class="card"><h2>الحسابات</h2><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الصلاحية</th><th>التوقيع والختم</th><th>الحالة</th><th></th></tr></thead><tbody>' +
    rows + '</tbody></table></div>' +
    '<p class="muted" style="margin:0">توقيع كل حساب وختم المدير يُرفعان من هنا مباشرة. توقيع المدير وختمه يظهران في ملفات معلميه لك وللمدير فقط، لا للمعلم.</p></section>';
  loadThumbs();
}

function openAssign(principalId) {
  var principal = S.users.filter(function (u) { return u.id === principalId; })[0];
  var teachers = S.users.filter(function (u) { return u.role === 'teacher' && u.id !== principalId; });
  var chosen = principal ? principal.teacherIds : [];
  var list = teachers.length
    ? teachers.map(function (t) {
        return '<label class="check"><input type="checkbox" name="teacher" value="' + esc(t.id) + '"' + (chosen.indexOf(t.id) !== -1 ? ' checked' : '') + '> ' + esc(t.name) + ' <span class="muted" dir="ltr">' + esc(t.username) + '</span></label>';
      }).join('')
    : '<p class="muted">لا توجد حسابات معلمين بعد.</p>';
  openModal('<div class="modal-head"><div><h2>المعلمون الذين يتابعهم المدير</h2><span class="muted">' + esc(principal ? principal.name : '') + '</span></div>' +
    '<button class="btn small" type="button" data-act="close">إغلاق</button></div>' +
    '<form class="col" data-action="assign" data-id="' + esc(principalId) + '">' + list +
    '<div class="form-actions"><button class="btn" type="button" data-act="close">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div></form>');
}

/* ---------- نوافذ كلمات المرور ---------- */

function openPasswordModal() {
  openModal('<h2>تغيير كلمة المرور</h2>' +
    '<form class="col" data-action="password">' +
    '<label>كلمة المرور الحالية<input name="old" type="password" required></label>' +
    '<label>كلمة المرور الجديدة<input name="next" type="password" minlength="8" required></label>' +
    '<label>تأكيد الجديدة<input name="confirm" type="password" minlength="8" required></label>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="close">إلغاء</button>' +
    '<button class="btn primary" type="submit">حفظ</button></div></form>');
}

function openResetModal(id, name) {
  openModal('<h2>كلمة مرور جديدة</h2><p class="muted">لـ ' + esc(name) + '</p>' +
    '<form class="col" data-action="reset" data-id="' + esc(id) + '">' +
    '<label>كلمة المرور الجديدة<input name="next" type="password" minlength="8" required></label>' +
    '<label>تأكيد الكلمة<input name="confirm" type="password" minlength="8" required></label>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="close">إلغاء</button>' +
    '<button class="btn primary" type="submit">حفظ</button></div></form>');
}

function logout() {
  var token = S.token;
  sessionStorage.removeItem('ptoken');
  S.token = null;
  S.me = null;
  S.prefetch = null;
  S.cache = { img: {}, ev: {}, pdf: {}, evurl: {} };
  S.fileCache = {};
  S.pending = {};
  call('logout', [token]).catch(function () {}).then(renderLogin);
}

/* ---------- الأحداث ---------- */

document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-act]');
  if (!t) return;
  var a = t.dataset.act;
  if (a === 'tab') return go(t.dataset.view, S.inFile ? S.targetId : S.me.id);
  if (a === 'elem') return openElement(Number(t.dataset.element));
  if (a === 'idea') {
    var titleInput = document.querySelector('.sheet input[name="title"]');
    if (titleInput) {
      titleInput.value = t.dataset.idea;
      titleInput.scrollIntoView({ block: 'center', behavior: 'smooth' });
      titleInput.focus({ preventScroll: true });
    }
    return;
  }
  if (a === 'open') return go('elements', t.dataset.id);
  if (a === 'logout') return logout();
  if (a === 'pwd') return openPasswordModal();
  if (a === 'show-register') return renderRegister();
  if (a === 'show-login') return renderLogin();
  if (a === 'close') {
    var back = S.onCancel;
    closeModal();
    return back ? back() : undefined;
  }
  if (a === 'confirm-yes') {
    var onYes = S.onConfirm;
    S.onConfirm = null;
    S.onCancel = null;
    return onYes ? onYes() : closeModal();
  }
  if (a === 'print') return window.print();
  if (a === 'rate') return readRatingAndSave(Number(t.dataset.element), Number(t.dataset.value));
  if (a === 'view') return viewEvidence(t.dataset.id);
  if (a === 'del') return deleteEvidence(t.dataset.id);
  if (a === 'edit-ev') return openEvidenceEdit(t.dataset.id);
  if (a === 'clear-link') return clearLink(Number(t.dataset.element));
  if (a === 'submit-principal') return submitPrincipal();
  if (a === 'reset') return openResetModal(t.dataset.id, t.dataset.name);
  if (a === 'backup') return downloadBackup();
  if (a === 'assign') return openAssign(t.dataset.id);
  if (a === 'pick-img') return pickImage(t.dataset.slot, t.dataset.id);
  if (a === 'sign') return openSignature(t.dataset.slot, t.dataset.id);
  if (a === 'note') return openNote(t.dataset.id, t.dataset.name);
  if (a === 'ack-grade') {
    t.disabled = true;
    return call('acknowledgeMyGrade').then(function () {
      toast('سُجّل اطلاعك على درجتك.');
      return call('myGradeStatus');
    }).then(function (g) { S.gradeStatus = g; renderNav(); return loadMessages(); }).catch(function (err) { t.disabled = false; handleErr(err); });
  }
  if (a === 'del-grade') {
    var gid = t.dataset.id;
    return askConfirm('حذف درجة «' + t.dataset.name + '»؟ يمكنك كتابة درجة جديدة بعد الحذف.', 'حذف الدرجة', function () {
      closeModal();
      return call('setGrade', [S.token, gid, null]).then(function () {
        var u = S.users.filter(function (x) { return x.id === gid; })[0];
        if (u) { u.grade = null; u.ack = null; }
        toast('حُذفت الدرجة.');
        renderTeachers();
      }).catch(handleErr);
    }, true);
  }
  if (a === 'grades-report') return openGradesReport();
  if (a === 'grades-back') return renderTeachers();
  if (a === 'restore-apply') return applyRestore();
  if (a === 'archive') return downloadMyArchive(t);
  if (a === 'type-archive') return applyTypeChange(true, t);
  if (a === 'type-only') return applyTypeChange(false, t);
  if (a === 'arch-view') { S.pendingArchive = t.dataset.id; return go('preview', S.targetId); }
  if (a === 'arch-del') return deleteArchive(t.dataset.id);
  if (a === 'zip-apply') return applyZipPlan(t);
  if (a === 'wipe') return openWipe();
  if (a === 'restore-csv') return downloadRestorePasswords();
  if (a === 'del-msg') {
    var msgId = t.dataset.id, teacher = t.dataset.teacher, tname = t.dataset.name;
    return askConfirm('حذف هذه الرسالة نهائيًا؟ تختفي من حساب المعلم ومن سجل المدير.', 'حذف الرسالة', function () {
      return call('deleteMessage', [S.token, msgId]).then(function () {
        toast('حُذفت الرسالة.');
        openNote(teacher, tname);
      }).catch(handleErr);
    }, true);
  }
  if (a === 'del-user') {
    var uid = t.dataset.id, uname = t.dataset.name;
    var urole = (S.users.filter(function (u) { return u.id === uid; })[0] || {}).role;
    var what = urole === 'principal'
      ? 'يُحذف معه ملفه وشواهده وتوقيعه وختمه، وتبقى رسائله ودرجاته التي وضعها للمعلمين باسم «مدير محذوف».'
      : 'يُحذف معه ملفه وشواهده وتوقيعه والرسائل التي وصلته ودرجته.';
    return askConfirm('حذف حساب «' + uname + '» نهائيًا؟ ' + what + ' ولا يمكن التراجع. إن أردت منعه من الدخول فقط فاستخدم «إيقاف».', 'حذف نهائي', function () {
      var btn = document.querySelector('#modal [data-act="confirm-yes"]');
      if (btn) { btn.disabled = true; btn.textContent = 'جارٍ الحذف…'; }
      return call('deleteAccount', [S.token, uid]).then(function () {
        closeModal();
        toast('حُذف الحساب.');
        return loadAccounts();
      }).catch(function (err) { closeModal(); handleErr(err); });
    }, true);
  }
  if (a === 'sig-clear') {
    if (S.sig) S.sig.getContext('2d').clearRect(0, 0, S.sig.width, S.sig.height);
    return;
  }
  if (a === 'sig-save') return saveSignature(t.dataset.slot);
  if (a === 'toggle') {
    var nowActive = t.dataset.active === '1';
    return call('setActive', [S.token, t.dataset.id, !nowActive])
      .then(function () { toast('تم تحديث الحساب.'); return loadAccounts(); })
      .catch(handleErr);
  }
});

document.addEventListener('input', function (e) {
  if (e.target.classList && e.target.classList.contains('grade-input')) scheduleGrade(e.target);
});

// إظهار حقل الكتابة عند اختيار «أخرى» في القوائم المنسدلة.
document.addEventListener('change', function (e) {
  var pick = e.target.closest && e.target.closest('.file-pick');
  if (pick && e.target.files) {
    var nameEl = pick.querySelector('.file-name');
    if (nameEl) nameEl.textContent = e.target.files[0] ? e.target.files[0].name + ' · ' + fmtSize(e.target.files[0].size) : 'لم يُختر ملف';
    return;
  }
  var sel = e.target;
  if (sel.tagName !== 'SELECT' || sel.dataset.other !== '1') return;
  var other = sel.form && sel.form.querySelector('[name="' + sel.name + '__other"]');
  if (other) {
    other.hidden = sel.value !== OTHER;
    if (!other.hidden) other.focus();
  }
  if (sel.name === 'school') applySchool(sel.form);
});

document.addEventListener('submit', function (e) {
  var form = e.target;
  var action = form.dataset.action;
  if (!action) return;
  e.preventDefault();
  var fd = new FormData(form);
  var val = function (k) { return String(fd.get(k) || '').trim(); };
  var raw = function (k) { return String(fd.get(k) || ''); };

  if (action === 'upload') return upload(form);

  if (action === 'link') {
    return call('setElementLink', [S.token, Number(form.dataset.element), val('url')]).then(function () {
      toast('تم حفظ رابط المجلد.');
      S.file.elements[Number(form.dataset.element) - 1].link = val('url');
      return refreshElement(Number(form.dataset.element));
    }).catch(handleErr);
  }

  if (action === 'edit-ev') {
    var evNo = elementOf(form.dataset.id);
    var evTitle = val('title'), evDesc = raw('description').trim();
    return call('updateEvidence', [S.token, form.dataset.id, evTitle, evDesc]).then(function () {
      toast('تم حفظ الشاهد.');
      S.file.elements.forEach(function (el) {
        el.evidence.forEach(function (x) { if (x.id === form.dataset.id) { x.title = evTitle; x.description = evDesc.slice(0, 300); } });
      });
      return refreshElement(evNo);
    }).catch(handleErr);
  }

  if (action === 'setup') {
    if (raw('password') !== raw('confirm')) return toast('كلمتا المرور غير متطابقتين.', 'err');
    return call('setupAdmin', [val('name'), val('username'), raw('password')]).then(function () {
      toast('تم إنشاء حساب المسؤول. سجّل الدخول الآن.');
      renderLogin();
    }).catch(handleErr);
  }

  if (action === 'register') {
    if (raw('password') !== raw('confirm')) return toast('كلمتا المرور غير متطابقتين.', 'err');
    var regBtn = form.querySelector('button[type="submit"]');
    regBtn.disabled = true;
    regBtn.textContent = 'جارٍ إرسال الطلب…';
    return call('register', [val('name'), val('username'), raw('password'), val('ownerType')]).then(function () {
      renderLogin();
      toast('تم استلام طلبك. يفعّل مسؤول النظام حسابك، ثم تدخل باسم الدخول وكلمة المرور.');
    }).catch(function (err) {
      regBtn.disabled = false;
      regBtn.textContent = 'إرسال طلب التسجيل';
      handleErr(err);
    });
  }

  if (action === 'login') {
    var loginBtn = form.querySelector('button[type="submit"]');
    loginBtn.disabled = true;
    loginBtn.textContent = 'جارٍ الدخول…';
    return call('login', [val('username'), raw('password')]).then(function (r) {
      S.token = r.token;
      S.me = r.user;
      S.prefetch = r.file;
      sessionStorage.setItem('ptoken', r.token);
      enter();
    }).catch(function (err) {
      loginBtn.disabled = false;
      loginBtn.textContent = 'دخول';
      handleErr(err);
    });
  }

  if (action === 'account') {
    // الصلاحية «دور|صفة»: الوكيل والموجه حسابات أصحاب ملفات مثل المعلم، وتُحفظ صفتهم فتظهر عناصرهم مباشرة.
    var roleParts = val('role').split('|');
    return call('createAccount', [S.token, val('name'), val('username'), raw('password'), roleParts[0]]).then(function (r) {
      return roleParts[1] && r && r.id ? call('saveProfile', [S.token, { ownerType: roleParts[1] }, r.id]) : null;
    }).then(function () {
      toast('تم إنشاء الحساب.');
      form.reset();
      return loadAccounts();
    }).catch(handleErr);
  }

  if (action === 'password') {
    if (raw('next') !== raw('confirm')) return toast('كلمتا المرور الجديدتان غير متطابقتين.', 'err');
    return call('changeMyPassword', [S.token, raw('old'), raw('next')]).then(function () {
      closeModal();
      toast('تم تغيير كلمة المرور.');
    }).catch(handleErr);
  }

  if (action === 'reset') {
    if (raw('next') !== raw('confirm')) return toast('كلمتا المرور غير متطابقتين.', 'err');
    return call('resetPassword', [S.token, form.dataset.id, raw('next')]).then(function () {
      closeModal();
      toast('تم تعيين كلمة المرور الجديدة.');
      return loadAccounts();
    }).catch(handleErr);
  }

  if (action === 'profile') {
    var data = {};
    // نموذج المدير يحوي بعض الحقول فقط (data-fields)، فلا تُمسح الحقول الأخرى.
    var only = form.dataset.fields ? form.dataset.fields.split(',') : null;
    // الحقول المقفلة (مثل الصفة لغير مسؤول النظام) لا تُرسل، فلا تُمسح قيمتها.
    var fieldsIn = PROFILE_FIELDS.filter(function (f) { return (!only || only.indexOf(f.key) !== -1) && form.elements[f.key] && !form.elements[f.key].disabled; });
    fieldsIn.forEach(function (f) {
      data[f.key] = val(f.key) === OTHER ? val(f.key + '__other') : val(f.key);
    });
    var missing = fieldsIn.filter(function (f) { return f.other && val(f.key) === OTHER && !val(f.key + '__other'); })[0];
    if (missing) return toast('اكتب ' + missing.label + ' في الحقل الظاهر تحت «أخرى».', 'err');
    if (!only) data.message = raw('message').trim();
    // اسم المدير من الدليل إن كانت المدرسة مسجلة (ولو عُدّل الحقل بطريقة ما).
    var entry = !only && form.dataset.owner !== 'principal' && schoolEntry(data.school);
    if (entry) data.principalName = entry.principalName;
    var oldType = S.profile.profile.ownerType;
    if (S.me.role === 'admin' && data.ownerType && oldType && data.ownerType !== oldType) return askTypeChange(data, oldType);
    return saveProfileData(data);
  }

  if (action === 'zip-read') {
    var zf = form.file.files[0];
    if (!zf) return toast('اختر ملف النسخة أولًا.', 'err');
    var zb = document.getElementById('zip-box');
    if (zb) zb.innerHTML = '<div class="notice">جارٍ قراءة النسخة ومقارنتها بملفك…</div>';
    return readMyZip(zf).then(renderZipPlan).catch(function (err) {
      if (zb) zb.innerHTML = '';
      handleErr(err);
    });
  }

  if (action === 'wipe') return wipeMyFile(form);

  if (action === 'restore-read') {
    var bf = form.file.files[0];
    if (!bf) return toast('اختر ملف النسخة أولًا.', 'err');
    var rb = document.getElementById('restore-box');
    if (rb) rb.innerHTML = '<div class="notice">جارٍ قراءة الملف ومقارنته…</div>';
    return bf.text().then(function (txt) {
      var json;
      try { json = JSON.parse(txt); } catch (e) { throw new Error('الملف ليس ملف JSON صالحًا.'); }
      return call('restoreAnalyze', [S.token, json]);
    }).then(renderRestorePlan).catch(function (err) {
      if (rb) rb.innerHTML = '';
      handleErr(err);
    });
  }

  if (action === 'note') {
    var noteBtn = form.querySelector('button[type="submit"]');
    noteBtn.disabled = true;
    return call('sendMessage', [S.token, form.dataset.id, raw('body')]).then(function () {
      toast('أُرسلت الملاحظة إلى المعلم.');
      openNote(form.dataset.id, form.dataset.name);
    }).catch(function (err) {
      noteBtn.disabled = false;
      handleErr(err);
    });
  }

  if (action === 'assign') {
    var ids = fd.getAll('teacher').map(String);
    return call('setPrincipalTeachers', [S.token, form.dataset.id, ids]).then(function () {
      closeModal();
      toast('تم حفظ المعلمين المسندين.');
      return loadAccounts();
    }).catch(handleErr);
  }
});

boot();
