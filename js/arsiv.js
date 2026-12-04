/** Arşiv görüntüleme ve Yedekleme (JSON indir / geri yükle, Drive yedeği) — Tanımlar ekranındaki sekmeler. */
(function (PT) {
  var S = function () { return PT.S; };
  var A = { onbellek: {} }; // yil -> {isler, notlar}

  A.getir = function (yil) {
    if (A.onbellek[yil]) return Promise.resolve(A.onbellek[yil]);
    return API.istek('arsivGetir', { yil: yil }).then(function (y) { A.onbellek[yil] = { isler: y.isler || [], notlar: y.notlar || [] }; return A.onbellek[yil]; });
  };
  A.yillar = function () { return API.istek('arsivGetir', {}).then(function (y) { return y.yillar || []; }); };

  /** Excel için: başlangıç yılından bugüne kadarki arşiv yıllarındaki işler */
  A.raporIcinGetir = function (baslangic) {
    var basYil = String(baslangic).slice(0, 4);
    return A.yillar().then(function (yillar) {
      return Promise.all(yillar.filter(function (y) { return y >= basYil; }).map(A.getir));
    }).then(function (l) { return [].concat.apply([], l.map(function (x) { return x.isler; })); });
  };

  function arsivCiz(kap) {
    kap.innerHTML = '<p class="soluk aciklama">Bitti / İptal durumundaki işler, bu duruma geçtikten 1 ay sonra her gece otomatik olarak arşive taşınır ' +
      '(hâlâ aktif bir işin üst işi veya öncülüyse taşınmaz). Arşiv salt okunurdur.</p>' +
      '<div class="tanim-ust"><label style="margin:0">Yıl</label><select id="arsivYil" style="width:110px"><option>Yükleniyor...</option></select>' +
      '<input type="search" id="arsivAra" placeholder="Ara..." style="width:220px"><span class="soluk" id="arsivSayi"></span></div><div id="arsivListe"></div>';
    var sec = PT.$('#arsivYil', kap);
    PT.UI.islemle('Arşiv yükleniyor...', A.yillar()).then(function (yillar) {
      if (!yillar.length) { sec.innerHTML = '<option>—</option>'; PT.$('#arsivListe', kap).innerHTML = '<p class="soluk">Henüz arşivlenmiş iş yok.</p>'; return; }
      sec.innerHTML = yillar.slice().reverse().map(function (y) { return '<option>' + y + '</option>'; }).join('');
      var ciz = function () {
        PT.UI.islemle('Arşiv yükleniyor...', A.getir(sec.value)).then(function (v) {
          var q = PT.$('#arsivAra', kap).value.toLocaleLowerCase('tr');
          var l = v.isler.filter(function (x) { return !q || (x.id + ' ' + x.tanim + ' ' + S().ekipmanAdi(x.ekipmanId)).toLocaleLowerCase('tr').indexOf(q) >= 0; })
            .sort(function (a, b) { return a.bitis < b.bitis ? 1 : -1; });
          PT.$('#arsivSayi', kap).textContent = l.length + ' iş';
          PT.$('#arsivListe', kap).innerHTML = '<table class="liste arsiv"><thead><tr><th class="k-id">ID</th><th>Tanım</th><th class="k-ekp">Ekipman</th>' +
            '<th class="k-tarih">Başlangıç</th><th class="k-tarih">Bitiş</th><th class="k-durum">Durum</th><th class="k-tarih">Arşivlendi</th></tr></thead><tbody>' +
            l.map(function (x) {
              return '<tr data-id="' + x.id + '"><td class="k-id">' + x.id + '</td><td><span class="kirp">' + PT.esc(x.tanim) + '</span></td><td class="k-ekp">' + PT.esc(S().ekipmanAdi(x.ekipmanId)) +
                '</td><td class="k-tarih">' + PT.T.tr(x.baslangic) + '</td><td class="k-tarih">' + PT.T.tr(x.bitis) + '</td><td>' + PT.rozet(x.durum) + '</td><td class="k-tarih">' + PT.T.kisa(String(x.arsivZamani).slice(0, 10)) + '</td></tr>';
            }).join('') + '</tbody></table>';
          PT.$('#arsivListe tbody', kap).onclick = function (e) {
            var tr = e.target.closest('tr[data-id]'); if (!tr) return;
            var is = v.isler.find(function (x) { return x.id === tr.dataset.id; });
            PT.Cekmece.acSalt(is, v.notlar.filter(function (n) { return n.isId === is.id; }));
          };
        }).catch(function () { });
      };
      sec.onchange = ciz;
      PT.$('#arsivAra', kap).oninput = ciz;
      ciz();
    }).catch(function () { });
  }

  function indir(ad, icerik) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([icerik], { type: 'application/json' }));
    a.download = ad;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  function yedekCiz(kap) {
    kap.innerHTML =
      '<div class="yedek-kutu"><h4>Bilgisayara yedek al (JSON)</h4><p class="soluk">Tüm aktif işler, notlar, tanımlar, tatiller ve kullanıcılar (şifreler hash olarak) tek dosyaya indirilir. Arşiv ve loglar dahil değildir.</p>' +
      '<button class="btn birincil" id="yedekIndir">⤓ Yedeği İndir</button></div>' +
      '<div class="yedek-kutu"><h4>Google Drive yedeği</h4><p class="soluk">Her Pazar otomatik alınır (Drive\'da tablonun yanındaki "Yedekler" klasörü, son 12 yedek tutulur). İsterseniz şimdi de alabilirsiniz.</p>' +
      '<button class="btn" id="driveYedek">Şimdi Drive\'a Yedekle</button></div>' +
      '<div class="yedek-kutu tehlikeli"><h4>Yedekten geri yükle</h4><p class="soluk">Seçilen dosyadaki veriler <b>mevcut verilerin yerine</b> yazılır. ' +
      'İşlemden hemen önce otomatik olarak Drive\'a yedek alınır; yanlışlık olursa o yedekten dönebilirsiniz.</p>' +
      '<input type="file" id="yedekDosya" accept=".json,application/json"></div>';
    PT.$('#yedekIndir', kap).onclick = function () {
      PT.UI.islemle('Yedek hazırlanıyor...', API.istek('yedekAl', {}), 'Yedek indirildi').then(function (y) {
        var z = y.yedek.meta.zaman.replace(/[: ]/g, '-').slice(0, 16);
        indir('ProjeTakip-Yedek-' + z + '.json', JSON.stringify(y.yedek));
      }).catch(function () { });
    };
    PT.$('#driveYedek', kap).onclick = function () {
      PT.UI.islemle('Drive yedeği alınıyor...', API.istek('driveYedekAl', {})).then(function (y) { PT.UI.toast('Oluşturuldu: ' + y.yedek, 'basari', 6000); }).catch(function () { });
    };
    PT.$('#yedekDosya', kap).onchange = function () {
      var f = this.files[0], girdi = this;
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var y;
        try { y = JSON.parse(r.result); } catch (e) { PT.UI.toast('Dosya okunamadı (JSON değil).', 'hata'); girdi.value = ''; return; }
        if (!y || !y.meta || y.meta.uygulama !== 'Proje Takip' || !y.sekmeler) { PT.UI.toast('Bu dosya geçerli bir Proje Takip yedeği değil.', 'hata'); girdi.value = ''; return; }
        var adlar = { Isler: 'İş', Notlar: 'Not', Ekipmanlar: 'Ekipman', KodAnlamlari: 'Kod anlamı', Kapsamlar: 'Kapsam', Kisiler: 'Kişi', Kullanicilar: 'Kullanıcı', Tatiller: 'Tatil' };
        var ozet = Object.keys(adlar).map(function (k) {
          var yeni = (y.sekmeler[k] || []).length;
          var mevcut = { Isler: S().veri.isler, Notlar: S().veri.notlar, Ekipmanlar: S().veri.ekipmanlar, KodAnlamlari: S().veri.kodlar, Kapsamlar: S().veri.kapsamlar, Kisiler: S().veri.kisiler, Kullanicilar: S().veri.kullanicilar, Tatiller: S().veri.tatiller }[k].length;
          return '<tr><td>' + adlar[k] + '</td><td>' + mevcut + '</td><td><b>' + yeni + '</b></td></tr>';
        }).join('');
        PT.UI.pencere({
          baslik: 'Yedekten geri yükle',
          html: '<p>Yedek tarihi: <b>' + PT.esc(y.meta.zaman) + '</b> · alan: ' + PT.esc(y.meta.kullanici || '-') + ' · sürüm v' + PT.esc(y.meta.surum) + '</p>' +
            '<table class="ozet-tablo"><tr><th></th><th>Şu an</th><th>Yedekte</th></tr>' + ozet + '</table>' +
            '<p>Onaylamak için aşağıya <b>GERİ YÜKLE</b> yazın:</p><input type="text" id="gyOnay" autocomplete="off">',
          butonlar: [{ metin: 'Vazgeç', deger: null }, { metin: 'Geri Yükle', deger: 'evet', tur: 'tehlike' }],
          odak: '#gyOnay',
          acildi: function (k) { A._k = k; }
        }).then(function (d) {
          var onay = A._k && PT.$('#gyOnay', A._k) ? PT.$('#gyOnay', A._k).value.trim().toLocaleUpperCase('tr') : '';
          girdi.value = '';
          if (d !== 'evet') return;
          if (onay !== 'GERİ YÜKLE') { PT.UI.toast('Onay metni hatalı; geri yükleme yapılmadı.', 'hata'); return; }
          PT.UI.islemle('Geri yükleniyor (önce Drive yedeği alınıyor)...', API.istek('yedekGeriYukle', { yedek: y }), 'Geri yükleme tamamlandı').then(function (s) {
            PT.UI.toast('Önceki hâlin yedeği: ' + s.oncekiYedek, 'basari', 10000);
            A.onbellek = {};
            return S().yenile(false);
          }).catch(function () { });
        });
      };
      r.readAsText(f);
    };
  }

  PT.Arsiv = A;
  PT.Tanimlar.ekSekmeler.arsiv = { ciz: arsivCiz };
  PT.Tanimlar.ekSekmeler.yedek = { ciz: yedekCiz };
})(window.PT);
