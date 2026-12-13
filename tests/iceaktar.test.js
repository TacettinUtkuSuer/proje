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
assert.deepStrictEqual(y.ozet, { ekipman: 1, kisi: 1, kod: 2, is: 3, not: 1 });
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
console.log('İÇE AKTARMA TESTLERİ GEÇTİ');
