/** Sağdan açılan Detay Çekmecesi: iş ekleme/düzenleme, notlar, alt/bağlı işler. */
(function (PT) {
  var S = function () { return PT.S; };
  var C = { acik: false, id: null, orijinal: null, kirli: false, salt: false };
  var kaldirEsc = null, kisiSecim = {};

  C.acikId = function () { return C.acik ? C.id : null; };

  function el() { return PT.$('#cekmece'); }

  function secenekler(liste, secili, bosMetin) {
    var h = '<option value="">' + PT.esc(bosMetin || '—') + '</option>';
    var var_ = false;
    liste.forEach(function (x) {
      if (String(x.id) === String(secili)) var_ = true;
      if (x.aktif === 'HAYIR' && String(x.id) !== String(secili)) return;
      h += '<option value="' + PT.esc(x.id) + '"' + (String(x.id) === String(secili) ? ' selected' : '') + '>' + PT.esc(x.ad) + (x.aktif === 'HAYIR' ? ' (pasif)' : '') + '</option>';
    });
    if (secili && !var_) h += '<option value="' + PT.esc(secili) + '" selected>#' + PT.esc(secili) + ' (silinmiş)</option>';
    return h;
  }

  function kodSecenekleri(ekipmanId, secili) {
    var kodlar = S().sirali(S().veri.kodlar.filter(function (k) { return String(k.ekipmanId) === String(ekipmanId) && k.aktif !== 'HAYIR'; }));
    var h = '<option value="">— (kodsuz)</option>', var_ = false;
    kodlar.forEach(function (k) {
      var es = String(k.kod).toUpperCase() === String(secili || '').toUpperCase();
      if (es) var_ = true;
      h += '<option value="' + PT.esc(k.kod) + '"' + (es ? ' selected' : '') + '>' + PT.esc(k.kod) + ' — ' + PT.esc(k.anlam) + '</option>';
    });
    if (secili && !var_) h += '<option value="' + PT.esc(secili) + '" selected>' + PT.esc(secili) + ' (tanımsız)</option>';
    return h;
  }

  function isEtiketi(id) { var i = S().isMap[id]; return i ? id + ' — ' + i.tanim : ''; }

  function kalanSure(zaman) {
    var ms = PT.T.zamanMs(zaman) + (S().veri.ayarlar.duzeltmeSuresiSaat || 8) * 3600000 - S().simdiMs();
    if (ms <= 0) return null;
    var s = Math.floor(ms / 3600000), d = Math.floor((ms % 3600000) / 60000);
    return (s ? s + ' sa ' : '') + d + ' dk';
  }

  /** Form içeriğini oluşturur */
  function ciz() {
    var is = C.orijinal, yeni = !is.id, ro = C.salt ? ' disabled' : '';
    var v = S().veri;
    var gd = is.id ? PT.gorunenDurum(is) : 'BASLANMADI';
    var h = '';
    h += '<div class="c-ust"><div><div class="c-id">' + (yeni ? 'Yeni iş' : 'İş ' + is.id) + (C.salt ? ' · <span class="soluk">Arşiv (salt okunur)</span>' : '') + '</div>' +
      (is.id ? PT.rozet(gd) + L_kayma(is) : '') + '</div><button class="btn hayalet" data-x="kapat" title="Kapat (ESC)">✕</button></div>';
    h += '<form class="c-form" autocomplete="off">';
    h += '<label>Tanım *</label><textarea name="tanim" rows="3" required' + ro + '>' + PT.esc(is.tanim || '') + '</textarea>';
    h += '<div class="ikili"><div><label>Ekipman</label><select name="ekipmanId"' + ro + '>' + secenekler(S().sirali(v.ekipmanlar), is.ekipmanId) + '</select></div>' +
      '<div><label>Kod / Faz</label><select name="kod"' + ro + '>' + kodSecenekleri(is.ekipmanId, is.kod) + '</select></div></div>';
    h += '<div class="ikili"><div><label>Kapsam / Konu</label><select name="kapsamId"' + ro + '>' + secenekler(S().sirali(v.kapsamlar), is.kapsamId) + '</select></div>' +
      '<div><label>Üst İş (ID)</label><input name="ustIsId" list="isListesi" value="' + PT.esc(is.ustIsId || '') + '" placeholder="Yok"' + ro + '><div class="ipucu" data-ipucu="ustIsId">' + PT.esc(isEtiketi(is.ustIsId)) + '</div></div></div>';
    h += '<div class="ikili"><div><label>Sorumlular</label><button type="button" class="btn coklu-alan" data-kisi="sorumlular"' + ro + '></button></div>' +
      '<div><label>Takip Edenler</label><button type="button" class="btn coklu-alan" data-kisi="takipEdenler"' + ro + '></button></div></div>';

    h += '<fieldset class="tarih-kutu"><legend>Planlama</legend>';
    h += '<div class="ikili"><div><label>Süre (gün)</label><input type="number" name="sure" min="1" max="3650" value="' + PT.esc(is.sure || '1') + '"' + ro + '></div>' +
      '<div><label>Gün tipi</label><div class="radyo">' +
      '<label><input type="radio" name="gunTipi" value="IS"' + (is.gunTipi !== 'TAKVIM' ? ' checked' : '') + ro + '> İş günü</label>' +
      '<label><input type="radio" name="gunTipi" value="TAKVIM"' + (is.gunTipi === 'TAKVIM' ? ' checked' : '') + ro + '> Takvim günü</label></div></div></div>';
    h += '<label>Başlangıç</label><div class="radyo">' +
      '<label><input type="radio" name="baslangicTipi" value="TARIH"' + (is.baslangicTipi !== 'ONCUL' && is.baslangicTipi !== 'YOK' ? ' checked' : '') + ro + '> Tarih gir</label>' +
      '<label><input type="radio" name="baslangicTipi" value="ONCUL"' + (is.baslangicTipi === 'ONCUL' ? ' checked' : '') + ro + '> Öncül işe bağla</label>' +
      '<label title="Henüz tarih verilemeyen iş. Excel raporunda en altta görünür."><input type="radio" name="baslangicTipi" value="YOK"' + (is.baslangicTipi === 'YOK' ? ' checked' : '') + ro + '> Planlanacak (tarih yok)</label></div>';
    h += '<div class="bt-tarih"><input type="date" name="baslangic" value="' + PT.esc(is.baslangicTipi === 'ONCUL' ? '' : (is.baslangic || (is.baslangicTipi === 'YOK' ? PT.T.bugun() : ''))) + '"' + ro + '></div>';
    h += '<div class="bt-oncul ikili"><div><input name="onculId" list="isListesi" placeholder="Öncül iş ID" value="' + PT.esc(is.onculId || '') + '"' + ro + '>' +
      '<div class="ipucu" data-ipucu="onculId">' + PT.esc(isEtiketi(is.onculId)) + '</div></div>' +
      '<div><input type="number" name="bekleme" min="0" max="3650" value="' + PT.esc(is.bekleme || '0') + '"' + ro + ' title="Öncül bittikten sonra kaç gün beklensin"><div class="ipucu">bekleme (gün)</div></div></div>';
    h += '<div class="onizleme" id="cOnizleme"></div>';
    h += '</fieldset>';

    h += '<div class="ikili"><div><label>Durum</label><select name="durum"' + ro + '>' +
      PT.DURUM_SIRA.map(function (d) { return '<option value="' + d + '"' + ((is.durum || 'BASLANMADI') === d ? ' selected' : '') + '>' + PT.DURUM[d].ad + '</option>'; }).join('') +
      '</select></div><div class="gb-alan"><label>Gerçek bitiş</label><input type="date" name="gercekBitis" value="' + PT.esc(is.gercekBitis || '') + '"' + ro + '><div class="ipucu" id="gbIpucu"></div></div></div>';

    if (!C.salt) h += '<div class="c-butonlar"><button type="submit" class="btn birincil">Kaydet</button><span class="ipucu">Ctrl+Enter ile kaydet · ESC ile kapat</span></div>';
    h += '</form>';

    if (is.id) {
      // Bilgi
      var kilit = kalanSure(is.olusturmaZamani);
      h += '<div class="c-bilgi">' +
        '<div><span>İlk plan</span>' + PT.T.tr(is.ilkBaslangic) + ' – ' + PT.T.tr(is.ilkBitis) +
          (kilit ? ' <span class="etiket">' + kilit + ' sonra kilitlenir</span>' : ' <span class="etiket">🔒 kilitli</span>') + '</div>' +
        '<div><span>Güncel plan</span>' + PT.T.tr(is.baslangic) + ' – ' + PT.T.tr(is.bitis) + L_kayma(is) + '</div>' +
        '<div><span>Oluşturan</span>' + PT.esc(S().kullaniciAdi(is.olusturan)) + ' · ' + PT.T.zaman(is.olusturmaZamani) + '</div>' +
        '<div><span>Son değişiklik</span>' + PT.esc(S().kullaniciAdi(is.guncelleyen)) + ' · ' + PT.T.zaman(is.guncellemeZamani) + '</div></div>';
      // Alt / bağlı işler
      var cocuk = (S().cocuklar[is.id] || []).map(function (x) { return S().isMap[x]; });
      var bagli = (S().bagli[is.id] || []).map(function (x) { return S().isMap[x]; });
      var ust = is.ustIsId && S().isMap[is.ustIsId];
      var link = function (x) { return '<a href="#" data-git="' + x.id + '"><b>' + x.id + '</b> ' + PT.esc(x.tanim) + '</a> ' + PT.rozet(PT.gorunenDurum(x)); };
      h += '<div class="c-bolum"><h4>İlişkiler</h4>';
      if (ust) h += '<div class="iliski"><span>Üst iş</span>' + link(ust) + '</div>';
      if (is.baslangicTipi === 'ONCUL' && S().isMap[is.onculId]) h += '<div class="iliski"><span>Öncül</span>' + link(S().isMap[is.onculId]) + '</div>';
      cocuk.forEach(function (x) { h += '<div class="iliski"><span>Alt iş</span>' + link(x) + '</div>'; });
      bagli.forEach(function (x) { h += '<div class="iliski"><span>Bağlı iş</span>' + link(x) + '</div>'; });
      if (!ust && !cocuk.length && !bagli.length && is.baslangicTipi !== 'ONCUL') h += '<div class="soluk">İlişkili iş yok.</div>';
      if (!C.salt && S().seviye(is.id) < 3) h += '<button class="btn kucuk" data-x="altIs">＋ Alt İş Ekle</button> ';
      if (!C.salt) h += '<button class="btn kucuk" data-x="sonrakiIs">＋ Bu işten sonra başlayacak iş</button>';
      h += '</div>';
      // Notlar
      h += '<div class="c-bolum"><h4>Notlar</h4><div class="notlar" id="cNotlar"></div>';
      if (!C.salt) h += '<div class="not-ekle"><textarea id="cNot" rows="2" placeholder="Yeni not... (Ctrl+Enter ile ekle)"></textarea><button class="btn" data-x="notEkle">Not Ekle</button></div>';
      h += '</div>';
    }
    el().innerHTML = h;
    baglantilar();
    notlariCiz();
    gorunurlukGuncelle();
    onizle();
  }

  function L_kayma(is) { return PT.Liste ? PT.Liste.kaymaHtml(is) : ''; }

  function notlariCiz() {
    var kap = PT.$('#cNotlar'); if (!kap) return;
    var notlar = C.salt ? (C.saltNotlar || []) : (S().notMap[C.id] || []);
    kap.innerHTML = notlar.length ? notlar.map(function (n) {
      return '<div class="not"><span class="not-bas">' + PT.T.zaman(n.zaman) + ' - ' + PT.esc(S().kullaniciAdi(n.kullanici)) + ':</span> ' + PT.esc(n.metin) + '</div>';
    }).join('') : '<div class="soluk">Henüz not yok.</div>';
  }

  function form() { return PT.$('.c-form', el()); }

  /** Formdaki değerleri nesneye çevirir */
  function oku() {
    var f = form(), o = {};
    ['tanim', 'ekipmanId', 'kod', 'kapsamId', 'ustIsId', 'sure', 'baslangic', 'onculId', 'bekleme', 'durum', 'gercekBitis'].forEach(function (a) {
      o[a] = String(f.elements[a].value || '').trim();
    });
    o.gunTipi = f.querySelector('[name=gunTipi]:checked').value;
    o.baslangicTipi = f.querySelector('[name=baslangicTipi]:checked').value;
    o.ustIsId = (o.ustIsId.match(/^\d+/) || [''])[0];
    o.onculId = (o.onculId.match(/^\d+/) || [''])[0];
    o.sorumlular = kisiSecim.sorumlular ? kisiSecim.sorumlular.deger().join(',') : (C.orijinal.sorumlular || '');
    o.takipEdenler = kisiSecim.takipEdenler ? kisiSecim.takipEdenler.deger().join(',') : (C.orijinal.takipEdenler || '');
    if (o.baslangicTipi === 'ONCUL') o.baslangic = ''; else { o.onculId = ''; o.bekleme = '0'; }
    if (o.baslangicTipi === 'YOK') o.baslangic = '';
    return o;
  }

  function gorunurlukGuncelle() {
    var f = form(); if (!f) return;
    var bt = f.querySelector('[name=baslangicTipi]:checked').value, oncul = bt === 'ONCUL';
    PT.$('.bt-tarih', el()).classList.toggle('gizli', bt !== 'TARIH');
    PT.$('.bt-oncul', el()).classList.toggle('gizli', !oncul);
    var bitti = f.elements.durum.value === 'BITTI';
    PT.$('.gb-alan', el()).classList.toggle('gizli', !bitti);
    var gb = PT.$('#gbIpucu');
    if (gb && bitti) {
      var is = C.orijinal;
      if (is.durum === 'BITTI' && is.gercekBitisZamani) {
        var k = kalanSure(is.gercekBitisZamani);
        gb.textContent = k ? k + ' sonra kilitlenir' : '🔒 kilitli';
        if (!k) f.elements.gercekBitis.disabled = true;
      } else {
        gb.textContent = 'Boş bırakılırsa bugün yazılır';
      }
    }
  }

  /** Tarih önizlemesi ve zincirleme etki (sunucu ile aynı hesap) */
  function onizle() {
    var kutu = PT.$('#cOnizleme'); if (!kutu || C.salt) return;
    var o = oku(), map = {}, sonuc = '';
    C.kayacaklar = [];
    C.hata = null;
    S().veri.isler.forEach(function (x) { map[x.id] = Object.assign({}, x); });
    var id = C.orijinal.id || '__yeni';
    var is = Object.assign({}, map[id] || {}, o, { id: id });
    map[id] = is;
    try {
      if (o.baslangicTipi === 'ONCUL') {
        if (!o.onculId) throw new Error('Öncül iş ID girin.');
        if (o.onculId === id) throw new Error('Bir iş kendisinin öncülü olamaz.');
        if (!map[o.onculId]) throw new Error('Öncül iş bulunamadı: ' + o.onculId);
        if (PT.T.dongu(id, o.onculId, map)) throw new Error('Döngüsel bağımlılık kurulamaz (A → B → A).');
      }
      if (o.ustIsId) {
        if (o.ustIsId === id) throw new Error('Bir iş kendisinin üst işi olamaz.');
        if (!map[o.ustIsId]) throw new Error('Üst iş bulunamadı: ' + o.ustIsId);
      }
      if (o.baslangicTipi === 'YOK') {
        var bagliVar = S().veri.isler.some(function (x) { return x.baslangicTipi === 'ONCUL' && String(x.onculId) === String(id); });
        if (bagliVar) throw new Error('Bu işe bağlı işler var; tarihsiz yapılamaz.');
        sonuc = '<span class="soluk">📌 Planlanacak: tarih verilmedi. Listede "Tarih yok", Excel\'de en altta görünür.</span>';
        C.onizlemeTarih = { baslangic: '', bitis: '' };
      } else {
      PT.T.hesapla(is, map, S().tatilSet);
      sonuc = '<b>' + PT.T.tr(is.baslangic) + '</b> ' + PT.T.GUNLER[PT.T.haftaGunu(is.baslangic)] + ' → <b>' + PT.T.tr(is.bitis) + '</b> ' + PT.T.GUNLER[PT.T.haftaGunu(is.bitis)];
      if (C.orijinal.id) {
        C.kayacaklar = PT.T.zincir(id, map, S().tatilSet);
        if (C.kayacaklar.length) sonuc += '<div class="uyari-metin">⛓ ' + C.kayacaklar.length + ' bağlı işin tarihi kayacak</div>';
      }
      C.onizlemeTarih = { baslangic: is.baslangic, bitis: is.bitis };
      }
    } catch (e) {
      C.hata = e.message;
      sonuc = '<span class="hata-metin">⚠ ' + PT.esc(e.message) + '</span>';
    }
    kutu.innerHTML = sonuc;
    ['ustIsId', 'onculId'].forEach(function (a) { var ip = PT.$('[data-ipucu=' + a + ']', el()); if (ip) ip.textContent = isEtiketi(o[a]); });
  }

  function baglantilar() {
    var kok = el();
    PT.$('[data-x=kapat]', kok).onclick = function () { C.kapat(); };
    PT.$$('[data-git]', kok).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); C.ac(a.dataset.git); }; });
    var f = form();
    kisiSecim = {};
    PT.$$('[data-kisi]', kok).forEach(function (b) {
      var alan = b.dataset.kisi;
      kisiSecim[alan] = PT.UI.cokluSecim(b, {
        cipli: true, bosMetin: 'Kişi seçin',
        secili: PT.idListe(C.orijinal[alan]),
        secenekler: function () {
          var sec = PT.idListe(C.orijinal[alan]);
          return S().sirali(S().veri.kisiler).filter(function (k) { return k.aktif !== 'HAYIR' || sec.indexOf(k.id) >= 0; })
            .map(function (k) { return { deger: k.id, etiket: S().kisiEtiket(k) }; });
        },
        degisti: function () { C.kirli = true; }
      });
    });
    if (f && !C.salt) {
      f.oninput = function (e) {
        C.kirli = true;
        if (e.target.name === 'ekipmanId') f.elements.kod.innerHTML = kodSecenekleri(e.target.value, f.elements.kod.value);
        gorunurlukGuncelle();
        onizle();
      };
      f.onchange = f.oninput;
      f.onsubmit = function (e) { e.preventDefault(); C.kaydet(); };
      f.onkeydown = function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); C.kaydet(); } };
    }
    var altIs = PT.$('[data-x=altIs]', kok);
    if (altIs) altIs.onclick = function () {
      var o = C.orijinal;
      C.ac(null, { ustIsId: o.id, ekipmanId: o.ekipmanId, kod: o.kod, kapsamId: o.kapsamId, sorumlular: o.sorumlular, takipEdenler: o.takipEdenler, baslangic: o.baslangic });
    };
    var sonraki = PT.$('[data-x=sonrakiIs]', kok);
    if (sonraki) sonraki.onclick = function () {
      var o = C.orijinal;
      C.ac(null, { baslangicTipi: 'ONCUL', onculId: o.id, ustIsId: o.ustIsId, ekipmanId: o.ekipmanId, kod: o.kod, kapsamId: o.kapsamId, sorumlular: o.sorumlular, takipEdenler: o.takipEdenler, gunTipi: o.gunTipi });
    };
    var notBtn = PT.$('[data-x=notEkle]', kok);
    if (notBtn) {
      var t = PT.$('#cNot');
      notBtn.onclick = function () { notEkle(t); };
      t.onkeydown = function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); notEkle(t); } };
    }
  }

  function notEkle(t) {
    var metin = t.value.trim();
    if (!metin) return;
    var id = C.id;
    PT.UI.islemle('Not ekleniyor...', API.istek('notEkle', { isId: id, metin: metin }), 'Not eklendi').then(function (y) {
      t.value = '';
      S().yazmaSonrasi(y, function () { S().veri.notlar.push(y.not); });
    }).catch(function () { });
  }

  C.kaydet = function () {
    if (C.salt || C.kaydediliyor) return;
    var o = oku();
    if (!o.tanim) { PT.UI.toast('Tanım boş olamaz.', 'hata'); form().elements.tanim.focus(); return; }
    if (C.hata) { PT.UI.toast(C.hata, 'hata'); return; }
    var orj = C.orijinal, yeni = !orj.id;
    var gonder = {};
    Object.keys(o).forEach(function (k) {
      if (k === 'gercekBitis') return;
      if (k === 'baslangic' && o.baslangicTipi === 'ONCUL') return;            // öncüle bağlıysa tarih hesaplanır
      if ((k === 'onculId' || k === 'bekleme') && o.baslangicTipi === 'TARIH' && orj.baslangicTipi !== 'ONCUL') return;
      if (yeni ? o[k] !== '' : String(o[k]) !== String(orj[k] || (k === 'bekleme' ? '0' : k === 'gunTipi' ? 'IS' : k === 'baslangicTipi' ? 'TARIH' : k === 'durum' ? 'BASLANMADI' : ''))) gonder[k] = o[k];
    });
    if (o.durum === 'BITTI' && o.gercekBitis && o.gercekBitis !== orj.gercekBitis) gonder.gercekBitis = o.gercekBitis;
    if (!yeni && !Object.keys(gonder).length) { PT.UI.toast('Değişiklik yok.'); C.kirli = false; return; }
    if (!yeni) gonder.id = orj.id;
    var tarihDegisti = !yeni && C.onizlemeTarih && (C.onizlemeTarih.baslangic !== orj.baslangic || C.onizlemeTarih.bitis !== orj.bitis);
    PT.Islem.etkiUyarisi(orj, { durum: gonder.durum, kayacaklar: tarihDegisti ? C.kayacaklar : [] }).then(function (tamam) {
      if (!tamam) return;
      C.kaydediliyor = true;
      kaydetDugmesi(true);
      return PT.Islem.kaydet({ is: gonder, baseRev: orj.rev }).then(function (y) {
        C.kirli = false;
        C.ac(y.is.id, null, true);
      }, function (e) {
        if (e && e.kod === 'VAZGECILDI' && e.guncellendi) { C.kirli = false; C.ac(orj.id, null, true); }
      });
    }).then(function () { C.kaydediliyor = false; kaydetDugmesi(false); }, function () { C.kaydediliyor = false; kaydetDugmesi(false); });
  };

  /** Kayıt sürerken Kaydet düğmesi kilitlenir ve "Kaydediliyor…" yazar (çift tıklama / yarım kalan kayıt önlenir) */
  function kaydetDugmesi(bekliyor) {
    var b = el() && PT.$('.c-butonlar button[type=submit]', el());
    if (!b) return;
    b.disabled = !!bekliyor;
    b.textContent = bekliyor ? 'Kaydediliyor…' : 'Kaydet';
    el().classList.toggle('kaydediliyor', !!bekliyor);
  }
  function kayitSurerkenUyar() {
    PT.UI.toast('Kayıt sürüyor, lütfen birkaç saniye bekleyin.', 'hata', 3000);
    return Promise.resolve();
  }

  /** id: mevcut iş; varsayilan: yeni iş için ön değerler; zorla: kirli kontrolü yapma */
  C.ac = function (id, varsayilan, zorla) {
    if (C.kaydediliyor && !zorla) return kayitSurerkenUyar();
    var devam = (!zorla && C.acik && C.kirli) ? PT.UI.onay('Kaydedilmemiş değişiklikler', '<p>Değişiklikler kaybolacak. Devam edilsin mi?</p>', 'Devam et') : Promise.resolve(true);
    return devam.then(function (tamam) {
      if (!tamam) return;
      C.salt = false;
      C.id = id || null;
      C.orijinal = id ? Object.assign({}, S().isMap[id]) : Object.assign({ durum: 'BASLANMADI', gunTipi: 'IS', baslangicTipi: 'TARIH', sure: '1', bekleme: '0', baslangic: PT.T.bugun() }, varsayilan || {});
      if (id && !S().isMap[id]) { PT.UI.toast('İş bulunamadı: ' + id, 'hata'); return; }
      C.kirli = false;
      goster();
      ciz();
      if (!id) setTimeout(function () { var t = form() && form().elements.tanim; if (t) t.focus(); }, 50);
    });
  };

  /** Arşivdeki bir işi salt okunur açar */
  C.acSalt = function (is, notlar) {
    C.salt = true; C.id = is.id; C.orijinal = Object.assign({}, is); C.saltNotlar = notlar || []; C.kirli = false;
    goster(); ciz();
  };

  function goster() {
    C.acik = true;
    document.body.classList.add('cekmece-acik');
    el().classList.add('acik');
    if (!kaldirEsc) kaldirEsc = PT.UI.escEkle(function () { C.kapat(); });
    PT.Liste.isaretle && PT.Liste.isaretle();
    PT.$$('#listeTablo tr.secili').forEach(function (tr) { tr.classList.remove('secili'); });
    if (C.id) { var tr = PT.$('#listeTablo tr[data-id="' + C.id + '"]'); if (tr) tr.classList.add('secili'); }
  }

  C.kapat = function () {
    if (C.kaydediliyor) return kayitSurerkenUyar();
    var devam = C.kirli ? PT.UI.onay('Kaydedilmemiş değişiklikler', '<p>Değişiklikler kaybolacak. Kapatılsın mı?</p>', 'Kapat') : Promise.resolve(true);
    return devam.then(function (tamam) {
      if (!tamam) return;
      C.acik = false; C.kirli = false; C.id = null;
      el().classList.remove('acik');
      document.body.classList.remove('cekmece-acik');
      if (kaldirEsc) { kaldirEsc(); kaldirEsc = null; }
      PT.$$('#listeTablo tr.secili').forEach(function (tr) { tr.classList.remove('secili'); });
    });
  };

  /** Veri değişince: açık ve düzenlenmemişse çekmeceyi tazele; notları her zaman tazele */
  C.veriDegisti = function () {
    if (!C.acik || C.salt) return;
    if (C.id && !S().isMap[C.id]) return;
    if (!C.kirli && C.id) {
      var kaydirma = el().scrollTop;
      C.orijinal = Object.assign({}, S().isMap[C.id]);
      ciz();
      el().scrollTop = kaydirma;
    } else {
      notlariCiz();
    }
  };

  PT.Cekmece = C;
})(window.PT);
