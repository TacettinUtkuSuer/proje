/**
 * PROJE TAKİP — Google Apps Script API (Backend)
 * ------------------------------------------------
 * Bu dosya Google Tablo'ya bağlı (Uzantılar > Apps Script) projeye yapıştırılır
 * ve "Web Uygulaması" olarak yayınlanır. Ayrıntılar: docs/KURULUM.md
 *
 * Temel kurallar (ARCHITECTURE.md ile aynı):
 *  - Fiziksel silme yok: kayıtlar "aktif = HAYIR" veya durum ile pasifleşir.
 *  - Tüm tarihler METİN olarak "yyyy-aa-gg", zamanlar "yyyy-aa-gg SS:dd:ss" (İstanbul) saklanır.
 *  - Sütunlar başlık adına göre okunur; yeni sütunlar sadece SONA eklenir.
 *  - Her yazma işlemi LockService altında yapılır ve sadece değişen satır yazılır.
 *  - Her iş satırında "rev" (sürüm) vardır; eski sürüm üzerine kayıt "CAKISMA" döner
 *    (kullanıcı isterse "zorla" ile yine de kaydedebilir).
 */

// =====================================================================
// AYARLAR
// =====================================================================
var APP_VERSION = '1.3.0';
var TZ = 'Europe/Istanbul';
var DUZELTME_SURESI_SAAT = 8;                 // İlk plan ve gerçek bitiş bu süre sonunda kilitlenir
var OTURUM_SURESI_GUN = 30;                   // Oturum (token) geçerlilik süresi
var LOG_SATIR_LIMITI = 50000;                 // Log sekmesi bu sayıya ulaşınca Log_2, Log_3... açılır
var ARSIV_SATIR_LIMITI = 50000;               // Arşiv sekmesi bu sayıya ulaşınca Isler_2... açılır
var ARSIV_GUN = 30;                           // Bitti/İptal işler bu kadar gün sonra arşive taşınır
var YEDEK_SAKLA = 12;                         // Drive'da tutulacak en fazla yedek sayısı
var HASH_TUR = 300;                           // Şifre hash tekrar sayısı
var ILK_IS_ID = 100000;                       // İlk iş ID'si 100001 olur (6 hane, 0 ile başlamaz)
var SON_IS_ID = 999999;

var DURUMLAR = ['BASLANMADI', 'DEVAM', 'BITTI', 'ASKIDA', 'IPTAL'];
var GUN_TIPLERI = ['IS', 'TAKVIM'];
var BASLANGIC_TIPLERI = ['TARIH', 'ONCUL', 'YOK']; // YOK = Planlanacak (henüz tarih verilmedi)
var MAKS_SEVIYE = 3;

// Sekme şemaları. SIRA DEĞİŞTİRİLMEZ, yeni alanlar SADECE SONA eklenir (DATA_SCHEMA.md).
var SEMA = {
  Isler: ['id', 'tanim', 'ekipmanId', 'kod', 'kapsamId', 'ustIsId', 'sorumlular', 'takipEdenler',
          'sure', 'gunTipi', 'baslangicTipi', 'baslangic', 'onculId', 'bekleme', 'bitis',
          'ilkBaslangic', 'ilkBitis', 'durum', 'durumZamani', 'gercekBitis', 'gercekBitisZamani',
          'olusturan', 'olusturmaZamani', 'guncelleyen', 'guncellemeZamani', 'rev'],
  Notlar: ['id', 'isId', 'zaman', 'kullanici', 'metin'],
  Ekipmanlar: ['id', 'ad', 'grup', 'sira', 'aktif'],
  KodAnlamlari: ['id', 'ekipmanId', 'kod', 'anlam', 'sira', 'aktif'],
  Kapsamlar: ['id', 'ad', 'sira', 'aktif'],
  Kisiler: ['id', 'ad', 'aktif', 'aciklama', 'takmaAdlar'],
  Kullanicilar: ['kullaniciAdi', 'adSoyad', 'salt', 'sifreHash', 'aktif', 'olusturmaZamani'],
  Tatiller: ['tarih', 'ad', 'tip', 'calisilacak', 'aktif']
};
var LOG_SEMA = ['zaman', 'kullanici', 'islem', 'tablo', 'kayitId', 'alan', 'eskiDeger', 'yeniDeger'];
var LOG_KUYRUK = 'LogKuyruk';                 // Ana dosyadaki geçici log kuyruğu (SEMA'da DEĞİL; yedeğe girmez)
var LOG_TASIMA_PARTI = 5000;                  // Bir taşımada en fazla bu kadar kuyruk satırı işlenir
var LOG_KUYRUK_UYARI = 2000;                  // Kuyruk bu sayıyı aşarsa Sürüm Bilgisi'nde uyarı gösterilir
var TATIL_ONBELLEK_SN = 600;                  // Tatil listesi önbellek süresi (saniye)

// Tanım tipleri (tanimKaydet işlemi için)
var TANIMLAR = {
  ekipman: { sekme: 'Ekipmanlar', anahtar: 'id', alanlar: ['ad', 'grup', 'sira', 'aktif'], zorunlu: ['ad'] },
  kod:     { sekme: 'KodAnlamlari', anahtar: 'id', alanlar: ['ekipmanId', 'kod', 'anlam', 'sira', 'aktif'], zorunlu: ['ekipmanId', 'kod'] },
  kapsam:  { sekme: 'Kapsamlar', anahtar: 'id', alanlar: ['ad', 'sira', 'aktif'], zorunlu: ['ad'] },
  kisi:    { sekme: 'Kisiler', anahtar: 'id', alanlar: ['ad', 'aktif', 'aciklama', 'takmaAdlar'], zorunlu: ['ad'] },
  tatil:   { sekme: 'Tatiller', anahtar: 'tarih', alanlar: ['ad', 'tip', 'calisilacak', 'aktif'], zorunlu: ['ad'] }
};

