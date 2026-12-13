// Excel'den içe aktarma (sunucu tarafı toplu kayıt) testi. Çalıştırma: node tests/iceaktar.test.js
const assert = require('assert');
const g = require('./gas-mock')();
g.saat('2026-12-04T07:00:00Z');
g.ctx.kurulum_();
g.ctx.kullaniciYaz_('utku', 'Utku', 'sifre123', 'EVET', 'test');
const tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
const T = (tur, kayit) => g.istek({ islem: 'tanimKaydet', veri: { tur, kayit }, token: tok }).kayit;
const kmp = T('ekipman', { ad: 'KOMPRESÖR', grup: 'ANA', sira: 1 });
T('kod', { ekipmanId: kmp.id, kod: 'P1', anlam: 'Eski anlam' });
const yigit = T('kisi', { ad: 'Yiğit' });
const ice = veri => g.istek({ islem: 'iceAktar', veri, token: tok });

// Hatalı veri reddedilir
assert.strictEqual(ice({ isler: [] }).kod, 'EKSIK_ALAN');
assert.strictEqual(ice({ ekipmanlar: [{ ref: 'y:1', ad: 'YARIM' }], isler: [{ ekipmanId: 'y:1', tanim: 'İyi', baslangic: '2026-12-01', sure: 1 }, { tanim: 'X', baslangic: '2026-13-01', sure: 1 }] }).kod, 'GECERSIZ_TARIH');
assert.ok(!g.istek({ islem: 'hepsiniGetir', token: tok }).ekipmanlar.some(e => e.ad === 'YARIM'), 'hatalı aktarımda hiçbir şey yazılmamalı');

const y = ice({
  ekipmanlar: [{ ref: 'y:1', ad: 'POMPA-1', grup: 'POMPA' }, { ref: 'y:2', ad: 'kompresör', grup: 'X' }],
  kisiler: [{ ref: 'k:1', ad: 'Buğra' }, { ref: 'k:2', ad: 'yiğit' }],
  kodlar: [{ ekipmanId: kmp.id, kod: 'p1', anlam: 'yeni' }, { ekipmanId: kmp.id, kod: 'P2', anlam: 'SoF' }, { ekipmanId: 'y:1', kod: 'P1', anlam: 'Takılacak' }],
  isler: [
    { ekipmanId: 'y:1', kod: 'P1', tanim: 'Montaj', sorumlular: ['k:1', yigit.id], sure: 2, gunTipi: 'IS', baslangic: '2026-12-04', durum: 'DEVAM', notlar: ['deneme kodları bekliyor'] },
    { ekipmanId: 'y:2', tanim: 'Hava testi', sorumlular: ['k:2'], sure: 2, gunTipi: 'IS', baslangic: '2026-11-30', durum: 'BITTI', gercekBitis: '2026-12-02' },
    { ekipmanId: kmp.id, tanim: '=Gelecek bitiş', sure: 3, gunTipi: 'TAKVIM', baslangic: '2026-12-05', durum: 'BITTI', gercekBitis: '2026-12-20' }
  ]
});
assert.ok(y.ok, y.mesaj);
assert.deepStrictEqual(y.ozet, { ekipman: 1, kisi: 1, takmaAd: 0, kod: 2, is: 3, not: 1 });
assert.ok(/ICE_AKTARMA_ONCESI/.test(y.oncekiYedek));
const v = g.istek({ islem: 'hepsiniGetir', token: tok });
assert.deepStrictEqual(v.ekipmanlar.map(e => e.ad + '/' + e.grup + '/' + e.sira), ['KOMPRESÖR/ANA/1', 'POMPA-1/POMPA/2'], 'aynı adlı ekipman tekrar eklenmemeli');
assert.deepStrictEqual(v.kisiler.map(k => k.ad), ['Yiğit', 'Buğra'], 'aynı adlı kişi (büyük/küçük harf farkı) tekrar eklenmemeli');
assert.deepStrictEqual(v.kodlar.map(k => k.ekipmanId + ':' + k.kod + '=' + k.anlam), [kmp.id + ':P1=Eski anlam', kmp.id + ':P2=SoF', '2:P1=Takılacak']);
const [m, h, gb] = v.isler;
assert.deepStrictEqual([m.id, m.bitis, m.ilkBitis, m.durum], ['100001', '2026-12-07', '2026-12-07', 'DEVAM'], 'hafta sonu atlanmalı');
assert.strictEqual(m.sorumlular, '2,' + yigit.id);
assert.strictEqual(h.ekipmanId, kmp.id); assert.strictEqual(h.sorumlular, yigit.id);
assert.deepStrictEqual([h.durum, h.bitis, h.gercekBitis], ['BITTI', '2026-12-01', '2026-12-02']);
assert.strictEqual(gb.gercekBitis, '2026-12-04', 'gelecek tarihli gerçek bitiş bugüne çekilmeli');
assert.strictEqual(gb.bitis, '2026-12-07');
assert.deepStrictEqual(v.notlar.map(n => n.isId + ':' + n.metin), ['100001:deneme kodları bekliyor']);
assert.strictEqual(gb.tanim, '=Gelecek bitiş');

