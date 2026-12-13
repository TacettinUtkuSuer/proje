/**
 * Excel'den İçe Aktar — elle tutulan eski yönetici Excel'ini ("MMU Günlük Takip Planı") sisteme alır.
 * Tanımlar ekranında "Excel'den İçe Aktar" sekmesi.
 *
 * Akış: dosya seç → ayrıştır (tarayıcıda, ExcelJS) → ekipman eşleme → kişi eşleme (yinelenen / yanlış yazılmış
 * isimler benzerlikle gruplanır) → iş önizleme → tek istekte toplu kayıt (sunucu önce Drive yedeği alır).
 *
 * Excel yorumlama kuralları:
 *  - B sütununda tarih olan ilk satır veri başlangıcıdır; 2 üstü ekipman adları, 1 üstü kod anlamları.
 *  - Başlık hücresinde ilk satır ekipman adı, "P1: ..." gibi satırlar kod anlamı sayılır.
 *  - Çift çizgi (double border) sistem grubunu ayırır.
 *  - Hücredeki her satır bir iştir: "[KOD: ]Tanım[ (not)] - Kişi1, Kişi2". "- sahibi yok" = sorumlu yok.
 *    Sadece kod olan boş satırlar ("P2:") atlanır.
 *  - Aynı sütunda aynı kod + tanım art arda günlerde tekrar ediyorsa tek iştir (araya sadece hafta sonu/tatil girebilir).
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
  function isimMi(t) {
    t = t.trim();
    if (!t || t.length > 30) return false;
    var kel = t.split(/\s+/);
    if (kel.length > 3) return false;
    return kel.every(function (k) { return /^[A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü'’]*$/.test(k); });
  }
  /** "Tanım - Ali, Veli" → {tanim, isimler, sahipsiz}; tanınmazsa null */
  function kisiAyir(metin) {
    var m = metin.match(/^([\s\S]*\S)\s+[-–—]\s*([^-–—]+)$/);
    if (!m) return null;
    var p = m[2].trim();
    if (/^sahibi\s*yok\.?$/i.test(p) || /^yok$/i.test(p)) return { tanim: m[1], isimler: [], sahipsiz: true };
    var tok = p.split(/\s*(?:,|;|\.|\/|&|\+|\s+ve\s+)\s*/).filter(function (x) { return x; });
    if (!tok.length || !tok.every(isimMi)) return null;
    return { tanim: m[1], isimler: tok };
  }
  I.satirCoz = function (metin) {
    var s = String(metin || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var kod = '';
    var km = s.match(KOD_RE);
    if (km) {
      if (km[2] === undefined || !km[2].trim()) return null; // "P2:" / "P2" boş kod satırı
      kod = kodNorm(km[1]);
      s = km[2].trim();
    }
    var notlar = [], isimler = [];
    var k = kisiAyir(s);
    if (k) { s = k.tanim; isimler = k.isimler; }
    var pm = s.match(/^([\s\S]*?)\s*\(([^()]+)\)\s*$/);
    if (pm && pm[1].trim()) { s = pm[1].trim(); notlar.push(pm[2].trim()); }
    if (!k) { k = kisiAyir(s); if (k) { s = k.tanim; isimler = k.isimler; } }
    s = s.replace(/[\s\-–—,;:]+$/, '').trim();
    if (!s) return null;
    return { kod: kod, tanim: s, isimler: isimler, notlar: notlar };
  };
  function anlamSatirlari(metin, hedef) {
    String(metin || '').split(/\r?\n/).forEach(function (l) {
      var m = l.match(KOD_RE);
      if (m && m[2] !== undefined && m[2].trim()) hedef[kodNorm(m[1])] = m[2].trim();
    });
  }

  // ---------- Çalışma sayfasını ayrıştır ----------
  function cizgiCift(cell, taraf) { return !!(cell && cell.border && cell.border[taraf] && cell.border[taraf].style === 'double'); }

  I.sayfaAyristir = function (ws) {
    var T = PT.T, ts = S().tatilSet || {};
    var veriBas = 0;
    for (var r = 1; r <= Math.min(30, ws.rowCount); r++) if (hucreTarihi(ws.getRow(r).getCell(2).value)) { veriBas = r; break; }
    if (!veriBas || veriBas < 2) return null;
    var basR = veriBas >= 3 ? veriBas - 2 : veriBas - 1, anlamR = veriBas >= 3 ? veriBas - 1 : 0;
    var basSatir = ws.getRow(basR), anlamSatir = anlamR ? ws.getRow(anlamR) : null, ilkVeri = ws.getRow(veriBas);
    var ekipmanlar = [], grupNo = 0, grupAdi = '';
    var sonSutun = Math.max(ws.columnCount, basSatir.cellCount);
    for (var c = 4; c <= sonSutun; c++) {
      var bc = basSatir.getCell(c), baslik = hucreMetni(bc.value).replace(/\r/g, '');
      var oncekiSag = c > 4 && (cizgiCift(basSatir.getCell(c - 1), 'right') || cizgiCift(ilkVeri.getCell(c - 1), 'right'));
      var yeniGrup = !ekipmanlar.length || cizgiCift(bc, 'left') || cizgiCift(ilkVeri.getCell(c), 'left') || oncekiSag;
      var satirlar = baslik.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
      if (!satirlar.length) continue;
      var anlamlar = {};
      anlamSatirlari(satirlar.slice(1).join('\n'), anlamlar);
      if (anlamSatir) anlamSatirlari(hucreMetni(anlamSatir.getCell(c).value), anlamlar);
      if (yeniGrup) { grupNo++; grupAdi = satirlar[0]; }
      ekipmanlar.push({ sutun: c, ad: satirlar[0], anlamlar: anlamlar, grup: grupAdi, grupNo: grupNo });
    }
    if (!ekipmanlar.length) return null;

    // Her satırdaki her iş satırını topla: anahtar -> [{gun, renk, isimler, notlar, tanim, kod}]
    var olaylar = {}, gunSayisi = 0, ilkGun = null, sonGun = null;
    for (var rr = veriBas; rr <= ws.rowCount; rr++) {
      var row = ws.getRow(rr), gun = hucreTarihi(row.getCell(2).value);
      if (!gun) continue;
      gunSayisi++;
      if (!ilkGun || gun < ilkGun) ilkGun = gun;
      if (!sonGun || gun > sonGun) sonGun = gun;
      ekipmanlar.forEach(function (e) {
        hucreSatirlari(row.getCell(e.sutun)).forEach(function (sat) {
          var c = I.satirCoz(sat.metin);
          if (!c) return;
          var anahtar = e.sutun + '|' + c.kod + '|' + I.norm(c.tanim);
          (olaylar[anahtar] = olaylar[anahtar] || []).push({ gun: gun, renk: renkSinifi(sat.renk), isimler: c.isimler, notlar: c.notlar, tanim: c.tanim, kod: c.kod, sutun: e.sutun });
        });
      });
    }

    // Art arda günleri tek işe birleştir
    var isler = [];
    Object.keys(olaylar).forEach(function (k) {
      var l = olaylar[k].sort(function (a, b) { return a.gun < b.gun ? -1 : a.gun > b.gun ? 1 : 0; });
      var grup = [];
      l.forEach(function (o) {
        var son = grup.length ? grup[grup.length - 1] : null;
        if (son && son.gun === o.gun) { son.isimler = son.isimler.concat(o.isimler); son.notlar = son.notlar.concat(o.notlar); return; }
        if (son) {
          var bosluk = false;
          for (var d = T.gunEkle(son.gun, 1); d < o.gun; d = T.gunEkle(d, 1)) if (T.calismaGunu(d, 'IS', ts)) { bosluk = true; break; }
          if (bosluk) { isler.push(isOlustur(grup)); grup = []; }
        }
        grup.push(Object.assign({}, o));
      });
      if (grup.length) isler.push(isOlustur(grup));
    });
    isler.sort(function (a, b) { return a.sutun - b.sutun || (a.baslangic < b.baslangic ? -1 : a.baslangic > b.baslangic ? 1 : 0) || (a.kod < b.kod ? -1 : 1); });

    function isOlustur(g) {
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
      // isimler: sıklık sırasına göre tekil
      var sayac = {}, sira = [];
      g.forEach(function (x) { x.isimler.forEach(function (n) { if (!sayac[n]) { sayac[n] = 0; sira.push(n); } sayac[n]++; }); });
      var notlar = [];
      g.forEach(function (x) { x.notlar.forEach(function (n) { if (notlar.indexOf(n) < 0) notlar.push(n); }); });
      return {
        sutun: g[0].sutun, kod: g[0].kod, tanim: g[0].tanim, isimler: sira, notlar: notlar,
        baslangic: bas, planBitis: planBitis, gercekBitis: gercekBitis, durum: durum, gunTipi: gunTipi, sure: Math.max(1, sure),
        gunSayisi: gunler.length, gecikti: !!ilkKirmizi
      };
    }

    // Kişi listesi
    var kisiSayac = {}, kisiOrnek = {};
    isler.forEach(function (x) { x.isimler.forEach(function (n) { kisiSayac[n] = (kisiSayac[n] || 0) + 1; if (!kisiOrnek[n]) kisiOrnek[n] = x.tanim; }); });
    var kisiler = Object.keys(kisiSayac).map(function (n) { return { ad: n, adet: kisiSayac[n], ornek: kisiOrnek[n] }; })
      .sort(function (a, b) { return b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'); });
    ekipmanlar.forEach(function (e) { e.isSayisi = isler.filter(function (x) { return x.sutun === e.sutun; }).length; });
    return { sayfa: ws.name, ekipmanlar: ekipmanlar, isler: isler, kisiler: kisiler, gunSayisi: gunSayisi, ilkGun: ilkGun, sonGun: sonGun };
  };

  /** Tüm çalışma kitabı: uygun yapıdaki sayfalar */
  I.ayristir = function (wb) {
    var sonuc = [];
    wb.eachSheet(function (ws) { var a = I.sayfaAyristir(ws); if (a) sonuc.push(a); });
    return sonuc;
  };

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
  /** Kişiler sıklık sırasıyla gelir. Önce mevcut kişilere, olmazsa daha sık geçen (zaten işlenmiş) isimlere benzetilir. */
  I.kisiOner = function (kisiler, mevcutlar) {
    var adlar = mevcutlar.map(function (k) { return k.ad; });
    var sonuc = [];
    kisiler.forEach(function (k, i) {
      var b = enIyi(k.ad, adlar);
      if (b.puan >= ESIK) { sonuc.push({ hedef: b.ad, neden: b.puan === 1 ? 'aynı' : 'benzer' }); return; }
      var onceki = enIyi(k.ad, kisiler.slice(0, i).map(function (x) { return x.ad; }));
      if (onceki.puan >= ESIK) {
        var hedef = sonuc[kisiler.findIndex(function (x) { return x.ad === onceki.ad; })].hedef;
        sonuc.push({ hedef: hedef, neden: 'benzer' });
        return;
      }
      sonuc.push({ hedef: k.ad, neden: 'yeni' });
    });
    return sonuc;
  };

  // ---------- Arayüz ----------
  function mevcutEkipman(ad) { var n = I.norm(ad); return S().aktifler(S().veri.ekipmanlar).find(function (e) { return I.norm(e.ad) === n; }); }
  function mevcutKisi(ad) { var n = I.norm(ad); return S().aktifler(S().veri.kisiler).find(function (k) { return I.norm(k.ad) === n; }); }
  function rozet(tip, metin) { return '<span class="ia-rozet ia-' + tip + '">' + PT.esc(metin) + '</span>'; }

  function ciz(kap) {
    kap.innerHTML = '<p class="soluk aciklama">Elle tutulan eski Excel\'i (aynı yönetici formatı) sisteme aktarır. Dosya tarayıcıda okunur; ' +
      'kaydetmeden önce ekipman ve kişi eşlemelerini, iş listesini kontrol edersiniz. Aktarımdan hemen önce sunucu otomatik Drive yedeği alır.</p>' +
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
        if (!sayfalar.length) { PT.UI.toast('Bu dosyada tanınan formatta sayfa bulunamadı (B sütununda tarih, üstünde ekipman başlıkları olmalı).', 'hata', 8000); return; }
        var sec = PT.$('#iaSayfa', kap);
        sec.innerHTML = sayfalar.map(function (s, i) { return '<option value="' + i + '">' + PT.esc(s.sayfa) + '</option>'; }).join('');
        sec.classList.toggle('gizli', sayfalar.length < 2);
        sec.onchange = function () { baslat(kap, sayfalar[+sec.value]); };
        baslat(kap, sayfalar[0]);
      }).catch(function () { });
    };
    if (I.durum) icerikCiz(kap);
  }

  function baslat(kap, a) {
    var ekpOneri = I.ekipmanOner(a.ekipmanlar, S().aktifler(S().veri.ekipmanlar));
    var kisiOneri = I.kisiOner(a.kisiler, S().aktifler(S().veri.kisiler));
    I.durum = {
      a: a,
      ekp: a.ekipmanlar.map(function (e, i) { return Object.assign({}, e, ekpOneri[i]); }),
      kisi: a.kisiler.map(function (k, i) { return Object.assign({}, k, kisiOneri[i], { yoksay: false }); }),
      isler: a.isler.map(function (x, i) { return Object.assign({}, x, { no: i, secili: true }); }),
      ilkKontrol: true
    };
    icerikCiz(kap);
  }

  function hesapla() {
    var d = I.durum;
    var ekpBySutun = {};
    d.ekp.forEach(function (e) { ekpBySutun[e.sutun] = e; });
    var kisiHedef = {};
    d.kisi.forEach(function (k) { kisiHedef[k.ad] = k.yoksay || !String(k.hedef).trim() ? null : String(k.hedef).trim(); });
    var mevcutIsler = S().veri.isler;
    d.isler.forEach(function (x) {
      var e = ekpBySutun[x.sutun];
      x.ekpAktar = e.aktar;
      x.ekpHedef = e.hedef;
      var me = mevcutEkipman(e.hedef);
      var adlar = [];
      x.isimler.forEach(function (n) { var h = kisiHedef[n]; if (h && adlar.indexOf(h) < 0) adlar.push(h); });
      x.sorumluAdlari = adlar;
      x.mevcut = !!me && mevcutIsler.some(function (m) {
        return String(m.ekipmanId) === String(me.id) && kodNorm(m.kod) === x.kod && I.norm(m.tanim) === I.norm(x.tanim);
      });
    });
    if (d.ilkKontrol) { d.isler.forEach(function (x) { if (x.mevcut) x.secili = false; }); d.ilkKontrol = false; }
  }

  function icerikCiz(kap) {
    var d = I.durum, a = d.a;
    hesapla();
    PT.$('#iaBilgi', kap).textContent = '"' + a.sayfa + '": ' + PT.T.tr(a.ilkGun) + ' – ' + PT.T.tr(a.sonGun) + ', ' + a.ekipmanlar.length + ' ekipman, ' +
      a.isler.length + ' iş, ' + a.kisiler.length + ' farklı isim';
    var ekpAdlari = S().aktifler(S().veri.ekipmanlar).map(function (e) { return e.ad; });
    var kisiAdlari = S().aktifler(S().veri.kisiler).map(function (k) { return k.ad; });
    var yeniKisiAdlari = [];
    d.kisi.forEach(function (k) { if (!k.yoksay && k.hedef && kisiAdlari.concat(yeniKisiAdlari).indexOf(k.hedef) < 0) yeniKisiAdlari.push(k.hedef); });

    var h = '<datalist id="iaEkpListe">' + ekpAdlari.map(function (x) { return '<option value="' + PT.esc(x) + '">'; }).join('') + '</datalist>' +
      '<datalist id="iaKisiListe">' + kisiAdlari.concat(yeniKisiAdlari).map(function (x) { return '<option value="' + PT.esc(x) + '">'; }).join('') + '</datalist>';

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
    var benzerSayisi = d.kisi.filter(function (k) { return k.hedef !== k.ad; }).length;
    h += '<h3 class="ia-baslik">2. Kişiler (sorumlular)</h3><p class="soluk">Aynı kişinin farklı yazılışları tek kişiye bağlanmalı. Benzer isimler otomatik eşlendi' +
      (benzerSayisi ? ' (<b>' + benzerSayisi + '</b> isim başka bir isme bağlandı — kontrol edin)' : '') +
      '. "Sistemdeki kişi" alanına aynı adı yazdığınız tüm satırlar tek kişi olur.</p>' +
      (d.kisi.length ? '<table class="tanim-tablo ia-tablo"><thead><tr><th>Excel\'deki yazılış</th><th style="width:70px">İş</th><th>Sistemdeki kişi</th><th style="width:150px"></th><th style="width:90px">Yok say</th></tr></thead><tbody>' +
        d.kisi.map(function (k, i) {
          var mk = mevcutKisi(k.hedef);
          var birlesen = d.kisi.filter(function (x) { return !x.yoksay && I.norm(x.hedef) === I.norm(k.hedef); }).length;
          var r = k.yoksay ? rozet('yok', 'Yok sayılacak') : mk ? rozet('mevcut', 'Mevcut kişi') : rozet('yeni', 'Yeni kişi');
          if (!k.yoksay && birlesen > 1) r += ' ' + rozet('birlesik', birlesen + ' yazılış birleşiyor');
          var uyar = !k.yoksay && I.norm(k.hedef) !== I.norm(k.ad);
          return '<tr data-i="' + i + '"' + (uyar ? ' class="ia-uyari"' : '') + '><td title="Örnek iş: ' + PT.esc(k.ornek) + '">' + PT.esc(k.ad) + '</td><td>' + k.adet + '</td>' +
            '<td><input type="text" list="iaKisiListe" data-kisi-hedef value="' + PT.esc(k.hedef) + '"' + (k.yoksay ? ' disabled' : '') + '></td><td>' + r + '</td>' +
            '<td><label class="anahtar"><input type="checkbox" data-kisi-yoksay' + (k.yoksay ? ' checked' : '') + '><span></span></label></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="soluk">Excel\'de kişi adı bulunamadı ("Tanım - Ad" biçimi).</p>');

    // 3) İşler
    var aktarilacak = d.isler.filter(function (x) { return x.secili && x.ekpAktar; });
    var mevcutSay = d.isler.filter(function (x) { return x.mevcut; }).length;
    h += '<h3 class="ia-baslik">3. İşler</h3><p class="soluk">Aynı sütunda art arda günlerde tekrar eden satırlar tek iş yapıldı. Durum yazı renginden okundu (yeşil Bitti, kırmızı gecikmiş, sarı Devam, mavi İptal, mor Askıda). ' +
      (mevcutSay ? '<b>' + mevcutSay + '</b> iş sistemde zaten var (aynı ekipman + kod + tanım); bunlar seçilmedi. ' : '') + '</p>' +
      '<div class="tanim-ust"><button class="btn kucuk" data-hepsi="1">Tümünü seç</button><button class="btn kucuk" data-hepsi="0">Hiçbirini seçme</button>' +
      '<label class="satir-secim"><input type="checkbox" id="iaBitenler" checked> Bitti işleri dahil</label></div>' +
      '<div class="ia-is-kap"><table class="liste ia-isler"><thead><tr><th style="width:36px"></th><th class="k-ekp">Ekipman</th><th style="width:70px">Kod</th><th>Tanım</th><th style="width:150px">Sorumlu</th>' +
      '<th class="k-tarih">Başlangıç</th><th class="k-tarih">Plan bitiş</th><th style="width:80px">Süre</th><th style="width:130px">Durum</th></tr></thead><tbody>' +
      d.isler.map(function (x) {
        var pasif = !x.ekpAktar;
        return '<tr data-no="' + x.no + '" class="' + (pasif ? 'ia-pasif' : '') + '"><td><input type="checkbox" data-is-sec' + (x.secili && !pasif ? ' checked' : '') + (pasif ? ' disabled' : '') + '></td>' +
          '<td class="k-ekp">' + PT.esc(x.ekpHedef) + '</td><td>' + PT.esc(x.kod) + '</td>' +
          '<td><input type="text" data-is-tanim value="' + PT.esc(x.tanim) + '">' + (x.mevcut ? ' ' + rozet('yok', 'Sistemde var') : '') +
          (x.notlar.length ? '<div class="soluk ia-not" title="İşe not olarak eklenecek">Not: ' + PT.esc(x.notlar.join('; ')) + '</div>' : '') + '</td>' +
          '<td>' + (x.sorumluAdlari.length ? PT.esc(x.sorumluAdlari.join(', ')) : '<span class="soluk">sahibi yok</span>') + '</td>' +
          '<td class="k-tarih">' + PT.T.tr(x.baslangic) + '</td><td class="k-tarih">' + PT.T.tr(x.planBitis) + (x.gecikti ? ' <span class="kayma ileri">gecikmiş</span>' : '') + '</td>' +
          '<td>' + x.sure + ' ' + (x.gunTipi === 'IS' ? 'iş g.' : 'takv. g.') + '</td>' +
          '<td><select data-is-durum>' + PT.DURUM_SIRA.map(function (k) { return '<option value="' + k + '"' + (k === x.durum ? ' selected' : '') + '>' + PT.esc(PT.DURUM[k].ad) + '</option>'; }).join('') + '</select></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="ia-alt"><span id="iaOzet"></span><button class="btn birincil" id="iaKaydet">İçe Aktar</button></div>';

    var ic = PT.$('#iaIcerik', kap);
    var kaydirma = ic.querySelector('.ia-is-kap') ? ic.querySelector('.ia-is-kap').scrollTop : 0;
    var sayfaKaydirma = window.scrollY;
    ic.innerHTML = h;
    if (ic.querySelector('.ia-is-kap')) ic.querySelector('.ia-is-kap').scrollTop = kaydirma;
    window.scrollTo(0, sayfaKaydirma);
    ozetYaz(kap, aktarilacak);
    olaylar(kap);
  }

  function ozetYaz(kap, aktarilacak) {
    var p = yukHazirla();
    PT.$('#iaOzet', kap).innerHTML = '<b>' + aktarilacak.length + '</b> iş aktarılacak · yeni ekipman: <b>' + p.ekipmanlar.length + '</b> · yeni kişi: <b>' + p.kisiler.length + '</b>';
    PT.$('#iaKaydet', kap).disabled = !aktarilacak.length;
  }

  function olaylar(kap) {
    var d = I.durum, ic = PT.$('#iaIcerik', kap);
    var yeniden = function () { icerikCiz(kap); };
    ic.onchange = function (e) {
      var t = e.target, tr = t.closest('tr');
      if (t.matches('[data-ekp-aktar]')) { d.ekp[+tr.dataset.i].aktar = t.checked; return yeniden(); }
      if (t.matches('[data-ekp-hedef]')) { d.ekp[+tr.dataset.i].hedef = t.value.trim() || d.ekp[+tr.dataset.i].ad; return yeniden(); }
      if (t.matches('[data-ekp-grup]')) { d.ekp[+tr.dataset.i].grup = t.value.trim(); return; }
      if (t.matches('[data-kisi-hedef]')) { d.kisi[+tr.dataset.i].hedef = t.value.trim() || d.kisi[+tr.dataset.i].ad; return yeniden(); }
      if (t.matches('[data-kisi-yoksay]')) { d.kisi[+tr.dataset.i].yoksay = t.checked; return yeniden(); }
      if (t.matches('[data-is-sec]')) { isBul(tr).secili = t.checked; return ozetYaz(kap, d.isler.filter(function (x) { return x.secili && x.ekpAktar; })); }
      if (t.matches('[data-is-tanim]')) { isBul(tr).tanim = t.value.trim() || isBul(tr).tanim; return; }
      if (t.matches('[data-is-durum]')) { isBul(tr).durum = t.value; return; }
      if (t.id === 'iaBitenler') { d.isler.forEach(function (x) { if (x.durum === 'BITTI' && !x.mevcut) x.secili = t.checked; }); return yeniden(); }
    };
    ic.onclick = function (e) {
      var b = e.target.closest('[data-hepsi]');
      if (b) { d.isler.forEach(function (x) { x.secili = b.dataset.hepsi === '1'; }); return yeniden(); }
      if (e.target.closest('#iaKaydet')) gonder(kap);
    };
    function isBul(tr) { return d.isler[+tr.dataset.no]; }
  }

  /** Sunucuya gidecek veri */
  function yukHazirla() {
    var d = I.durum;
    var ekipmanlar = [], ekpRef = {}, kisiler = [], kisiRef = {}, kodlar = [], kodVar = {};
    function ekpId(e) {
      var me = mevcutEkipman(e.hedef);
      if (me) return String(me.id);
      var n = I.norm(e.hedef);
      if (!ekpRef[n]) { ekpRef[n] = 'y:' + (ekipmanlar.length + 1); ekipmanlar.push({ ref: ekpRef[n], ad: e.hedef, grup: e.grup }); }
      return ekpRef[n];
    }
    function kisiId(ad) {
      var mk = mevcutKisi(ad);
      if (mk) return String(mk.id);
      var n = I.norm(ad);
      if (!kisiRef[n]) { kisiRef[n] = 'k:' + (kisiler.length + 1); kisiler.push({ ref: kisiRef[n], ad: ad }); }
      return kisiRef[n];
    }
    var ekpBySutun = {};
    d.ekp.forEach(function (e) { ekpBySutun[e.sutun] = e; });
    var isler = d.isler.filter(function (x) { return x.secili && x.ekpAktar; }).map(function (x) {
      var e = ekpBySutun[x.sutun], id = ekpId(e);
      if (x.kod && !kodVar[id + '|' + x.kod]) { kodVar[id + '|' + x.kod] = true; kodlar.push({ ekipmanId: id, kod: x.kod, anlam: e.anlamlar[x.kod] || '' }); }
      return {
        ekipmanId: id, kod: x.kod, tanim: x.tanim, sorumlular: x.sorumluAdlari.map(kisiId),
        sure: x.sure, gunTipi: x.gunTipi, baslangic: x.baslangic, durum: x.durum,
        gercekBitis: x.durum === 'BITTI' ? (x.gercekBitis || x.planBitis) : '', notlar: x.notlar
      };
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
    return { ekipmanlar: ekipmanlar, kisiler: kisiler, kodlar: kodlar, isler: isler };
  }
  I.yukHazirla = yukHazirla;

  function gonder(kap) {
    var p = yukHazirla();
    if (!p.isler.length) return;
    PT.UI.onay('İçe aktarılsın mı?', '<b>' + p.isler.length + '</b> iş, <b>' + p.ekipmanlar.length + '</b> yeni ekipman, <b>' + p.kisiler.length +
      '</b> yeni kişi ve <b>' + p.kodlar.length + '</b> kod anlamı (zaten tanımlı olanlar atlanır) eklenecek.<br>Aktarımdan önce Drive\'a otomatik yedek alınır.', 'İçe Aktar')
      .then(function (ok) {
        if (!ok) return;
        return PT.UI.islemle('İçe aktarılıyor...', API.istek('iceAktar', p)).then(function (y) {
          var o = y.ozet || {};
          PT.UI.toast('İçe aktarıldı: ' + o.is + ' iş, ' + o.ekipman + ' ekipman, ' + o.kisi + ' kişi, ' + o.kod + ' kod, ' + o.not + ' not.', 'basari', 8000);
          if (y.uyari) PT.UI.toast(y.uyari, 'uyari', 8000);
          I.durum = null;
          return S().yenile().then(function () { ciz(kap); });
        });
      }).catch(function () { });
  }

  PT.IceAktar = I;
  if (PT.Tanimlar && PT.Tanimlar.ekSekmeler) PT.Tanimlar.ekSekmeler.iceaktar = { ciz: ciz };
})(window.PT);