// Türkiye resmi tatilleri. Dini bayram tarihleri Diyanet takvimine göre KONTROL EDİLMELİDİR;
// Tanımlar ekranından/Tatiller sekmesinden düzeltilebilir. Arifeler tatil sayılır (değiştirilebilir).
var SABIT_TATILLER = [
  ['01-01', 'Yılbaşı'], ['04-23', 'Ulusal Egemenlik ve Çocuk Bayramı'], ['05-01', 'Emek ve Dayanışma Günü'],
  ['05-19', 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı'], ['07-15', 'Demokrasi ve Milli Birlik Günü'],
  ['08-30', 'Zafer Bayramı'], ['10-28', 'Cumhuriyet Bayramı Arifesi', 'ARIFE'], ['10-29', 'Cumhuriyet Bayramı']
];
// [arife, bayram 1. gün, gün sayısı]
var DINI_BAYRAMLAR = {
  2026: { ramazan: ['2026-03-19', '2026-03-20', 3], kurban: ['2026-05-26', '2026-05-27', 4] },
  2027: { ramazan: ['2027-03-08', '2027-03-09', 3], kurban: ['2027-05-15', '2027-05-16', 4] },
  2028: { ramazan: ['2028-02-25', '2028-02-26', 3], kurban: ['2028-05-04', '2028-05-05', 4] },
  2029: { ramazan: ['2029-02-13', '2029-02-14', 3], kurban: ['2029-04-23', '2029-04-24', 4] },
  2030: { ramazan: ['2030-02-03', '2030-02-04', 3], kurban: ['2030-04-12', '2030-04-13', 4] }
};

// =====================================================================
// HTTP GİRİŞ NOKTALARI
// =====================================================================
function doGet() {
  return json_({ ok: true, uygulama: 'Proje Takip API', surum: APP_VERSION });
}

function doPost(e) {
  var sonuc;
  try {
    if (!e || !e.postData || !e.postData.contents) throw new Hata('GECERSIZ_ISTEK', 'İstek gövdesi boş.');
    var istek;
    try { istek = JSON.parse(e.postData.contents); } catch (x) { throw new Hata('GECERSIZ_ISTEK', 'İstek JSON formatında değil.'); }
    sonuc = istekIsle_(istek || {});
  } catch (err) {
    sonuc = hataYaniti_(err);
  }
  return json_(sonuc);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function Hata(kod, mesaj, ek) { this.kod = kod; this.mesaj = mesaj; this.ek = ek; }

function hataYaniti_(err) {
  if (err instanceof Hata) {
    var y = { ok: false, kod: err.kod, mesaj: err.mesaj };
    if (err.ek) for (var k in err.ek) y[k] = err.ek[k];
    return y;
  }
  console.error(err && err.stack ? err.stack : err);
  return { ok: false, kod: 'SUNUCU_HATASI', mesaj: 'Beklenmeyen hata: ' + (err && err.message ? err.message : String(err)) };
}

// İşlem tablosu: herkese açık olanlar ve oturum gerektirenler
var ISLEMLER = {
  surum:           { acik: true,  fn: function () { return { surum: APP_VERSION }; } },
  giris:           { acik: true,  fn: function (v) { return girisYap_(v); } },
  cikis:           { fn: function (v, k, token) { return cikisYap_(token); } },
  ben:             { fn: function (v, k) { return { kullanici: k }; } },
  veriSurumu:      { fn: function () { return { veriSurumu: veriSurumu_() }; } },
  hepsiniGetir:    { fn: function () { return hepsiniGetir_(); } },
  isKaydet:        { yazma: true, fn: function (v, k) { return isKaydet_(v, k); } },
  durumDegistir:   { yazma: true, fn: function (v, k) { return isKaydet_({ is: { id: v.id, durum: v.durum, gercekBitis: v.gercekBitis }, baseRev: v.baseRev, zorla: v.zorla }, k); } },
  notEkle:         { yazma: true, fn: function (v, k) { return notEkle_(v, k); } },
  tanimKaydet:     { yazma: true, fn: function (v, k) { return tanimKaydet_(v, k); } },
  kullaniciKaydet: { yazma: true, fn: function (v, k) { return kullaniciKaydet_(v, k); } },
  sifreDegistir:   { yazma: true, fn: function (v, k) { return sifreDegistir_(v, k); } },
  arsivGetir:      { fn: function (v) { return arsivGetir_(v); } },
  yedekAl:         { fn: function (v, k) { return yedekAl_(k); } },
  yedekGeriYukle:  { yazma: true, fn: function (v, k) { return yedekGeriYukle_(v, k); } },
  driveYedekAl:    { fn: function () { return { yedek: driveYedek_('ELLE') }; } },
  iceAktar:        { yazma: true, fn: function (v, k) { return iceAktar_(v, k); } }
};

function istekIsle_(istek) {
  var islem = ISLEMLER[istek.islem];
  if (!islem) throw new Hata('BILINMEYEN_ISLEM', 'Bilinmeyen işlem: ' + istek.islem);
  var veri = istek.veri || {};
  var kullanici = null;
  if (!islem.acik) kullanici = oturumDogrula_(istek.token);
  var sonuc, bas = Date.now();
  if (islem.yazma) {
    var kilitBas = Date.now(), kilitMs = 0;
    sonuc = kilitle_(function () { kilitMs = Date.now() - kilitBas; return islem.fn(veri, kullanici, istek.token); });
    sonuc.veriSurumu = veriSurumuArtir_();
    sonuc.sure = { toplamMs: Date.now() - bas, kilitBeklemeMs: kilitMs };
  } else {
    sonuc = islem.fn(veri, kullanici, istek.token);
  }
  sonuc.ok = true;
  return sonuc;
}

var _kilitte = false; // Bu çalıştırma şu an kilidi tutuyor mu? (log kuyruğu sadece kilit altında yazılır)
function kilitle_(fn) {
  if (_kilitte) return fn(); // iç içe çağrı: kilit zaten bizde
  var kilit = LockService.getScriptLock();
  if (!kilit.tryLock(30000)) throw new Hata('MESGUL', 'Sistem şu an meşgul. Lütfen birkaç saniye sonra tekrar deneyin.');
  _kilitte = true;
  try {
    return fn();
  } finally {
    _kilitte = false;
    SpreadsheetApp.flush();
    kilit.releaseLock();
  }
}

// =====================================================================
// ZAMAN / TARİH YARDIMCILARI (tarihler hep metin)
// =====================================================================
function simdi_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function bugun_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
// Türkiye 2016'dan beri sabit UTC+3 kullanır.
function zamanMs_(s) { if (!s) return 0; var t = Date.parse(String(s).replace(' ', 'T') + '+03:00'); return isNaN(t) ? 0 : t; }
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function gunMs_(s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
function msGun_(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate()); }
function gunEkle_(s, n) { return msGun_(gunMs_(s) + n * 86400000); }
function tarihGecerli_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  return msGun_(gunMs_(s)) === s;
}
function haftaGunu_(s) { return new Date(gunMs_(s)).getUTCDay(); } // 0 = Pazar

// =====================================================================
// TARİH MOTORU (saf fonksiyonlar — Node ile test edilebilir)
// =====================================================================
/** tatilSet: { 'yyyy-mm-dd': true } — çalışılmayan resmi tatiller */
function calismaGunuMu_(s, gunTipi, tatilSet) {
  if (gunTipi === 'TAKVIM') return true;
  var hg = haftaGunu_(s);
  if (hg === 0 || hg === 6) return false;
  return !tatilSet[s];
}

function ilkCalismaGunu_(s, gunTipi, tatilSet) {
  var d = s, sayac = 0;
  while (!calismaGunuMu_(d, gunTipi, tatilSet)) {
    d = gunEkle_(d, 1);
    if (++sayac > 3700) throw new Hata('TARIH_HATASI', 'Uygun çalışma günü bulunamadı.');
  }
  return d;
}

/** Başlangıç + süre -> {baslangic, bitis}. Süre 0 veya 1 ise bitiş = başlangıç. */
function bitisHesapla_(baslangic, sure, gunTipi, tatilSet) {
  var bas = ilkCalismaGunu_(baslangic, gunTipi, tatilSet);
  var d = bas, sayac = 1;
  var n = Math.max(1, parseInt(sure, 10) || 0);
  while (sayac < n) {
    d = ilkCalismaGunu_(gunEkle_(d, 1), gunTipi, tatilSet);
    sayac++;
  }
  return { baslangic: bas, bitis: d };
}

/** Öncül işin bitişinden sonraki ilk çalışma günü + bekleme (aynı gün tipinde). */
function onculdenBaslangic_(onculBitis, bekleme, gunTipi, tatilSet) {
  var d = ilkCalismaGunu_(gunEkle_(onculBitis, 1), gunTipi, tatilSet);
  var b = Math.max(0, parseInt(bekleme, 10) || 0);
  for (var i = 0; i < b; i++) d = ilkCalismaGunu_(gunEkle_(d, 1), gunTipi, tatilSet);
  return d;
}

/** isMap: {id: is}. Bir işin tarihlerini hesaplar (is nesnesini değiştirir). */
function tarihleriHesapla_(is, isMap, tatilSet) {
  var bas;
  if (is.baslangicTipi === 'YOK') { is.baslangic = ''; is.bitis = ''; return is; }
  if (is.baslangicTipi === 'ONCUL') {
    var o = isMap[is.onculId];
    if (!o) throw new Hata('GECERSIZ_ONCUL', 'Öncül iş bulunamadı: ' + is.onculId);
    if (!tarihGecerli_(o.bitis)) throw new Hata('GECERSIZ_ONCUL', 'Öncül işin (' + o.id + ') bitiş tarihi yok.');
    bas = onculdenBaslangic_(o.bitis, is.bekleme, is.gunTipi, tatilSet);
  } else {
    if (!tarihGecerli_(is.baslangic)) throw new Hata('GECERSIZ_TARIH', 'Geçerli bir başlangıç tarihi girin.');
    bas = is.baslangic;
  }
  var r = bitisHesapla_(bas, is.sure, is.gunTipi, tatilSet);
  is.baslangic = r.baslangic;
  is.bitis = r.bitis;
  return is;
}

/** Öncül zincirinde döngü var mı? (id'nin öncülü yeniOncul olursa) */
function onculDongusuVar_(id, yeniOncul, isMap) {
  var d = yeniOncul, sayac = 0;
  while (d) {
    if (String(d) === String(id)) return true;
    var o = isMap[d];
    if (!o || o.baslangicTipi !== 'ONCUL') return false;
    d = o.onculId;
    if (++sayac > 100000) return true;
  }
  return false;
}

/** Hiyerarşi: döngü ve en fazla 3 seviye kontrolü. Hata mesajı veya null döner. */
function hiyerarsiHatasi_(id, yeniUst, isMap) {
  if (!yeniUst) return null;
  if (String(yeniUst) === String(id)) return 'Bir iş kendisinin üst işi olamaz.';
  if (!isMap[yeniUst]) return 'Üst iş bulunamadı: ' + yeniUst;
  var seviye = 1, d = yeniUst, sayac = 0;
  while (d) {
    if (String(d) === String(id)) return 'Döngüsel üst iş ilişkisi kurulamaz.';
    seviye++;
    d = isMap[d] ? isMap[d].ustIsId : '';
    if (++sayac > 1000) return 'Hiyerarşi hatası.';
  }
  // Bu işin altındaki en derin dal
  var cocuklar = {};
  for (var k in isMap) { var u = isMap[k].ustIsId; if (u) (cocuklar[u] = cocuklar[u] || []).push(k); }
  function yukseklik(x, derinlik) {
    if (derinlik > 50) return 50;
    var c = cocuklar[x] || [], m = 0;
    for (var i = 0; i < c.length; i++) m = Math.max(m, yukseklik(c[i], derinlik + 1));
    return 1 + m;
  }
  var toplam = seviye - 1 + (id && isMap[id] ? yukseklik(String(id), 0) : 1);
  if (toplam > MAKS_SEVIYE) return 'En fazla ' + MAKS_SEVIYE + ' seviye (İş → Alt İş → Alt-alt İş) kurulabilir.';
  return null;
}

/** Değişen işe bağlı (öncülü bu iş olan) tüm işleri zincirleme yeniden hesaplar. Değişenlerin id listesini döner. */
function zincirleHesapla_(kokId, isMap, tatilSet) {
  var bagli = {};
  for (var k in isMap) {
    var x = isMap[k];
    if (x.baslangicTipi === 'ONCUL' && x.onculId) (bagli[x.onculId] = bagli[x.onculId] || []).push(k);
  }
  var degisen = [], kuyruk = [String(kokId)], gorulen = {};
  while (kuyruk.length) {
    var simdiki = kuyruk.shift();
    var liste = bagli[simdiki] || [];
    for (var i = 0; i < liste.length; i++) {
      var id = liste[i];
      if (gorulen[id]) continue;
      gorulen[id] = true;
      var is = isMap[id];
      // Bitmiş veya iptal edilmiş işlerin tarihleri artık oynamaz; ama onlara bağlı işler yine de takip edilir.
      if (is.durum !== 'BITTI' && is.durum !== 'IPTAL') {
        var eskiBas = is.baslangic, eskiBit = is.bitis;
        try { tarihleriHesapla_(is, isMap, tatilSet); } catch (e) { continue; }
        if (is.baslangic !== eskiBas || is.bitis !== eskiBit) degisen.push(id);
      }
      kuyruk.push(id);
    }
  }
  return degisen;
}

// =====================================================================
// SEKME (TABLO) ERİŞİMİ
// =====================================================================
var _ss = null; // Aynı istek içinde tabloyu bir kez açar
function ss_() {
  if (_ss) return _ss;
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) {
    var id = PropertiesService.getScriptProperties().getProperty('SS_ID');
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  }
  if (!ss) throw new Hata('KURULUM_YOK', 'Kurulum yapılmamış. Google Tablo menüsünden "Proje Takip > Kurulumu Çalıştır" seçin.');
  _ss = ss;
  return ss;
}

function tablo_(ad) {
  var sh = ss_().getSheetByName(ad);
  if (!sh) throw new Hata('KURULUM_YOK', '"' + ad + '" sekmesi yok. Google Tablo menüsünden "Proje Takip > Kurulumu Çalıştır" seçin.');
  var sutunSayisi = Math.max(1, sh.getLastColumn());
  var basliklar = sh.getRange(1, 1, 1, sutunSayisi).getDisplayValues()[0];
  // Yeni sürümde şemaya eklenen sütunlar yoksa (Kurulum yeniden çalıştırılmadıysa) en sağa eklenir
  var eksik = (SEMA[ad] || []).filter(function (b) { return basliklar.indexOf(b) < 0; });
  if (eksik.length && sh.getLastRow() >= 1) {
    var dolu = 0;
    for (var bi = 0; bi < basliklar.length; bi++) if (basliklar[bi] !== '') dolu = bi + 1;
    if (sh.getMaxColumns() < dolu + eksik.length) sh.insertColumnsAfter(sh.getMaxColumns(), dolu + eksik.length - sh.getMaxColumns());
    sh.getRange(1, dolu + 1, 1, eksik.length).setValues([eksik]).setFontWeight('bold');
    sh.getRange(1, dolu + 1, sh.getMaxRows(), eksik.length).setNumberFormat('@');
    sutunSayisi = Math.max(sutunSayisi, dolu + eksik.length);
    basliklar = sh.getRange(1, 1, 1, sutunSayisi).getDisplayValues()[0];
  }
  var idx = {};
  for (var i = 0; i < basliklar.length; i++) if (basliklar[i]) idx[basliklar[i]] = i;
  return { sh: sh, ad: ad, basliklar: basliklar, idx: idx, sutunSayisi: sutunSayisi };
}

/** Tüm satırları nesne olarak okur. Her nesnede _satir (sayfa satır no) bulunur. Boş alanlar '' gelir. */
function satirlariOku_(t) {
  var son = t.sh.getLastRow();
  if (son < 2) return [];
  var degerler = t.sh.getRange(2, 1, son - 1, t.sutunSayisi).getDisplayValues();
  var sonuc = [];
  for (var r = 0; r < degerler.length; r++) {
    var satir = degerler[r];
    var bos = true;
    for (var c = 0; c < satir.length; c++) if (satir[c] !== '') { bos = false; break; }
    if (bos) continue;
    var o = { _satir: r + 2 };
    for (var b in t.idx) o[b] = satir[t.idx[b]];
    sonuc.push(o);
  }
  return sonuc;
}

