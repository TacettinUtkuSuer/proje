/**
 * Veri deposu: önce önbellekten anında gösterir, sonra sunucudan tazeler.
 * - Yazma sonrası sunucunun döndürdüğü satırlar yerel veriye işlenir.
 * - 60 sn'de bir (ve pencereye dönünce) hafif "veriSurumu" kontrolü yapılır; değişmişse tam veri çekilir.
 * - Eski önbellek veri ezemez: her kayıt sunucuda "rev" ile doğrulanır.
 */
(function (PT) {
  var ANAHTAR = 'pt_veri';
  var S = { veri: null, sonGuncelleme: null, dinleyiciler: [], yukleniyor: false, saatFarki: 0 };
  S.simdiMs = function () { return Date.now() + (S.saatFarki || 0); };

  S.dinle = function (fn) { S.dinleyiciler.push(fn); };
  S.yay = function () { yay(); };
  function yay() { S.dinleyiciler.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); }

  S.indeksle = function () {
    var v = S.veri;
    S.isMap = {}; S.cocuklar = {}; S.bagli = {}; S.notMap = {};
    v.isler.forEach(function (x) { S.isMap[x.id] = x; });
    v.isler.forEach(function (x) {
      if (x.ustIsId && S.isMap[x.ustIsId]) (S.cocuklar[x.ustIsId] = S.cocuklar[x.ustIsId] || []).push(x.id);
      if (x.baslangicTipi === 'ONCUL' && x.onculId) (S.bagli[x.onculId] = S.bagli[x.onculId] || []).push(x.id);
    });
    v.notlar.forEach(function (n) { (S.notMap[n.isId] = S.notMap[n.isId] || []).push(n); });
    Object.keys(S.notMap).forEach(function (k) { S.notMap[k].sort(function (a, b) { return a.zaman < b.zaman ? -1 : 1; }); });
    S.kisiMap = {}; v.kisiler.forEach(function (k) { S.kisiMap[k.id] = k; });
    // Aynı adda birden çok aktif kişi varsa adın yanında açıklama gösterilir
    var adSay = {};
    v.kisiler.forEach(function (k) { if (k.aktif !== 'HAYIR') { var a = String(k.ad).toLocaleUpperCase('tr'); adSay[a] = (adSay[a] || 0) + 1; } });
    S.ayniAdli = adSay;
    S.ekipmanMap = {}; v.ekipmanlar.forEach(function (e) { S.ekipmanMap[e.id] = e; });
    S.kapsamMap = {}; v.kapsamlar.forEach(function (k) { S.kapsamMap[k.id] = k; });
    S.kodMap = {}; v.kodlar.forEach(function (k) { if (k.aktif !== 'HAYIR') S.kodMap[k.ekipmanId + '|' + String(k.kod).toUpperCase()] = k.anlam; });
    S.kullaniciMap = {}; v.kullanicilar.forEach(function (k) { S.kullaniciMap[k.kullaniciAdi] = k; });
    S.tatilSet = PT.T.tatilSet(v.tatiller);
  };

  // ---- Ad çözümleyiciler ----
  /** Rapor/liste adı: aynı adda başka kişi varsa "Ad (Açıklama)" */
  S.kisiAdi = function (k) {
    if (!k) return '';
    var cok = (S.ayniAdli || {})[String(k.ad).toLocaleUpperCase('tr')] > 1;
    return k.ad + (cok && k.aciklama ? ' (' + k.aciklama + ')' : '');
  };
  /** Seçim listeleri için: açıklama her zaman görünür */
  S.kisiEtiket = function (k) { return k.ad + (k.aciklama ? ' (' + k.aciklama + ')' : '') + (k.aktif === 'HAYIR' ? ' (pasif)' : ''); };
  S.kisiAdlari = function (liste) { return PT.idListe(liste).map(function (id) { return S.kisiMap[id] ? S.kisiAdi(S.kisiMap[id]) : '#' + id; }); };
  S.ekipmanAdi = function (id) { return id && S.ekipmanMap[id] ? S.ekipmanMap[id].ad : ''; };
  S.kapsamAdi = function (id) { return id && S.kapsamMap[id] ? S.kapsamMap[id].ad : ''; };
  S.kodAnlami = function (ekpId, kod) { return kod ? (S.kodMap[ekpId + '|' + String(kod).toUpperCase()] || '') : ''; };
  S.kullaniciAdi = function (k) { return S.kullaniciMap[k] ? S.kullaniciMap[k].adSoyad : k; };
  S.aktifler = function (liste) { return liste.filter(function (x) { return x.aktif !== 'HAYIR'; }); };
  S.sirali = function (liste) {
    return liste.slice().sort(function (a, b) {
      var sa = parseFloat(a.sira), sb = parseFloat(b.sira);
      if (isNaN(sa)) sa = 1e9; if (isNaN(sb)) sb = 1e9;
      return sa - sb || String(a.ad || a.kod).localeCompare(String(b.ad || b.kod), 'tr');
    });
  };
  /** Hiyerarşi seviyesi (1..3) */
  S.seviye = function (id) {
    var s = 1, d = S.isMap[id] && S.isMap[id].ustIsId, n = 0;
    while (d && S.isMap[d] && n++ < 10) { s++; d = S.isMap[d].ustIsId; }
    return s;
  };

  function ayarla(v, kaynak) {
    S.veri = v;
    S.indeksle();
    if (kaynak === 'sunucu') {
      S.sonGuncelleme = new Date(); v._zaman = Date.now();
      if (v.simdi) S.saatFarki = PT.T.zamanMs(v.simdi) - Date.now(); // bilgisayar saati yanlışsa düzeltir
      PT.yerel.yaz(ANAHTAR, v);
    }
    else if (v._zaman) S.sonGuncelleme = new Date(v._zaman);
    yay();
  }

  function kaydetYerel() { S.veri._zaman = Date.now(); S.sonGuncelleme = new Date(); PT.yerel.yaz(ANAHTAR, S.veri); }

  /** Açılış: önbellek varsa hemen göster, sonra sunucudan tazele. */
  S.baslat = function () {
    var o = PT.yerel.al(ANAHTAR, null);
    var oturum = API.oturum();
    if (o && o.isler && oturum && o._kullanici === oturum.kullanici.kullaniciAdi) ayarla(o, 'onbellek');
    return S.yenile(!!S.veri);
  };

  S.yenile = function (sessiz) {
    if (S.yukleniyor) return S.yukleniyor;
    var p = API.istek('hepsiniGetir').then(function (v) {
      var o = API.oturum();
      v._kullanici = o && o.kullanici ? o.kullanici.kullaniciAdi : '';
      ayarla(v, 'sunucu');
      return v;
    });
    if (!sessiz) p = PT.UI.islemle('Veriler yükleniyor...', p);
    S.yukleniyor = p.then(function (v) { S.yukleniyor = false; return v; }, function (e) { S.yukleniyor = false; throw e; });
    return S.yukleniyor;
  };

  /** Hafif tazelik kontrolü */
  S.kontrolEt = function () {
    if (!S.veri || document.hidden || !API.oturum()) return Promise.resolve();
    return API.istek('veriSurumu').then(function (y) {
      if (y.veriSurumu !== S.veri.veriSurumu) return S.yenile(true);
    }).catch(function () { /* sessiz */ });
  };

  /** Yazma yanıtını işler. Arada başkasının yazması varsa tam veriyi tazeler. */
  S.yazmaSonrasi = function (y, uygula) {
    var beklenen = (S.veri.veriSurumu || 0) + 1;
    if (uygula) uygula();
    S.veri.veriSurumu = y.veriSurumu;
    S.indeksle();
    kaydetYerel();
    yay();
    if (y.veriSurumu !== beklenen) S.yenile(true).catch(function () { });
  };

  S.islerGuncelle = function (satirlar) {
    satirlar.forEach(function (r) {
      var i = S.veri.isler.findIndex(function (x) { return x.id === r.id; });
      if (i >= 0) S.veri.isler[i] = r; else S.veri.isler.push(r);
    });
  };
  S.kayitGuncelle = function (liste, anahtar, kayit) {
    var i = liste.findIndex(function (x) { return String(x[anahtar]) === String(kayit[anahtar]); });
    if (i >= 0) liste[i] = kayit; else liste.push(kayit);
  };

  S.temizle = function () { PT.yerel.sil(ANAHTAR); S.veri = null; };

  setInterval(S.kontrolEt, 60000);
  window.addEventListener('focus', function () { S.kontrolEt(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) S.kontrolEt(); });

  PT.S = S;
})(window.PT);
