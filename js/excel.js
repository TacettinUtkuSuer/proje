/**
 * Excel export — "MMU Günlük Takip Planı GG.AA.xlsx" (yönetici rapor formatı).
 * ExcelJS yalnızca "İndir"e basılınca CDN'den yüklenir.
 *
 * Renk kuralları (her iş satırı kendi yazı renginde, hücre içinde alt alta):
 *  Başlanmadı = siyah, Devam = koyu sarı, Bitti = yeşil, Gecikmiş = kırmızı, Askıda = mor, İptal = mavi.
 *  Gecikme: ilk plan bitişi (veya güncel bitiş, hangisi erkense) geçmiş ve iş bitmemişse o günden rapor gününe kadar
 *  her gün kırmızı tekrar yazılır. Geç biten işte gecikme günleri kırmızı kalır, bittiği gün yeşildir.
 */
(function (PT) {
  var S = function () { return PT.S; };
  var X = {};
  var EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
  var FONT = 'Aptos Narrow';
  var RENK = { BASLANMADI: 'FF000000', DEVAM: 'FFBF8F00', BITTI: 'FF00B050', GECIKTI: 'FFFF0000', ASKIDA: 'FF7030A0', IPTAL: 'FF0070C0' };
  var ZEBRA = 'FFF2F2F2', GRI = 'FFD9D9D9'; // şablondaki tema tonları: beyaz -%5 ve -%15
  var MAKS_GUN = 1500;

  function kutuphane() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise(function (coz, red) {
      var s = document.createElement('script');
      s.src = EXCELJS_URL;
      s.onload = function () { window.ExcelJS ? coz(window.ExcelJS) : red({ mesaj: 'Excel kütüphanesi yüklenemedi.' }); };
      s.onerror = function () { red({ mesaj: 'Excel kütüphanesi indirilemedi. İnternet bağlantınızı kontrol edin.' }); };
      document.head.appendChild(s);
    });
  }

  /** Bir işin rapordaki günleri: {gun: renkKodu} */
  X.isGunleri = function (is, ref) {
    var g = {}, T = PT.T;
    if (is.baslangicTipi === 'YOK') { // Planlanacak: tarihsiz. Bitti ise bittiği gün yeşil görünür; diğerleri en alttaki tarihsiz satırda.
      if (is.durum === 'BITTI' && T.gecerli(is.gercekBitis)) g[is.gercekBitis] = 'BITTI';
      return g;
    }
    if (!T.gecerli(is.baslangic) || !T.gecerli(is.bitis)) return g;
    var ilkBas = T.gecerli(is.ilkBaslangic) ? is.ilkBaslangic : is.baslangic;
    var ilkBit = T.gecerli(is.ilkBitis) ? is.ilkBitis : is.bitis;
    var ts = S().tatilSet || {};
    // "İş günü" tipindeki işler hafta sonu/tatil satırlarına yazılmaz (gecikme kırmızıları hariç)
    function araliktaMi(d, a, b) { return d >= a && d <= b && T.calismaGunu(d, is.gunTipi, ts); }
    function gez(bas, son, fn) { var d = bas, n = 0; while (d <= son && n++ < MAKS_GUN) { fn(d); d = T.gunEkle(d, 1); } }
    var bas = ilkBas < is.baslangic ? ilkBas : is.baslangic;

    if (is.durum === 'IPTAL' || is.durum === 'ASKIDA') {
      gez(is.baslangic, is.bitis, function (d) { if (araliktaMi(d, is.baslangic, is.bitis)) g[d] = is.durum; });
      return g;
    }
    if (is.durum === 'BITTI') {
      var gb = T.gecerli(is.gercekBitis) ? is.gercekBitis : is.bitis;
      var sonB = gb;
      if (bas > sonB) bas = sonB;
      gez(bas, sonB, function (d) {
        var gec = gb > ilkBit && d >= ilkBit && d < gb;
        if (gec || araliktaMi(d, is.baslangic, is.bitis) || araliktaMi(d, ilkBas, ilkBit) || d === gb) g[d] = gec ? 'GECIKTI' : 'BITTI';
      });
      return g;
    }
    // Başlanmadı / Devam
    var gecikmeBas = ilkBit < is.bitis ? ilkBit : is.bitis;
    var gecikiyor = gecikmeBas < ref;
    var son = is.bitis;
    if (gecikiyor && ref > son) son = ref;
    var durum = is.durum === 'DEVAM' ? 'DEVAM' : 'BASLANMADI';
    gez(bas, son, function (d) {
      var kirmizi = gecikiyor && d >= gecikmeBas && d <= ref;
      if (kirmizi) g[d] = 'GECIKTI';
      else if (araliktaMi(d, is.baslangic, is.bitis) || araliktaMi(d, ilkBas, ilkBit)) g[d] = durum;
    });
    return g;
  };

  /** Rapor verisini hazırlar (Excel'den bağımsız; test edilebilir) */
  X.hazirla = function (o) {
    var T = PT.T, ref = o.raporTarihi;
    var isler = (o.isler || S().veri.isler).filter(function (x) { return x.ekipmanId; });
    var ekipmanlar = S().sirali(S().veri.ekipmanlar).filter(function (e) {
      return e.aktif !== 'HAYIR' || isler.some(function (x) { return String(x.ekipmanId) === String(e.id); });
    });
    var hucre = {}; // gun|ekpId -> [{sira, metin, renk}]
    var tarihsiz = {}; // ekpId -> [{sira, metin, renk}] (rapor sonundaki tarihsiz satır)
    var sonGun = o.bitis;
    isler.forEach(function (is) {
      var gunler = X.isGunleri(is, ref);
      var sorumlu = S().kisiAdlari(is.sorumlular).join(', ');
      var metin = (is.kod ? is.kod + ': ' : '') + String(is.tanim || '').replace(/\s+$/, '') + ' - ' + (sorumlu || 'sahibi yok');
      var siraKey = (is.kod ? '1' + String(is.kod).toUpperCase() : '0') + '|' + is.baslangic + '|' + String(is.id).padStart(7, '0');
      if (is.baslangicTipi === 'YOK' && is.durum !== 'BITTI') {
        (tarihsiz[is.ekipmanId] = tarihsiz[is.ekipmanId] || []).push({ sira: siraKey, metin: metin, renk: is.durum });
      }
      Object.keys(gunler).forEach(function (d) {
        if (d < o.baslangic) return;
        if (d > sonGun) { if (T.fark(o.baslangic, d) < MAKS_GUN) sonGun = d; else return; }
        var k = d + '|' + is.ekipmanId;
        (hucre[k] = hucre[k] || []).push({ sira: siraKey, metin: metin, renk: gunler[d] });
      });
    });
    Object.keys(hucre).forEach(function (k) { hucre[k].sort(function (a, b) { return a.sira < b.sira ? -1 : 1; }); });
    Object.keys(tarihsiz).forEach(function (k) { tarihsiz[k].sort(function (a, b) { return a.sira < b.sira ? -1 : 1; }); });
    var gunler = [];
    for (var d = o.baslangic, n = 0; d <= sonGun && n < MAKS_GUN; d = T.gunEkle(d, 1), n++) gunler.push(d);
    var anlamlar = {};
    ekipmanlar.forEach(function (e) {
      anlamlar[e.id] = S().sirali(S().veri.kodlar.filter(function (k) { return String(k.ekipmanId) === String(e.id) && k.aktif !== 'HAYIR'; }))
        .map(function (k) { return k.kod + ': ' + k.anlam; }).join('\n');
    });
    return { ekipmanlar: ekipmanlar, gunler: gunler, hucre: hucre, anlamlar: anlamlar, tarihsiz: tarihsiz };
  };

  function satirSayisi(metin, genislik) {
    var kps = Math.max(10, Math.floor(genislik * 1.15));
    return String(metin || '').split('\n').reduce(function (t, s) { return t + Math.max(1, Math.ceil(s.length / kps)); }, 0);
  }

  X.olustur = function (ExcelJS, o) {
    var v = X.hazirla(o);
    var wb = new ExcelJS.Workbook();
    wb.creator = 'Proje Takip';
    wb.created = new Date();
    var ws = wb.addWorksheet('Takip Planı', { views: [{ state: 'frozen', xSplit: 3, ySplit: 3, topLeftCell: 'D4', activeCell: 'D4', zoomScale: 80 }] });
    var EKP_GEN = 35.78, ilkSutun = 4, sonSutun = ilkSutun + v.ekipmanlar.length - 1;
    ws.getColumn(1).width = 8.89;
    ws.getColumn(2).width = 10.11;
    ws.getColumn(3).width = 9.89;
    v.ekipmanlar.forEach(function (e, i) { ws.getColumn(ilkSutun + i).width = EKP_GEN; });

    var font = function (boyut, kalin, ek) { return Object.assign({ name: FONT, size: boyut, bold: !!kalin }, ek || {}); };
    var ince = { style: 'thin' }, orta = { style: 'medium' }, cift = { style: 'double' };
    var tarihsizVar = v.ekipmanlar.some(function (e) { return (v.tarihsiz[e.id] || []).length; });
    var sonSatir = 3 + v.gunler.length + (tarihsizVar ? 1 : 0);
    function grupSiniri(i) { // i. ekipmandan önce grup değişiyor mu
      return i > 0 && String(v.ekipmanlar[i].grup || '') !== String(v.ekipmanlar[i - 1].grup || '');
    }
    function kenar(satir, sutun) {
      // Şablondaki gibi: veri satırlarında üst çizgi yok (bir üstteki satırın alt çizgisi görünür)
      var b = { top: satir >= 4 ? undefined : ince, bottom: ince, left: ince, right: ince };
      if (sutun === 2) { b.left = orta; delete b.right; }   // tarih + gün adı tek blok gibi görünür
      if (sutun === 3) { b.right = orta; delete b.left; }
      if (sutun === sonSutun || (sutun === 3 && !v.ekipmanlar.length)) b.right = orta;
      if (satir === 2 || satir === 3) { b.top = orta; b.bottom = orta; }
      if (satir === sonSatir) b.bottom = orta;
      var i = sutun - ilkSutun;
      if (i >= 0 && i < v.ekipmanlar.length) {
        if (grupSiniri(i)) b.left = cift;
        if (i + 1 < v.ekipmanlar.length && grupSiniri(i + 1)) b.right = cift;
      }
      if (sutun === ilkSutun) delete b.left; // C sütununun kalın sağ çizgisi yeterli
      if (!b.top) delete b.top;
      return b;
    }
    function zebra(sutun) { var i = sutun - ilkSutun; return i >= 0 && i % 2 === 1 ? { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } } : null; }

    // --- 2. satır: ekipman adları ---
    ws.mergeCells(2, 2, 2, 3);
    var r2 = ws.getRow(2);
    r2.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRI } };
    var maks2 = 1;
    v.ekipmanlar.forEach(function (e, i) {
      var c = r2.getCell(ilkSutun + i);
      c.value = e.ad;
      maks2 = Math.max(maks2, satirSayisi(e.ad, EKP_GEN * 0.8));
    });
    for (var s2 = 2; s2 <= Math.max(3, sonSutun); s2++) {
      var c2 = r2.getCell(s2);
      c2.font = font(14, true);
      c2.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c2.border = s2 <= 3 ? { top: orta, bottom: orta, left: orta, right: orta } : kenar(2, s2);
      if (s2 >= ilkSutun && zebra(s2)) c2.fill = zebra(s2);
    }
    r2.height = Math.max(54.6, maks2 * 19);

    // --- 3. satır: kod anlamları ---
    ws.mergeCells(3, 2, 3, 3);
    var r3 = ws.getRow(3);
    r3.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRI } };
    var maks3 = 1;
    v.ekipmanlar.forEach(function (e, i) {
      var a = v.anlamlar[e.id];
      if (a) { r3.getCell(ilkSutun + i).value = a; maks3 = Math.max(maks3, satirSayisi(a, EKP_GEN * 0.9)); }
    });
    for (var s3 = 2; s3 <= Math.max(3, sonSutun); s3++) {
      var c3 = r3.getCell(s3);
      c3.font = font(12, true, { italic: true });
      c3.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      c3.border = s3 <= 3 ? { top: orta, bottom: orta, left: orta, right: orta } : kenar(3, s3);
      if (s3 >= ilkSutun && zebra(s3)) c3.fill = zebra(s3);
    }
    r3.height = Math.max(47.4, maks3 * 16);

    // --- 4. satırdan itibaren: günler ---
    v.gunler.forEach(function (gun, gi) {
      var sn = 4 + gi, row = ws.getRow(sn);
      var p = gun.split('-');
      var bc = row.getCell(2);
      bc.value = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
      bc.numFmt = 'dd.mm.yyyy';
      bc.font = font(11, true);
      bc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      bc.border = kenar(sn, 2);
      var cc = row.getCell(3);
      cc.value = PT.T.GUNLER[PT.T.haftaGunu(gun)];
      cc.font = font(11, true);
      cc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cc.border = kenar(sn, 3);
      row.height = ekipmanHucreleri(row, sn, function (e) { return v.hucre[gun + '|' + e.id]; });
    });
    // Planlanacak (tarihsiz) işler: tarih sütunu boş, en altta tek satır
    if (tarihsizVar) {
      var ts = 4 + v.gunler.length, tr = ws.getRow(ts);
      [2, 3].forEach(function (s) {
        var c = tr.getCell(s);
        c.font = font(11, true);
        c.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        c.border = kenar(ts, s);
      });
      tr.height = ekipmanHucreleri(tr, ts, function (e) { return v.tarihsiz[e.id]; });
    }
    function ekipmanHucreleri(row, sn, ogeBul) {
      var maks = 1;
      v.ekipmanlar.forEach(function (e, i) {
        var sut = ilkSutun + i, c = row.getCell(sut);
        var ogeler = ogeBul(e);
        if (ogeler && ogeler.length) {
          c.value = {
            richText: ogeler.map(function (x, j) {
              return { text: x.metin + (j < ogeler.length - 1 ? '\n' : ''), font: { name: FONT, size: 11, color: { argb: RENK[x.renk] || RENK.BASLANMADI } } };
            })
          };
          maks = Math.max(maks, satirSayisi(ogeler.map(function (x) { return x.metin; }).join('\n'), EKP_GEN));
        }
        c.font = font(11, false);
        c.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        c.border = kenar(sn, sut);
        if (zebra(sut)) c.fill = zebra(sut);
      });
      return Math.max(28.8, maks * 15);
    }
    return wb;
  };

  X.kutuphane = kutuphane;

  X.dosyaAdi = function (raporTarihi) {
    var p = raporTarihi.split('-');
    return 'MMU Günlük Takip Planı ' + p[2] + '.' + p[1] + '.xlsx';
  };

  X.indir = function (o) {
    var adim = PT.UI.toast('Excel hazırlanıyor...', 'yukleniyor', 0);
    var ekVeri = o.arsivDahil && PT.Arsiv ? PT.Arsiv.raporIcinGetir(o.baslangic) : Promise.resolve([]);
    return Promise.all([kutuphane(), ekVeri]).then(function (r) {
      var isler = S().veri.isler.concat(r[1] || []);
      var wb = X.olustur(r[0], Object.assign({}, o, { isler: isler }));
      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      adim.remove();
      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = X.dosyaAdi(o.raporTarihi);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      PT.UI.toast('İndirildi: ' + a.download, 'basari', 5000);
    }, function (e) {
      adim.remove();
      PT.UI.toast((e && e.mesaj) || ('Excel oluşturulamadı: ' + (e && e.message ? e.message : e)), 'hata', 8000);
    });
  };

  /** Excel penceresi */
  X.pencere = function () {
    var bugun = PT.T.bugun();
    var son = PT.yerel.al('pt_excel', {});
    var bas = son.baslangic && son.baslangic <= bugun && PT.T.fark(son.baslangic, bugun) < 120 ? son.baslangic : bugun;
    var html = '<p class="soluk">Tüm aktif işler (ekipmanı seçilmiş olanlar) raporlanır; liste filtreleri uygulanmaz.</p>' +
      '<div class="ikili"><div><label>Rapor tarihi (dosya adı ve gecikme referansı)</label><input type="date" id="xRapor" value="' + bugun + '"></div>' +
      '<div><label>Başlangıç tarihi (ilk satır)</label><input type="date" id="xBas" value="' + bas + '"></div></div>' +
      '<div class="ikili"><div><label>Bitiş tarihi (işler aşarsa otomatik uzar)</label><input type="date" id="xBit" value="' + bas.slice(0, 4) + '-12-31"></div>' +
      '<div><label>&nbsp;</label><label class="satir-secim"><input type="checkbox" id="xArsiv"' + (son.arsivDahil ? ' checked' : '') + '> Arşivdeki işleri de dahil et</label></div></div>' +
      '<p class="soluk" id="xDosya"></p>';
    return PT.UI.pencere({
      baslik: 'Excel Raporu İndir', html: html,
      butonlar: [{ metin: 'Vazgeç', deger: null }, { metin: 'İndir', deger: 'indir', tur: 'birincil' }],
      acildi: function (k) {
        var guncelle = function () { PT.$('#xDosya', k).textContent = 'Dosya: ' + X.dosyaAdi(PT.$('#xRapor', k).value || bugun); };
        PT.$('#xRapor', k).oninput = guncelle;
        PT.$('#xBas', k).oninput = function () { PT.$('#xBit', k).value = (this.value || bugun).slice(0, 4) + '-12-31'; };
        guncelle();
        X._k = k;
      }
    }).then(function (d) {
      if (d !== 'indir') return;
      var k = X._k;
      var o = { raporTarihi: PT.$('#xRapor', k).value || bugun, baslangic: PT.$('#xBas', k).value || bugun, bitis: PT.$('#xBit', k).value, arsivDahil: PT.$('#xArsiv', k).checked };
      if (!PT.T.gecerli(o.bitis) || o.bitis < o.baslangic) o.bitis = o.baslangic.slice(0, 4) + '-12-31';
      if (o.bitis < o.baslangic) o.bitis = o.baslangic;
      PT.yerel.yaz('pt_excel', { baslangic: o.baslangic, arsivDahil: o.arsivDahil });
      return X.indir(o);
    });
  };

  PT.Excel = X;
})(window.PT);