/** Formül enjeksiyonunu önler: =,+,-,@ ile başlayan metinlerin başına ' eklenir (Sheets bunu göstermez). */
function hucre_(v) {
  if (v === null || v === undefined) return '';
  v = String(v);
  if (/^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

/** Nesneyi satır dizisine çevirir; tablodaki bilinmeyen (ileride eklenmiş) sütunlarda eski değeri korur. */
function satirDizisi_(t, o, eskiDizi) {
  var dizi = [];
  for (var i = 0; i < t.sutunSayisi; i++) {
    var b = t.basliklar[i];
    if (b && Object.prototype.hasOwnProperty.call(o, b)) dizi.push(hucre_(o[b]));
    else dizi.push(eskiDizi ? hucre_(eskiDizi[i]) : '');
  }
  return dizi;
}

function satirYaz_(t, o) {
  var aralik = t.sh.getRange(o._satir, 1, 1, t.sutunSayisi);
  var eski = aralik.getDisplayValues()[0];
  aralik.setNumberFormat('@').setValues([satirDizisi_(t, o, eski)]);
}

function satirEkle_(t, o) {
  var satir = t.sh.getLastRow() + 1;
  t.sh.getRange(satir, 1, 1, t.sutunSayisi).setNumberFormat('@').setValues([satirDizisi_(t, o, null)]);
  o._satir = satir;
  return o;
}

function temiz_(o) {
  var c = {};
  for (var k in o) if (k.charAt(0) !== '_') c[k] = o[k];
  return c;
}

// =====================================================================
// VERİ SÜRÜMÜ (istemci önbelleği için) ve ID SAYAÇLARI
// =====================================================================
function veriSurumu_() {
  return parseInt(PropertiesService.getScriptProperties().getProperty('VERI_SURUMU') || '0', 10);
}
function veriSurumuArtir_() {
  var p = PropertiesService.getScriptProperties();
  var v = parseInt(p.getProperty('VERI_SURUMU') || '0', 10) + 1;
  p.setProperty('VERI_SURUMU', String(v));
  return v;
}

/** Kilit altında çağrılır. 6 haneli, 0 ile başlamayan, sıralı iş ID'si üretir. */
function yeniIsId_(mevcutIdler) {
  var p = PropertiesService.getScriptProperties();
  var son = parseInt(p.getProperty('IS_ID_SAYAC') || String(ILK_IS_ID), 10);
  var id = son + 1;
  while (mevcutIdler[String(id)]) id++;          // Güvenlik: elle girilmiş çakışmaları atla
  if (id > SON_IS_ID) throw new Hata('ID_BITTI', '6 haneli ID kapasitesi doldu.');
  p.setProperty('IS_ID_SAYAC', String(id));
  return String(id);
}

/** Tanım tabloları için basit artan sayı ID'si. */
function yeniTanimId_(kayitlar) {
  var m = 0;
  for (var i = 0; i < kayitlar.length; i++) m = Math.max(m, parseInt(kayitlar[i].id, 10) || 0);
  return String(m + 1);
}

// =====================================================================
// KİMLİK DOĞRULAMA VE OTURUM
// =====================================================================
function hex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) { var b = (bytes[i] + 256) % 256; s += (b < 16 ? '0' : '') + b.toString(16); }
  return s;
}
function sha256_(metin) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, metin, Utilities.Charset.UTF_8)); }
function sifreHash_(salt, sifre) {
  var h = sha256_(salt + '|' + sifre);
  for (var i = 0; i < HASH_TUR; i++) h = sha256_(h + '|' + salt);
  return h;
}
function sabitSureKarsilastir_(a, b) {
  if (a.length !== b.length) return false;
  var f = 0;
  for (var i = 0; i < a.length; i++) f |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return f === 0;
}

/** Kullanıcı listesi (hash'ler dahil) — 10 dk önbellekli. Kullanıcı değişince temizlenir. */
function kullanicilar_() {
  var c = CacheService.getScriptCache();
  var v = c.get('KULLANICILAR');
  if (v) return JSON.parse(v);
  var liste = satirlariOku_(tablo_('Kullanicilar')).map(temiz_);
  try { c.put('KULLANICILAR', JSON.stringify(liste), 600); } catch (e) { /* çok büyükse önbelleğe alma */ }
  return liste;
}
function kullaniciOnbellekTemizle_() { CacheService.getScriptCache().remove('KULLANICILAR'); }
function aktifMi_(v) { return String(v || 'EVET').toUpperCase() !== 'HAYIR'; }
function kullaniciBul_(ad) {
  var l = kullanicilar_();
  for (var i = 0; i < l.length; i++) if (String(l[i].kullaniciAdi) === String(ad)) return l[i];
  return null;
}
function disaAcikKullanici_(k) { return { kullaniciAdi: k.kullaniciAdi, adSoyad: k.adSoyad || k.kullaniciAdi, aktif: aktifMi_(k.aktif) ? 'EVET' : 'HAYIR' }; }

function girisYap_(v) {
  var ad = String(v.kullaniciAdi || '').trim();
  var sifre = String(v.sifre || '');
  if (!ad || !sifre) throw new Hata('GIRIS_HATALI', 'Kullanıcı adı ve şifre gerekli.');
  var k = kullaniciBul_(ad);
  if (!k || !aktifMi_(k.aktif) || !k.salt || !sabitSureKarsilastir_(sifreHash_(k.salt, sifre), String(k.sifreHash))) {
    throw new Hata('GIRIS_HATALI', 'Kullanıcı adı veya şifre hatalı.');
  }
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var bitis = Date.now() + OTURUM_SURESI_GUN * 86400000;
  var kayit = JSON.stringify({ k: k.kullaniciAdi, b: bitis });
  PropertiesService.getScriptProperties().setProperty('OTURUM_' + token, kayit);
  CacheService.getScriptCache().put('OTURUM_' + token, kayit, 21600);
  oturumTemizle_();
  return { token: token, oturumBitis: bitis, kullanici: disaAcikKullanici_(k) };
}

function oturumDogrula_(token) {
  if (!token) throw new Hata('OTURUM_YOK', 'Oturum bulunamadı. Lütfen giriş yapın.');
  var anahtar = 'OTURUM_' + token;
  var c = CacheService.getScriptCache();
  var v = c.get(anahtar);
  if (!v) {
    v = PropertiesService.getScriptProperties().getProperty(anahtar);
    if (v) c.put(anahtar, v, 21600);
  }
  if (!v) throw new Hata('OTURUM_YOK', 'Oturum süresi doldu. Lütfen tekrar giriş yapın.');
  var o = JSON.parse(v);
  if (o.b < Date.now()) {
    PropertiesService.getScriptProperties().deleteProperty(anahtar);
    c.remove(anahtar);
    throw new Hata('OTURUM_YOK', 'Oturum süresi doldu. Lütfen tekrar giriş yapın.');
  }
  var k = kullaniciBul_(o.k);
  if (!k || !aktifMi_(k.aktif)) throw new Hata('OTURUM_YOK', 'Kullanıcı pasif. Lütfen yöneticinizle görüşün.');
  return disaAcikKullanici_(k);
}

function cikisYap_(token) {
  PropertiesService.getScriptProperties().deleteProperty('OTURUM_' + token);
  CacheService.getScriptCache().remove('OTURUM_' + token);
  return {};
}

function oturumTemizle_() {
  var p = PropertiesService.getScriptProperties();
  var hepsi = p.getProperties(), simdi = Date.now();
  for (var k in hepsi) {
    if (k.indexOf('OTURUM_') !== 0) continue;
    try { if (JSON.parse(hepsi[k]).b < simdi) p.deleteProperty(k); } catch (e) { p.deleteProperty(k); }
  }
}

// =====================================================================
// LOG (her yıl ayrı Google Tablo dosyası; içinde Log, Log_2, ... sekmeleri)
// =====================================================================
function degisiklikler_(islem, tablo, kayitId, eski, yeni, kullanici, zaman) {
  var satirlar = [];
  var alanlar = {};
  var k;
  for (k in (eski || {})) alanlar[k] = true;
  for (k in (yeni || {})) alanlar[k] = true;
  for (k in alanlar) {
    if (k.charAt(0) === '_' || k === 'rev' || k === 'guncelleyen' || k === 'guncellemeZamani' || k === 'salt' || k === 'sifreHash') continue;
    var e = eski ? String(eski[k] === undefined ? '' : eski[k]) : '';
    var y = yeni ? String(yeni[k] === undefined ? '' : yeni[k]) : '';
    if (e !== y) satirlar.push([zaman, kullanici, islem, tablo, kayitId, k, e, y]);
  }
  return satirlar;
}

/**
 * Log yazar. Hata olursa ana işlemi bozmaz; uyarı metni döner.
 * Hız için log önce ANA dosyadaki "LogKuyruk" sekmesine (kaydın kendisiyle aynı kilit altında) eklenir;
 * logKuyrugunuTasi() zamanlayıcısı bunları yıllık LOG dosyasına taşır. Kuyruğa yazılamazsa doğrudan
 * yıllık dosyaya yazılır (eski yöntem). Böylece log hiçbir durumda kaybolmaz.
 */
function logYaz_(satirlar) {
  if (!satirlar || !satirlar.length) return null;
  if (_kilitte) {
    try {
      var k = logKuyrukSekmesi_(true);
      k.getRange(k.getLastRow() + 1, 1, satirlar.length, LOG_SEMA.length).setNumberFormat('@')
        .setValues(satirlar.map(function (s) { return s.map(hucre_); }));
      return null;
    } catch (e) {
      console.error('Log kuyruğa yazılamadı, doğrudan yazılıyor: ' + e);
    }
  }
  try {
    logDosyayaYaz_(satirlar, simdi_().slice(0, 4));
    return null;
  } catch (e) {
    console.error('Log yazılamadı: ' + e);
    return 'Kayıt yapıldı ancak log yazılamadı: ' + (e && e.message ? e.message : e);
  }
}

