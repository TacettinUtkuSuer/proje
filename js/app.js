/** Uygulama girişi: oturum, ekran geçişleri, üst menü, genel kısayollar. */
(function (PT) {
  var $ = function (id) { return document.getElementById(id); };
  var baslatildi = false;
  var ekranlar = {}; // ad -> {goster, gizle}

  PT.ekranEkle = function (ad, nesne) { ekranlar[ad] = nesne; };

  $('surum').textContent = 'v' + window.APP_CONFIG.VERSION;

  // ---- Tema ----
  $('temaBtn').onclick = function () {
    var yeni = document.documentElement.getAttribute('data-tema') === 'koyu' ? 'acik' : 'koyu';
    document.documentElement.setAttribute('data-tema', yeni);
    localStorage.setItem('pt_tema', yeni);
    if (PT.Gantt && PT.Gantt.gorunur()) PT.Gantt.ciz();
  };

  // ---- Yapışkan (sticky) yükseklikler ----
  function yukseklikleriGuncelle() {
    var ust = $('ustMenu').offsetHeight;
    document.documentElement.style.setProperty('--ust-h', ust + 'px');
    var fc = $('filtreCubugu');
    document.documentElement.style.setProperty('--filtre-h', (fc ? fc.offsetHeight : 0) + 'px');
  }
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(yukseklikleriGuncelle);
    ro.observe($('ustMenu')); ro.observe($('filtreCubugu'));
  }
  window.addEventListener('resize', yukseklikleriGuncelle);

  // ---- Giriş ----
  function girisGoster() {
    PT.$$('.ekran').forEach(function (e) { e.classList.add('gizli'); });
    ['cikisBtn', 'sekmeler', 'ustAraclar', 'filtreCubugu'].forEach(function (x) { $(x).classList.add('gizli'); });
    $('kullaniciAdi').textContent = '';
    if (PT.Cekmece && PT.Cekmece.acik) { PT.Cekmece.kirli = false; PT.Cekmece.kapat(); }
    $('girisEkrani').classList.remove('gizli');
    $('apiAlani').classList.toggle('gizli', !!window.APP_CONFIG.API_URL);
    $('apiUrl').value = API.apiUrl();
    ($('kAdi').value ? $('sifre') : $('kAdi')).focus();
  }

  $('girisForm').onsubmit = function (e) {
    e.preventDefault();
    if (!window.APP_CONFIG.API_URL) {
      var u = $('apiUrl').value.trim();
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) { PT.UI.toast('API adresi ".../exec" ile biten Apps Script adresi olmalı.', 'hata'); return; }
      API.apiUrlKaydet(u);
    }
    $('girisBtn').disabled = true;
    PT.UI.islemle('Giriş yapılıyor...', API.giris($('kAdi').value.trim(), $('sifre').value), 'Giriş başarılı')
      .then(function () { $('sifre').value = ''; uygulamayiAc(); }, function () { })
      .then(function () { $('girisBtn').disabled = false; });
  };

  $('cikisBtn').onclick = function () {
    API.cikis(); PT.S.temizle(); girisGoster(); PT.UI.toast('Çıkış yapıldı.');
  };
  window.addEventListener('pt:oturum-bitti', function () { PT.S.temizle(); girisGoster(); });

  // ---- Uygulama ----
  function veriDegisti() {
    var s = PT.S;
    if (!s.veri) return;
    PT.Liste.ciz();
    PT.Cekmece.veriDegisti();
    Object.keys(ekranlar).forEach(function (k) { if (ekranlar[k].veriDegisti) ekranlar[k].veriDegisti(); });
    $('isListesi').innerHTML = s.veri.isler.map(function (x) { return '<option value="' + x.id + '">' + PT.esc(x.tanim) + '</option>'; }).join('');
    $('sonGuncelleme').textContent = s.sonGuncelleme ? s.sonGuncelleme.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
    $('yenileBtn').title = 'Son güncelleme: ' + (s.sonGuncelleme ? s.sonGuncelleme.toLocaleString('tr-TR') : '-') + ' — yenilemek için tıklayın';
    $('apiSurum').textContent = 'API v' + (s.veri.ayarlar ? s.veri.ayarlar.apiSurum : '?');
  }

  function uygulamayiAc() {
    var o = API.oturum();
    $('girisEkrani').classList.add('gizli');
    ['cikisBtn', 'sekmeler', 'ustAraclar'].forEach(function (x) { $(x).classList.remove('gizli'); });
    $('kullaniciAdi').textContent = o && o.kullanici ? o.kullanici.adSoyad : '';
    if (!baslatildi) {
      baslatildi = true;
      PT.Liste.baslat();
      PT.S.dinle(veriDegisti);
      Object.keys(ekranlar).forEach(function (k) { if (ekranlar[k].baslat) ekranlar[k].baslat(); });
    }
    ekranDegistir();
    PT.S.baslat().catch(function () { });
    yukseklikleriGuncelle();
  }

  function ekranDegistir() {
    var ad = (location.hash || '#liste').slice(1);
    if (ad !== 'liste' && !ekranlar[ad]) ad = 'liste';
    PT.$$('.ekran').forEach(function (e) { e.classList.toggle('gizli', e.id !== 'ekran-' + ad); });
    PT.$$('#sekmeler a').forEach(function (a) { a.classList.toggle('aktif', a.dataset.ekran === ad); });
    Object.keys(ekranlar).forEach(function (k) { if (k === ad) { if (ekranlar[k].goster) ekranlar[k].goster(); } });
    document.body.dataset.ekran = ad;
    $('filtreCubugu').classList.toggle('gizli', ad === 'tanimlar');
    yukseklikleriGuncelle();
  }
  window.addEventListener('hashchange', function () { if (API.oturum()) ekranDegistir(); });

  $('yeniIsBtn').onclick = function () { PT.Cekmece.ac(null); };
  $('excelBtn').onclick = function () { if (PT.S.veri) PT.Excel.pencere(); };
  $('yenileBtn').onclick = function () { PT.S.yenile(false).catch(function () { }); };

  // Kısayol: N = yeni iş (yazı alanında değilken)
  document.addEventListener('keydown', function (e) {
    if (!API.oturum() || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || e.target.isContentEditable) return;
    if ((e.key === 'n' || e.key === 'N') && !document.querySelector('.modal-arka')) { e.preventDefault(); PT.Cekmece.ac(null); }
  });

  // Başlangıç: ekran modülleri yüklendikten sonra
  window.addEventListener('DOMContentLoaded', function () {
    if (API.oturum() && API.apiUrl()) uygulamayiAc(); else girisGoster();
  });
})(window.PT);
