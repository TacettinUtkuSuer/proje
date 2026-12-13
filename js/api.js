/**
 * API katmanı — Apps Script Web App ile konuşur.
 * CORS ön kontrolüne (preflight) takılmamak için istekler text/plain gövdeli POST olarak gönderilir.
 */
(function () {
  var OTURUM_ANAHTAR = 'pt_oturum';
  var API_ANAHTAR = 'pt_api_url';

  function apiUrl() {
    return (window.APP_CONFIG.API_URL || localStorage.getItem(API_ANAHTAR) || '').trim();
  }

  function oturum() {
    try { return JSON.parse(localStorage.getItem(OTURUM_ANAHTAR) || 'null'); } catch (e) { return null; }
  }

  // Veri değiştiren işlemler: sürerken sayfa kapatılmak istenirse uyarı verilir
  var YAZMA = { isKaydet: 1, durumDegistir: 1, notEkle: 1, tanimKaydet: 1, kullaniciKaydet: 1, sifreDegistir: 1, yedekGeriYukle: 1, iceAktar: 1 };
  var bekleyenYazma = 0;
  var olcumler = []; // son istek süreleri (Tanımlar > Hesabım'da gösterilir)

  window.addEventListener('beforeunload', function (e) {
    if (!bekleyenYazma) return;
    e.preventDefault();
    e.returnValue = 'Kayıt sürüyor. Sayfadan çıkarsanız son değişiklik kaydedilmemiş olabilir.';
    return e.returnValue;
  });

  function olcumEkle(islem, bas, y, basarili) {
    olcumler.unshift({ islem: islem, zaman: new Date().toLocaleTimeString('tr-TR'), toplamMs: Math.round(Date.now() - bas),
      sunucuMs: y && y.sure ? y.sure.toplamMs : null, kilitMs: y && y.sure ? y.sure.kilitBeklemeMs : null,
      hizliYol: y && y.hizliYol !== undefined ? !!y.hizliYol : null, basarili: basarili });
    if (olcumler.length > 20) olcumler.length = 20;
  }

  function istek(islem, veri) {
    var yazma = !!YAZMA[islem], bas = Date.now();
    if (yazma) bekleyenYazma++;
    var bitti = false;
    function son() { if (yazma && !bitti) { bitti = true; bekleyenYazma--; } }
    return istekGonder(islem, veri).then(function (y) {
      son(); if (yazma) olcumEkle(islem, bas, y, true); return y;
    }, function (e) {
      son(); if (yazma) olcumEkle(islem, bas, null, false); throw e;
    });
  }

  function istekGonder(islem, veri) {
    var url = apiUrl();
    if (!url) return Promise.reject({ kod: 'API_YOK', mesaj: 'API adresi tanımlı değil.' });
    var o = oturum();
    var govde = JSON.stringify({ islem: islem, veri: veri || {}, token: o ? o.token : null });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: govde, redirect: 'follow' })
      .then(function (r) {
        if (!r.ok) throw { kod: 'AG_HATASI', mesaj: 'Sunucu yanıtı: HTTP ' + r.status };
        return r.json();
      }, function () {
        throw { kod: 'AG_HATASI', mesaj: 'Sunucuya ulaşılamadı. İnternet bağlantınızı ve API adresini kontrol edin.' };
      })
      .then(function (y) {
        if (!y || !y.ok) {
          if (y && y.kod === 'OTURUM_YOK') { localStorage.removeItem(OTURUM_ANAHTAR); window.dispatchEvent(new Event('pt:oturum-bitti')); }
          throw y || { kod: 'BILINMEYEN', mesaj: 'Bilinmeyen yanıt.' };
        }
        return y;
      });
  }

  window.API = {
    apiUrl: apiUrl,
    apiUrlKaydet: function (u) { localStorage.setItem(API_ANAHTAR, String(u || '').trim()); },
    oturum: oturum,
    istek: istek,
    bekleyenYazma: function () { return bekleyenYazma; },
    olcumler: function () { return olcumler.slice(); },
    giris: function (kullaniciAdi, sifre) {
      return istek('giris', { kullaniciAdi: kullaniciAdi, sifre: sifre }).then(function (y) {
        localStorage.setItem(OTURUM_ANAHTAR, JSON.stringify({ token: y.token, kullanici: y.kullanici, bitis: y.oturumBitis }));
        return y;
      });
    },
    cikis: function () {
      var p = istek('cikis', {}).catch(function () { /* yine de yerelde çık */ });
      localStorage.removeItem(OTURUM_ANAHTAR);
      return p;
    }
  };
})();