function logKuyrukSekmesi_(olustur) {
  var ss = ss_();
  var sh = ss.getSheetByName(LOG_KUYRUK);
  if (!sh && olustur) {
    sh = ss.insertSheet(LOG_KUYRUK);
    sh.getRange(1, 1, 1, LOG_SEMA.length).setValues([LOG_SEMA]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function logKuyrukSayisi_() {
  var sh = logKuyrukSekmesi_(false);
  return sh ? Math.max(0, sh.getLastRow() - 1) : 0;
}

/**
 * Zamanlayıcı (10 dk) + gece arşivi + menü: kuyruktaki logları yıllık LOG dosyasına taşır.
 * Satırlar ANCAK yıllık dosyaya yazıldıktan sonra kuyruktan silinir. Yazma hata verirse satırlar kuyrukta
 * kalır ve bir sonraki çalışmada tekrar denenir (en kötü durumda bir log iki kez yazılır; asla kaybolmaz).
 * Taşınan satır sayısını döner.
 */
function logKuyrugunuTasi() {
  if (!logKuyrukSayisi_()) return 0; // boşsa kilit bile alınmaz
  return kilitle_(function () {
    var sh = logKuyrukSekmesi_(false);
    var toplam = 0;
    while (sh && sh.getLastRow() >= 2 && toplam < LOG_TASIMA_PARTI) {
      var n = Math.min(sh.getLastRow() - 1, LOG_TASIMA_PARTI - toplam);
      var satirlar = sh.getRange(2, 1, n, LOG_SEMA.length).getDisplayValues();
      // Baştan itibaren aynı yıla ait ardışık satırlar tek seferde taşınır
      var yilOf = function (r) { var y = String(r[0] || '').slice(0, 4); return /^\d{4}$/.test(y) ? y : simdi_().slice(0, 4); };
      var yil = yilOf(satirlar[0]), m = 1;
      while (m < satirlar.length && yilOf(satirlar[m]) === yil) m++;
      logDosyayaYaz_(satirlar.slice(0, m), yil); // hata verirse silme yapılmaz
      SpreadsheetApp.flush();
      sh.deleteRows(2, m);
      toplam += m;
    }
    return toplam;
  });
}

/** Satırları yıllık LOG dosyasına yazar (dosya/sekme yoksa oluşturur). Hata durumunda istisna fırlatır. */
function logDosyayaYaz_(satirlar, yil) {
  var p = PropertiesService.getScriptProperties();
  var dosyaAnahtar = 'LOG_DOSYA_' + yil;
  var dosya = null;
  var id = p.getProperty(dosyaAnahtar);
  if (id) { try { dosya = SpreadsheetApp.openById(id); } catch (e) { dosya = null; } }
  if (!dosya) {
    var ana = ss_();
    dosya = SpreadsheetApp.create(ana.getName() + ' - LOG ' + yil);
    try {
      var klasorler = DriveApp.getFileById(ana.getId()).getParents();
      if (klasorler.hasNext()) DriveApp.getFileById(dosya.getId()).moveTo(klasorler.next());
    } catch (e) { /* klasöre taşınamazsa Drive kökünde kalır */ }
    var ilk = dosya.getSheets()[0];
    ilk.setName('Log');
    ilk.getRange(1, 1, 1, LOG_SEMA.length).setValues([LOG_SEMA]).setFontWeight('bold');
    ilk.setFrozenRows(1);
    p.setProperty(dosyaAnahtar, dosya.getId());
    p.setProperty('LOG_SEKME_' + yil, 'Log');
  }
  var sekmeAdi = p.getProperty('LOG_SEKME_' + yil) || 'Log';
  var sh = dosya.getSheetByName(sekmeAdi);
  if (!sh) { sh = dosya.insertSheet(sekmeAdi); sh.getRange(1, 1, 1, LOG_SEMA.length).setValues([LOG_SEMA]).setFontWeight('bold'); sh.setFrozenRows(1); }
  if (sh.getLastRow() + satirlar.length > LOG_SATIR_LIMITI) {
    var no = 2, m = sekmeAdi.match(/_(\d+)$/);
    if (m) no = parseInt(m[1], 10) + 1;
    sekmeAdi = 'Log_' + no;
    sh = dosya.getSheetByName(sekmeAdi) || dosya.insertSheet(sekmeAdi);
    sh.getRange(1, 1, 1, LOG_SEMA.length).setValues([LOG_SEMA]).setFontWeight('bold');
    sh.setFrozenRows(1);
    p.setProperty('LOG_SEKME_' + yil, sekmeAdi);
  }
  var temizSatirlar = satirlar.map(function (s) { return s.map(hucre_); });
  sh.getRange(sh.getLastRow() + 1, 1, temizSatirlar.length, LOG_SEMA.length).setNumberFormat('@').setValues(temizSatirlar);
}

// =====================================================================
// OKUMA
// =====================================================================
function tatilSet_(tatiller) {
  var s = {};
  for (var i = 0; i < tatiller.length; i++) {
    var t = tatiller[i];
    if (!aktifMi_(t.aktif)) continue;
    if (String(t.calisilacak || '').toUpperCase() === 'EVET') continue;
    if (tarihGecerli_(t.tarih)) s[t.tarih] = true;
  }
  return s;
}

/** Tatil kümesi — kısa süreli önbellekli (her kayıtta Tatiller sekmesini okumamak için). */
function tatilSetiGetir_() {
  var c = CacheService.getScriptCache();
  try { var v = c.get('TATIL_SET'); if (v) return JSON.parse(v); } catch (e) { /* önbellek okunamazsa tablodan */ }
  var s = tatilSet_(satirlariOku_(tablo_('Tatiller')));
  try { c.put('TATIL_SET', JSON.stringify(s), TATIL_ONBELLEK_SN); } catch (e) { /* çok büyükse önbelleğe alma */ }
  return s;
}
function tatilOnbellekTemizle_() { try { CacheService.getScriptCache().remove('TATIL_SET'); } catch (e) { /* yok say */ } }

function hepsiniGetir_() {
  var oku = function (ad) { return satirlariOku_(tablo_(ad)).map(temiz_); };
  return {
    isler: oku('Isler'),
    notlar: oku('Notlar'),
    ekipmanlar: oku('Ekipmanlar'),
    kodlar: oku('KodAnlamlari'),
    kapsamlar: oku('Kapsamlar'),
    kisiler: oku('Kisiler'),
    tatiller: oku('Tatiller'),
    kullanicilar: kullanicilar_().map(disaAcikKullanici_),
    veriSurumu: veriSurumu_(),
    bugun: bugun_(),
    simdi: simdi_(),
    ayarlar: { duzeltmeSuresiSaat: DUZELTME_SURESI_SAAT, apiSurum: APP_VERSION }
  };
}

// =====================================================================
// İŞ KAYDETME (ekleme + güncelleme + durum + zincirleme kayma)
// =====================================================================
var IS_DUZENLENEBILIR = ['tanim', 'ekipmanId', 'kod', 'kapsamId', 'ustIsId', 'sorumlular', 'takipEdenler',
  'sure', 'gunTipi', 'baslangicTipi', 'baslangic', 'onculId', 'bekleme', 'durum', 'gercekBitis'];

function idListesi_(v) {
  if (Array.isArray(v)) v = v.join(',');
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; })
    .filter(function (x, i, a) { return a.indexOf(x) === i; }).join(',');
}

// Hızlı yolda DEĞİŞMEMESİ gereken (tarih/hiyerarşi etkileyen) alanlar
var IS_TARIH_ALANLARI = ['ustIsId', 'sure', 'gunTipi', 'baslangicTipi', 'baslangic', 'onculId', 'bekleme'];

/** Tek bir satırı ID ile bulur (tüm tabloyu okumadan). Yoksa null. */
function satirBul_(t, id) {
  var son = t.sh.getLastRow();
  if (son < 2 || !id || t.idx.id === undefined) return null;
  var h = t.sh.getRange(2, t.idx.id + 1, son - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!h) return null;
  var satir = t.sh.getRange(h.getRow(), 1, 1, t.sutunSayisi).getDisplayValues()[0];
  var o = { _satir: h.getRow() };
  for (var b in t.idx) o[b] = satir[t.idx[b]];
  return String(o.id) === String(id) ? o : null;
}

/**
 * veri: { is: {id?, ...alanlar}, baseRev, zorla }
 * Sadece gönderilen alanlar değişir (kısmi güncelleme).
 * Önce HIZLI YOL denenir: mevcut bir işte tarih/hiyerarşi alanları değişmiyorsa sadece o satır (ve varsa öncülü)
 * okunur. Hesaplanan tarihler mevcutla birebir aynı değilse veya emin olunamazsa hiçbir şey yazmadan
 * TAM YOLA (tüm tablo + zincir hesabı) dönülür. Sonuç her iki yolda da aynıdır.
 */
function isKaydet_(veri, kullanici) {
  var gelen = veri.is || {};
  if (gelen.id) {
    var hizli = isKaydetCekirdek_(veri, kullanici, true);
    if (hizli) return hizli;
  }
  return isKaydetCekirdek_(veri, kullanici, false);
}

function isKaydetCekirdek_(veri, kullanici, hizliMod) {
  var gelen = veri.is || {};
  var t = tablo_('Isler');
  var isMap = {}, idSet = {};
  if (hizliMod) {
    var mevcutIs = satirBul_(t, String(gelen.id));
    if (!mevcutIs) return null;
    for (var ha = 0; ha < IS_TARIH_ALANLARI.length; ha++) {
      var hAlan = IS_TARIH_ALANLARI[ha];
      if (!Object.prototype.hasOwnProperty.call(gelen, hAlan) || gelen[hAlan] === undefined) continue;
      var hDeger = String(gelen[hAlan] === null ? '' : gelen[hAlan]).trim();
      if (hDeger !== String(mevcutIs[hAlan] || '').trim()) return null; // tarih etkilenebilir -> tam yol
    }
    // Bitti/İptal'den çıkan iş: bağlı işlerin zinciri yeniden değerlendirilmeli -> tam yol
    if ((mevcutIs.durum === 'BITTI' || mevcutIs.durum === 'IPTAL') && gelen.durum && gelen.durum !== mevcutIs.durum) return null;
    isMap[mevcutIs.id] = mevcutIs;
    if (mevcutIs.baslangicTipi === 'ONCUL') {
      var onc = satirBul_(t, mevcutIs.onculId);
      if (!onc) return null;
      isMap[onc.id] = onc;
    }
  } else {
    var tumIsler = satirlariOku_(t);
    for (var i = 0; i < tumIsler.length; i++) { isMap[tumIsler[i].id] = tumIsler[i]; idSet[tumIsler[i].id] = true; }
  }
  var tatilSet = tatilSetiGetir_();
  var simdi = simdi_(), bugun = bugun_(), simdiMs = zamanMs_(simdi);
  var duzeltmeMs = DUZELTME_SURESI_SAAT * 3600000;

  var yeni = !gelen.id;
  var is, eski;
  if (yeni) {
    is = { id: yeniIsId_(idSet), durum: 'BASLANMADI', durumZamani: simdi, gunTipi: 'IS', baslangicTipi: 'TARIH',
           sure: '1', bekleme: '0', olusturan: kullanici.kullaniciAdi, olusturmaZamani: simdi, rev: '0' };
    eski = {};
  } else {
    is = isMap[String(gelen.id)];
    if (!is) throw new Hata('BULUNAMADI', 'İş bulunamadı: ' + gelen.id);
    if (String(veri.baseRev) !== String(is.rev) && !veri.zorla) {
      throw new Hata('CAKISMA', 'Bu iş siz düzenlerken başka biri tarafından değiştirildi (' +
        (is.guncelleyen || '?') + ', ' + (is.guncellemeZamani || '?') + ').', { guncel: temiz_(is) });
    }
    eski = temiz_(is);
  }

  // --- Alanları uygula (sadece gönderilenler) ---
  var istenenDurum = null, istenenGercekBitis = null;
  for (var a = 0; a < IS_DUZENLENEBILIR.length; a++) {
    var alan = IS_DUZENLENEBILIR[a];
    if (!Object.prototype.hasOwnProperty.call(gelen, alan) || gelen[alan] === undefined) continue;
    var deger = gelen[alan] === null ? '' : gelen[alan];
    if (alan === 'durum') { istenenDurum = String(deger); continue; }
    if (alan === 'gercekBitis') { istenenGercekBitis = String(deger); continue; }
    if (alan === 'sorumlular' || alan === 'takipEdenler') deger = idListesi_(deger);
    is[alan] = String(deger).trim();
  }

  // --- Doğrulamalar ---
  if (!is.tanim) throw new Hata('EKSIK_ALAN', 'Tanım boş olamaz.');
  if (GUN_TIPLERI.indexOf(is.gunTipi) < 0) is.gunTipi = 'IS';
  if (BASLANGIC_TIPLERI.indexOf(is.baslangicTipi) < 0) is.baslangicTipi = 'TARIH';
  var sure = parseInt(is.sure, 10);
  if (isNaN(sure) || sure < 1 || sure > 3650) throw new Hata('GECERSIZ_SURE', 'Süre 1 ile 3650 gün arasında olmalı.');
  is.sure = String(sure);
  var bek = parseInt(is.bekleme || '0', 10);
  if (isNaN(bek) || bek < 0 || bek > 3650) throw new Hata('GECERSIZ_SURE', 'Bekleme 0 ile 3650 gün arasında olmalı.');
  is.bekleme = String(bek);

  isMap[is.id] = is; // hesaplamalar için (yeni iş dahil)
  if (hizliMod) {
    // Tarih alanları değişmedi: öncül/döngü/hiyerarşi kontrolleri mevcut durumda zaten geçerli.
    var hBas = is.baslangic, hBit = is.bitis;
    if (is.baslangicTipi !== 'ONCUL') is.onculId = '';
    if (is.baslangicTipi === 'YOK') is.bekleme = '0';
    try { tarihleriHesapla_(is, isMap, tatilSet); } catch (e) { return null; }
    if (is.baslangic !== hBas || is.bitis !== hBit || is.onculId !== eski.onculId || is.bekleme !== eski.bekleme) return null;
  } else if (is.baslangicTipi === 'ONCUL') {
    if (!is.onculId) throw new Hata('GECERSIZ_ONCUL', 'Öncül iş ID girin.');
    if (String(is.onculId) === String(is.id)) throw new Hata('DONGU', 'Bir iş kendisinin öncülü olamaz.');
    if (!isMap[is.onculId]) throw new Hata('GECERSIZ_ONCUL', 'Öncül iş bulunamadı: ' + is.onculId);
    if (onculDongusuVar_(is.id, is.onculId, isMap)) throw new Hata('DONGU', 'Döngüsel bağımlılık kurulamaz (ör. A → B → A).');
  } else {
    is.onculId = '';
    if (is.baslangicTipi === 'YOK') {
      is.bekleme = '0';
      for (var bk in isMap) {
        if (isMap[bk].baslangicTipi === 'ONCUL' && String(isMap[bk].onculId) === String(is.id)) {
          throw new Hata('GECERSIZ_ONCUL', 'Bu işe bağlı (öncülü bu iş olan) işler var: ' + bk + '. Tarihsiz yapmadan önce onları başka bir tarihe/işe bağlayın.');
        }
      }
    }
  }
  if (!hizliMod) {
    var hh = hiyerarsiHatasi_(is.id, is.ustIsId, isMap);
    if (hh) throw new Hata('HIYERARSI', hh);
    // --- Tarihler ---
    tarihleriHesapla_(is, isMap, tatilSet);
  }

  // İlk plan (baseline): oluşturulduktan sonra 8 saat boyunca güncel planla birlikte değişir, sonra kilitlenir.
  if (yeni || simdiMs - zamanMs_(is.olusturmaZamani) < duzeltmeMs || !is.ilkBaslangic) {
    is.ilkBaslangic = is.baslangic;
    is.ilkBitis = is.bitis;
  }

  // --- Durum ve gerçek bitiş ---
  if (istenenDurum !== null && istenenDurum !== '') {
    if (DURUMLAR.indexOf(istenenDurum) < 0) throw new Hata('GECERSIZ_DURUM', 'Geçersiz durum: ' + istenenDurum);
    if (istenenDurum !== is.durum) {
      var eskiDurum = is.durum;
      is.durum = istenenDurum;
      is.durumZamani = simdi;
      if (istenenDurum === 'BITTI') {
        is.gercekBitis = bugun;
        is.gercekBitisZamani = simdi;
      } else if (eskiDurum === 'BITTI') {
        is.gercekBitis = '';
        is.gercekBitisZamani = '';
      }
    }
  }
  if (istenenGercekBitis !== null && istenenGercekBitis !== '' && is.durum === 'BITTI' && istenenGercekBitis !== is.gercekBitis) {
    if (!tarihGecerli_(istenenGercekBitis)) throw new Hata('GECERSIZ_TARIH', 'Gerçek bitiş tarihi geçersiz.');
    if (istenenGercekBitis > bugun) throw new Hata('GECERSIZ_TARIH', 'Gerçek bitiş tarihi bugünden ileri olamaz.');
    if (eski.durum === 'BITTI' && simdiMs - zamanMs_(is.gercekBitisZamani) >= duzeltmeMs) {
      throw new Hata('KILITLI', 'Gerçek bitiş tarihi ' + DUZELTME_SURESI_SAAT + ' saat sonra kilitlenir; artık değiştirilemez.');
    }
    is.gercekBitis = istenenGercekBitis;
  }

  is.guncelleyen = kullanici.kullaniciAdi;
  is.guncellemeZamani = simdi;
  is.rev = String((parseInt(is.rev, 10) || 0) + 1);

  // --- Zincirleme kayma ---
  var zincirEski = {};
  for (var z in isMap) if (z !== is.id) zincirEski[z] = { baslangic: isMap[z].baslangic, bitis: isMap[z].bitis, ilkBaslangic: isMap[z].ilkBaslangic, ilkBitis: isMap[z].ilkBitis };
  var zincir = hizliMod ? [] : zincirleHesapla_(is.id, isMap, tatilSet); // hızlı yolda tarih değişmediği için zincir etkilenmez

  // --- Yaz ---
  var logSatirlari = degisiklikler_(yeni ? 'EKLE' : 'GUNCELLE', 'Isler', is.id, eski, temiz_(is), kullanici.kullaniciAdi, simdi);
  if (yeni) satirEkle_(t, is); else satirYaz_(t, is);

  var degisenler = [temiz_(is)];
  for (var j = 0; j < zincir.length; j++) {
    var d = isMap[zincir[j]];
    var once = zincirEski[d.id];
    var dEski = temiz_(d);
    dEski.baslangic = once.baslangic; dEski.bitis = once.bitis;
    if (simdiMs - zamanMs_(d.olusturmaZamani) < duzeltmeMs) { d.ilkBaslangic = d.baslangic; d.ilkBitis = d.bitis; }
    d.guncelleyen = kullanici.kullaniciAdi;
    d.guncellemeZamani = simdi;
    d.rev = String((parseInt(d.rev, 10) || 0) + 1);
    satirYaz_(t, d);
    logSatirlari = logSatirlari.concat(degisiklikler_('ZINCIR', 'Isler', d.id, dEski, temiz_(d), kullanici.kullaniciAdi + ' (öncül ' + is.id + ')', simdi));
    degisenler.push(temiz_(d));
  }

  var uyari = logYaz_(logSatirlari);
  var sonuc = { is: temiz_(is), degisenler: degisenler, hizliYol: !!hizliMod };
  if (uyari) sonuc.uyari = uyari;
  return sonuc;
}

// =====================================================================
// NOTLAR (sadece ekleme; düzenleme/silme yok)
// =====================================================================
function notEkle_(veri, kullanici) {
  var metin = String(veri.metin || '').trim();
  if (!metin) throw new Hata('EKSIK_ALAN', 'Not boş olamaz.');
  if (metin.length > 5000) throw new Hata('EKSIK_ALAN', 'Not en fazla 5000 karakter olabilir.');
  var isT = tablo_('Isler');
  var col = isT.idx.id + 1, son = isT.sh.getLastRow();
  var bulundu = son >= 2 && isT.sh.getRange(2, col, son - 1, 1).createTextFinder(String(veri.isId)).matchEntireCell(true).findNext();
  if (!bulundu) throw new Hata('BULUNAMADI', 'İş bulunamadı: ' + veri.isId);
  var simdi = simdi_();
  var not = { id: Utilities.getUuid().replace(/-/g, '').slice(0, 12), isId: String(veri.isId), zaman: simdi, kullanici: kullanici.kullaniciAdi, metin: metin };
  satirEkle_(tablo_('Notlar'), not);
  var uyari = logYaz_([[simdi, kullanici.kullaniciAdi, 'NOT', 'Notlar', not.isId, 'metin', '', metin]]);
  var sonuc = { not: temiz_(not) };
  if (uyari) sonuc.uyari = uyari;
  return sonuc;
}

// =====================================================================
// TANIMLAR (ekipman, kod anlamı, kapsam, kişi, tatil)
// =====================================================================
function tanimKaydet_(veri, kullanici) {
  var tip = TANIMLAR[veri.tur];
  if (!tip) throw new Hata('GECERSIZ_ISTEK', 'Geçersiz tanım türü: ' + veri.tur);
  var gelen = veri.kayit || {};
  var t = tablo_(tip.sekme);
  var kayitlar = satirlariOku_(t);
  var anahtarDeger = String(gelen[tip.anahtar] || '').trim();
  if (veri.tur === 'tatil' && !tarihGecerli_(anahtarDeger)) throw new Hata('GECERSIZ_TARIH', 'Tatil tarihi geçersiz.');

  var kayit = null;
  for (var i = 0; i < kayitlar.length; i++) if (String(kayitlar[i][tip.anahtar]) === anahtarDeger && anahtarDeger) { kayit = kayitlar[i]; break; }
  if (!kayit && anahtarDeger && veri.tur !== 'tatil') throw new Hata('BULUNAMADI', 'Kayıt bulunamadı: ' + anahtarDeger);
  var yeni = !kayit;
  var eski = yeni ? {} : temiz_(kayit);
  if (yeni) {
    kayit = {};
    kayit[tip.anahtar] = veri.tur === 'tatil' ? anahtarDeger : yeniTanimId_(kayitlar);
    kayit.aktif = 'EVET';
  }
  for (var a = 0; a < tip.alanlar.length; a++) {
    var alan = tip.alanlar[a];
    if (Object.prototype.hasOwnProperty.call(gelen, alan) && gelen[alan] !== undefined) kayit[alan] = String(gelen[alan] === null ? '' : gelen[alan]).trim();
  }
  for (var z = 0; z < tip.zorunlu.length; z++) if (!kayit[tip.zorunlu[z]]) throw new Hata('EKSIK_ALAN', 'Zorunlu alan boş: ' + tip.zorunlu[z]);
  if (kayit.aktif) kayit.aktif = aktifMi_(kayit.aktif) ? 'EVET' : 'HAYIR';

  if (veri.tur === 'tatil') {
    kayit.tip = String(kayit.tip || 'RESMI').toUpperCase() === 'ARIFE' ? 'ARIFE' : 'RESMI';
    kayit.calisilacak = String(kayit.calisilacak || '').toUpperCase() === 'EVET' ? 'EVET' : 'HAYIR';
  }
  if (veri.tur === 'kod') {
    var ekp = satirlariOku_(tablo_('Ekipmanlar')).some(function (e) { return String(e.id) === String(kayit.ekipmanId); });
    if (!ekp) throw new Hata('BULUNAMADI', 'Ekipman bulunamadı: ' + kayit.ekipmanId);
    var cift = kayitlar.some(function (k) {
      return String(k.id) !== String(kayit.id) && aktifMi_(k.aktif) && String(k.ekipmanId) === String(kayit.ekipmanId) &&
        String(k.kod).toUpperCase() === String(kayit.kod).toUpperCase();
    });
    if (cift && aktifMi_(kayit.aktif)) throw new Hata('CIFT_KAYIT', 'Bu ekipman için "' + kayit.kod + '" kodu zaten tanımlı.');
  }
  if (veri.tur === 'kisi') {
    kayit.takmaAdlar = takmaAdListesi_(kayit.takmaAdlar, kayit.ad).join(', ');
    var ayniKisi = kayitlar.some(function (k) {
      return String(k.id) !== String(kayit.id) && aktifMi_(k.aktif) && buyukHarf_(k.ad) === buyukHarf_(kayit.ad) && buyukHarf_(k.aciklama) === buyukHarf_(kayit.aciklama);
    });
    if (ayniKisi && aktifMi_(kayit.aktif)) {
      throw new Hata('CIFT_KAYIT', '"' + kayit.ad + '" ' + (kayit.aciklama ? '(' + kayit.aciklama + ') ' : '') +
        'zaten tanımlı. Aynı isimde iki kişiyi ayırmak için Açıklama alanına soyad veya birim yazın.');
    }
  }
  if (veri.tur === 'ekipman' || veri.tur === 'kapsam') {
    var ayni = kayitlar.some(function (k) {
      return String(k.id) !== String(kayit.id) && aktifMi_(k.aktif) && String(k.ad).toLocaleUpperCase('tr') === String(kayit.ad).toLocaleUpperCase('tr');
    });
    if (ayni && aktifMi_(kayit.aktif)) throw new Hata('CIFT_KAYIT', '"' + kayit.ad + '" zaten tanımlı.');
  }

  if (yeni) satirEkle_(t, kayit); else satirYaz_(t, kayit);
  var simdi = simdi_();
  if (veri.tur === 'tatil') tatilOnbellekTemizle_();
  var uyari = logYaz_(degisiklikler_(yeni ? 'EKLE' : 'GUNCELLE', tip.sekme, kayit[tip.anahtar], eski, temiz_(kayit), kullanici.kullaniciAdi, simdi));
  var sonuc = { kayit: temiz_(kayit) };
  if (uyari) sonuc.uyari = uyari;
  return sonuc;
}

// =====================================================================
// SİSTEM KULLANICILARI
// =====================================================================
function kullaniciKaydet_(veri, kullanici) {
  var ad = String(veri.kullaniciAdi || '').trim();
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(ad)) throw new Hata('EKSIK_ALAN', 'Kullanıcı adı 2-40 karakter; harf (Türkçe karakter hariç), rakam, nokta, tire içerebilir.');
  var sonuc = kullaniciYaz_(ad, veri.adSoyad, veri.sifre, veri.aktif, kullanici.kullaniciAdi);
  return { kullanici: sonuc.kullanici, uyari: sonuc.uyari };
}

