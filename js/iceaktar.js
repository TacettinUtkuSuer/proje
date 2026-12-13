/**
 * Excel'den İçe Aktar — elle tutulan eski yönetici Excel'ini ("MMU Günlük Takip Planı") sisteme alır.
 * Tanımlar ekranında "Excel'den İçe Aktar" sekmesi.
 *
 * Akış: dosya seç → ayrıştır (tarayıcıda, ExcelJS) → ekipman eşleme → kişi eşleme (her yazılış için tahmin + neden;
 * kullanıcı değiştirebilir) → iş önizleme (iş bazında sorumlu değiştirilebilir) → tek istekte toplu kayıt (sunucu önce Drive yedeği alır).
 *
 * Excel yorumlama kuralları:
 *  - Yerleşim otomatik bulunur: tarihlerin olduğu sütun (A–D), yanındaki gün adı sütunu atlanır, sağındaki başlıklar ekipmandır.
 *    Başlığın hemen altındaki satır "P1: ..." satırlarından oluşuyorsa kod anlamı satırıdır. Gizli sayfalar atlanır.
 *  - Başlık hücresinde ilk satır ekipman adı, "P1: ..." gibi satırlar kod anlamı sayılır. Çift çizgi sistem grubunu ayırır.
 *  - Hücredeki her satır bir iştir: "[KOD: ]Tanım[ (not)] - Kişi1, Kişi2". Tire her boşlukla tanınır (" - ", " -", "- ", "-").
 *    "- sahibi yok", "- yok", "- sahipsiz" = sorumlu yok. Sadece kod olan boş satırlar ("P2:") atlanır.
 *  - Aynı sütunda aynı kod + tanım art arda günlerde tekrar ediyorsa tek iştir (araya sadece hafta sonu/tatil girebilir).
 *  - Tarih satırlarından sonraki tarihsiz satırlardaki maddeler "Planlanacak (tarihsiz)" iş olur.
 *  - Satır yazı rengi durumu verir: yeşil = Bitti, kırmızı = gecikmiş (ilk kırmızı gün = planlanan bitiş),
 *    sarı/turuncu = Devam, mavi = İptal, mor = Askıda, siyah = Başlanmadı.
 */
