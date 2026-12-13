/** Tanımlar ve Yönetim ekranı: ekipman, kod anlamları, kapsam, kişiler, tatiller, kullanıcılar, hesabım (+ arşiv, yedek). */
(function (PT) {
  var S = function () { return PT.S; };
  var D = { sekme: PT.yerel.al('pt_tanim_sekme', 'ekipman'), tatilYili: String(new Date().getFullYear()) };
  var EVET = function (v) { return String(v || 'EVET').toUpperCase() !== 'HAYIR'; };

  var SEKMELER = [
    ['ekipman', 'Ekipmanlar'], ['kod', 'Kod Anlamları'], ['kapsam', 'Kapsamlar'], ['kisi', 'Proje Kişileri'],
    ['tatil', 'Tatiller'], ['kullanici', 'Sistem Kullanıcıları'], ['iceaktar', 'Excel\'den İçe Aktar'], ['arsiv', 'Arşiv'], ['yedek', 'Yedekleme'], ['hesap', 'Hesabım']
  ];
  D.ekSekmeler = {}; // Faz 5 modülleri buraya kayıt olur: ad -> {ciz(kap)}

  // ---------- Genel düzenlenebilir tablo ----------
  /**
   * o: {kolonlar:[{alan, baslik, tip, secenekler(), salt (yeni değilse), genislik, yerTutucu}], kayitlar: [], anahtar,
   *     yeniVarsayilan: {}, kaydet(kayit, yeni) -> Promise, aciklama}
   */
  function editor(kap, o) {
    function hucre(k, kayit, yeni) {
      var v = kayit[k.alan] === undefined ? '' : kayit[k.alan];
      var dis = (k.salt && !yeni) ? ' disabled' : '';
      var ad = ' data-alan="' + k.alan + '"';
      if (k.tip === 'goster') return '<span class="soluk">' + PT.esc(v) + '</span>';
      if (k.tip === 'aktif' || k.tip === 'evet') {
        var ac = k.tip === 'aktif' ? EVET(v) : String(v).toUpperCase() === 'EVET';
        return '<label class="anahtar"><input type="checkbox"' + ad + (ac ? ' checked' : '') + dis + '><span></span></label>';
      }
      if (k.tip === 'select') {
        return '<select' + ad + dis + '>' + k.secenekler().map(function (s) {
          return '<option value="' + PT.esc(s[0]) + '"' + (String(s[0]) === String(v) ? ' selected' : '') + '>' + PT.esc(s[1]) + '</option>';
        }).join('') + '</select>';
      }
      var tip = k.tip === 'number' ? 'number' : k.tip === 'date' ? 'date' : k.tip === 'sifre' ? 'password' : 'text';
      return '<input type="' + tip + '"' + ad + ' value="' + PT.esc(k.tip === 'sifre' ? '' : v) + '"' + dis +
        (k.yerTutucu ? ' placeholder="' + PT.esc(k.yerTutucu) + '"' : '') + (tip === 'password' ? ' autocomplete="new-password"' : '') + '>';
    }
    function satir(kayit, yeni) {
      return '<tr' + (yeni ? ' class="yeni-satir"' : '') + ' data-anahtar="' + PT.esc(yeni ? '' : kayit[o.anahtar]) + '">' +
        o.kolonlar.map(function (k) { return '<td' + (k.genislik ? ' style="width:' + k.genislik + '"' : '') + '>' + hucre(k, kayit, yeni) + '</td>'; }).join('') +
        '<td class="islem">' + (yeni ? '<button class="btn kucuk birincil" data-kaydet>Ekle</button>' : '<button class="btn kucuk birincil gizli" data-kaydet>Kaydet</button>') + '</td></tr>';
    }
    kap.innerHTML = (o.aciklama ? '<p class="soluk aciklama">' + o.aciklama + '</p>' : '') +
      '<table class="tanim-tablo"><thead><tr>' + o.kolonlar.map(function (k) { return '<th>' + PT.esc(k.baslik) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' +
      satir(Object.assign({}, o.yeniVarsayilan || {}), true) + o.kayitlar.map(function (k) { return satir(k, false); }).join('') + '</tbody></table>';
    var tbody = PT.$('tbody', kap);
    function kirlet(e) { var tr = e.target.closest && e.target.closest('tr'); if (!tr) return; PT.$('[data-kaydet]', tr).classList.remove('gizli'); tr.classList.add('kirli'); }
    tbody.addEventListener('input', kirlet);
    tbody.addEventListener('change', kirlet);
    tbody.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); var b = PT.$('[data-kaydet]', e.target.closest('tr')); b.click(); } });
    tbody.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kaydet]'); if (!b) return;
      var tr = b.closest('tr'), yeni = tr.classList.contains('yeni-satir');
      var kayit = {};
      if (!yeni) kayit[o.anahtar] = tr.dataset.anahtar;
      PT.$$('[data-alan]', tr).forEach(function (i) {
        var k = o.kolonlar.find(function (x) { return x.alan === i.dataset.alan; });
        if (k.tip === 'aktif' || k.tip === 'evet') kayit[k.alan] = i.checked ? 'EVET' : 'HAYIR';
        else if (k.tip === 'sifre') { if (i.value) kayit[k.alan] = i.value; }
        else if (!(k.salt && !yeni)) kayit[k.alan] = i.value.trim();
        else kayit[k.alan] = i.value;
      });
      b.disabled = true;
      o.kaydet(kayit, yeni).then(function () {
        tr.classList.remove('kirli');
        if (!yeni) b.classList.add('gizli');
        if (yeni || !PT.$('tr.kirli', tbody)) ciz();
      }, function () { }).then(function () { b.disabled = false; });
    });
  }

  function tanimKaydet(tur, liste, anahtar) {
    return function (kayit) {
      return PT.UI.islemle('Kaydediliyor...', API.istek('tanimKaydet', { tur: tur, kayit: kayit }), 'Kaydedildi').then(function (y) {
        S().yazmaSonrasi(y, function () { S().kayitGuncelle(S().veri[liste], anahtar, y.kayit); });
      });
    };
  }

  var CIZICI = {
    ekipman: function (kap) {
      editor(kap, {
        aciklama: '<b>Sıra</b> Excel raporundaki sütun sırasıdır. <b>Grup</b> değiştiğinde (ör. ANA → ASD → WS) raporda çift dikey çizgi çekilir.',
        anahtar: 'id', kayitlar: S().sirali(S().veri.ekipmanlar), yeniVarsayilan: { aktif: 'EVET', sira: String(S().veri.ekipmanlar.length + 1) },
        kolonlar: [{ alan: 'ad', baslik: 'Ekipman adı', yerTutucu: 'ör. KOMPRESÖR' }, { alan: 'grup', baslik: 'Sistem grubu', yerTutucu: 'ör. ANA', genislik: '180px' },
          { alan: 'sira', baslik: 'Sıra', tip: 'number', genislik: '90px' }, { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: tanimKaydet('ekipman', 'ekipmanlar', 'id')
      });
    },
    kod: function (kap) {
      var ekp = function () { return S().sirali(S().veri.ekipmanlar).map(function (e) { return [e.id, e.ad + (EVET(e.aktif) ? '' : ' (pasif)')]; }); };
      var kayitlar = S().veri.kodlar.slice().sort(function (a, b) {
        return S().ekipmanAdi(a.ekipmanId).localeCompare(S().ekipmanAdi(b.ekipmanId), 'tr') || (parseFloat(a.sira) || 0) - (parseFloat(b.sira) || 0);
      });
      editor(kap, {
        aciklama: 'Her ekipman için <b>Kod = Anlam</b> eşleştirmesi (ör. KOMPRESÖR + P1 = "Test sistemine takılacak"). Anlamlar listede ipucu olarak ve Excel 3. satırda görünür.',
        anahtar: 'id', kayitlar: kayitlar, yeniVarsayilan: { aktif: 'EVET' },
        kolonlar: [{ alan: 'ekipmanId', baslik: 'Ekipman', tip: 'select', secenekler: ekp, genislik: '220px' }, { alan: 'kod', baslik: 'Kod', yerTutucu: 'P1', genislik: '100px' },
          { alan: 'anlam', baslik: 'Anlam', yerTutucu: 'Test Sistemine Takılacak' }, { alan: 'sira', baslik: 'Sıra', tip: 'number', genislik: '80px' },
          { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: tanimKaydet('kod', 'kodlar', 'id')
      });
    },
    kapsam: function (kap) {
      editor(kap, {
        aciklama: 'Tüm ekipmanlarda ortak seçilebilen konu etiketi (ör. Ürün, Test Altyapısı).',
        anahtar: 'id', kayitlar: S().sirali(S().veri.kapsamlar), yeniVarsayilan: { aktif: 'EVET' },
        kolonlar: [{ alan: 'ad', baslik: 'Kapsam / Konu' }, { alan: 'sira', baslik: 'Sıra', tip: 'number', genislik: '90px' }, { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: tanimKaydet('kapsam', 'kapsamlar', 'id')
      });
    },
    kisi: function (kap) {
      editor(kap, {
        aciklama: 'Sisteme giriş yapmayan; işlere <b>Sorumlu</b> veya <b>Takip Eden</b> olarak atanan kişiler. Pasif yapılan kişi eski işlerde görünmeye devam eder. ' +
          'Aynı isimde iki kişi varsa <b>Açıklama</b> ile ayırın (rapor ve listelerde "Ad (Açıklama)" görünür). <b>Takma adlar</b> Excel\'den içe aktarmada otomatik eşleşir.',
        anahtar: 'id', kayitlar: S().veri.kisiler.slice().sort(function (a, b) { return String(a.ad).localeCompare(String(b.ad), 'tr'); }), yeniVarsayilan: { aktif: 'EVET' },
        kolonlar: [{ alan: 'ad', baslik: 'Ad Soyad' },
          { alan: 'aciklama', baslik: 'Açıklama (soyad / birim)', yerTutucu: 'Aynı isimli kişileri ayırır', genislik: '200px' },
          { alan: 'takmaAdlar', baslik: 'Takma adlar / Excel\'deki yazılışlar', yerTutucu: 'ör. Memo, Mehmo (virgülle)' },
          { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: tanimKaydet('kisi', 'kisiler', 'id')
      });
    },
    tatil: function (kap) {
      var yillar = {};
      S().veri.tatiller.forEach(function (t) { yillar[String(t.tarih).slice(0, 4)] = 1; });
      yillar[D.tatilYili] = 1;
      var ust = document.createElement('div');
      ust.className = 'tanim-ust';
      ust.innerHTML = '<label style="margin:0">Yıl</label> <select id="tatilYil" style="width:110px">' + Object.keys(yillar).sort().map(function (y) {
        return '<option' + (y === D.tatilYili ? ' selected' : '') + '>' + y + '</option>';
      }).join('') + '</select>';
      var alt = document.createElement('div');
      kap.innerHTML = ''; kap.appendChild(ust); kap.appendChild(alt);
      PT.$('#tatilYil').onchange = function () { D.tatilYili = this.value; CIZICI.tatil(kap); };
      var kayitlar = S().veri.tatiller.filter(function (t) { return String(t.tarih).slice(0, 4) === D.tatilYili; })
        .sort(function (a, b) { return a.tarih < b.tarih ? -1 : 1; })
        .map(function (t) { return Object.assign({ gun: PT.T.GUNLER[PT.T.haftaGunu(t.tarih)] }, t); });
      editor(alt, {
        aciklama: '"İş günü" tipindeki işlerde bu günler atlanır. <b>Çalışılacak</b> işaretlenen tatil normal iş günü sayılır. Arifeler varsayılan olarak tatildir. ' +
          'Dini bayram tarihlerini Diyanet takvimiyle kontrol edin.',
        anahtar: 'tarih', kayitlar: kayitlar, yeniVarsayilan: { aktif: 'EVET', tip: 'RESMI', calisilacak: 'HAYIR' },
        kolonlar: [{ alan: 'tarih', baslik: 'Tarih', tip: 'date', salt: true, genislik: '160px' }, { alan: 'gun', baslik: 'Gün', tip: 'goster', genislik: '100px' },
          { alan: 'ad', baslik: 'Açıklama' }, { alan: 'tip', baslik: 'Tip', tip: 'select', secenekler: function () { return [['RESMI', 'Resmi tatil'], ['ARIFE', 'Arife']]; }, genislik: '130px' },
          { alan: 'calisilacak', baslik: 'Çalışılacak', tip: 'evet', genislik: '90px' }, { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: function (k) { delete k.gun; return tanimKaydet('tatil', 'tatiller', 'tarih')(k); }
      });
    },
    kullanici: function (kap) {
      editor(kap, {
        aciklama: 'Uygulamaya giriş yapabilen yöneticiler. Kullanıcı adı sonradan değiştirilemez. Şifre alanını sadece değiştirmek için doldurun (en az 6 karakter).',
        anahtar: 'kullaniciAdi', kayitlar: S().veri.kullanicilar.slice(), yeniVarsayilan: { aktif: 'EVET' },
        kolonlar: [{ alan: 'kullaniciAdi', baslik: 'Kullanıcı adı', salt: true, yerTutucu: 'ad.soyad', genislik: '200px' }, { alan: 'adSoyad', baslik: 'Ad Soyad' },
          { alan: 'sifre', baslik: 'Şifre', tip: 'sifre', yerTutucu: 'Yeni şifre', genislik: '200px' }, { alan: 'aktif', baslik: 'Aktif', tip: 'aktif', genislik: '70px' }],
        kaydet: function (k) {
          return PT.UI.islemle('Kaydediliyor...', API.istek('kullaniciKaydet', k), 'Kaydedildi').then(function (y) {
            S().yazmaSonrasi(y, function () { S().kayitGuncelle(S().veri.kullanicilar, 'kullaniciAdi', y.kullanici); });
          });
        }
      });
    },
    hesap: function (kap) {
      var o = API.oturum();
      kap.innerHTML = '<div class="dar-form"><p>Giriş yapan: <b>' + PT.esc(o.kullanici.adSoyad) + '</b> (' + PT.esc(o.kullanici.kullaniciAdi) + ')</p>' +
        '<form id="sifreForm"><label>Mevcut şifre</label><input type="password" name="eski" autocomplete="current-password" required>' +
        '<label>Yeni şifre (en az 6 karakter)</label><input type="password" name="yeni" autocomplete="new-password" minlength="6" required>' +
        '<label>Yeni şifre (tekrar)</label><input type="password" name="yeni2" autocomplete="new-password" required>' +
        '<button class="btn birincil" style="margin-top:14px">Şifreyi Değiştir</button></form>' + olcumHtml() + '</div>';
      PT.$('#sifreForm').onsubmit = function (e) {
        e.preventDefault();
        var f = e.target;
        if (f.yeni.value !== f.yeni2.value) { PT.UI.toast('Yeni şifreler aynı değil.', 'hata'); return; }
        PT.UI.islemle('Şifre değiştiriliyor...', API.istek('sifreDegistir', { eskiSifre: f.eski.value, yeniSifre: f.yeni.value }), 'Şifre değiştirildi')
          .then(function () { f.reset(); }, function () { });
      };
    }
  };

  /** Son kayıt işlemlerinin süreleri (bu oturumda). Sunucu = Apps Script içinde geçen süre; fark ağ + Google yönlendirmesi. */
  function olcumHtml() {
    var l = API.olcumler ? API.olcumler() : [];
    var h = '<h3 style="margin-top:24px">Son kayıt süreleri</h3>';
    if (!l.length) return h + '<p class="soluk">Bu oturumda henüz kayıt yapılmadı.</p>';
    var sn = function (ms) { return ms === null || ms === undefined ? '-' : (ms / 1000).toFixed(1) + ' sn'; };
    return h + '<table class="tablo olcum"><thead><tr><th>Saat</th><th>İşlem</th><th>Toplam</th><th>Sunucu</th><th>Kilit bekleme</th><th>Yol</th></tr></thead><tbody>' +
      l.map(function (o) {
        return '<tr><td>' + PT.esc(o.zaman) + '</td><td>' + PT.esc(o.islem) + (o.basarili ? '' : ' (hata)') + '</td><td>' + sn(o.toplamMs) + '</td><td>' + sn(o.sunucuMs) +
          '</td><td>' + sn(o.kilitMs) + '</td><td>' + (o.hizliYol === null ? '-' : o.hizliYol ? 'hızlı' : 'tam') + '</td></tr>';
      }).join('') + '</tbody></table><p class="soluk">Toplam − Sunucu = ağ ve Google yönlendirme süresi.</p>';
  }

  function ciz() {
    var kap = PT.$('#tanimIcerik');
    if (!kap || !S().veri) return;
    PT.$$('#tanimSekmeler button').forEach(function (b) { b.classList.toggle('aktif', b.dataset.s === D.sekme); });
    var c = CIZICI[D.sekme] || (D.ekSekmeler[D.sekme] && D.ekSekmeler[D.sekme].ciz);
    if (c) c(kap); else kap.innerHTML = '<p class="soluk">Bu bölüm henüz hazır değil.</p>';
  }

  D.baslat = function () {
    var s = PT.$('#ekran-tanimlar');
    s.innerHTML = '<div class="tanim-duzen"><nav id="tanimSekmeler">' + SEKMELER.map(function (x) { return '<button data-s="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      '</nav><div id="tanimIcerik" class="tanim-icerik"></div></div>';
    PT.$('#tanimSekmeler').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var kirli = PT.$('#tanimIcerik tr.kirli');
      var devam = kirli ? PT.UI.onay('Kaydedilmemiş satır var', '<p>Kaydedilmemiş değişiklikler kaybolacak.</p>', 'Devam et') : Promise.resolve(true);
      devam.then(function (t) { if (!t) return; D.sekme = b.dataset.s; PT.yerel.yaz('pt_tanim_sekme', D.sekme); ciz(); });
    };
  };
  D.goster = function () { ciz(); };
  D.gorunur = function () { return !PT.$('#ekran-tanimlar').classList.contains('gizli'); };
  /** Veri değişince: düzenlenmekte olan satır yoksa yeniden çiz */
  D.veriDegisti = function () {
    if (!D.gorunur()) return;
    if (PT.$('#tanimIcerik tr.kirli')) return; // Düzenleme sürüyorsa kullanıcıyı bozma
    if (D.sekme === 'hesap' || D.sekme === 'yedek' || D.sekme === 'arsiv') return;
    ciz();
  };
  D.ciz = ciz;

  PT.Tanimlar = D;
  PT.ekranEkle('tanimlar', D);
})(window.PT);
