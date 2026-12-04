/** Arayüz bileşenleri: toast, işlem göstergesi, onay penceresi, açılır menü, çoklu seçim, ESC yığını. */
(function (PT) {
  var UI = {};

  // ---------- ESC yığını: en son açılan pencere ilk kapanır ----------
  var yigin = [];
  UI.escEkle = function (kapatFn) { yigin.push(kapatFn); return function () { var i = yigin.indexOf(kapatFn); if (i >= 0) yigin.splice(i, 1); }; };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && yigin.length) { e.preventDefault(); yigin[yigin.length - 1](); }
  });

  // ---------- Toast ----------
  UI.toast = function (mesaj, tur, sure) {
    var el = document.createElement('div');
    el.className = 'toast ' + (tur || '');
    el.textContent = mesaj;
    var kap = PT.$('#toastlar');
    kap.appendChild(el);
    var kalici = PT.$$('.toast:not(.yukleniyor)', kap);
    while (kalici.length > 3) kalici.shift().remove(); // en fazla 3 bildirim
    if (sure !== 0) setTimeout(function () { el.remove(); }, sure || 3000);
    return el;
  };
  /** "Kaydediliyor..." göstergesi ve sonunda "Kaydedildi / Hata" bildirimi */
  UI.islemle = function (metin, p, basariMetni) {
    var y = UI.toast(metin, 'yukleniyor', 0);
    return p.then(function (r) {
      y.remove();
      if (basariMetni) UI.toast(basariMetni, 'basari');
      if (r && r.uyari) UI.toast(r.uyari, 'hata', 8000);
      return r;
    }, function (e) {
      y.remove();
      if (!e || e.kod !== 'CAKISMA') UI.toast((e && e.mesaj) || 'Hata oluştu.', 'hata', 6000);
      throw e;
    });
  };

  // ---------- Onay / bilgi penceresi ----------
  /** secenekler: {baslik, html, butonlar:[{metin, deger, tur}]} -> Promise(deger | null) */
  UI.pencere = function (o) {
    return new Promise(function (coz) {
      var arka = document.createElement('div');
      arka.className = 'modal-arka';
      var butonlar = (o.butonlar || [{ metin: 'Tamam', deger: true, tur: 'birincil' }]).map(function (b, i) {
        return '<button class="btn ' + (b.tur || '') + '" data-i="' + i + '">' + PT.esc(b.metin) + '</button>';
      }).join('');
      arka.innerHTML = '<div class="modal" role="dialog"><h3>' + PT.esc(o.baslik || '') + '</h3><div class="modal-icerik">' +
        (o.html || '') + '</div><div class="modal-butonlar">' + butonlar + '</div></div>';
      document.body.appendChild(arka);
      var kaldir;
      function kapat(deger) { kaldir(); arka.remove(); coz(deger); }
      kaldir = UI.escEkle(function () { kapat(null); });
      arka.addEventListener('mousedown', function (e) { if (e.target === arka) kapat(null); });
      PT.$$('.modal-butonlar button', arka).forEach(function (b) {
        b.onclick = function () { kapat(o.butonlar ? o.butonlar[+b.dataset.i].deger : true); };
      });
      var odak = PT.$('.modal-butonlar .birincil', arka) || PT.$('.modal-butonlar button', arka);
      if (o.odak) { var x = PT.$(o.odak, arka); if (x) odak = x; }
      if (odak) odak.focus();
      if (o.acildi) o.acildi(arka);
    });
  };
  UI.onay = function (baslik, html, evetMetni) {
    return UI.pencere({ baslik: baslik, html: html, butonlar: [{ metin: 'Vazgeç', deger: false }, { metin: evetMetni || 'Evet', deger: true, tur: 'birincil' }] })
      .then(function (d) { return d === true; });
  };

  // ---------- Açılır menü ----------
  /** ogeler: [{deger, html}] */
  UI.menu = function (capa, ogeler, sec) {
    UI.menuKapat();
    var m = document.createElement('div');
    m.className = 'acilir-menu';
    m.innerHTML = ogeler.map(function (o, i) { return '<button data-i="' + i + '">' + o.html + '</button>'; }).join('');
    document.body.appendChild(m);
    var r = capa.getBoundingClientRect();
    m.style.top = Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 4) + 'px';
    m.style.left = Math.min(window.innerWidth - m.offsetWidth - 8, r.left) + 'px';
    var kaldir = UI.escEkle(UI.menuKapat);
    UI._menu = { el: m, kaldir: kaldir };
    PT.$$('button', m).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); UI.menuKapat(); sec(ogeler[+b.dataset.i].deger); }; });
    setTimeout(function () { document.addEventListener('mousedown', UI._disari, true); }, 0);
  };
  UI._disari = function (e) { if (UI._menu && !UI._menu.el.contains(e.target)) UI.menuKapat(); };
  UI.menuKapat = function () {
    if (!UI._menu) return;
    UI._menu.el.remove(); UI._menu.kaldir(); UI._menu = null;
    document.removeEventListener('mousedown', UI._disari, true);
  };

  // ---------- Çoklu seçim (filtre / kişi seçimi) ----------
  /**
   * kap: buton olacak eleman. o: {baslik, secenekler: () => [{deger, etiket}], secili: [], degisti(dizi), bosMetin}
   * Dönen nesne: {ayarla(dizi), deger()}
   */
  UI.cokluSecim = function (kap, o) {
    var secili = (o.secili || []).map(String);
    kap.classList.add('coklu');
    var secenekler = function () { try { return o.secenekler() || []; } catch (e) { return []; } };
    function etiketGuncelle() {
      var sec = secenekler().filter(function (s) { return secili.indexOf(String(s.deger)) >= 0; });
      if (o.cipli) {
        kap.innerHTML = sec.length ? sec.map(function (s) { return '<span class="cip">' + PT.esc(s.etiket) + '</span>'; }).join('') : '<span class="soluk">' + PT.esc(o.bosMetin || 'Seçin') + '</span>';
      } else {
        kap.innerHTML = PT.esc(o.baslik) + (secili.length ? ' <b class="sayi">' + secili.length + '</b>' : '') + ' <span class="ok">▾</span>';
        kap.classList.toggle('aktif', secili.length > 0);
        kap.title = sec.map(function (s) { return s.etiket; }).join(', ');
      }
    }
    kap.onclick = function (e) {
      e.preventDefault();
      if (kap.disabled) return;
      UI.menuKapat();
      var p = document.createElement('div');
      p.className = 'acilir-menu coklu-panel';
      p.innerHTML = '<input type="text" class="ara" placeholder="Ara...">' +
        '<div class="liste"></div><div class="alt"><button class="btn kucuk" data-x="temizle">Temizle</button><button class="btn kucuk birincil" data-x="tamam">Tamam</button></div>';
      document.body.appendChild(p);
      var ara = PT.$('.ara', p), liste = PT.$('.liste', p);
      function ciz() {
        var q = ara.value.toLocaleLowerCase('tr');
        liste.innerHTML = secenekler().filter(function (s) { return !q || String(s.etiket).toLocaleLowerCase('tr').indexOf(q) >= 0; }).map(function (s) {
          var v = String(s.deger);
          return '<label class="secenek"><input type="checkbox" value="' + PT.esc(v) + '"' + (secili.indexOf(v) >= 0 ? ' checked' : '') + '> ' +
            (s.html || PT.esc(s.etiket)) + '</label>';
        }).join('') || '<div class="soluk" style="padding:8px">Kayıt yok</div>';
      }
      ciz();
      liste.onchange = function (ev) {
        var v = ev.target.value, i = secili.indexOf(v);
        if (ev.target.checked && i < 0) secili.push(v); else if (!ev.target.checked && i >= 0) secili.splice(i, 1);
        etiketGuncelle(); o.degisti && o.degisti(secili.slice());
      };
      ara.oninput = ciz;
      PT.$('[data-x=temizle]', p).onclick = function () { secili = []; ciz(); etiketGuncelle(); o.degisti && o.degisti([]); };
      PT.$('[data-x=tamam]', p).onclick = function () { UI.menuKapat(); };
      var r = kap.getBoundingClientRect();
      p.style.top = Math.min(window.innerHeight - p.offsetHeight - 8, r.bottom + 4) + 'px';
      p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.left)) + 'px';
      var kaldir = UI.escEkle(UI.menuKapat);
      UI._menu = { el: p, kaldir: kaldir };
      setTimeout(function () { document.addEventListener('mousedown', UI._disari, true); }, 0);
      ara.focus();
    };
    etiketGuncelle();
    return {
      ayarla: function (d) { secili = (d || []).map(String); etiketGuncelle(); },
      deger: function () { return secili.slice(); },
      yenile: etiketGuncelle
    };
  };

  PT.UI = UI;
  window.UI = UI; // geriye dönük
})(window.PT);