(function (PT) {
  var S = function () { return PT.S; };
  var I = { durum: null };

  // ---------- Metin yardımcıları ----------
  var TR_MAP = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'i̇': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
  I.norm = function (s) {
    return String(s || '').toLocaleLowerCase('tr').replace(/i̇/g, 'i').replace(/[çğıöşüâîû]/g, function (c) { return TR_MAP[c]; })
      .replace(/[^a-z0-9]+/g, ' ').trim();
  };
  function levenshtein(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length, onceki = [], i, j;
    for (j = 0; j <= n; j++) onceki[j] = j;
    for (i = 1; i <= m; i++) {
      var simdiki = [i];
      for (j = 1; j <= n; j++) simdiki[j] = Math.min(onceki[j] + 1, simdiki[j - 1] + 1, onceki[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      onceki = simdiki;
    }
    return onceki[n];
  }
  /** 0..1 benzerlik. Türkçe karakter / büyük-küçük / noktalama farkı yok sayılır; "Cemil" ~ "Cemil Yılmaz" yüksek çıkar. */
  I.benzerlik = function (a, b) {
    var x = I.norm(a), y = I.norm(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    var sx = x.replace(/ /g, ''), sy = y.replace(/ /g, '');
    if (sx === sy) return 0.98;
    var oran = 1 - levenshtein(sx, sy) / Math.max(sx.length, sy.length);
    var tx = x.split(' '), ty = y.split(' ');
    var kisa = tx.length <= ty.length ? tx : ty, uzun = tx.length <= ty.length ? ty : tx;
    // "Buğra" ~ "Buğra Cemil": kısa isim uzun ismin baştaki kelimeleriyse (ad), soyadla eşleşme sayılmaz
    if (kisa.length < uzun.length && kisa.every(function (t, i) { return uzun[i] === t || I.benzerlik(uzun[i], t) >= 0.85 && i === 0 && t.length >= 4; })) oran = Math.max(oran, 0.9);
    // tek kelimelik kısa isimlerde 1 harf hata: "Yigit" ~ "Yiğt"
    if (Math.min(sx.length, sy.length) >= 4 && levenshtein(sx, sy) === 1) oran = Math.max(oran, 0.85);
    return oran;
  };
  var ESIK = 0.8;

  // ---------- Renk → durum ----------
  function renkSinifi(renk) {
    if (!renk) return 'SIYAH';
    if (renk.argb) {
      var h = String(renk.argb).slice(-6);
      var r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if (mx < 0.2 || d < 0.2) return 'SIYAH';
      var hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hue = (hue * 60 + 360) % 360;
      if (hue < 15 || hue >= 335) return 'KIRMIZI';
      if (hue < 65) return 'SARI';
      if (hue < 170) return 'YESIL';
      if (hue < 255) return 'MAVI';
      return 'MOR';
    }
    if (renk.theme === 9) return 'YESIL'; // Office temalarında "Vurgu 6" yeşildir
    return 'SIYAH';
  }

  // ---------- Hücre okuma ----------
  function hucreMetni(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return '';
    if (typeof v === 'object') {
      if (v.richText) return v.richText.map(function (r) { return r.text; }).join('');
      if (v.text !== undefined) return String(v.text);
      if (v.result !== undefined) return String(v.result);
      return '';
    }
    return String(v);
  }
  /** Hücreyi satırlara böler; her satırın rengi o satırdaki ilk görünen karakterin rengidir. */
  function hucreSatirlari(cell) {
    var v = cell.value, parcalar;
    var hucreRengi = cell.font && cell.font.color;
    if (v && typeof v === 'object' && v.richText) parcalar = v.richText.map(function (r) { return { t: r.text || '', renk: (r.font && r.font.color) || hucreRengi }; });
    else parcalar = [{ t: hucreMetni(v), renk: hucreRengi }];
    var satirlar = [], buf = '', renk = null;
    parcalar.forEach(function (p) {
      String(p.t).replace(/\r/g, '').split('\n').forEach(function (s, i) {
        if (i > 0) { satirlar.push({ metin: buf, renk: renk }); buf = ''; renk = null; }
        if (renk === null && s.trim()) renk = p.renk || {};
        buf += s;
      });
    });
    satirlar.push({ metin: buf, renk: renk });
    return satirlar.filter(function (s) { return s.metin.trim(); });
  }
  function hucreTarihi(v) {
    if (v instanceof Date) return v.getUTCFullYear() + '-' + String(v.getUTCMonth() + 1).padStart(2, '0') + '-' + String(v.getUTCDate()).padStart(2, '0');
    if (typeof v === 'number' && v > 20000 && v < 80000) return PT.T.msGun(Math.round((v - 25569) * 86400000));
    if (v && typeof v === 'object' && v.result !== undefined) return hucreTarihi(v.result);
    var m = String(hucreMetni(v)).trim().match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/);
    if (m) { var s = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); return PT.T.gecerli(s) ? s : null; }
    return null;
  }

  // ---------- Satır (iş) yorumlama ----------
  var KOD_RE = /^\s*((?:[A-Za-zÇĞİÖŞÜçğıöşü]{1,4}\s?\d+[A-Za-z]?)(?:\s*[&,\/+]\s*(?:[A-Za-zÇĞİÖŞÜçğıöşü]{1,4}\s?)?\d+[A-Za-z]?)*)\s*(?::\s*([\s\S]*))?$/;
  function kodNorm(k) { return String(k || '').replace(/\s+/g, '').toLocaleUpperCase('tr'); }
  var GUN_ADLARI = ['pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi', 'pazar'];
  /** "Batuhan", "Ali Rıza", "Yiğit K." gibi baş harfi büyük 1-3 kelime */
  function isimGibi(t) {
    t = t.trim();
    if (!t || t.length > 30) return false;
    var kel = t.split(/\s+/);
    if (kel.length > 3) return false;
    return kel.every(function (k) { return /^[A-ZÇĞİÖŞÜ][a-zçğıöşü'’]*\.?$/.test(k); });
  }
  /** "sahibi yok", "Sahibi Yok", "sahipsiz", "yok", "atanmadı", "?" ... = sorumlu yok */
  function sahipsizMi(t) {
    var n = I.norm(t);
    return !n ? /^\s*\?+\s*$/.test(t) : /^(sahibi? ?(yok|belli degil|belirsiz|bulunamadi)|sahipsiz|yok|atanmadi|atanacak|kimse|belirsiz|bos)$/.test(n);
  }
  /**
   * Bir iş satırını çözer. bilinen(ad) → sistemde (ad / takma ad) var mı.
   * Tire her yazılışta tanınır: "bla - Ali", "bla -Ali", "bla- Ali", "bla-Ali". Satırdaki SON tire esas alınır.
   * Tireden sonrası isim değilse (ör. "CHECK-VALFLER", "POMPA-1", "Kompresör-pompa bağlantısı") metnin parçası sayılır.
   */
  I.satirCoz = function (metin, bilinen) {
    bilinen = bilinen || function () { return false; };
    var s = String(metin || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var kod = '';
    var km = s.match(KOD_RE);
    if (km) {
      if (km[2] === undefined || !km[2].trim()) return null; // "P2:" / "P2" boş kod satırı
      kod = kodNorm(km[1]);
      s = km[2].trim();
    }
    var tamTanim = s, notlar = [], isimler = [], sahipsiz = false, zayif = false;
    function ayir(x) {
      var m = x.match(/^([\s\S]*\S)(\s*)[-–—](\s*)([^-–—]*)$/);
      if (!m || !m[4].trim()) return null;
      var p = m[4].trim(), bosluk = m[2].length > 0, ikiBosluk = bosluk && m[3].length > 0;
      if (sahipsizMi(p)) return { tanim: m[1], isimler: [], sahipsiz: true };
      p = p.replace(/[.\s]+$/, '');
      var tok = p.split(/\s*(?:,|;|\/|&|\+|\.(?=\s*\S)|\s+ve\s+)\s*/).map(function (t) { return t.trim(); }).filter(function (t) { return t; });
      if (!tok.length) return null;
      var hepsiBilinen = tok.every(bilinen);
      if (tok.every(function (t) { return bilinen(t) || isimGibi(t); })) return { tanim: m[1], isimler: tok, zayif: !bosluk && !hepsiBilinen };
      // " - batuhan" gibi küçük harfle yazılmış tek kelimelik adlar: olası kişi (kullanıcı "Kişi değil" diyebilir)
      if (ikiBosluk && tok.every(function (t) { return bilinen(t) || /^[a-zçğıöşü]{3,20}$/.test(t); })) return { tanim: m[1], isimler: tok, zayif: true };
      return null;
    }
    var k = ayir(s);
    if (k) { s = k.tanim; }
    var pm = s.match(/^([\s\S]*?)\s*\(([^()]+)\)\s*$/);
    if (pm && pm[1].trim()) { s = pm[1].trim(); notlar.push(pm[2].trim()); }
    if (!k) { k = ayir(s); if (k) s = k.tanim; }
    if (k) { isimler = k.isimler; sahipsiz = !!k.sahipsiz; zayif = !!k.zayif; }
    s = s.replace(/[\s\-–—,;:]+$/, '').trim();
    if (!s) return null;
    return { kod: kod, tanim: s, tamTanim: tamTanim, isimler: isimler, sahipsiz: sahipsiz, zayif: zayif, notlar: notlar };
  };
  function anlamSatirlari(metin, hedef) {
    String(metin || '').split(/\r?\n/).forEach(function (l) {
      var m = l.match(KOD_RE);
      if (m && m[2] !== undefined && m[2].trim()) hedef[kodNorm(m[1])] = m[2].trim();
    });
  }
  function kodSatiriMi(metin) {
    var l = String(metin || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
    return l.length > 0 && l.every(function (x) { var m = x.match(KOD_RE); return m && m[2] !== undefined; });
  }

  // ---------- Sistemdeki kişiler (ad, açıklama, takma ad) ----------
  function kisiSozlugu() {
    var adlar = {}; // norm -> [kisi]
    var ekle = function (ad, k) { var n = I.norm(ad); if (!n) return; adlar[n] = adlar[n] || []; if (adlar[n].indexOf(k) < 0) adlar[n].push(k); };
    S().aktifler(S().veri.kisiler).forEach(function (k) {
      ekle(k.ad, k);
      if (k.aciklama) ekle(k.ad + ' ' + k.aciklama, k);
      String(k.takmaAdlar || '').split(',').forEach(function (t) { if (t.trim()) ekle(t, k); });
    });
    return adlar;
  }

  // ---------- Çalışma sayfasını ayrıştır ----------
  function cizgiCift(cell, taraf) { return !!(cell && cell.border && cell.border[taraf] && cell.border[taraf].style === 'double'); }

  /**
   * Yerleşim otomatik bulunur: tarih sütunu (A, B, C veya D), yanındaki gün adı sütunu atlanır, sağındaki başlıklar ekipmandır.
   * Başlığın altındaki satır "P1: ..." satırlarından oluşuyorsa kod anlamı satırıdır. Tarih satırlarından sonra gelen,
   * tarihi olmayan satırlardaki işler "Planlanacak (tarihsiz)" olur.
   */
  I.sayfaAyristir = function (ws, bilinen) {
    if (ws.state && ws.state !== 'visible') return null;
    var T = PT.T, ts = S().tatilSet || {};
    var satirSay = Math.min(ws.rowCount, 3000);
    // 1) Tarih sütunu ve veri başlangıcı
    var tarihSutun = 0, veriBas = 0;
    for (var c0 = 1; c0 <= 4 && !tarihSutun; c0++) {
      var say = 0, ilk = 0;
      for (var r0 = 1; r0 <= Math.min(60, satirSay); r0++) if (hucreTarihi(ws.getRow(r0).getCell(c0).value)) { say++; if (!ilk) ilk = r0; }
      if (say >= 2 || (say === 1 && satirSay <= 3)) { tarihSutun = c0; veriBas = ilk; }
    }
    if (!tarihSutun || veriBas < 2) return null;
    var ilkVeri = ws.getRow(veriBas);
    var ilkEkp = tarihSutun + 1;
    var gunHucre = I.norm(hucreMetni(ilkVeri.getCell(ilkEkp).value));
    if (GUN_ADLARI.indexOf(gunHucre) >= 0 || (!gunHucre && GUN_ADLARI.indexOf(I.norm(hucreMetni(ws.getRow(veriBas + 1).getCell(ilkEkp).value))) >= 0)) ilkEkp++;
    // 2) Başlık ve kod anlamı satırları
    var sonSutun = ws.columnCount;
    function ekpHucreleri(r) { var l = []; for (var c = ilkEkp; c <= sonSutun; c++) { var m = hucreMetni(ws.getRow(r).getCell(c).value).trim(); if (m) l.push(m); } return l; }
    var anlamR = 0, basR = veriBas - 1;
    var ust = ekpHucreleri(veriBas - 1);
    if (ust.length && ust.every(kodSatiriMi) && veriBas >= 3) { anlamR = veriBas - 1; basR = veriBas - 2; }
    while (basR > 1 && !ekpHucreleri(basR).length) basR--;
    var basSatir = ws.getRow(basR), anlamSatir = anlamR ? ws.getRow(anlamR) : null;
    var ekipmanlar = [], grupNo = 0, grupAdi = '';
    for (var c = ilkEkp; c <= sonSutun; c++) {
      var bc = basSatir.getCell(c), baslik = hucreMetni(bc.value).replace(/\r/g, '');
      var oncekiSag = c > ilkEkp && (cizgiCift(basSatir.getCell(c - 1), 'right') || cizgiCift(ilkVeri.getCell(c - 1), 'right'));
      var yeniGrup = !ekipmanlar.length || cizgiCift(bc, 'left') || cizgiCift(ilkVeri.getCell(c), 'left') || oncekiSag;
      var satirlar = baslik.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
      if (!satirlar.length) continue;
      var anlamlar = {};
      anlamSatirlari(satirlar.slice(1).join('\n'), anlamlar);
      if (anlamSatir) anlamSatirlari(hucreMetni(anlamSatir.getCell(c).value), anlamlar);
      if (yeniGrup) { grupNo++; grupAdi = satirlar[0]; }
      ekipmanlar.push({ sutun: c, ad: satirlar[0], anlamlar: anlamlar, grup: grupAdi });
    }
    if (!ekipmanlar.length) return null;

    // 3) Satırları oku. Tarihli: anahtar -> günlük olaylar; tarihsiz: anahtar -> olaylar
    var olaylar = {}, tarihsizOlay = {}, ilkGun = null, sonGun = null, tarihsizSatir = 0;
    for (var rr = veriBas; rr <= satirSay; rr++) {
      var row = ws.getRow(rr), gun = hucreTarihi(row.getCell(tarihSutun).value);
      if (gun) { if (!ilkGun || gun < ilkGun) ilkGun = gun; if (!sonGun || gun > sonGun) sonGun = gun; }
      var satirVar = false;
      ekipmanlar.forEach(function (e) {
        hucreSatirlari(row.getCell(e.sutun)).forEach(function (sat) {
          var cz = I.satirCoz(sat.metin, bilinen);
          if (!cz) return;
          satirVar = true;
          var anahtar = e.sutun + '|' + cz.kod + '|' + I.norm(cz.tanim);
          var hedef = gun ? olaylar : tarihsizOlay;
          (hedef[anahtar] = hedef[anahtar] || []).push(Object.assign({ gun: gun, renk: renkSinifi(sat.renk), sutun: e.sutun }, cz));
        });
      });
      if (!gun && satirVar) tarihsizSatir++;
    }

    var isler = [];
    function ortak(g) {
      var sayac = {}, sira = [], notlar = [];
      g.forEach(function (x) { x.isimler.forEach(function (n) { if (!sayac[n]) { sayac[n] = 0; sira.push(n); } sayac[n]++; }); });
      g.forEach(function (x) { x.notlar.forEach(function (n) { if (notlar.indexOf(n) < 0) notlar.push(n); }); });
      return {
        sutun: g[0].sutun, kod: g[0].kod, tanim: g[0].tanim, tamTanim: g[0].tamTanim, isimler: sira, notlar: notlar,
        sahipsiz: g.every(function (x) { return !x.isimler.length; }) && g.some(function (x) { return x.sahipsiz; }),
        zayif: g.some(function (x) { return x.zayif; })
      };
    }
    Object.keys(olaylar).forEach(function (k) {
      var l = olaylar[k].sort(function (a, b) { return a.gun < b.gun ? -1 : a.gun > b.gun ? 1 : 0; });
      var grup = [];
      l.forEach(function (o) {
        var son = grup.length ? grup[grup.length - 1] : null;
        if (son && son.gun === o.gun) { son.isimler = son.isimler.concat(o.isimler); son.notlar = son.notlar.concat(o.notlar); return; }
        if (son) {
          var bosluk = false;
          for (var d = T.gunEkle(son.gun, 1); d < o.gun; d = T.gunEkle(d, 1)) if (T.calismaGunu(d, 'IS', ts)) { bosluk = true; break; }
          if (bosluk) { isler.push(tarihliIs(grup)); grup = []; }
        }
        grup.push(Object.assign({}, o));
      });
      if (grup.length) isler.push(tarihliIs(grup));
    });
    Object.keys(tarihsizOlay).forEach(function (k) {
      var g = tarihsizOlay[k], renkler = g.map(function (x) { return x.renk; });
      var durum = renkler.indexOf('YESIL') >= 0 ? 'BITTI' : renkler.indexOf('MAVI') >= 0 ? 'IPTAL' : renkler.indexOf('MOR') >= 0 ? 'ASKIDA' : renkler.indexOf('SARI') >= 0 ? 'DEVAM' : 'BASLANMADI';
      isler.push(Object.assign(ortak(g), { tarihsiz: true, baslangic: '', planBitis: '', gercekBitis: '', durum: durum, gunTipi: 'IS', sure: 1, gecikti: false }));
    });
    isler.sort(function (a, b) {
      return a.sutun - b.sutun || (a.tarihsiz ? 1 : 0) - (b.tarihsiz ? 1 : 0) || (a.baslangic < b.baslangic ? -1 : a.baslangic > b.baslangic ? 1 : 0) || (a.kod < b.kod ? -1 : a.kod > b.kod ? 1 : 0);
    });

    function tarihliIs(g) {
      var gunler = g.map(function (x) { return x.gun; });
      var renkler = g.map(function (x) { return x.renk; });
      var bas = gunler[0];
      var ilkKirmizi = null, sonYesil = null;
      g.forEach(function (x) { if (x.renk === 'KIRMIZI' && !ilkKirmizi) ilkKirmizi = x.gun; if (x.renk === 'YESIL') sonYesil = x.gun; });
      var sonRenk = renkler[renkler.length - 1];
      var durum = 'BASLANMADI', planBitis = gunler[gunler.length - 1], gercekBitis = '';
      if (sonYesil) { durum = 'BITTI'; gercekBitis = sonYesil; planBitis = ilkKirmizi && ilkKirmizi < sonYesil ? ilkKirmizi : sonYesil; }
      else if (sonRenk === 'MAVI') durum = 'IPTAL';
      else if (sonRenk === 'MOR') durum = 'ASKIDA';
      else {
        if (renkler.indexOf('SARI') >= 0) durum = 'DEVAM';
        if (ilkKirmizi) planBitis = ilkKirmizi;
      }
      var planGunleri = gunler.filter(function (d) { return d <= planBitis; });
      var gunTipi = planGunleri.some(function (d) { return !T.calismaGunu(d, 'IS', ts); }) ? 'TAKVIM' : 'IS';
      var sure = 0;
      for (var d = bas; d <= planBitis; d = T.gunEkle(d, 1)) if (T.calismaGunu(d, gunTipi, ts)) sure++;
      return Object.assign(ortak(g), { tarihsiz: false, baslangic: bas, planBitis: planBitis, gercekBitis: gercekBitis, durum: durum, gunTipi: gunTipi, sure: Math.max(1, sure), gecikti: !!ilkKirmizi });
    }

    // Kişi yazılışları (aynı normalize yazılış tek satır)
    var kisiMap = {};
    isler.forEach(function (x) {
      x.isimler.forEach(function (n) {
        var key = I.norm(n);
        var k = kisiMap[key] = kisiMap[key] || { ad: n, adet: 0, ornek: x.tanim, sutunlar: [], zayif: true, yazilislar: {} };
        k.adet++;
        k.yazilislar[n] = (k.yazilislar[n] || 0) + 1;
        if (k.sutunlar.indexOf(x.sutun) < 0) k.sutunlar.push(x.sutun);
        if (!x.zayif) k.zayif = false;
      });
    });
    var kisiler = Object.keys(kisiMap).map(function (key) {
      var k = kisiMap[key];
      k.ad = Object.keys(k.yazilislar).sort(function (a, b) { return k.yazilislar[b] - k.yazilislar[a]; })[0]; // en sık yazılış
      k.key = key;
      return k;
    }).sort(function (a, b) { return b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'); });
    ekipmanlar.forEach(function (e) { e.isSayisi = isler.filter(function (x) { return x.sutun === e.sutun; }).length; });
    return { sayfa: ws.name, ekipmanlar: ekipmanlar, isler: isler, kisiler: kisiler, ilkGun: ilkGun, sonGun: sonGun, tarihsizSatir: tarihsizSatir };
  };

  /** Tüm çalışma kitabı: görünür ve uygun yapıdaki sayfalar */
  I.ayristir = function (wb) {
    var sozluk = kisiSozlugu();
    var bilinen = function (t) { return !!sozluk[I.norm(t)]; };
    var sonuc = [];
    wb.eachSheet(function (ws) { var a = I.sayfaAyristir(ws, bilinen); if (a) sonuc.push(a); });
    return sonuc;
  };

  function basHarf(ad) { return String(ad).split(' ').map(function (w) { return w ? w.charAt(0).toLocaleUpperCase('tr') + w.slice(1) : w; }).join(' '); }

  // ---------- Eşleme önerileri ----------
  function enIyi(ad, adaylar) {
    var iyi = null, puan = 0;
    adaylar.forEach(function (a) { var p = I.benzerlik(ad, a); if (p > puan) { puan = p; iyi = a; } });
    return { ad: iyi, puan: puan };
  }
  I.ekipmanOner = function (ekipmanlar, mevcutlar) {
    var adlar = mevcutlar.map(function (e) { return e.ad; });
    return ekipmanlar.map(function (e) {
      var b = enIyi(e.ad, adlar);
      return { hedef: b.puan >= 0.85 ? b.ad : e.ad, aktar: e.isSayisi > 0 || !!b.ad, grup: e.grup, oneriPuan: b.puan };
    });
  };

  /**
   * Her Excel yazılışı için tahmin: {secim: {tip: kisi|yeni|satir|bos|degil|ise|'', id, i, ad, aciklama}, guven: kesin|tahmin|secim, neden}
   * Sıra: birebir ad / ad+açıklama / takma ad → benzer yazılış → Excel'de daha sık geçen benzer yazılış → yeni kişi.
   * Aynı isimde birden çok kişi varsa, o ekipmanın işlerinde sorumlu olan seçilir (tahmin); yine belirsizse seçim istenir.
   * ekpGecmis(sutun) → o sütunun eşlendiği ekipmanda sorumlu olmuş kişi id'leri.
   */
  I.kisiOner = function (kisiler, ekpGecmis) {
    var sozluk = kisiSozlugu();
    var aktifler = S().aktifler(S().veri.kisiler);
    var sonuc = [];
    function baglamla(adaylar, k) {
      var gecmis = {};
      k.sutunlar.forEach(function (s) { (ekpGecmis(s) || []).forEach(function (id) { gecmis[id] = true; }); });
      var l = adaylar.filter(function (a) { return gecmis[a.id]; });
      return l.length === 1 ? l[0] : null;
    }
    kisiler.forEach(function (k, i) {
      var tam = sozluk[I.norm(k.ad)] || [];
      if (tam.length === 1) {
        var neden = I.norm(tam[0].ad) === I.norm(k.ad) ? 'Aynı ad' : 'Takma ad / açıklama ile eşleşti';
        sonuc.push({ secim: { tip: 'kisi', id: tam[0].id }, guven: 'kesin', neden: neden });
        return;
      }
      if (tam.length > 1) {
        var b = baglamla(tam, k);
        if (b) sonuc.push({ secim: { tip: 'kisi', id: b.id }, guven: 'tahmin', neden: tam.length + ' kişi bu adda; bu ekipmanın işlerinde sorumlu olan seçildi' });
        else sonuc.push({ secim: { tip: '' }, guven: 'secim', neden: tam.length + ' kişi bu adda: ' + tam.map(S().kisiEtiket).join(' / ') });
        return;
      }
      // Benzer yazılış (ad, ad+açıklama, takma ad)
      var puanlar = aktifler.map(function (p) {
        var adlar = [p.ad].concat(p.aciklama ? [p.ad + ' ' + p.aciklama] : []).concat(String(p.takmaAdlar || '').split(',').filter(function (t) { return t.trim(); }));
        return { k: p, puan: Math.max.apply(null, adlar.map(function (a) { return I.benzerlik(k.ad, a); })) };
      }).filter(function (x) { return x.puan >= ESIK; }).sort(function (a, b) { return b.puan - a.puan; });
      if (puanlar.length) {
        var enUst = puanlar.filter(function (x) { return x.puan >= puanlar[0].puan - 0.03; }).map(function (x) { return x.k; });
        if (enUst.length === 1) { sonuc.push({ secim: { tip: 'kisi', id: enUst[0].id }, guven: 'tahmin', neden: 'Benzer yazılış (%' + Math.round(puanlar[0].puan * 100) + '): ' + S().kisiEtiket(enUst[0]) }); return; }
        var bb = baglamla(enUst, k);
        if (bb) { sonuc.push({ secim: { tip: 'kisi', id: bb.id }, guven: 'tahmin', neden: 'Benzer yazılış; bu ekipmanın işlerinde sorumlu olan seçildi' }); return; }
        sonuc.push({ secim: { tip: '' }, guven: 'secim', neden: 'Birden çok benzer kişi: ' + enUst.map(S().kisiEtiket).join(' / ') });
        return;
      }
      // Excel'de daha sık geçen benzer yazılış
      var onceki = enIyi(k.ad, kisiler.slice(0, i).map(function (x) { return x.ad; }));
      if (onceki.puan >= ESIK) {
        var j = kisiler.findIndex(function (x) { return x.ad === onceki.ad; });
        sonuc.push({ secim: { tip: 'satir', i: j }, guven: 'tahmin', neden: '"' + onceki.ad + '" ile aynı kişi olabilir (%' + Math.round(onceki.puan * 100) + ')' });
        return;
      }
      sonuc.push({
        secim: { tip: 'yeni', ad: basHarf(k.ad), aciklama: '' }, guven: 'tahmin',
        neden: k.zayif ? 'Olası kişi adı (boşluksuz tire veya küçük harf). Kişi değilse "Kişi değil" seçin.' : 'Sistemde yok; yeni kişi oluşturulacak'
      });
    });
    return sonuc;
  };

  // ---------- Arayüz ----------
  function mevcutEkipman(ad) { var n = I.norm(ad); return S().aktifler(S().veri.ekipmanlar).find(function (e) { return I.norm(e.ad) === n; }); }
  function rozet(tip, metin, baslik) { return '<span class="ia-rozet ia-' + tip + '"' + (baslik ? ' title="' + PT.esc(baslik) + '"' : '') + '>' + PT.esc(metin) + '</span>'; }

  function ciz(kap) {
    kap.innerHTML = '<p class="soluk aciklama">Elle tutulan eski Excel\'i sisteme aktarır. Yerleşim otomatik bulunur (tarih sütunu A veya B, üstte ekipman başlıkları); ' +
      'tarih satırlarının altındaki tarihsiz maddeler "Planlanacak" iş olur. Dosya tarayıcıda okunur; kaydetmeden önce tahminleri kontrol edip değiştirebilirsiniz. ' +
      'Aktarımdan hemen önce sunucu otomatik Drive yedeği alır.</p>' +
      '<div class="tanim-ust"><input type="file" id="iaDosya" accept=".xlsx"><select id="iaSayfa" class="gizli" style="width:220px"></select><span class="soluk" id="iaBilgi"></span></div>' +
      '<div id="iaIcerik"></div>';
    PT.$('#iaDosya', kap).onchange = function () {
      var f = this.files[0];
      if (!f) return;
      var oku = new Promise(function (coz, red) { var r = new FileReader(); r.onload = function () { coz(r.result); }; r.onerror = function () { red({ mesaj: 'Dosya okunamadı.' }); }; r.readAsArrayBuffer(f); });
      PT.UI.islemle('Excel okunuyor...', Promise.all([PT.Excel.kutuphane(), oku]).then(function (r) {
        var wb = new r[0].Workbook();
        return wb.xlsx.load(r[1]).then(function () { return I.ayristir(wb); }, function () { throw { mesaj: 'Dosya .xlsx olarak açılamadı.' }; });
      })).then(function (sayfalar) {
        if (!sayfalar.length) { PT.UI.toast('Bu dosyada tanınan formatta görünür sayfa bulunamadı (bir sütunda tarihler, üstünde ekipman başlıkları olmalı).', 'hata', 8000); return; }
        var sec = PT.$('#iaSayfa', kap);
        sec.innerHTML = sayfalar.map(function (s, i) { return '<option value="' + i + '">' + PT.esc(s.sayfa) + '</option>'; }).join('');
        sec.classList.toggle('gizli', sayfalar.length < 2);
        sec.onchange = function () { baslat(kap, sayfalar[+sec.value]); };
        baslat(kap, sayfalar[0]);
      }).catch(function () { });
    };
    if (I.durum) icerikCiz(kap);
  }

  /** Excel sütununun eşlendiği mevcut ekipmanda sorumlu olmuş kişiler */
  function ekpGecmisi(sutun) {
    var e = I.durum.ekp.find(function (x) { return x.sutun === sutun; });
    var me = e && mevcutEkipman(e.hedef);
    if (!me) return [];
    var l = {};
    S().veri.isler.forEach(function (x) { if (String(x.ekipmanId) === String(me.id)) PT.idListe(x.sorumlular).forEach(function (id) { l[id] = true; }); });
    return Object.keys(l);
  }

  function baslat(kap, a) {
    var ekpOneri = I.ekipmanOner(a.ekipmanlar, S().aktifler(S().veri.ekipmanlar));
    I.durum = {
      a: a,
      ekp: a.ekipmanlar.map(function (e, i) { return Object.assign({}, e, ekpOneri[i]); }),
      isler: a.isler.map(function (x, i) { return Object.assign({}, x, { no: i, secili: true, sorumluOzel: null }); }),
      ilkKontrol: true, sadeceSorunlu: false
    };
    var oneri = I.kisiOner(a.kisiler, ekpGecmisi);
    I.durum.kisi = a.kisiler.map(function (k, i) { return Object.assign({}, k, oneri[i], { hatirla: true }); });
    icerikCiz(kap);
  }

  /** Bir yazılışın son hâli (satır referansları izlenir): {tip:'kisi',id} | {tip:'yeni',i} | bos | degil | ise | '' (seçim gerekli) */
  function coz(i, derinlik) {
    var k = I.durum.kisi[i], s = k.secim;
    if ((derinlik || 0) > 20) return { tip: '' };
    if (s.tip === 'satir') return coz(s.i, (derinlik || 0) + 1);
    if (s.tip === 'yeni') return { tip: 'yeni', i: i };
    return s;
  }
  function kisiIndeksi(ad) { var n = I.norm(ad); return I.durum.kisi.findIndex(function (k) { return k.key === n; }); }
  function degerEtiket(v) {
    if (v.indexOf('k:') === 0) { var k = S().kisiMap[v.slice(2)]; return k ? S().kisiAdi(k) : v; }
    if (v.indexOf('y:') === 0) { var y = I.durum.kisi[+v.slice(2)]; return y ? y.secim.ad + (y.secim.aciklama ? ' (' + y.secim.aciklama + ')' : '') + ' (yeni)' : v; }
    return v;
  }

  function hesapla() {
    var d = I.durum;
    var ekpBySutun = {};
    d.ekp.forEach(function (e) { ekpBySutun[e.sutun] = e; });
    var mevcutIsler = S().veri.isler;
    d.isler.forEach(function (x) {
      var e = ekpBySutun[x.sutun];
      x.ekpAktar = e.aktar;
      x.ekpHedef = e.hedef;
      var degerler = [], eksik = false, kisiDegil = false, tahmin = false;
      x.isimler.forEach(function (n) {
        var i = kisiIndeksi(n), r = coz(i);
        if (d.kisi[i].guven === 'tahmin' || d.kisi[i].guven === 'secim') tahmin = true;
        if (r.tip === 'kisi') degerler.push('k:' + r.id);
        else if (r.tip === 'yeni') degerler.push('y:' + r.i);
        else if (r.tip === 'degil') kisiDegil = true;
        else if (r.tip === 'ise' || r.tip === '') eksik = true;
      });
      if (x.sorumluOzel) { degerler = x.sorumluOzel.slice(); eksik = false; }
      x.degerler = degerler.filter(function (v, j, l) { return l.indexOf(v) === j; });
      x.eksik = eksik;
      x.kontrol = tahmin && !x.sorumluOzel;
      if (!x.tanimElle) x.tanimGoster = kisiDegil ? x.tamTanim : x.tanim;
      var me = mevcutEkipman(e.hedef);
      x.mevcut = !!me && mevcutIsler.some(function (m) {
        return String(m.ekipmanId) === String(me.id) && kodNorm(m.kod) === x.kod && I.norm(m.tanim) === I.norm(x.tanimGoster) && (m.baslangicTipi === 'YOK') === !!x.tarihsiz;
      });
    });
    if (d.ilkKontrol) { d.isler.forEach(function (x) { if (x.mevcut) x.secili = false; }); d.ilkKontrol = false; }
  }

  var GUVEN = {
    kesin: ['mevcut', '🟢 Kesin'], tahmin: ['birlesik', '🟡 Tahmin'], secim: ['hata', '🔴 Seçim gerekli'], elle: ['yeni', '🔵 Elle seçildi']
  };

  function kisiSecenekleri(k, i) {
    var d = I.durum, s = k.secim;
    var sec = function (v) { var cur = s.tip === 'kisi' ? 'k:' + s.id : s.tip === 'satir' ? 's:' + s.i : s.tip; return cur === v ? ' selected' : ''; };
    var h = s.tip === '' ? '<option value="" selected>— Seçin —</option>' : '';
    h += '<optgroup label="Sistemdeki kişiler">' + S().sirali(S().aktifler(S().veri.kisiler)).map(function (p) {
      return '<option value="k:' + p.id + '"' + sec('k:' + p.id) + '>' + PT.esc(S().kisiEtiket(p)) + '</option>';
    }).join('') + '</optgroup>';
    var yeniler = d.kisi.map(function (x, j) { return j !== i && x.secim.tip === 'yeni' ? '<option value="s:' + j + '"' + sec('s:' + j) + '>= Yeni: ' + PT.esc(x.secim.ad) + (x.secim.aciklama ? ' (' + PT.esc(x.secim.aciklama) + ')' : '') + ' (aynı kişi)</option>' : ''; }).join('');
    h += '<optgroup label="Yeni kişi"><option value="yeni"' + sec('yeni') + '>＋ Yeni kişi oluştur</option>' + yeniler + '</optgroup>';
    h += '<optgroup label="Diğer"><option value="bos"' + sec('bos') + '>Boş bırak (sorumlu yok)</option>' +
      '<option value="degil"' + sec('degil') + '>Kişi değil (tanıma geri ekle)</option>' +
      '<option value="ise"' + sec('ise') + '>İşe göre seçeceğim</option></optgroup>';
    return h;
  }

  function icerikCiz(kap) {
    var d = I.durum, a = d.a;
    hesapla();
    PT.$('#iaBilgi', kap).textContent = '"' + a.sayfa + '": ' + (a.ilkGun ? PT.T.tr(a.ilkGun) + ' – ' + PT.T.tr(a.sonGun) + ', ' : '') + a.ekipmanlar.length + ' ekipman, ' +
      a.isler.length + ' iş' + (a.tarihsizSatir ? ' (' + a.isler.filter(function (x) { return x.tarihsiz; }).length + ' tarihsiz)' : '') + ', ' + a.kisiler.length + ' farklı isim';
    var ekpAdlari = S().aktifler(S().veri.ekipmanlar).map(function (e) { return e.ad; });

    var h = '<datalist id="iaEkpListe">' + ekpAdlari.map(function (x) { return '<option value="' + PT.esc(x) + '">'; }).join('') + '</datalist>';

    // 1) Ekipmanlar
    h += '<h3 class="ia-baslik">1. Ekipmanlar</h3><p class="soluk">Excel sütununu mevcut bir ekipmana bağlayın (listeden seçin) ya da yeni ad yazın. Grup yalnızca yeni ekipmanlarda kullanılır.</p>' +
      '<table class="tanim-tablo ia-tablo"><thead><tr><th style="width:60px">Aktar</th><th>Excel başlığı</th><th style="width:70px">İş</th><th>Sistemdeki ekipman</th><th style="width:110px"></th><th>Grup (yeni ise)</th><th>Kod anlamları</th></tr></thead><tbody>' +
      d.ekp.map(function (e, i) {
        var me = mevcutEkipman(e.hedef);
        var r = !e.aktar ? rozet('yok', 'Alınmayacak') : me ? rozet('mevcut', e.oneriPuan < 1 && I.norm(e.hedef) !== I.norm(e.ad) ? 'Mevcut (benzer)' : 'Mevcut') : rozet('yeni', 'Yeni eklenecek');
        var an = Object.keys(e.anlamlar).map(function (k) { return k + ': ' + e.anlamlar[k]; }).join(' · ');
        return '<tr data-i="' + i + '"><td><label class="anahtar"><input type="checkbox" data-ekp-aktar' + (e.aktar ? ' checked' : '') + '><span></span></label></td>' +
          '<td>' + PT.esc(e.ad) + '</td><td>' + e.isSayisi + '</td>' +
          '<td><input type="text" list="iaEkpListe" data-ekp-hedef value="' + PT.esc(e.hedef) + '"></td><td>' + r + '</td>' +
          '<td><input type="text" data-ekp-grup value="' + PT.esc(e.grup) + '"' + (me ? ' disabled' : '') + '></td><td class="soluk">' + PT.esc(an) + '</td></tr>';
      }).join('') + '</tbody></table>';

    // 2) Kişiler
    var say = { kesin: 0, tahmin: 0, secim: 0, elle: 0 };
    d.kisi.forEach(function (k) { say[k.guven]++; });
    h += '<h3 class="ia-baslik">2. Kişiler (sorumlular)</h3><p class="soluk">Her yazılış için bir tahmin yaptım; nedeni yanında yazıyor. Değiştirmek için listeden seçin: ' +
      'sistemdeki bir kişi, yeni kişi, başka bir yazılışla <b>aynı yeni kişi</b>, <b>boş bırak</b> (sorumlusuz), <b>kişi değil</b> (tireden sonrası tanımın parçası) ya da <b>işe göre</b> (aşağıda her iş için ayrı seçilir). ' +
      '"Hatırla" işaretliyse yazılış o kişinin takma adı olarak kaydedilir; bir dahaki aktarımda kesin eşleşir. "- sahibi yok" gibi yazılışlar zaten sorumlusuz sayıldı.</p>' +
      '<p class="ia-sayac">' + rozet('mevcut', say.kesin + ' kesin') + ' ' + rozet('birlesik', say.tahmin + ' tahmin') + ' ' + rozet('hata', say.secim + ' seçim gerekli') + ' ' + rozet('yeni', say.elle + ' elle') + '</p>' +
      (d.kisi.length ? '<table class="tanim-tablo ia-tablo ia-kisiler"><thead><tr><th>Excel\'deki yazılış</th><th style="width:60px">İş</th><th style="width:320px">Eşleme</th><th>Tahmin / neden</th><th style="width:80px">Hatırla</th></tr></thead><tbody>' +
        d.kisi.map(function (k, i) {
          var r = coz(i), g = GUVEN[k.guven];
          var yeniAlan = k.secim.tip === 'yeni' ? '<div class="ia-yeni-alan"><input type="text" data-yeni-ad value="' + PT.esc(k.secim.ad) + '" placeholder="Ad">' +
            '<input type="text" data-yeni-aciklama value="' + PT.esc(k.secim.aciklama || '') + '" placeholder="Açıklama (soyad / birim)"></div>' : '';
          var hedefAd = r.tip === 'kisi' ? S().kisiMap[r.id] && S().kisiMap[r.id].ad : r.tip === 'yeni' ? d.kisi[r.i].secim.ad : '';
          var zatenTakma = r.tip === 'kisi' && S().kisiMap[r.id] && String(S().kisiMap[r.id].takmaAdlar || '').split(',').some(function (t) { return I.norm(t) === k.key; });
          var hatirlaGoster = (r.tip === 'kisi' || r.tip === 'yeni') && I.norm(hedefAd) !== k.key && !zatenTakma;
          var yazilis = Object.keys(k.yazilislar);
          return '<tr data-i="' + i + '" class="ia-g-' + k.guven + '"><td title="Örnek iş: ' + PT.esc(k.ornek) + '">' + PT.esc(k.ad) +
            (yazilis.length > 1 ? '<div class="soluk ia-not">' + PT.esc(yazilis.join(' · ')) + '</div>' : '') + '</td><td>' + k.adet + '</td>' +
            '<td><select data-kisi-secim>' + kisiSecenekleri(k, i) + '</select>' + yeniAlan + '</td>' +
            '<td>' + rozet(g[0], g[1]) + ' <span class="soluk ia-neden">' + PT.esc(k.neden || '') + '</span></td>' +
            '<td>' + (hatirlaGoster ? '<label class="anahtar" title="Bu yazılışı takma ad olarak kaydet"><input type="checkbox" data-kisi-hatirla' + (k.hatirla ? ' checked' : '') + '><span></span></label>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="soluk">Excel\'de kişi adı bulunamadı ("Tanım - Ad" biçimi).</p>');

    // 3) İşler
    var aktarilacak = d.isler.filter(function (x) { return x.secili && x.ekpAktar; });
    var mevcutSay = d.isler.filter(function (x) { return x.mevcut; }).length;
    var eksikSay = aktarilacak.filter(function (x) { return x.eksik; }).length;
    h += '<h3 class="ia-baslik">3. İşler</h3><p class="soluk">Aynı sütunda art arda günlerde tekrar eden satırlar tek iş yapıldı. Durum yazı renginden okundu (yeşil Bitti, kırmızı gecikmiş, sarı Devam, mavi İptal, mor Askıda). ' +
      'Sorumluyu tek bir iş için değiştirmek isterseniz sorumlu hücresine tıklayın. ' +
      (mevcutSay ? '<b>' + mevcutSay + '</b> iş sistemde zaten var (aynı ekipman + kod + tanım); bunlar seçilmedi. ' : '') + '</p>' +
      '<div class="tanim-ust"><button class="btn kucuk" data-hepsi="1">Tümünü seç</button><button class="btn kucuk" data-hepsi="0">Hiçbirini seçme</button>' +
      '<label class="satir-secim"><input type="checkbox" id="iaBitenler" checked> Bitti işleri dahil</label>' +
      '<label class="satir-secim"><input type="checkbox" id="iaSorunlu"' + (d.sadeceSorunlu ? ' checked' : '') + '> Sadece kontrol gerekenler</label></div>' +
      '<div class="ia-is-kap"><table class="liste ia-isler"><thead><tr><th style="width:36px"></th><th class="k-ekp">Ekipman</th><th style="width:70px">Kod</th><th>Tanım</th><th style="width:190px">Sorumlu</th>' +
      '<th class="k-tarih">Başlangıç</th><th class="k-tarih">Plan bitiş</th><th style="width:80px">Süre</th><th style="width:130px">Durum</th></tr></thead><tbody>' +
      d.isler.map(function (x) {
        if (d.sadeceSorunlu && !x.eksik && !x.kontrol) return '';
        var pasif = !x.ekpAktar;
        var sor = x.eksik ? rozet('hata', 'Sorumlu seçin') : x.degerler.length ? PT.esc(x.degerler.map(degerEtiket).join(', ')) : '<span class="soluk">sahibi yok</span>';
        return '<tr data-no="' + x.no + '" class="' + (pasif ? 'ia-pasif' : '') + (x.eksik ? ' ia-eksik' : x.kontrol ? ' ia-kontrol' : '') + '"><td><input type="checkbox" data-is-sec' + (x.secili && !pasif ? ' checked' : '') + (pasif ? ' disabled' : '') + '></td>' +
          '<td class="k-ekp">' + PT.esc(x.ekpHedef) + '</td><td>' + PT.esc(x.kod) + '</td>' +
          '<td><input type="text" data-is-tanim value="' + PT.esc(x.tanimGoster) + '">' + (x.mevcut ? ' ' + rozet('yok', 'Sistemde var') : '') +
          (x.notlar.length ? '<div class="soluk ia-not" title="İşe not olarak eklenecek">Not: ' + PT.esc(x.notlar.join('; ')) + '</div>' : '') + '</td>' +
          '<td><button type="button" class="btn kucuk ia-sorumlu" data-is-sorumlu title="Bu iş için sorumluları değiştir">' + sor + (x.sorumluOzel ? ' ✎' : '') + '</button></td>' +
          (x.tarihsiz ? '<td colspan="2"><span class="tarihsiz">Planlanacak (tarih yok)</span></td><td></td>' :
            '<td class="k-tarih">' + PT.T.tr(x.baslangic) + '</td><td class="k-tarih">' + PT.T.tr(x.planBitis) + (x.gecikti ? ' <span class="kayma ileri">gecikmiş</span>' : '') + '</td>' +
            '<td>' + x.sure + ' ' + (x.gunTipi === 'IS' ? 'iş g.' : 'takv. g.') + '</td>') +
          '<td><select data-is-durum>' + PT.DURUM_SIRA.map(function (k) { return '<option value="' + k + '"' + (k === x.durum ? ' selected' : '') + '>' + PT.esc(PT.DURUM[k].ad) + '</option>'; }).join('') + '</select></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="ia-alt"><span id="iaOzet"></span><button class="btn birincil" id="iaKaydet">İçe Aktar</button></div>';

    var ic = PT.$('#iaIcerik', kap);
    var kaydirma = ic.querySelector('.ia-is-kap') ? ic.querySelector('.ia-is-kap').scrollTop : 0;
    var sayfaKaydirma = window.scrollY;
    ic.innerHTML = h;
    if (ic.querySelector('.ia-is-kap')) ic.querySelector('.ia-is-kap').scrollTop = kaydirma;
    window.scrollTo(0, sayfaKaydirma);
    ozetYaz(kap);
    olaylar(kap);
  }

  /** Aktarımı engelleyen durumlar */
  function engeller() {
    var d = I.durum, l = [];
    var sec = d.isler.filter(function (x) { return x.secili && x.ekpAktar; });
    var eksik = sec.filter(function (x) { return x.eksik; }).length;
    if (eksik) l.push(eksik + ' işte sorumlu seçimi gerekli');
    var bosAd = d.kisi.some(function (k) { return k.secim.tip === 'yeni' && !String(k.secim.ad || '').trim(); });
    if (bosAd) l.push('yeni kişi adı boş');
    return l;
  }

  function ozetYaz(kap) {
    var d = I.durum;
    var aktarilacak = d.isler.filter(function (x) { return x.secili && x.ekpAktar; });
    var p = yukHazirla(), e = engeller();
    PT.$('#iaOzet', kap).innerHTML = '<b>' + aktarilacak.length + '</b> iş aktarılacak · yeni ekipman: <b>' + p.ekipmanlar.length + '</b> · yeni kişi: <b>' + p.kisiler.length + '</b>' +
      (p.takmaAdlar.length ? ' · takma ad: <b>' + p.takmaAdlar.length + '</b>' : '') +
      (e.length ? ' · <span class="hata-metin">⚠ ' + PT.esc(e.join(', ')) + '</span>' : '');
    PT.$('#iaKaydet', kap).disabled = !aktarilacak.length || e.length > 0;
  }

  function olaylar(kap) {
    var d = I.durum, ic = PT.$('#iaIcerik', kap);
    var yeniden = function () { icerikCiz(kap); };
    ic.onchange = function (e) {
      var t = e.target, tr = t.closest('tr');
      if (t.matches('[data-ekp-aktar]')) { d.ekp[+tr.dataset.i].aktar = t.checked; return yeniden(); }
      if (t.matches('[data-ekp-hedef]')) { d.ekp[+tr.dataset.i].hedef = t.value.trim() || d.ekp[+tr.dataset.i].ad; return yeniden(); }
      if (t.matches('[data-ekp-grup]')) { d.ekp[+tr.dataset.i].grup = t.value.trim(); return; }
      if (t.matches('[data-kisi-secim]')) {
        var k = d.kisi[+tr.dataset.i], v = t.value;
        if (v.indexOf('k:') === 0) k.secim = { tip: 'kisi', id: v.slice(2) };
        else if (v.indexOf('s:') === 0) k.secim = { tip: 'satir', i: +v.slice(2) };
        else if (v === 'yeni') k.secim = { tip: 'yeni', ad: basHarf(k.ad), aciklama: '' };
        else k.secim = { tip: v };
        k.guven = v ? 'elle' : 'secim';
        // Bu yeni kişiye bağlı diğer yazılışlar artık geçersizse seçim istenir
        d.kisi.forEach(function (x) { if (x.secim.tip === 'satir' && d.kisi[x.secim.i].secim.tip !== 'yeni' && d.kisi[x.secim.i].secim.tip !== 'satir') { x.secim = { tip: '' }; x.guven = 'secim'; x.neden = 'Bağlı olduğu yeni kişi kaldırıldı'; } });
        return yeniden();
      }
      if (t.matches('[data-yeni-ad]')) { d.kisi[+tr.dataset.i].secim.ad = t.value.trim(); d.kisi[+tr.dataset.i].guven = 'elle'; return yeniden(); }
      if (t.matches('[data-yeni-aciklama]')) { d.kisi[+tr.dataset.i].secim.aciklama = t.value.trim(); return yeniden(); }
      if (t.matches('[data-kisi-hatirla]')) { d.kisi[+tr.dataset.i].hatirla = t.checked; return ozetYaz(kap); }
      if (t.matches('[data-is-sec]')) { isBul(tr).secili = t.checked; return ozetYaz(kap); }
      if (t.matches('[data-is-tanim]')) { var x = isBul(tr); x.tanimGoster = t.value.trim() || x.tanimGoster; x.tanimElle = true; return; }
      if (t.matches('[data-is-durum]')) { isBul(tr).durum = t.value; return; }
      if (t.id === 'iaBitenler') { d.isler.forEach(function (x) { if (x.durum === 'BITTI' && !x.mevcut) x.secili = t.checked; }); return yeniden(); }
      if (t.id === 'iaSorunlu') { d.sadeceSorunlu = t.checked; return yeniden(); }
    };
    ic.onclick = function (e) {
      var b = e.target.closest('[data-hepsi]');
      if (b) { d.isler.forEach(function (x) { x.secili = b.dataset.hepsi === '1'; }); return yeniden(); }
      var sb = e.target.closest('[data-is-sorumlu]');
      if (sb) return isSorumluSec(kap, sb, isBul(sb.closest('tr')));
      if (e.target.closest('#iaKaydet')) gonder(kap);
    };
    function isBul(tr) { return d.isler[+tr.dataset.no]; }
  }

  /** Tek bir işin sorumlularını elle seçme (boş bırakılabilir) */
  function isSorumluSec(kap, btn, x) {
    var d = I.durum;
    var secenekler = S().sirali(S().aktifler(S().veri.kisiler)).map(function (p) { return { deger: 'k:' + p.id, etiket: S().kisiEtiket(p) }; })
      .concat(d.kisi.map(function (k, i) { return k.secim.tip === 'yeni' ? { deger: 'y:' + i, etiket: k.secim.ad + (k.secim.aciklama ? ' (' + k.secim.aciklama + ')' : '') + ' (yeni)' } : null; }).filter(Boolean));
    var dugme = document.createElement('button');
    dugme.className = 'gizli';
    document.body.appendChild(dugme);
    var secim = PT.UI.cokluSecim(dugme, {
      baslik: 'Sorumlular', secili: x.degerler, secenekler: function () { return secenekler; },
      degisti: function (v) { x.sorumluOzel = v.slice(); }
    });
    var r = btn.getBoundingClientRect();
    dugme.getBoundingClientRect = function () { return r; };
    dugme.click();
    // Menü kapanınca tabloyu yenile
    var bekle = setInterval(function () {
      if (!document.querySelector('.coklu-panel')) { clearInterval(bekle); dugme.remove(); if (x.sorumluOzel) icerikCiz(kap); }
    }, 150);
    return secim;
  }

  /** Sunucuya gidecek veri */
  function yukHazirla() {
    var d = I.durum;
    var ekipmanlar = [], ekpRef = {}, kisiler = [], kisiEklendi = {}, kodlar = [], kodVar = {}, takmaAdlar = [], takmaVar = {};
    function ekpId(e) {
      var me = mevcutEkipman(e.hedef);
      if (me) return String(me.id);
      var n = I.norm(e.hedef);
      if (!ekpRef[n]) { ekpRef[n] = 'y:' + (ekipmanlar.length + 1); ekipmanlar.push({ ref: ekpRef[n], ad: e.hedef, grup: e.grup }); }
      return ekpRef[n];
    }
    function kisiRef(v) {
      if (v.indexOf('k:') === 0) return v.slice(2);
      var i = +v.slice(2), ref = 'k:' + i;
      if (!kisiEklendi[ref]) { kisiEklendi[ref] = true; kisiler.push({ ref: ref, ad: d.kisi[i].secim.ad, aciklama: d.kisi[i].secim.aciklama || '' }); }
      return ref;
    }
    var ekpBySutun = {};
    d.ekp.forEach(function (e) { ekpBySutun[e.sutun] = e; });
    var kullanilan = {};
    var isler = d.isler.filter(function (x) { return x.secili && x.ekpAktar; }).map(function (x) {
      var e = ekpBySutun[x.sutun], id = ekpId(e);
      if (x.kod && !kodVar[id + '|' + x.kod]) { kodVar[id + '|' + x.kod] = true; kodlar.push({ ekipmanId: id, kod: x.kod, anlam: e.anlamlar[x.kod] || '' }); }
      x.isimler.forEach(function (n) { kullanilan[kisiIndeksi(n)] = true; });
      return {
        ekipmanId: id, kod: x.kod, tanim: x.tanimGoster, sorumlular: x.degerler.map(kisiRef),
        sure: x.sure, gunTipi: x.gunTipi, baslangicTipi: x.tarihsiz ? 'YOK' : 'TARIH', baslangic: x.tarihsiz ? '' : x.baslangic, durum: x.durum,
        gercekBitis: x.durum === 'BITTI' ? (x.gercekBitis || x.planBitis || '') : '', notlar: x.notlar
      };
    });
    // Takma adlar: "Hatırla" işaretli ve hedef addan farklı yazılışlar
    d.kisi.forEach(function (k, i) {
      if (!kullanilan[i] || !k.hatirla) return;
      var r = coz(i), hedef, hedefAd, takmalar = '';
      if (r.tip === 'kisi' && S().kisiMap[r.id]) { hedef = r.id; hedefAd = S().kisiMap[r.id].ad; takmalar = S().kisiMap[r.id].takmaAdlar || ''; }
      else if (r.tip === 'yeni') { hedef = kisiRef('y:' + r.i); hedefAd = d.kisi[r.i].secim.ad; }
      else return;
      var zaten = String(takmalar).split(',').some(function (t) { return I.norm(t) === k.key; });
      Object.keys(k.yazilislar).forEach(function (y) {
        var anahtar = hedef + '|' + I.norm(y);
        if (I.norm(y) === I.norm(hedefAd) || zaten || takmaVar[anahtar]) return;
        takmaVar[anahtar] = true;
        takmaAdlar.push({ kisi: hedef, ad: y });
      });
    });
    // Seçili ekipmanların başlıktaki kod anlamları da eklensin (iş olmasa bile)
    d.ekp.forEach(function (e) {
      if (!e.aktar) return;
      var id = null;
      Object.keys(e.anlamlar).forEach(function (k) {
        id = id || ekpId(e);
        if (!kodVar[id + '|' + k]) { kodVar[id + '|' + k] = true; kodlar.push({ ekipmanId: id, kod: k, anlam: e.anlamlar[k] }); }
      });
    });
    return { ekipmanlar: ekipmanlar, kisiler: kisiler, kodlar: kodlar, takmaAdlar: takmaAdlar, isler: isler };
  }
  I.yukHazirla = yukHazirla;

  function gonder(kap) {
    var p = yukHazirla();
    if (!p.isler.length || engeller().length) return;
    var tarihsiz = p.isler.filter(function (x) { return x.baslangicTipi === 'YOK'; }).length;
    PT.UI.onay('İçe aktarılsın mı?', '<b>' + p.isler.length + '</b> iş' + (tarihsiz ? ' (' + tarihsiz + ' tarihsiz)' : '') + ', <b>' + p.ekipmanlar.length + '</b> yeni ekipman, <b>' + p.kisiler.length +
      '</b> yeni kişi, <b>' + p.takmaAdlar.length + '</b> takma ad ve <b>' + p.kodlar.length + '</b> kod anlamı (zaten tanımlı olanlar atlanır) eklenecek.<br>Aktarımdan önce Drive\'a otomatik yedek alınır.', 'İçe Aktar')
      .then(function (ok) {
        if (!ok) return;
        return PT.UI.islemle('İçe aktarılıyor...', API.istek('iceAktar', p)).then(function (y) {
          var o = y.ozet || {};
          PT.UI.toast('İçe aktarıldı: ' + o.is + ' iş, ' + o.ekipman + ' ekipman, ' + o.kisi + ' kişi, ' + o.kod + ' kod, ' + o.not + ' not' + (o.takmaAd ? ', ' + o.takmaAd + ' takma ad' : '') + '.', 'basari', 8000);
          if (y.uyari) PT.UI.toast(y.uyari, 'uyari', 8000);
          I.durum = null;
          return S().yenile().then(function () { ciz(kap); });
        });
      }).catch(function () { });
  }

  PT.IceAktar = I;
  if (PT.Tanimlar && PT.Tanimlar.ekSekmeler) PT.Tanimlar.ekSekmeler.iceaktar = { ciz: ciz };
})(window.PT);
