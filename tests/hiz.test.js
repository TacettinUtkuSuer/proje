// v1.3.0 güvenli hızlandırma testleri: log kuyruğu, tatil önbelleği, isKaydet hızlı yolu.
// Çalıştırma: node tests/hiz.test.js
const assert = require('assert');
const mock = require('./gas-mock');

function kur(hizliKapali) {
  const g = mock();
  g.saat('2026-12-04T07:00:00Z');
  g.ctx.kurulum_();
  g.ctx.kullaniciYaz_('utku', 'Utku', 'sifre123', 'EVET', 'test');
  if (hizliKapali) g.ctx.isKaydet_ = (v, k) => g.ctx.isKaydetCekirdek_(v, k, false);
  g.tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
  g.is = (is, baseRev, zorla) => g.istek({ islem: 'isKaydet', veri: { is, baseRev, zorla }, token: g.tok });
  g.kuyruk = () => { const sh = g.ana.getSheetByName('LogKuyruk'); return sh ? sh.getLastRow() - 1 : -1; };
  g.logDosya = () => g.dosyalar[g.props.LOG_DOSYA_2026];
  g.logSayisi = () => { const d = g.logDosya(); return d ? d.sheets.reduce((t, s) => t + Math.max(0, s.getLastRow() - 1), 0) : 0; };
  return g;
}

// ---------- 1) Log kuyruğu ----------
let g = kur();
assert.ok(g.ana.getSheetByName('LogKuyruk'), 'Kurulum LogKuyruk sekmesini oluşturmalı');
assert.ok(!Object.keys(g.ctx.SEMA).includes('LogKuyruk'), 'LogKuyruk SEMA içinde olmamalı (yedek/geri yüklemeye girmez)');
const logOnce = g.logSayisi();
let a = g.is({ tanim: '=Formül gibi', baslangic: '2026-12-07', sure: '2' });
assert.ok(a.ok, a.mesaj);
assert.ok(a.sure && typeof a.sure.toplamMs === 'number' && typeof a.sure.kilitBeklemeMs === 'number', 'yazma yanıtında süre ölçümü olmalı');
const kuyrukN = g.kuyruk();
assert.ok(kuyrukN > 0, 'log önce kuyruğa yazılmalı');
assert.strictEqual(g.logSayisi(), logOnce, 'kayıt sırasında yıllık LOG dosyasına yazılmamalı');

// Taşıma başarısız olursa kuyruk AYNEN kalır
const asil = g.ctx.logDosyayaYaz_;
g.ctx.logDosyayaYaz_ = () => { throw new Error('Drive erişilemedi'); };
assert.throws(() => g.ctx.logKuyrugunuTasi(), /Drive erişilemedi/);
assert.strictEqual(g.kuyruk(), kuyrukN, 'hata durumunda kuyruk silinmemeli');
g.ctx.logDosyayaYaz_ = asil;

// Başarılı taşıma: hepsi yıllık dosyaya geçer, kuyruk boşalır, içerik korunur
assert.strictEqual(g.ctx.logKuyrugunuTasi(), kuyrukN);
assert.strictEqual(g.kuyruk(), 0);
assert.strictEqual(g.logSayisi(), logOnce + kuyrukN);
const logSh = g.logDosya().getSheetByName('Log');
const tanimLog = logSh.getRange(2, 1, logSh.getLastRow() - 1, 8).getDisplayValues().find(r => r[5] === 'tanim' && r[2] === 'EKLE');
assert.strictEqual(tanimLog[7], '=Formül gibi', 'formül gibi metin olduğu gibi taşınmalı');
assert.strictEqual(g.ctx.logKuyrugunuTasi(), 0, 'boş kuyrukta bir şey yapılmamalı');

// Kuyruğa yazılamazsa log doğrudan yıllık dosyaya yazılır (kayıp yok)
const asilSekme = g.ctx.logKuyrukSekmesi_;
g.ctx.logKuyrukSekmesi_ = () => { throw new Error('sekme hatası'); };
const once2 = g.logSayisi();
let r = g.is({ id: a.is.id, tanim: 'Yedek yol' }, a.is.rev);
assert.ok(r.ok && !r.uyari, r.mesaj || r.uyari);
assert.ok(g.logSayisi() > once2, 'kuyruk yazılamazsa doğrudan LOG dosyasına yazılmalı');
g.ctx.logKuyrukSekmesi_ = asilSekme;

// Gece arşivi kuyruğu da taşır
g.is({ id: a.is.id, tanim: 'Arşiv öncesi' }, r.is.rev);
assert.ok(g.kuyruk() > 0);
g.ctx.gunlukArsiv();
assert.strictEqual(g.kuyruk(), 0, 'gunlukArsiv kuyruğu boşaltmalı');

