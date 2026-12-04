/** Proje Takip — 1. faz arayüzü: giriş, bağlantı özeti, tema, çıkış. */
(function () {
  var $ = function (id) { return document.getElementById(id); };

  // ---- Toast ----
  function toast(mesaj, tur, sure) {
    var el = document.createElement('div');
    el.className = 'toast ' + (tur || '');
    el.textContent = mesaj;
    $('toastlar').appendChild(el);
    if (sure !== 0) setTimeout(function () { el.remove(); }, sure || 3500);
    return el;
  }
  /** İşlem sırasında "…" göstergesi, sonunda başarı/hata bildirimi */
  function islemle(metin, p, basariMetni) {
    var y = toast(metin, 'yukleniyor', 0);
    return p.then(function (r) {
      y.remove();
      if (basariMetni) toast(basariMetni, 'basari');
      if (r && r.uyari) toast(r.uyari, 'hata', 8000);
      return r;
    }, function (e) {
      y.remove();
      toast((e && e.mesaj) || 'Hata oluştu.', 'hata', 6000);
      throw e;
    });
  }
  window.UI = { toast: toast, islemle: islemle };

  // ---- Tema ----
  $('temaBtn').onclick = function () {
    var yeni = document.documentElement.getAttribute('data-tema') === 'koyu' ? 'acik' : 'koyu';
    document.documentElement.setAttribute('data-tema', yeni);
    localStorage.setItem('pt_tema', yeni);
  };

  // ---- Ekranlar ----
  $('surum').textContent = 'v' + window.APP_CONFIG.VERSION;

  function girisGoster() {
    $('anaEkran').classList.add('gizli');
    $('cikisBtn').classList.add('gizli');
    $('kullaniciAdi').textContent = '';
    $('girisEkrani').classList.remove('gizli');
    $('apiAlani').classList.toggle('gizli', !!window.APP_CONFIG.API_URL);
    $('apiUrl').value = API.apiUrl();
    ($('kAdi').value ? $('sifre') : $('kAdi')).focus();
  }

  function anaGoster() {
    var o = API.oturum();
    $('girisEkrani').classList.add('gizli');
    $('anaEkran').classList.remove('gizli');
    $('cikisBtn').classList.remove('gizli');
    $('kullaniciAdi').textContent = o && o.kullanici ? o.kullanici.adSoyad : '';
    verileriYukle();
  }

  function verileriYukle() {
    return islemle('Veriler yükleniyor...', API.istek('hepsiniGetir')).then(function (v) {
      var aktif = function (l) { return l.filter(function (x) { return x.aktif !== 'HAYIR'; }).length; };
      var kutular = [
        ['İş', v.isler.length], ['Not', v.notlar.length], ['Ekipman', aktif(v.ekipmanlar)],
        ['Kod anlamı', aktif(v.kodlar)], ['Kapsam', aktif(v.kapsamlar)], ['Proje kişisi', aktif(v.kisiler)],
        ['Tatil günü', aktif(v.tatiller)], ['Sistem kullanıcısı', aktif(v.kullanicilar)], ['Veri sürümü', v.veriSurumu]
      ];
      $('istatistik').innerHTML = '';
      kutular.forEach(function (k) {
        var d = document.createElement('div');
        var b = document.createElement('b'); b.textContent = k[1];
        var s = document.createElement('span'); s.textContent = k[0];
        d.appendChild(b); d.appendChild(s);
        $('istatistik').appendChild(d);
      });
      $('apiSurum').textContent = 'API v' + v.ayarlar.apiSurum + ' · Sunucu: ' + v.simdi;
    }).catch(function () { /* toast gösterildi */ });
  }

  $('girisForm').onsubmit = function (e) {
    e.preventDefault();
    if (!window.APP_CONFIG.API_URL) {
      var u = $('apiUrl').value.trim();
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) { toast('API adresi ".../exec" ile biten Apps Script adresi olmalı.', 'hata'); return; }
      API.apiUrlKaydet(u);
    }
    $('girisBtn').disabled = true;
    islemle('Giriş yapılıyor...', API.giris($('kAdi').value.trim(), $('sifre').value), 'Giriş başarılı')
      .then(function () { $('sifre').value = ''; anaGoster(); })
      .catch(function () { })
      .then(function () { $('girisBtn').disabled = false; });
  };

  $('cikisBtn').onclick = function () { API.cikis(); girisGoster(); toast('Çıkış yapıldı.'); };
  $('yenileBtn').onclick = verileriYukle;
  window.addEventListener('pt:oturum-bitti', girisGoster);

  if (API.oturum() && API.apiUrl()) anaGoster(); else girisGoster();
})();