/** Menüden (kurulum) ve API'den ortak kullanılır. */
function kullaniciYaz_(ad, adSoyad, sifre, aktif, yapan) {
  var t = tablo_('Kullanicilar');
  var liste = satirlariOku_(t);
  var k = null;
  for (var i = 0; i < liste.length; i++) if (String(liste[i].kullaniciAdi) === ad) { k = liste[i]; break; }
  var yeni = !k;
  var eski = yeni ? {} : temiz_(k);
  if (yeni) {
    if (!sifre) throw new Hata('EKSIK_ALAN', 'Yeni kullanıcı için şifre gerekli.');
    k = { kullaniciAdi: ad, aktif: 'EVET', olusturmaZamani: simdi_() };
  }
  if (adSoyad !== undefined && adSoyad !== null) k.adSoyad = String(adSoyad).trim();
  if (aktif !== undefined && aktif !== null && aktif !== '') {
    var yeniAktif = aktifMi_(aktif) ? 'EVET' : 'HAYIR';
    if (yeniAktif === 'HAYIR') {
      if (ad === yapan) throw new Hata('YETKI', 'Kendi hesabınızı pasif yapamazsınız.');
      var digerAktif = liste.some(function (x) { return x.kullaniciAdi !== ad && aktifMi_(x.aktif); });
      if (!digerAktif) throw new Hata('YETKI', 'Son aktif kullanıcı pasif yapılamaz.');
    }
    k.aktif = yeniAktif;
  }
  if (sifre) {
    if (String(sifre).length < 6) throw new Hata('EKSIK_ALAN', 'Şifre en az 6 karakter olmalı.');
    k.salt = Utilities.getUuid();
    k.sifreHash = sifreHash_(k.salt, String(sifre));
  }
  if (yeni) satirEkle_(t, k); else satirYaz_(t, k);
  kullaniciOnbellekTemizle_();
  var logS = degisiklikler_(yeni ? 'EKLE' : 'GUNCELLE', 'Kullanicilar', ad, eski, temiz_(k), yapan, simdi_());
  if (sifre && !yeni) logS.push([simdi_(), yapan, 'SIFRE', 'Kullanicilar', ad, 'sifre', '***', '***']);
  return { kullanici: disaAcikKullanici_(k), uyari: logYaz_(logS) };
}