// Yıl geçişi: farklı yıllara ait satırlar kendi yıl dosyalarına gider
const ksh = g.ana.getSheetByName('LogKuyruk');
ksh.getRange(2, 1, 2, 8).setValues([['2026-12-31 23:59:00', 'x', 'NOT', 'Notlar', '1', 'metin', '', 'eski yıl'], ['2027-01-01 00:01:00', 'x', 'NOT', 'Notlar', '1', 'metin', '', 'yeni yıl']]);
assert.strictEqual(g.ctx.logKuyrugunuTasi(), 2);
assert.ok(g.props.LOG_DOSYA_2027, '2027 log dosyası açılmalı');
assert.strictEqual(g.dosyalar[g.props.LOG_DOSYA_2027].getSheetByName('Log').getRange(2, 8).getDisplayValues()[0][0], 'yeni yıl');

// ---------- 2) Hızlı yol = tam yol (aynı sonuç) ----------
function senaryo(g) {
  const sonuclar = [];
  const A = g.is({ tanim: 'A', baslangic: '2026-12-07', sure: '3' }).is;
  const B = g.is({ tanim: 'B', baslangicTipi: 'ONCUL', onculId: A.id, sure: '2', bekleme: '1' }).is;
  const C = g.is({ tanim: 'C', baslangicTipi: 'YOK' }).is;
  const kaydet = (is, rev) => { const y = g.is(is, rev); assert.ok(y.ok, y.mesaj); sonuclar.push(y.hizliYol); return y; };
  let y;
  y = kaydet({ id: A.id, tanim: 'A2', durum: 'DEVAM', sorumlular: ['3', '3', '4'] }, A.rev);              // hızlı
  y = kaydet({ id: B.id, tanim: 'B2', takipEdenler: '5', baslangicTipi: 'ONCUL', onculId: A.id }, B.rev); // hızlı (öncüllü)
  y = kaydet({ id: C.id, durum: 'ASKIDA' }, C.rev);                                                      // hızlı (tarihsiz)
  y = kaydet({ id: A.id, durum: 'BITTI' }, g.istek({ islem: 'hepsiniGetir', token: g.tok }).isler.find(x => x.id === A.id).rev); // hızlı
  const A3 = y.is;
  y = kaydet({ id: A.id, durum: 'DEVAM' }, A3.rev);                                                      // Bitti'den çıkış -> tam
  y = kaydet({ id: A.id, sure: '5' }, y.is.rev);                                                         // tarih değişti -> tam + zincir
  assert.ok(y.degisenler.some(d => d.id === B.id), 'süre değişince öncüllü iş kaymalı');
  y = kaydet({ id: A.id, sure: '5', tanim: 'A3' }, y.is.rev);                                            // aynı süre -> hızlı
  // Çakışma ve doğrulama hataları hızlı yolda da aynı
  assert.strictEqual(g.is({ id: A.id, tanim: 'x' }, '1').kod, 'CAKISMA');
  assert.strictEqual(g.is({ id: A.id, tanim: '' }, y.is.rev).kod, 'EKSIK_ALAN');
  assert.strictEqual(g.is({ id: A.id, durum: 'YANLIS' }, y.is.rev).kod, 'GECERSIZ_DURUM');
  assert.strictEqual(g.is({ id: '999999', tanim: 'yok' }, '1').kod, 'BULUNAMADI');
  const isler = g.istek({ islem: 'hepsiniGetir', token: g.tok }).isler;
  return { sonuclar, isler };
}
const h = senaryo(kur(false)), t = senaryo(kur(true));
assert.deepStrictEqual(h.sonuclar, [true, true, true, true, false, false, true], 'hızlı yol beklenen durumlarda kullanılmalı');
assert.ok(t.sonuclar.every(x => x === false));
assert.deepStrictEqual(h.isler, t.isler, 'hızlı yol ve tam yol aynı veriyi üretmeli');

// ---------- 3) Tatil önbelleği ----------
g = kur();
let x = g.is({ tanim: 'Tatil testi', baslangic: '2026-12-08', sure: '1' });  // önbellek dolar
assert.strictEqual(x.is.bitis, '2026-12-08');
assert.ok(g.istek({ islem: 'tanimKaydet', veri: { tur: 'tatil', kayit: { tarih: '2026-12-09', ad: 'Yeni tatil' } }, token: g.tok }).ok);
x = g.is({ id: x.is.id, sure: '2' }, x.is.rev);
assert.strictEqual(x.is.bitis, '2026-12-10', 'yeni tatil önbelleği temizlemeli ve hesaba girmeli');
// Tarih kayması gerektiren (ör. başlangıç gününe tatil eklendi) bir işte hızlı yol devreye girmez, tarih düzelir
let c = g.is({ tanim: 'Kayacak', baslangic: '2026-12-14', sure: '1' });
g.istek({ islem: 'tanimKaydet', veri: { tur: 'tatil', kayit: { tarih: '2026-12-14', ad: 'Ek tatil' } }, token: g.tok });
c = g.is({ id: c.is.id, tanim: 'Kayacak 2' }, c.is.rev);
assert.strictEqual(c.hizliYol, false);
assert.strictEqual(c.is.baslangic, '2026-12-15');

console.log('HIZLANDIRMA TESTLERİ GEÇTİ');
