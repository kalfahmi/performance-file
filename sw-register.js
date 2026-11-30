// تسجيل خدمة التخزين المؤقت. في ملف مستقل حتى لا تحتاج سياسة أمان المحتوى إلى script مضمّن.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}