function sifreDegistir_(veri, kullanici) {
  var k = kullaniciBul_(kullanici.kullaniciAdi);
  if (!k || !sabitSureKarsilastir_(sifreHash_(k.salt, String(veri.eskiSifre || '')), String(k.sifreHash))) {
    throw new Hata('GIRIS_HATALI', 'Mevcut şifre hatalı.');
  }
  var s = kullaniciYaz_(kullanici.kullaniciAdi, undefined, String(veri.yeniSifre || ''), undefined, kullanici.kullaniciAdi);
  return { uyari: s.uyari };
}

// =====================================================================
// KURULUM (Google Tablo menüsü)
// =====================================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Proje Takip')
    .addItem('1) Kurulumu Çalıştır / Güncelle', 'menuKurulum')
    .addItem('2) Yönetici Ekle / Şifre Sıfırla', 'menuYoneticiEkle')
    .addSeparator()
    .addItem('Resmi Tatilleri Yükle (eksikleri ekler)', 'menuTatilYukle')
    .addItem('Şimdi Drive\'a Yedekle', 'menuYedekle')
    .addItem('Şimdi Arşivle (1 aydan eski Bitti/İptal)', 'menuArsivle')
    .addItem('Logları Şimdi Aktar (LogKuyruk → LOG dosyası)', 'menuLogTasi')
    .addItem('Sürüm Bilgisi', 'menuSurum')
    .addToUi();
}

function menuKurulum() {
  var ui = SpreadsheetApp.getUi();
  var rapor = kurulum_();
  var mesaj = 'Kurulum tamamlandı (API v' + APP_VERSION + ').\n\n' + rapor.join('\n');
  if (!satirlariOku_(tablo_('Kullanicilar')).length) mesaj += '\n\nŞimdi "2) Yönetici Ekle" ile ilk kullanıcınızı oluşturun.';
  ui.alert('Proje Takip', mesaj, ui.ButtonSet.OK);
}

