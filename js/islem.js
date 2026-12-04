/** Ortak iş işlemleri: kaydetme (çakışma yönetimi dahil), hızlı durum değiştirme, etki uyarıları. */
(function (PT) {
  var I = {};
  var S = function () { return PT.S; };

  /** Tüm alt işler (torunlar dahil) */
  I.altIsler = function (id) {
    var sonuc = [], kuyruk = [id];
    while (kuyruk.length) {
      var c = S().cocuklar[kuyruk.shift()] || [];
      c.forEach(function (x) { sonuc.push(x); kuyruk.push(x); });
    }
    return sonuc;
  };
  /** Öncülü (zincir boyunca) bu iş olan tüm işler */
  I.bagliIsler = function (id) {
    var sonuc = [], kuyruk = [id], gorulen = {};
    while (kuyruk.length) {
      (S().bagli[kuyruk.shift()] || []).forEach(function (x) { if (!gorulen[x]) { gorulen[x] = 1; sonuc.push(x); kuyruk.push(x); } });
    }
    return sonuc;
  };

  function isListesiHtml(idler) {
    var ilk = idler.slice(0, 8).map(function (x) { var i = S().isMap[x]; return '<li><b>' + x + '</b> ' + PT.esc(i ? i.tanim : '') + '</li>'; }).join('');
    return '<ul class="kucuk-liste">' + ilk + (idler.length > 8 ? '<li>… ve ' + (idler.length - 8) + ' iş daha</li>' : '') + '</ul>';
  }

  /**
   * İptal/askı veya tarih değişikliğinde alt işler ve bağlı işler için uyarır.
   * o: {durum, tarihDegisti, kayacaklar:[id]}
   */
  I.etkiUyarisi = function (is, o) {
    if (!is || !is.id) return Promise.resolve(true);
    var parcalar = [];
    var alt = I.altIsler(is.id), bagli = I.bagliIsler(is.id);
    if ((o.durum === 'IPTAL' || o.durum === 'ASKIDA') && (alt.length || bagli.length)) {
      if (alt.length) parcalar.push('<p>Bu işin <b>' + alt.length + ' alt işi</b> var (durumları değişmeyecek):</p>' + isListesiHtml(alt));
      if (bagli.length) parcalar.push('<p>Bu işe tarih olarak <b>bağlı ' + bagli.length + ' iş</b> var:</p>' + isListesiHtml(bagli));
    }
    if (o.kayacaklar && o.kayacaklar.length) {
      parcalar.push('<p>Bu değişiklikle <b>' + o.kayacaklar.length + ' bağlı işin</b> tarihi otomatik kayacak:</p>' + isListesiHtml(o.kayacaklar));
    }
    if (!parcalar.length) return Promise.resolve(true);
    return PT.UI.onay('Dikkat: bağlı işler etkilenecek', parcalar.join(''), 'Devam et');
  };

  /** payload: {is:{...}, baseRev}. Çakışmada kullanıcıya sorar. Başarıda sunucu yanıtını döner. */
  I.kaydet = function (payload, metin) {
    return PT.UI.islemle(metin || 'Kaydediliyor...', API.istek('isKaydet', payload), 'Kaydedildi').then(function (y) {
      S().yazmaSonrasi(y, function () { S().islerGuncelle(y.degisenler); });
      if (y.degisenler.length > 1) PT.UI.toast((y.degisenler.length - 1) + ' bağlı işin tarihi zincirleme kaydırıldı.', 'basari', 5000);
      return y;
    }, function (e) {
      if (!e || e.kod !== 'CAKISMA') throw e;
      var g = e.guncel || {};
      return PT.UI.pencere({
        baslik: 'Bu iş başka biri tarafından değiştirildi',
        html: '<p>' + PT.esc(e.mesaj) + '</p><p>Kendi değişikliğinizi kaydederseniz, sizin değiştirdiğiniz alanlar onların değerinin üzerine yazılır.</p>' +
          '<p class="soluk">Güncel hâli: ' + PT.esc(g.tanim || '') + ' · ' + PT.T.tr(g.baslangic) + ' – ' + PT.T.tr(g.bitis) + ' · ' + PT.esc((PT.DURUM[g.durum] || {}).ad || '') + '</p>',
        butonlar: [{ metin: 'Vazgeç', deger: 'vazgec' }, { metin: 'Güncel hâlini yükle', deger: 'al' }, { metin: 'Yine de kaydet', deger: 'zorla', tur: 'tehlike' }]
      }).then(function (d) {
        if (d === 'zorla') return I.kaydet(Object.assign({}, payload, { zorla: true }), metin);
        if (d === 'al' && g.id) { S().islerGuncelle([g]); S().indeksle(); S().yay(); }
        throw { kod: 'VAZGECILDI', guncellendi: d === 'al' };
      });
    });
  };

  /** Listeden / Gantt'tan hızlı durum değiştirme */
  I.durumMenusu = function (capa, is) {
    var ogeler = PT.DURUM_SIRA.filter(function (d) { return d !== is.durum; }).map(function (d) { return { deger: d, html: PT.rozet(d) }; });
    PT.UI.menu(capa, ogeler, function (yeni) {
      I.etkiUyarisi(is, { durum: yeni }).then(function (tamam) {
        if (!tamam) return;
        I.kaydet({ is: { id: is.id, durum: yeni }, baseRev: is.rev }).catch(function () { });
      });
    });
  };

  PT.Islem = I;
})(window.PT);
