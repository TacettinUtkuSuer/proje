// Arşiv, Drive yedeği ve JSON yedek/geri yükleme testi. Çalıştırma: node tests/arsiv-yedek.test.js
const assert = require('assert');
const g = require('./gas-mock')();
g.saat('2026-10-01T07:00:00Z');
g.ctx.kurulum_();
assert.deepStrictEqual(g.tetikler.sort(), ['gunlukArsiv', 'haftalikYedek', 'logKuyrugunuTasi']);
g.ctx.kurulum_(); assert.strictEqual(g.tetikler.length, 3, 'zamanlayıcılar tekrar kurulmamalı');
g.ctx.kullaniciYaz_('utku', 'Utku', 'sifre123', 'EVET', 'test');
let tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
const IS = (is, rev) => { const y = g.istek({ islem: 'isKaydet', veri: { is, baseRev: rev }, token: tok }); assert.ok(y.ok, y.mesaj); return y.is; };
const a = IS({ tanim: 'A bitti', baslangic: '2026-09-01', sure: 2, durum: 'BITTI' });
const b = IS({ tanim: 'B iptal, ama C onun öncülü', baslangic: '2026-09-01', sure: 2, durum: 'IPTAL' });
const c = IS({ tanim: 'C aktif', baslangicTipi: 'ONCUL', onculId: b.id, sure: 1 });
const d = IS({ tanim: 'D bitti, üst iş', baslangic: '2026-09-01', sure: 1, durum: 'BITTI' });
const e = IS({ tanim: 'E bitti, D altı', ustIsId: d.id, baslangic: '2026-09-01', sure: 1, durum: 'BITTI' });
const f = IS({ tanim: 'F yeni bitti', baslangic: '2026-09-01', sure: 1 });
g.istek({ islem: 'notEkle', veri: { isId: a.id, metin: 'A notu' }, token: tok });
g.istek({ islem: 'notEkle', veri: { isId: c.id, metin: 'C notu' }, token: tok });
g.saat('2026-10-25T07:00:00Z');
IS({ id: f.id, durum: 'BITTI' }, f.rev);
assert.strictEqual(g.ctx.gunlukArsiv(), 0, '30 gün dolmadan arşivlenmemeli');
g.saat('2026-11-02T07:00:00Z');
assert.strictEqual(g.ctx.gunlukArsiv(), 3, 'A, D, E arşivlenmeli; B (C öncülü) ve F kalmalı');
assert.strictEqual(g.istek({ islem: 'ben', token: tok }).kod, 'OTURUM_YOK', '30 gün sonra oturum düşmeli');
tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
const hepsi = g.istek({ islem: 'hepsiniGetir', token: tok });
assert.deepStrictEqual(hepsi.isler.map(x => x.tanim).sort(), ['B iptal, ama C onun öncülü', 'C aktif', 'F yeni bitti']);
assert.deepStrictEqual(hepsi.notlar.map(n => n.metin), ['C notu']);
const ar = g.istek({ islem: 'arsivGetir', veri: {}, token: tok });
assert.deepStrictEqual(ar.yillar, ['2026']);
const ar26 = g.istek({ islem: 'arsivGetir', veri: { yil: '2026' }, token: tok });
assert.strictEqual(ar26.isler.length, 3); assert.strictEqual(ar26.notlar.length, 1); assert.ok(ar26.isler[0].arsivZamani);
// C hâlâ kaydedilebilir (öncül duruyor)
IS({ id: c.id, sure: 3 }, hepsi.isler.find(x => x.id === c.id).rev);
// Drive yedeği ve saklama sınırı
for (let i = 0; i < 14; i++) { g.saat('2026-11-' + String(3 + i).padStart(2, '0') + 'T07:00:00Z'); g.ctx.haftalikYedek(); }
tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
const yedekler = g.kok.altlar['Yedekler'].dosyalar.filter(x => !x.silindi);
assert.strictEqual(yedekler.length, 12);
// JSON yedek + geri yükleme
const yd = g.istek({ islem: 'yedekAl', veri: {}, token: tok }).yedek;
assert.strictEqual(yd.sekmeler.Isler.length, 3); assert.ok(yd.sekmeler.Kullanicilar[0].sifreHash);
IS({ tanim: 'Yedekten sonra eklendi', baslangic: '2026-11-20', sure: 1 });
assert.strictEqual(g.istek({ islem: 'yedekGeriYukle', veri: { yedek: { meta: { uygulama: 'X' } } }, token: tok }).kod, 'GECERSIZ_YEDEK');
const gy = g.istek({ islem: 'yedekGeriYukle', veri: { yedek: yd }, token: tok });
assert.ok(gy.ok, gy.mesaj); assert.ok(/GERI_YUKLEME_ONCESI/.test(gy.oncekiYedek));
const sonra = g.istek({ islem: 'hepsiniGetir', token: tok });
assert.strictEqual(sonra.isler.length, 3);
const yeni = IS({ tanim: 'Geri yüklemeden sonra', baslangic: '2026-11-20', sure: 1 });
assert.ok(parseInt(yeni.id) > parseInt(f.id) + 1, 'ID sayacı geri gitmemeli: ' + yeni.id);
assert.ok(g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).ok);
console.log('ARŞİV/YEDEK TESTLERİ GEÇTİ');