// ---- v1.2.0: aynı isimli kişiler, takma adlar, tarihsiz (Planlanacak) işler ----
// Aynı ad: açıklamasız ikinci kayıt reddedilir, açıklamayla kabul edilir
assert.strictEqual(g.istek({ islem: 'tanimKaydet', veri: { tur: 'kisi', kayit: { ad: 'Yiğit' } }, token: tok }).kod, 'CIFT_KAYIT');
const yigit2 = T('kisi', { ad: 'Yiğit', aciklama: 'Yazılım', takmaAdlar: 'Yiğo, yiğo,  Yiğit , YG' });
assert.strictEqual(yigit2.takmaAdlar, 'Yiğo, YG', 'takma adlar tekil ve addan farklı tutulmalı');
const y2 = ice({
  kisiler: [{ ref: 'k:1', ad: 'Mehmet', aciklama: 'Mekanik' }, { ref: 'k:2', ad: 'Mehmet', aciklama: 'Elektrik' }],
  takmaAdlar: [{ kisi: yigit.id, ad: 'Yigit' }, { kisi: yigit.id, ad: 'yigit' }, { kisi: 'k:1', ad: 'Memo' }, { kisi: yigit2.id, ad: 'Yiğo' }],
  isler: [
    { ekipmanId: kmp.id, tanim: 'Planlanacak test', sorumlular: ['k:1', 'k:2'], sure: 3, gunTipi: 'IS', baslangicTipi: 'YOK', durum: 'BASLANMADI' },
    { ekipmanId: kmp.id, tanim: 'Tarihsiz ama bitti', sure: 1, baslangicTipi: 'YOK', durum: 'BITTI' }
  ]
});
assert.ok(y2.ok, y2.mesaj);
assert.deepStrictEqual(y2.ozet, { ekipman: 0, kisi: 2, takmaAd: 2, kod: 0, is: 2, not: 0 });
const v2 = g.istek({ islem: 'hepsiniGetir', token: tok });
const mehmetler = v2.kisiler.filter(k => k.ad === 'Mehmet');
assert.deepStrictEqual(mehmetler.map(k => k.aciklama + '/' + k.takmaAdlar), ['Mekanik/Memo', 'Elektrik/'], 'aynı isimli iki kişi ayrı oluşmalı');
assert.strictEqual(v2.kisiler.find(k => k.id === yigit.id).takmaAdlar, 'Yigit', 'aynı takma ad bir kez eklenmeli');
const pt = v2.isler.find(x => x.tanim === 'Planlanacak test');
assert.deepStrictEqual([pt.baslangicTipi, pt.baslangic, pt.bitis, pt.ilkBitis, pt.sorumlular], ['YOK', '', '', '', mehmetler.map(k => k.id).join(',')]);
assert.strictEqual(v2.isler.find(x => x.tanim === 'Tarihsiz ama bitti').gercekBitis, '2026-12-04');
// Tarihsiz işe tarih verilince ilk plan o an oluşur
const IS = (is, rev) => g.istek({ islem: 'isKaydet', veri: { is, baseRev: rev }, token: tok });
const t1 = IS({ id: pt.id, baslangicTipi: 'TARIH', baslangic: '2026-12-07' }, pt.rev).is;
assert.deepStrictEqual([t1.baslangic, t1.bitis, t1.ilkBaslangic, t1.ilkBitis], ['2026-12-07', '2026-12-09', '2026-12-07', '2026-12-09']);
// Bağlı işi olan iş tarihsiz yapılamaz
const bagli = IS({ tanim: 'Bağlı', baslangicTipi: 'ONCUL', onculId: t1.id, sure: 1 }).is;
assert.strictEqual(IS({ id: t1.id, baslangicTipi: 'YOK' }, t1.rev).kod, 'GECERSIZ_ONCUL');
// Tarihsiz işe öncül olarak bağlanılamaz
const t2 = IS({ tanim: 'Tarihsiz', baslangicTipi: 'YOK' }).is;
assert.strictEqual(t2.baslangic, '');
assert.strictEqual(IS({ id: bagli.id, onculId: t2.id }, bagli.rev).kod, 'GECERSIZ_ONCUL');

// Eski (v1.1) kurulumda yeni sütunlar yoksa ilk kullanımda en sağa eklenir; Kurulumu yeniden çalıştırmak gerekmez
const g2 = require('./gas-mock')();
g2.saat('2026-12-04T07:00:00Z'); g2.ctx.kurulum_();
g2.ctx.kullaniciYaz_('a', 'A', 'sifre123', 'EVET', 'test');
const sh = g2.ana.getSheetByName('Kisiler');
sh.getRange(1, 4, 1, 2).setValues([['', '']]);
assert.strictEqual(sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].filter(x => x).join(','), 'id,ad,aktif');
const tok2 = g2.istek({ islem: 'giris', veri: { kullaniciAdi: 'a', sifre: 'sifre123' } }).token;
const yk = g2.istek({ islem: 'tanimKaydet', veri: { tur: 'kisi', kayit: { ad: 'Ali', aciklama: 'Test', takmaAdlar: 'Alişko' } }, token: tok2 });
assert.ok(yk.ok, yk.mesaj);
assert.deepStrictEqual(sh.getRange(1, 1, 1, 5).getDisplayValues()[0], ['id', 'ad', 'aktif', 'aciklama', 'takmaAdlar']);
assert.deepStrictEqual(sh.getRange(2, 1, 1, 5).getDisplayValues()[0], ['1', 'Ali', 'EVET', 'Test', 'Alişko']);
console.log('İÇE AKTARMA TESTLERİ GEÇTİ');
