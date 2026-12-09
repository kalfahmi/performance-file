/* الألوان والوضع الليلي: يُحفظ الاختيار في المتصفح، ويُطبَّق قبل رسم الصفحة حتى لا يومض.
   أوراق الطباعة والمعاينة تبقى بألوانها الثابتة مهما كان الاختيار. */
(function () {
  var THEMES = [
    { id: 'classic', name: 'الكلاسيكي', c: '#172B39', a: '#E4AD7F' },
    { id: 'emerald', name: 'الزمرد', c: '#0F4C4A', a: '#E2A532' },
    { id: 'violet', name: 'البنفسج', c: '#3A2B6B', a: '#F2B05E' },
    { id: 'ruby', name: 'الياقوت', c: '#6B1F2E', a: '#F0B27A' },
    { id: 'oasis', name: 'الواحة', c: '#3F4A2B', a: '#D9A441' },
    { id: 'ocean', name: 'المحيط', c: '#0B3C6E', a: '#7CC4E8' }
  ];
  var MODES = [['light', 'فاتح'], ['dark', 'ليلي'], ['auto', 'تلقائي']];
  var root = document.documentElement;

  function get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* التخزين غير متاح */ } }
  function find(id) { return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0]; }

  function apply() {
    var theme = find(get('ada-theme', 'classic'));
    var mode = get('ada-mode', 'light');
    var dark = mode === 'dark' || (mode === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', theme.id);
    root.setAttribute('data-mode', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.c);
  }
  apply();
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', apply);
  }

  var pop = null;
  function close() { if (pop) { pop.remove(); pop = null; } }

  function render() {
    var cur = get('ada-theme', 'classic'), mode = get('ada-mode', 'light');
    pop.innerHTML = '<div class="tp-title">المظهر</div>' +
      '<div class="tp-modes" role="group" aria-label="الوضع">' + MODES.map(function (m) {
        return '<button type="button" class="tp-mode" data-mode="' + m[0] + '" aria-pressed="' + (mode === m[0]) + '">' + m[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="tp-grid" role="group" aria-label="نظام الألوان">' + THEMES.map(function (t) {
        return '<button type="button" class="tp-theme" data-theme-id="' + t.id + '" aria-pressed="' + (cur === t.id) + '">' +
          '<span class="tp-sw" style="background:linear-gradient(135deg,' + t.c + ' 55%,' + t.a + ' 55%)"></span>' +
          '<span>' + t.name + '</span></button>';
      }).join('') + '</div>';
  }

  function open(btn) {
    close();
    pop = document.createElement('div');
    pop.className = 'theme-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'المظهر');
    render();
    document.body.appendChild(pop);
    var r = btn.getBoundingClientRect();
    var w = pop.offsetWidth;
    var left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    pop.style.top = (r.bottom + 8) + 'px';
    pop.style.left = left + 'px';
    var first = pop.querySelector('[aria-pressed="true"]');
    if (first) first.focus();
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-theme-btn]');
    if (btn) { e.preventDefault(); if (pop) close(); else open(btn); return; }
    if (!pop) return;
    var m = e.target.closest('.tp-mode'), t = e.target.closest('.tp-theme');
    if (m) { set('ada-mode', m.getAttribute('data-mode')); apply(); render(); return; }
    if (t) { set('ada-theme', t.getAttribute('data-theme-id')); apply(); render(); return; }
    if (!e.target.closest('.theme-pop')) close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();