function menuYoneticiEkle() {
  var ui = SpreadsheetApp.getUi();
  kurulum_();
  var r1 = ui.prompt('Yönetici Ekle / Şifre Sıfırla (1/3)', 'Kullanıcı adı (ör. ahmet.yilmaz — Türkçe karakter ve boşluk yok):', ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  var ad = r1.getResponseText().trim();
  var r2 = ui.prompt('Yönetici Ekle (2/3)', 'Ad Soyad (listelerde ve notlarda görünür):', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  var r3 = ui.prompt('Yönetici Ekle (3/3)', 'Şifre (en az 6 karakter). Mevcut kullanıcıysa şifresi sıfırlanır:', ui.ButtonSet.OK_CANCEL);
  if (r3.getSelectedButton() !== ui.Button.OK) return;
  try {
    if (!/^[A-Za-z0-9._-]{2,40}$/.test(ad)) throw new Hata('EKSIK_ALAN', 'Kullanıcı adı geçersiz.');
    kilitle_(function () { return kullaniciYaz_(ad, r2.getResponseText(), r3.getResponseText(), 'EVET', 'kurulum-menusu'); });
    veriSurumuArtir_();
    ui.alert('Tamam', '"' + ad + '" kaydedildi. Web uygulamasından bu bilgilerle giriş yapabilirsiniz.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Hata', e.mesaj || String(e), ui.ButtonSet.OK);
  }
}

function menuTatilYukle() {
  var n = kilitle_(function () { return tatilleriYukle_(); });
  veriSurumuArtir_();
  SpreadsheetApp.getUi().alert('Tatiller', n + ' yeni tatil günü eklendi. Dini bayram tarihlerini Diyanet takvimiyle kontrol edin.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function menuSurum() {
  var kuyruk = logKuyrukSayisi_();
  var mesaj = 'API sürümü: v' + APP_VERSION + '\nVeri sürümü: ' + veriSurumu_() + '\nLog kuyruğunda bekleyen: ' + kuyruk;
  if (kuyruk > LOG_KUYRUK_UYARI) mesaj += '\n\nUYARI: Log kuyruğu birikmiş. "Logları Şimdi Aktar" seçin; sorun sürerse Kurulum\'u yeniden çalıştırın (zamanlayıcı kurulur). Kuyruktaki loglar kaybolmaz.';
  SpreadsheetApp.getUi().alert('Proje Takip', mesaj, SpreadsheetApp.getUi().ButtonSet.OK);
}

function menuLogTasi() {
  var n = 0, kalan;
  try { n = logKuyrugunuTasi(); } catch (e) { SpreadsheetApp.getUi().alert('Hata', 'Loglar taşınamadı (kuyrukta duruyor, kayıp yok): ' + (e.mesaj || e), SpreadsheetApp.getUi().ButtonSet.OK); return; }
  kalan = logKuyrukSayisi_();
  SpreadsheetApp.getUi().alert('Log', n + ' log satırı LOG dosyasına taşındı.' + (kalan ? ' Kuyrukta kalan: ' + kalan + ' (tekrar çalıştırın).' : ''), SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Sekmeleri oluşturur/eksik sütunları SONA ekler. Mevcut veriye dokunmaz. Tekrar çalıştırmak güvenlidir. */
function kurulum_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var p = PropertiesService.getScriptProperties();
  p.setProperty('SS_ID', ss.getId());
  ss.setSpreadsheetTimeZone(TZ);
  var rapor = [];
  for (var ad in SEMA) {
    var sh = ss.getSheetByName(ad);
    if (!sh) {
      sh = ss.insertSheet(ad);
      rapor.push('+ "' + ad + '" sekmesi oluşturuldu.');
    }
    var sonSutun = sh.getLastColumn();
    var mevcut = sonSutun ? sh.getRange(1, 1, 1, sonSutun).getDisplayValues()[0] : [];
    var eksik = SEMA[ad].filter(function (b) { return mevcut.indexOf(b) < 0; });
    if (eksik.length) {
      var dolu = 0;
      for (var mi = 0; mi < mevcut.length; mi++) if (mevcut[mi] !== '') dolu = mi + 1;
      var bas = dolu + 1; // Yeni sütunlar her zaman son dolu başlığın SAĞINA eklenir
      if (sh.getMaxColumns() < bas + eksik.length - 1) sh.insertColumnsAfter(sh.getMaxColumns(), bas + eksik.length - 1 - sh.getMaxColumns());
      sh.getRange(1, bas, 1, eksik.length).setValues([eksik]);
      if (mevcut.length) rapor.push('+ "' + ad + '" sekmesine eklenen sütunlar: ' + eksik.join(', '));
    }
    var toplam = sh.getLastColumn();
    sh.getRange(1, 1, sh.getMaxRows(), toplam).setNumberFormat('@');
    sh.getRange(1, 1, 1, toplam).setFontWeight('bold').setBackground('#e8eaed');
    sh.setFrozenRows(1);
  }
  // Kullanılmayan varsayılan sayfa
  var bos = ss.getSheetByName('Sayfa1') || ss.getSheetByName('Sheet1');
  if (bos && bos.getLastRow() === 0 && ss.getSheets().length > 1) { ss.deleteSheet(bos); }
  // Şifre sütunlarını gizle
  var ku = ss.getSheetByName('Kullanicilar');
  var kb = ku.getRange(1, 1, 1, ku.getLastColumn()).getDisplayValues()[0];
  ['salt', 'sifreHash'].forEach(function (b) { var i = kb.indexOf(b); if (i >= 0) ku.hideColumns(i + 1); });

  if (!p.getProperty('IS_ID_SAYAC')) {
    var isler = satirlariOku_(tablo_('Isler'));
    var m = ILK_IS_ID;
    isler.forEach(function (x) { var n = parseInt(x.id, 10); if (n > m && n <= SON_IS_ID) m = n; });
    p.setProperty('IS_ID_SAYAC', String(m));
  }
  if (!p.getProperty('VERI_SURUMU')) p.setProperty('VERI_SURUMU', '1');
  if (!p.getProperty('TATIL_YUKLENDI')) {
    var n = tatilleriYukle_();
    p.setProperty('TATIL_YUKLENDI', 'EVET');
    rapor.push('+ ' + n + ' resmi tatil günü yüklendi (2026-2030).');
  }
  if (!ss.getSheetByName(LOG_KUYRUK)) { logKuyrukSekmesi_(true); rapor.push('+ "' + LOG_KUYRUK + '" sekmesi oluşturuldu (loglar önce buraya yazılır, 10 dk içinde LOG dosyasına taşınır).'); }
  tatilOnbellekTemizle_();
  kullaniciOnbellekTemizle_();
  zamanlayicilariKur_().forEach(function (r) { rapor.push(r); });
  if (!rapor.length) rapor.push('Tüm sekmeler güncel, değişiklik gerekmedi.');
  return rapor;
}

/** Eksik tatil günlerini ekler; var olanlara (elle düzeltilmiş olabilir) dokunmaz. */
function tatilleriYukle_() {
  var t = tablo_('Tatiller');
  var mevcut = {};
  satirlariOku_(t).forEach(function (x) { mevcut[x.tarih] = true; });
  var eklenecek = [];
  function ekle(tarih, ad, tip) {
    if (mevcut[tarih]) return;
    mevcut[tarih] = true;
    eklenecek.push({ tarih: tarih, ad: ad, tip: tip || 'RESMI', calisilacak: 'HAYIR', aktif: 'EVET' });
  }
  for (var yil = 2026; yil <= 2030; yil++) {
    SABIT_TATILLER.forEach(function (s) { ekle(yil + '-' + s[0], s[1], s[2]); });
    var d = DINI_BAYRAMLAR[yil];
    if (!d) continue;
    [['ramazan', 'Ramazan Bayramı'], ['kurban', 'Kurban Bayramı']].forEach(function (b) {
      var v = d[b[0]];
      ekle(v[0], b[1] + ' Arifesi', 'ARIFE');
      for (var g = 0; g < v[2]; g++) ekle(gunEkle_(v[1], g), b[1] + ' ' + (g + 1) + '. Gün');
    });
  }
  eklenecek.sort(function (a, b) { return a.tarih < b.tarih ? -1 : 1; });
  if (eklenecek.length) {
    var bas = t.sh.getLastRow() + 1;
    var satirlar = eklenecek.map(function (o) { return satirDizisi_(t, o, null); });
    t.sh.getRange(bas, 1, satirlar.length, t.sutunSayisi).setNumberFormat('@').setValues(satirlar);
  }
  tatilOnbellekTemizle_();
  return eklenecek.length;
}


// =====================================================================
// ZAMANLAYICILAR (Trigger): günlük arşiv, haftalık Drive yedeği
// =====================================================================
function zamanlayicilariKur_() {
  var mevcut = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  var rapor = [];
  if (mevcut.indexOf('gunlukArsiv') < 0) {
    ScriptApp.newTrigger('gunlukArsiv').timeBased().everyDays(1).atHour(2).create();
    rapor.push('+ Günlük arşiv zamanlayıcısı kuruldu (her gece 02:00-03:00).');
  }
  if (mevcut.indexOf('haftalikYedek') < 0) {
    ScriptApp.newTrigger('haftalikYedek').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
    rapor.push('+ Haftalık Drive yedeği zamanlayıcısı kuruldu (her Pazar 03:00-04:00).');
  }
  if (mevcut.indexOf('logKuyrugunuTasi') < 0) {
    ScriptApp.newTrigger('logKuyrugunuTasi').timeBased().everyMinutes(10).create();
    rapor.push('+ Log taşıma zamanlayıcısı kuruldu (10 dakikada bir LogKuyruk → yıllık LOG dosyası).');
  }
  return rapor;
}

/** Zamanlayıcı: her gece */
function gunlukArsiv() {
  var n = kilitle_(function () { return arsivle_(ARSIV_GUN); });
  if (n) veriSurumuArtir_();
  try { logKuyrugunuTasi(); } catch (e) { console.error('Log kuyruğu taşınamadı (sonra tekrar denenecek): ' + e); }
  return n;
}

/** Zamanlayıcı: her hafta */
function haftalikYedek() { return driveYedek_('HAFTALIK'); }

function menuYedekle() {
  var ad = driveYedek_('ELLE');
  SpreadsheetApp.getUi().alert('Yedek', '"' + ad + '" oluşturuldu (Drive > Yedekler klasörü).', SpreadsheetApp.getUi().ButtonSet.OK);
}
function menuArsivle() {
  var n = gunlukArsiv();
  SpreadsheetApp.getUi().alert('Arşiv', n + ' iş arşive taşındı.', SpreadsheetApp.getUi().ButtonSet.OK);
}

// =====================================================================
// DRIVE YEDEĞİ
// =====================================================================
function anaKlasor_() {
  var p = DriveApp.getFileById(ss_().getId()).getParents();
  return p.hasNext() ? p.next() : DriveApp.getRootFolder();
}

/** Ana tablonun tarihli kopyasını "Yedekler" klasörüne alır; en yeni YEDEK_SAKLA adet tutulur. */
function driveYedek_(etiket) {
  var ana = ss_();
  var ust = anaKlasor_();
  var it = ust.getFoldersByName('Yedekler');
  var klasor = it.hasNext() ? it.next() : ust.createFolder('Yedekler');
  var onek = ana.getName() + ' - YEDEK ';
  var ad = onek + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HHmm') + (etiket ? ' ' + etiket : '');
  SpreadsheetApp.flush();
  DriveApp.getFileById(ana.getId()).makeCopy(ad, klasor);
  var liste = [], f = klasor.getFiles();
  while (f.hasNext()) { var x = f.next(); if (x.getName().indexOf(onek) === 0) liste.push(x); }
  liste.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  liste.slice(YEDEK_SAKLA).forEach(function (x) { x.setTrashed(true); });
  return ad;
}

// =====================================================================
// ARŞİV (her yıl ayrı Google Tablo: "<ad> - ARSIV <yıl>", sekmeler Isler/Notlar)
// =====================================================================
function dosyaTablo_(dosya, ad, basliklar) {
  var sh = dosya.getSheetByName(ad);
  if (!sh) {
    var bos = dosya.getSheets().length === 1 && dosya.getSheets()[0].getLastRow() === 0 && !dosya.getSheetByName('Isler') && !dosya.getSheetByName('Notlar');
    sh = bos ? dosya.getSheets()[0] : dosya.insertSheet(ad);
    sh.setName(ad);
  }
  var son = sh.getLastColumn();
  var mevcut = son ? sh.getRange(1, 1, 1, son).getDisplayValues()[0] : [];
  var eksik = basliklar.filter(function (b) { return b && mevcut.indexOf(b) < 0; });
  if (eksik.length) {
    var dolu = 0;
    for (var i = 0; i < mevcut.length; i++) if (mevcut[i] !== '') dolu = i + 1;
    sh.getRange(1, dolu + 1, 1, eksik.length).setValues([eksik]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var sutun = sh.getLastColumn();
  var b2 = sh.getRange(1, 1, 1, sutun).getDisplayValues()[0], idx = {};
  for (var j = 0; j < b2.length; j++) if (b2[j]) idx[b2[j]] = j;
  return { sh: sh, ad: ad, basliklar: b2, idx: idx, sutunSayisi: sutun };
}

function arsivDosyasi_(yil, olustur) {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('ARSIV_DOSYA_' + yil);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { /* yeniden oluştur */ } }
  if (!olustur) return null;
  var ana = ss_();
  var dosya = SpreadsheetApp.create(ana.getName() + ' - ARSIV ' + yil);
  try { DriveApp.getFileById(dosya.getId()).moveTo(anaKlasor_()); } catch (e) { /* kökte kalır */ }
  p.setProperty('ARSIV_DOSYA_' + yil, dosya.getId());
  return dosya;
}

/** Satırları (nesne) arşiv sekmesine ekler; sekme dolarsa Ad_2, Ad_3... */
function arsivEkle_(dosya, ad, basliklar, nesneler) {
  if (!nesneler.length) return;
  var t = dosyaTablo_(dosya, ad, basliklar);
  var no = 1;
  while (t.sh.getLastRow() + nesneler.length > ARSIV_SATIR_LIMITI) { no++; t = dosyaTablo_(dosya, ad + '_' + no, basliklar); }
  var satirlar = nesneler.map(function (o) { return satirDizisi_(t, o, null); });
  t.sh.getRange(t.sh.getLastRow() + 1, 1, satirlar.length, t.sutunSayisi).setNumberFormat('@').setValues(satirlar);
}

/** Ana sekmeden satırları siler (bitişik blokları tek seferde, aşağıdan yukarı). */
function satirlariSil_(sh, satirNolari) {
  var s = satirNolari.slice().sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < s.length) {
    var bas = s[i], adet = 1;
    while (i + adet < s.length && s[i + adet] === bas - adet) adet++;
    sh.deleteRows(bas - adet + 1, adet);
    i += adet;
  }
}

/**
 * Bitti/İptal olup "gun" günden eski işleri arşive taşır. Hâlâ aktif bir işin üst işi veya öncülü olan işler taşınmaz
 * (bağlantı kopmasın). Taşınan işlerin notları da taşınır. Kilit altında çağrılır.
 */
function arsivle_(gun) {
  var t = tablo_('Isler');
  var isler = satirlariOku_(t);
  var simdiMs = zamanMs_(simdi_()), sinir = gun * 86400000;
  var aday = {};
  isler.forEach(function (x) {
    if ((x.durum === 'BITTI' || x.durum === 'IPTAL') && zamanMs_(x.durumZamani) && simdiMs - zamanMs_(x.durumZamani) >= sinir) aday[x.id] = true;
  });
  var degisti = true;
  while (degisti) {
    degisti = false;
    isler.forEach(function (x) {
      if (aday[x.id]) return;
      [x.ustIsId, x.baslangicTipi === 'ONCUL' ? x.onculId : ''].forEach(function (r) { if (r && aday[r]) { delete aday[r]; degisti = true; } });
    });
  }
  var tasinacak = isler.filter(function (x) { return aday[x.id]; });
  if (!tasinacak.length) return 0;
  var simdi = simdi_(), yil = simdi.slice(0, 4);
  var dosya = arsivDosyasi_(yil, true);
  var nt = tablo_('Notlar');
  var notlar = satirlariOku_(nt).filter(function (n) { return aday[n.isId]; });
  arsivEkle_(dosya, 'Isler', t.basliklar.concat(['arsivZamani']), tasinacak.map(function (x) { var o = temiz_(x); o.arsivZamani = simdi; return o; }));
  arsivEkle_(dosya, 'Notlar', nt.basliklar, notlar.map(temiz_));
  satirlariSil_(nt.sh, notlar.map(function (n) { return n._satir; }));
  satirlariSil_(t.sh, tasinacak.map(function (x) { return x._satir; }));
  logYaz_(tasinacak.map(function (x) { return [simdi, 'sistem', 'ARSIV', 'Isler', x.id, 'arsiv', '', 'ARSIV ' + yil]; }));
  return tasinacak.length;
}

/** veri.yil yoksa arşiv yıllarını, varsa o yılın arşivlenmiş işlerini ve notlarını döner. */
function arsivGetir_(veri) {
  var p = PropertiesService.getScriptProperties().getProperties();
  var yillar = Object.keys(p).filter(function (k) { return k.indexOf('ARSIV_DOSYA_') === 0; }).map(function (k) { return k.slice(12); }).sort();
  if (!veri.yil) return { yillar: yillar };
  var dosya = arsivDosyasi_(String(veri.yil), false);
  if (!dosya) return { yillar: yillar, isler: [], notlar: [] };
  var oku = function (onek) {
    var sonuc = [];
    dosya.getSheets().forEach(function (sh) {
      var ad = sh.getName();
      if (ad !== onek && ad.indexOf(onek + '_') !== 0) return;
      sonuc = sonuc.concat(satirlariOku_(dosyaTablo_(dosya, ad, [])).map(temiz_));
    });
    return sonuc;
  };
  return { yillar: yillar, isler: oku('Isler'), notlar: oku('Notlar') };
}

// =====================================================================
// YEREL YEDEK (JSON) ve GERİ YÜKLEME
// =====================================================================
function yedekAl_(kullanici) {
  var sekmeler = {};
  for (var ad in SEMA) sekmeler[ad] = satirlariOku_(tablo_(ad)).map(temiz_);
  return {
    yedek: {
      meta: { uygulama: 'Proje Takip', surum: APP_VERSION, semaSurumu: 1, zaman: simdi_(), kullanici: kullanici.kullaniciAdi },
      ozellikler: { IS_ID_SAYAC: PropertiesService.getScriptProperties().getProperty('IS_ID_SAYAC') },
      sekmeler: sekmeler
    }
  };
}

/**
 * JSON yedekten geri yükler. ÖNCE otomatik Drive yedeği alınır. Yedekte bulunan sekmelerin içeriği yedektekiyle değiştirilir;
 * Kullanicilar boşsa mevcut kullanıcılar korunur. Kilit altında çağrılır.
 */
function yedekGeriYukle_(veri, kullanici) {
  var y = veri.yedek;
  if (!y || !y.meta || y.meta.uygulama !== 'Proje Takip' || !y.sekmeler) throw new Hata('GECERSIZ_YEDEK', 'Bu dosya geçerli bir Proje Takip yedeği değil.');
  if (!Array.isArray(y.sekmeler.Isler)) throw new Hata('GECERSIZ_YEDEK', 'Yedekte iş listesi yok.');
  var onceki = driveYedek_('GERI_YUKLEME_ONCESI');
  var sayilar = {};
  for (var ad in SEMA) {
    var liste = y.sekmeler[ad];
    if (!Array.isArray(liste)) continue;
    if (ad === 'Kullanicilar' && !liste.length) continue;
    var t = tablo_(ad);
    var son = t.sh.getLastRow();
    if (son >= 2) t.sh.getRange(2, 1, son - 1, t.sutunSayisi).clearContent();
    if (liste.length) {
      var satirlar = liste.map(function (o) { return satirDizisi_(t, o, null); });
      t.sh.getRange(2, 1, satirlar.length, t.sutunSayisi).setNumberFormat('@').setValues(satirlar);
    }
    sayilar[ad] = liste.length;
  }
  var p = PropertiesService.getScriptProperties();
  var m = parseInt(p.getProperty('IS_ID_SAYAC') || String(ILK_IS_ID), 10);
  (y.sekmeler.Isler || []).forEach(function (x) { var n = parseInt(x.id, 10); if (n > m && n <= SON_IS_ID) m = n; });
  var yedekSayac = parseInt((y.ozellikler || {}).IS_ID_SAYAC || '0', 10);
  if (yedekSayac > m && yedekSayac <= SON_IS_ID) m = yedekSayac;
  p.setProperty('IS_ID_SAYAC', String(m));
  kullaniciOnbellekTemizle_();
  tatilOnbellekTemizle_();
  logYaz_([[simdi_(), kullanici.kullaniciAdi, 'GERI_YUKLEME', '*', '', 'yedek', onceki, (y.meta.zaman || '') + ' / ' + JSON.stringify(sayilar)]]);
  return { sayilar: sayilar, oncekiYedek: onceki };
}

// =====================================================================
// EXCEL'DEN İÇE AKTARMA (eski elle tutulan yönetici Excel'i)
// İstemci Excel'i ayrıştırır, kullanıcı eşlemeleri onaylar; burada tek kilit altında toplu yazılır.
// veri: { ekipmanlar:[{ref, ad, grup}], kisiler:[{ref, ad, aciklama}], kodlar:[{ekipmanId, kod, anlam}],
//         takmaAdlar:[{kisi, ad}],
//         isler:[{ekipmanId, kod, tanim, sorumlular:[], sure, gunTipi, baslangicTipi(TARIH|YOK), baslangic, durum, gercekBitis, notlar:[]}] }
// ekipmanId / sorumlular değerleri mevcut ID ya da yeni kaydın ref'i ("y:..." / "k:...") olabilir.
// =====================================================================
var ICE_AKTAR_LIMIT = 3000;

function buyukHarf_(x) { return String(x || '').trim().toLocaleUpperCase('tr'); }

/** "Memo, Mehmo" -> ['Memo','Mehmo'] (tekil, adın kendisi hariç) */
function takmaAdListesi_(v, ad) {
  var sonuc = [], gor = {};
  gor[buyukHarf_(ad)] = true;
  String(v || '').split(',').forEach(function (x) {
    x = x.trim();
    if (x && !gor[buyukHarf_(x)]) { gor[buyukHarf_(x)] = true; sonuc.push(x); }
  });
  return sonuc;
}

function satirlarEkle_(t, liste) {
  if (!liste.length) return;
  var ilk = t.sh.getLastRow() + 1;
  var satirlar = liste.map(function (o) { return satirDizisi_(t, o, null); });
  t.sh.getRange(ilk, 1, satirlar.length, t.sutunSayisi).setNumberFormat('@').setValues(satirlar);
}

function iceAktar_(veri, kullanici) {
  var gelenIsler = Array.isArray(veri.isler) ? veri.isler : [];
  if (!gelenIsler.length) throw new Hata('EKSIK_ALAN', 'Aktarılacak iş yok.');
  if (gelenIsler.length > ICE_AKTAR_LIMIT) throw new Hata('GECERSIZ_ISTEK', 'Tek seferde en fazla ' + ICE_AKTAR_LIMIT + ' iş aktarılabilir.');
  // Önce tüm işler doğrulanır: hata varsa hiçbir şey yazılmaz (yarım aktarım olmaz)
  gelenIsler.forEach(function (g, i) {
    var ad = 'Satır ' + (i + 1) + ' (' + String(g.tanim || '').slice(0, 40) + '): ';
    if (!String(g.tanim || '').trim()) throw new Hata('EKSIK_ALAN', ad + 'tanım boş.');
    if (g.baslangicTipi !== 'YOK' && !tarihGecerli_(g.baslangic)) throw new Hata('GECERSIZ_TARIH', ad + 'başlangıç tarihi geçersiz.');
    var n = parseInt(g.sure, 10);
    if (isNaN(n) || n < 1 || n > 3650) throw new Hata('GECERSIZ_SURE', ad + 'süre 1-3650 olmalı.');
  });
  var onceki = null;
  try { onceki = driveYedek_('ICE_AKTARMA_ONCESI'); } catch (e) { onceki = null; } // yedek alınamazsa aktarım yine yapılır
  var simdi = simdi_(), bugun = bugun_(), ka = kullanici.kullaniciAdi;
  var log = [];
  var buyuk = function (x) { return String(x || '').trim().toLocaleUpperCase('tr'); };
  var maksSira = function (liste) { var m = 0; liste.forEach(function (x) { m = Math.max(m, parseInt(x.sira, 10) || 0); }); return m; };

  // --- Ekipmanlar ---
  var eT = tablo_('Ekipmanlar'), ekipmanlar = satirlariOku_(eT);
  var ekpRef = {}, yeniEkp = [], sira = maksSira(ekipmanlar);
  ekipmanlar.forEach(function (e) { ekpRef[String(e.id)] = String(e.id); });
  (veri.ekipmanlar || []).forEach(function (g) {
    var ad = String(g.ad || '').trim();
    if (!ad || !g.ref) return;
    var var_ = ekipmanlar.concat(yeniEkp).filter(function (e) { return aktifMi_(e.aktif) && buyuk(e.ad) === buyuk(ad); })[0];
    if (var_) { ekpRef[g.ref] = String(var_.id); return; }
    var e = { id: yeniTanimId_(ekipmanlar.concat(yeniEkp)), ad: ad, grup: String(g.grup || '').trim(), sira: String(++sira), aktif: 'EVET' };
    yeniEkp.push(e);
    ekpRef[g.ref] = e.id;
    log.push([simdi, ka, 'ICE_AKTAR', 'Ekipmanlar', e.id, 'ad', '', ad]);
  });
  satirlarEkle_(eT, yeniEkp);

  // --- Kişiler ---
  var kT = tablo_('Kisiler'), kisiler = satirlariOku_(kT);
  var kisiRef = {}, yeniKisi = [];
  kisiler.forEach(function (k) { kisiRef[String(k.id)] = String(k.id); });
  // Kişiler adla birleştirilmez (aynı isimde farklı kişiler olabilir); eşlemeyi kullanıcı arayüzde onaylar.
  // Yalnızca ad + açıklama birebir aynı aktif kişi varsa o kullanılır.
  (veri.kisiler || []).forEach(function (g) {
    var ad = String(g.ad || '').trim(), aciklama = String(g.aciklama || '').trim();
    if (!ad || !g.ref) return;
    var var_ = kisiler.concat(yeniKisi).filter(function (k) { return aktifMi_(k.aktif) && buyuk(k.ad) === buyuk(ad) && buyuk(k.aciklama) === buyuk(aciklama); })[0];
    if (var_) { kisiRef[g.ref] = String(var_.id); return; }
    var k = { id: yeniTanimId_(kisiler.concat(yeniKisi)), ad: ad, aktif: 'EVET', aciklama: aciklama, takmaAdlar: '' };
    yeniKisi.push(k);
    kisiRef[g.ref] = k.id;
    log.push([simdi, ka, 'ICE_AKTAR', 'Kisiler', k.id, 'ad', '', ad]);
  });
  // Takma adlar ("bu eşlemeyi hatırla"): [{kisi: id|ref, ad}]
  var takmaDegisen = {}, takmaSayisi = 0;
  (veri.takmaAdlar || []).forEach(function (g) {
    var id = kisiRef[String(g.kisi)];
    var k = id && (yeniKisi.filter(function (x) { return x.id === id; })[0] || kisiler.filter(function (x) { return String(x.id) === id; })[0]);
    if (!k) return;
    var once = k.takmaAdlar || '';
    k.takmaAdlar = takmaAdListesi_(once + ',' + String(g.ad || ''), k.ad).join(', ');
    if (k.takmaAdlar !== once) {
      takmaSayisi++;
      log.push([simdi, ka, 'ICE_AKTAR', 'Kisiler', k.id, 'takmaAdlar', once, k.takmaAdlar]);
      if (k._satir) takmaDegisen[k.id] = k;
    }
  });
  satirlarEkle_(kT, yeniKisi);
  for (var tk in takmaDegisen) satirYaz_(kT, takmaDegisen[tk]);

  // --- Kod anlamları (aynı ekipmanda aynı kod varsa atlanır) ---
  var kodT = tablo_('KodAnlamlari'), kodlar = satirlariOku_(kodT), yeniKod = [];
  var kodSira = maksSira(kodlar);
  (veri.kodlar || []).forEach(function (g) {
    var ekpId = ekpRef[String(g.ekipmanId)], kod = String(g.kod || '').trim();
    if (!ekpId || !kod) return;
    var var_ = kodlar.concat(yeniKod).some(function (k) { return aktifMi_(k.aktif) && String(k.ekipmanId) === ekpId && buyuk(k.kod) === buyuk(kod); });
    if (var_) return;
    var k = { id: yeniTanimId_(kodlar.concat(yeniKod)), ekipmanId: ekpId, kod: kod, anlam: String(g.anlam || '').trim(), sira: String(++kodSira), aktif: 'EVET' };
    yeniKod.push(k);
    log.push([simdi, ka, 'ICE_AKTAR', 'KodAnlamlari', k.id, 'kod', '', kod]);
  });
  satirlarEkle_(kodT, yeniKod);

  // --- İşler ---
  var iT = tablo_('Isler'), idSet = {};
  satirlariOku_(iT).forEach(function (x) { idSet[x.id] = true; });
  var tatilSet = tatilSetiGetir_();
  var yeniIsler = [], yeniNotlar = [];
  gelenIsler.forEach(function (g) {
    var tanim = String(g.tanim || '').trim();
    var sure = parseInt(g.sure, 10);
    var gunTipi = GUN_TIPLERI.indexOf(g.gunTipi) >= 0 ? g.gunTipi : 'IS';
    var durum = DURUMLAR.indexOf(g.durum) >= 0 ? g.durum : 'BASLANMADI';
    var tarihsiz = g.baslangicTipi === 'YOK';
    var r = tarihsiz ? { baslangic: '', bitis: '' } : bitisHesapla_(g.baslangic, sure, gunTipi, tatilSet);
    var sorumlular = (Array.isArray(g.sorumlular) ? g.sorumlular : []).map(function (x) { return kisiRef[String(x)]; }).filter(function (x) { return x; });
    var is = {
      id: yeniIsId_(idSet), tanim: tanim, ekipmanId: ekpRef[String(g.ekipmanId)] || '', kod: String(g.kod || '').trim(),
      kapsamId: '', ustIsId: '', sorumlular: idListesi_(sorumlular), takipEdenler: '',
      sure: String(sure), gunTipi: gunTipi, baslangicTipi: tarihsiz ? 'YOK' : 'TARIH', baslangic: r.baslangic, onculId: '', bekleme: '0',
      bitis: r.bitis, ilkBaslangic: r.baslangic, ilkBitis: r.bitis, durum: durum, durumZamani: simdi,
      gercekBitis: '', gercekBitisZamani: '', olusturan: ka, olusturmaZamani: simdi, guncelleyen: ka, guncellemeZamani: simdi, rev: '1'
    };
    if (durum === 'BITTI') {
      var gb = tarihGecerli_(g.gercekBitis) ? g.gercekBitis : (r.bitis || bugun);
      if (gb > bugun) gb = bugun;
      is.gercekBitis = gb;
      is.gercekBitisZamani = simdi;
    }
    idSet[is.id] = true;
    yeniIsler.push(is);
    (Array.isArray(g.notlar) ? g.notlar : []).forEach(function (m) {
      m = String(m || '').trim().slice(0, 5000);
      if (m) yeniNotlar.push({ id: Utilities.getUuid().replace(/-/g, '').slice(0, 12), isId: is.id, zaman: simdi, kullanici: ka, metin: m });
    });
    log.push([simdi, ka, 'ICE_AKTAR', 'Isler', is.id, 'tanim', '', tanim]);
  });
  satirlarEkle_(iT, yeniIsler);
  satirlarEkle_(tablo_('Notlar'), yeniNotlar);

  var uyari = logYaz_(log);
  var sonuc = { oncekiYedek: onceki, ozet: { ekipman: yeniEkp.length, kisi: yeniKisi.length, takmaAd: takmaSayisi, kod: yeniKod.length, is: yeniIsler.length, not: yeniNotlar.length } };
  if (uyari) sonuc.uyari = uyari;
  return sonuc;
}
