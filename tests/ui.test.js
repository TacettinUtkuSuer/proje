// Uçtan uca arayüz testi: gerçek Code.gs sahte Google Tablo üzerinde çalışır, tarayıcı (Playwright) arayüzü kullanır.
// Çalıştırma: node tests/ui.test.js   (ekran görüntüleri: tests/ekran/ klasörüne)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const g = require('./gas-mock')();
const KOK = path.join(__dirname, '..');
const EKRAN = path.join(__dirname, 'ekran');
fs.mkdirSync(EKRAN, { recursive: true });

// index.html'deki önbellek kırıcı (?v=) config.js'deki sürümle aynı olmalı
{
  const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
  const surum = /VERSION:\s*'([^']+)'/.exec(fs.readFileSync(path.join(KOK, 'js/config.js'), 'utf8'))[1];
  const vler = [...html.matchAll(/(?:src|href)="(?:js|assets)\/[^"?]+\?v=([^"]+)"/g)].map(m => m[1]);
  assert.ok(vler.length >= 15, 'tüm js/css etiketlerinde ?v= olmalı');
  assert.ok(vler.every(v => v === surum), 'index.html ?v= sürümü (' + [...new Set(vler)] + ') config VERSION (' + surum + ') ile aynı olmalı');
  assert.ok(!/(?:src|href)="(?:js|assets)\/[^"?]+"/.test(html), '?v= eksik etiket var');
}
let gecikme = 0; // ms: isKaydet yanıtını geciktirir (kayıt sürerken koruma testi)

g.saat('2026-12-04T07:00:00Z');
g.ctx.kurulum_();
g.ctx.kullaniciYaz_('utku', 'Utku Suer', 'sifre123', 'EVET', 'test');
const tok = g.istek({ islem: 'giris', veri: { kullaniciAdi: 'utku', sifre: 'sifre123' } }).token;
const T = (tur, kayit) => g.istek({ islem: 'tanimKaydet', veri: { tur, kayit }, token: tok }).kayit;
const e1 = T('ekipman', { ad: 'ANA TEST SİSTEMİ', grup: 'ANA', sira: 1 });
const e2 = T('ekipman', { ad: 'KOMPRESÖR', grup: 'ANA', sira: 2 });
const e3 = T('ekipman', { ad: 'ASD', grup: 'ASD', sira: 3 });
T('kod', { ekipmanId: e2.id, kod: 'P1', anlam: 'Test Sistemine Takılacak ve uçağa verilecek', sira: 1 });
T('kod', { ekipmanId: e2.id, kod: 'P2', anlam: 'SoF', sira: 2 });
T('kapsam', { ad: 'Ürün' }); T('kapsam', { ad: 'Test Altyapısı' });
const k1 = T('kisi', { ad: 'Yiğit' }), k2 = T('kisi', { ad: 'Atacan' }), k3 = T('kisi', { ad: 'Hilal' });
const IS = (is, rev) => g.istek({ islem: 'isKaydet', veri: { is, baseRev: rev }, token: tok }).is;
const a = IS({ tanim: 'Deneme parçaları için parça numarası ile yayın yapılması', ekipmanId: e2.id, kod: 'P1', baslangic: '2026-11-25', sure: 5, durum: 'DEVAM' });
IS({ tanim: 'Elektronik montaj', ekipmanId: e2.id, kod: 'P1', baslangic: '2026-12-01', sure: 3, sorumlular: k1.id, durum: 'BITTI' });
const c = IS({ tanim: 'ATP Yayın hazırlığı', ekipmanId: e2.id, kod: 'P2', baslangicTipi: 'ONCUL', onculId: a.id, sure: 4, sorumlular: [k2.id, k3.id].join(',') });
IS({ tanim: 'Alt iş: fitting evrakları', ustIsId: c.id, ekipmanId: e2.id, baslangic: '2026-12-08', sure: 2 });
IS({ tanim: 'Üretimde', ekipmanId: e3.id, baslangic: '2026-12-01', sure: 6, gunTipi: 'TAKVIM', durum: 'DEVAM' });
g.istek({ islem: 'notEkle', veri: { isId: a.id, metin: 'Parçalar geldi' }, token: tok });

// Basit statik sunucu (GitHub Pages benzeri)
const http = require('http');
const TIPLER = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const sunucu = http.createServer((q, r) => {
  const f = path.join(KOK, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(KOK) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': (TIPLER[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' });
  fs.createReadStream(f).pipe(r);
});

(async () => {
  await new Promise(r => sunucu.listen(0, '127.0.0.1', r));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const hatalar = [];
  p.on('pageerror', e => hatalar.push(e.message));
  p.on('console', m => { if (m.type() === 'error') hatalar.push(m.text()); });
  await p.route('https://script.google.com/**', async r => {
    const istek = JSON.parse(r.request().postData());
    if (gecikme && istek.islem === 'isKaydet') await new Promise(z => setTimeout(z, gecikme));
    const y = g.istek(istek);
    await r.fulfill({ contentType: 'application/json', body: JSON.stringify(y) });
  });
  // Tarayıcı saati sahte sunucu saatiyle aynı güne sabitlenir (test gerçek tarihten bağımsız olsun)
  await p.clock.setFixedTime(new Date('2026-12-04T10:00:00Z'));
  await p.goto('http://127.0.0.1:' + sunucu.address().port + '/index.html');
  // config.js'de API adresi varsa alan gizlidir; script.google.com istekleri zaten sahte sunucuya yönlenir
  if (await p.isVisible('#apiUrl')) await p.fill('#apiUrl', 'https://script.google.com/macros/s/test/exec');
  await p.fill('#kAdi', 'utku'); await p.fill('#sifre', 'sifre123');
  await p.click('#girisBtn');
  await p.waitForSelector('#listeTablo tbody tr[data-id]');
  assert.strictEqual(await p.locator('#listeTablo tbody tr[data-id]').count(), 5);
  await p.screenshot({ path: EKRAN + '/1-liste.png' });

  // Yeni iş
  await p.click('#yeniIsBtn');
  await p.fill('.c-form [name=tanim]', 'Teknik resim yayını');
  await p.selectOption('.c-form [name=ekipmanId]', e2.id);
  await p.selectOption('.c-form [name=kod]', 'P2');
  await p.fill('.c-form [name=sure]', '3');
  await p.fill('.c-form [name=baslangic]', '2026-12-05');
  await p.waitForFunction(() => document.querySelector('#cOnizleme').textContent.includes('07.12.2026'));
  await p.click('[data-kisi=sorumlular]');
  await p.click('.coklu-panel label:has-text("Yiğit")');
  await p.keyboard.press('Escape');
  await p.click('.c-form button[type=submit]');
  await p.waitForSelector('.c-id:has-text("İş 100006")');
  await p.screenshot({ path: EKRAN + '/2-cekmece.png' });

  // Not ekle
  await p.fill('#cNot', 'Toplantı 10.12 de');
  await p.click('[data-x=notEkle]');
  await p.waitForSelector('.not:has-text("Toplantı")');

  // Kayıt sürerken: düğme kilitli + "Kaydediliyor…", ESC çekmeceyi kapatmaz, bitince normale döner
  gecikme = 1500;
  await p.fill('.c-form [name=tanim]', 'Teknik resim yayını (rev)');
  await p.click('.c-form button[type=submit]');
  await p.waitForSelector('.c-form button[type=submit]:disabled:has-text("Kaydediliyor")');
  assert.ok(await p.evaluate(() => API.bekleyenYazma() === 1), 'bekleyen yazma sayılmalı');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.toast:has-text("Kayıt sürüyor")');
  assert.ok(await p.evaluate(() => document.querySelector('#cekmece').classList.contains('acik')), 'kayıt sürerken çekmece kapanmamalı');
  await p.waitForSelector('.c-form button[type=submit]:not([disabled]):has-text("Kaydet")');
  gecikme = 0;
  assert.ok(await p.evaluate(() => API.bekleyenYazma() === 0 && API.olcumler()[0].islem === 'isKaydet' && API.olcumler()[0].hizliYol === true));
  assert.strictEqual(g.istek({ islem: 'hepsiniGetir', token: tok }).isler.find(x => x.id === '100006').tanim, 'Teknik resim yayını (rev)');

  // ESC ile kapat
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('#cekmece').classList.contains('acik'));
  assert.strictEqual(await p.locator('#listeTablo tbody tr[data-id]').count(), 6);

  // Öncül işin süresini uzat -> bağlı iş kayar (uyarı penceresi). 8 saatlik ilk plan süresi geçmiş olsun:
  g.saat('2026-12-04T17:00:00Z');
  await p.click('#listeTablo tr[data-id="' + a.id + '"] .k-tanim');
  await p.fill('.c-form [name=sure]', '8');
  await p.waitForSelector('#cOnizleme .uyari-metin');
  await p.click('.c-form button[type=submit]');
  await p.waitForSelector('.modal:has-text("bağlı")');
  await p.screenshot({ path: EKRAN + '/3-uyari.png' });
  await p.click('.modal button:has-text("Devam et")');
  await p.waitForSelector('.toast:has-text("zincirleme")');
  await p.keyboard.press('Escape');
  const kayma = await p.textContent('#listeTablo tr[data-id="' + c.id + '"] .kayma');
  assert.ok(/\+3g/.test(kayma), 'kayma işareti: ' + kayma);

  // Hızlı durum değişikliği
  await p.click('#listeTablo tr[data-id="100006"] .rozet');
  await p.click('.acilir-menu button:has-text("Devam Ediyor")');
  await p.waitForSelector('#listeTablo tr[data-id="100006"] .rozet:has-text("Devam Ediyor")');

  // Filtre: metin + özet
  await p.fill('#fMetin', 'fitting');
  await p.waitForFunction(() => document.querySelectorAll('#listeTablo tbody tr[data-id]:not(.soluk-satir)').length === 1);
  await p.click('#fTemizle');
  await p.click('#fOzet');
  await p.waitForTimeout(100);
  const ozet = await p.locator('#listeTablo tbody tr[data-id]').count();
  assert.ok(ozet >= 2, 'özet satır: ' + ozet);
  await p.click('#fOzet');

  // Açık tema
  await p.click('#temaBtn');
  await p.screenshot({ path: EKRAN + '/4-liste-acik.png' });
  await p.click('#temaBtn');

  // ---- Tanımlar ----
  await p.click('#sekmeler a[data-ekran=tanimlar]');
  await p.click('#tanimSekmeler button[data-s=ekipman]');
  await p.fill('.yeni-satir [data-alan=ad]', 'WS');
  await p.fill('.yeni-satir [data-alan=grup]', 'WS');
  await p.click('.yeni-satir [data-kaydet]');
  await p.waitForSelector('.tanim-tablo tr[data-anahtar] input[value="WS"]');
  await p.click('#tanimSekmeler button[data-s=kisi]');
  await p.fill('.yeni-satir [data-alan=ad]', 'Buğra Cemil');
  await p.keyboard.press('Enter');
  await p.waitForSelector('.tanim-tablo input[value="Buğra Cemil"]');
  await p.click('#tanimSekmeler button[data-s=tatil]');
  await p.waitForSelector('.tanim-tablo tr[data-anahtar="2026-10-29"]');
  await p.screenshot({ path: EKRAN + '/5-tanimlar.png' });
  await p.click('#tanimSekmeler button[data-s=kullanici]');
  await p.fill('.yeni-satir [data-alan=kullaniciAdi]', 'ahmet');
  await p.fill('.yeni-satir [data-alan=adSoyad]', 'Ahmet Y');
  await p.fill('.yeni-satir [data-alan=sifre]', 'abc123');
  await p.click('.yeni-satir [data-kaydet]');
  await p.waitForSelector('.tanim-tablo tr[data-anahtar="ahmet"]');
  await p.click('#sekmeler a[data-ekran=liste]');

  // ---- Excel (ExcelJS yerel kopyadan; EXCELJS_PATH verilmezse atlanır) ----
  if (process.env.EXCELJS_PATH) {
    await p.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(process.env.EXCELJS_PATH, 'utf8') }));
    await p.click('#excelBtn');
    await p.fill('#xRapor', '2026-12-04');
    await p.fill('#xBas', '2026-11-24');
    await p.fill('#xBit', '2026-12-31');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.modal button:has-text("İndir")')]);
    // Not: headless Chromium Türkçe karakterli indirme adlarını "download" olarak bildirir; ad ayrıca doğrulanır.
    assert.strictEqual(await p.evaluate(() => PT.Excel.dosyaAdi('2026-12-04')), 'MMU Günlük Takip Planı 04.12.xlsx');
    await dl.saveAs(EKRAN + '/rapor.xlsx');
    console.log('Excel kaydedildi: ' + EKRAN + '/rapor.xlsx');

    // ---- Excel'den içe aktarma: gerçek yerleşim (A: tarih, B: gün, C+: ekipman; 1. satır başlık, 2. satır kod anlamları),
    //      renkli satırlar, farklı tire yazılışları, takma ad, yazım hatası, aynı isimli kişiler, sahibi yok, tarihsiz maddeler ----
    T('kisi', { ad: 'Mehmet', aciklama: 'Mekanik' }); T('kisi', { ad: 'Mehmet', aciklama: 'Elektrik' });
    g.istek({ islem: 'tanimKaydet', veri: { tur: 'kisi', kayit: { id: k3.id, takmaAdlar: 'Hilo' } }, token: tok });
    await p.evaluate(() => PT.S.yenile());
    const b64 = await p.evaluate(async () => {
      const X = await PT.Excel.kutuphane();
      const wb = new X.Workbook();
      wb.addWorksheet('Gizli eski sayfa', { state: 'hidden' }).getCell('A5').value = new Date(Date.UTC(2026, 0, 1));
      const ws = wb.addWorksheet('Günlük Plan');
      ['ANA TEST SİSTEMİ', 'KOMPRESÖR', 'POMPA-1', 'asd'].forEach((h, i) => { ws.getCell(1, 3 + i).value = h; });
      ws.getCell(2, 5).value = 'P1: Test Sistemine Takılacak\nP2: Uçağa Verilecek';
      ws.getCell(1, 6).border = { left: { style: 'double' } };
      const R = { K: 'FFFF0000', Y: 'FF00B050', S: 'FFBF8F00', B: 'FF000000' };
      const yaz = (r, sutun, satirlar) => {
        ws.getCell(r, sutun).value = { richText: satirlar.map((x, j) => ({ text: x[0] + (j < satirlar.length - 1 ? '\n' : ''), font: { color: { argb: R[x[1] || 'B'] } } })) };
      };
      for (let i = 0; i < 7; i++) { ws.getCell(3 + i, 1).value = new Date(Date.UTC(2026, 10, 30 + i)); ws.getCell(3 + i, 2).value = 'gün'; }
      // ANA: boşluksuz tire + takma ad (Hilo = Hilal); Pzt-Çar siyah, Per-Cum kırmızı
      ['B', 'B', 'B', 'K', 'K'].forEach((r, i) => yaz(3 + i, 3, [['Pasivasyon & Temizlik -Atacan, Hilo', r]]));
      // KOMPRESÖR: "Hava testi- Yiğit" yeşil (Bitti) + boş kod satırı; iki ayrı Mehmet işi (iki Mehmet var → seçim gerekli)
      yaz(3, 4, [['P1: Hava testi- Yiğit', 'Y'], ['P2: '], ['Montaj - Mehmet']]); yaz(4, 4, [['P1: Hava testi-Yiğit', 'Y'], ['P2:']]);
      yaz(5, 4, [['Kontrol - Mehmet']]);
      // POMPA-1: sarı + parantez not + yazım hatası; "Buğra.Cemil"; "Bugra" ~ "Buğra"; sahibi yok; isim olmayan tire
      yaz(3, 5, [['Test - Buğra.Cemil'], ['Kalibrasyon - Sahibi Yok'], ['Kablo-Pompa bağlantısı']]);
      yaz(4, 5, [['P1: Montaj (deneme kodları bekliyor) - Yigit', 'S']]); yaz(5, 5, [['P1: Montaj (deneme kodları bekliyor) - Yigit', 'S']]);
      yaz(6, 5, [['Test -Bugra']]); yaz(7, 5, [['Test -Bugra']]);
      // asd (mevcut "ASD"): sistemde zaten olan iş
      for (let i = 1; i < 7; i++) yaz(3 + i, 6, [['Üretimde', 'S']]);
      // En altta tarihsiz maddeler (bir boş satır sonra)
      yaz(11, 3, [['Ön tasarım -Memo']]);
      yaz(11, 4, [['Yedek parça listesi'], ['Test-Ekipman']]);
      const buf = await wb.xlsx.writeBuffer();
      let s = ''; new Uint8Array(buf).forEach(x => { s += String.fromCharCode(x); }); return btoa(s);
    });
    const eskiYol = EKRAN + '/eski-plan.xlsx';
    fs.writeFileSync(eskiYol, Buffer.from(b64, 'base64'));
    await p.click('#sekmeler a[data-ekran=tanimlar]');
    await p.click('#tanimSekmeler button[data-s=iceaktar]');
    await p.setInputFiles('#iaDosya', eskiYol);
    await p.waitForSelector('#iaKaydet');
    const durum = () => p.evaluate(() => {
      const d = PT.IceAktar.durum, kisi = {};
      d.kisi.forEach((k, i) => { kisi[k.ad] = { i, tip: k.secim.tip, hedef: k.secim.id ? PT.S.kisiEtiket(PT.S.kisiMap[k.secim.id]) : k.secim.tip === 'satir' ? d.kisi[k.secim.i].ad : (k.secim.ad || ''), guven: k.guven }; });
      return {
        sayfa: d.a.sayfa, ekp: d.ekp.map(e => e.ad + '>' + e.hedef + '|' + e.grup), kisi,
        isler: d.isler.map(x => [x.tanimGoster, x.kod, x.baslangic, x.planBitis, x.durum, x.gunTipi, x.sure, x.secili, x.tarihsiz ? 'TARIHSIZ' : ''].join('|'))
      };
    });
    let o = await durum();
    assert.strictEqual(o.sayfa, 'Günlük Plan', 'gizli sayfa atlanmalı');
    assert.deepStrictEqual(o.ekp, ['ANA TEST SİSTEMİ>ANA TEST SİSTEMİ|ANA TEST SİSTEMİ', 'KOMPRESÖR>KOMPRESÖR|ANA TEST SİSTEMİ', 'POMPA-1>POMPA-1|ANA TEST SİSTEMİ', 'asd>ASD|asd']);
    const K = (ad, tip, hedef, guven) => assert.deepStrictEqual([o.kisi[ad].tip, o.kisi[ad].hedef, o.kisi[ad].guven], [tip, hedef, guven], ad + ': ' + JSON.stringify(o.kisi[ad]));
    K('Atacan', 'kisi', 'Atacan', 'kesin');
    K('Hilo', 'kisi', 'Hilal', 'kesin');          // takma ad
    K('Yiğit', 'kisi', 'Yiğit', 'kesin');
    K('Buğra', 'kisi', 'Buğra Cemil', 'tahmin');  // sadece ad yazılmış
    // Sadece Türkçe karakter farkı olan yazılışlar tek satırda birleşir (Yigit/Yiğit, Bugra/Buğra)
    assert.ok(!o.kisi.Yigit && !o.kisi.Bugra);
    K('Cemil', 'yeni', 'Cemil', 'tahmin');        // soyadla eşleşme yapılmaz
    K('Mehmet', '', '', 'secim');                 // aynı isimde iki kişi
    K('Memo', 'yeni', 'Memo', 'tahmin');
    K('Ekipman', 'yeni', 'Ekipman', 'tahmin');
    assert.ok(!o.kisi['Sahibi Yok'] && !o.kisi['Pompa bağlantısı'], 'sahibi yok / küçük harfli devam kişi sayılmamalı');
    const has = t => assert.ok(o.isler.includes(t), t + '\n' + o.isler.join('\n'));
    has('Pasivasyon & Temizlik||2026-11-30|2026-12-03|BASLANMADI|IS|4|true|');
    has('Hava testi|P1|2026-11-30|2026-12-01|BITTI|IS|2|true|');
    has('Montaj|P1|2026-12-01|2026-12-02|DEVAM|IS|2|true|');
    has('Test||2026-11-30|2026-11-30|BASLANMADI|IS|1|true|');
    has('Test||2026-12-03|2026-12-04|BASLANMADI|IS|2|true|');
    has('Kalibrasyon||2026-11-30|2026-11-30|BASLANMADI|IS|1|true|');
    has('Kablo-Pompa bağlantısı||2026-11-30|2026-11-30|BASLANMADI|IS|1|true|');
    has('Üretimde||2026-12-01|2026-12-06|DEVAM|TAKVIM|6|false|');
    has('Ön tasarım||||BASLANMADI|IS|1|true|TARIHSIZ');
    has('Yedek parça listesi||||BASLANMADI|IS|1|true|TARIHSIZ');
    has('Test||||BASLANMADI|IS|1|true|TARIHSIZ');
    assert.ok(await p.isDisabled('#iaKaydet'), 'seçim gerekli varken aktarılamamalı');
    // "Ekipman" kişi değil → tanım "Test-Ekipman" olur; Mehmet işe göre; Memo → yeni "Mehmet (Tasarım)"
    await p.selectOption(`.ia-kisiler tr[data-i="${o.kisi.Ekipman.i}"] [data-kisi-secim]`, 'degil');
    await p.selectOption(`.ia-kisiler tr[data-i="${o.kisi.Mehmet.i}"] [data-kisi-secim]`, 'ise');
    await p.fill(`.ia-kisiler tr[data-i="${o.kisi.Memo.i}"] [data-yeni-ad]`, 'Mehmet'); await p.press(`.ia-kisiler tr[data-i="${o.kisi.Memo.i}"] [data-yeni-ad]`, 'Tab');
    await p.fill(`.ia-kisiler tr[data-i="${o.kisi.Memo.i}"] [data-yeni-aciklama]`, 'Tasarım'); await p.press(`.ia-kisiler tr[data-i="${o.kisi.Memo.i}"] [data-yeni-aciklama]`, 'Tab');
    o = await durum();
    has('Test-Ekipman||||BASLANMADI|IS|1|true|TARIHSIZ');
    assert.ok(await p.isDisabled('#iaKaydet'), 'işe göre seçimi yapılmadan aktarılamamalı');
    // İş bazında: Montaj → Mehmet (Mekanik); Kontrol → elle boş bırakılır
    const isSatiri = t => p.locator('.ia-isler tr', { has: p.locator(`[data-is-tanim][value="${t}"]`) }).filter({ hasText: 'KOMPRESÖR' });
    await isSatiri('Montaj').locator('[data-is-sorumlu]').click();
    await p.click('.coklu-panel label:has-text("Mehmet (Mekanik)")');
    await p.click('.coklu-panel [data-x=tamam]');
    await p.waitForFunction(() => !document.querySelector('.coklu-panel'));
    await isSatiri('Kontrol').locator('[data-is-sorumlu]').click();
    await p.click('.coklu-panel [data-x=temizle]');
    await p.click('.coklu-panel [data-x=tamam]');
    await p.waitForFunction(() => !document.querySelector('#iaKaydet').disabled);
    await p.fill('[data-ekp-grup]:not([disabled]) >> nth=0', 'POMPA');
    await p.screenshot({ path: EKRAN + '/9-iceaktar.png', fullPage: true });
    await p.click('#iaKaydet');
    await p.click('.modal button:has-text("İçe Aktar")');
    await p.waitForSelector('.toast:has-text("İçe aktarıldı: 12 iş, 1 ekipman, 2 kişi")');
    const v = g.istek({ islem: 'hepsiniGetir', token: tok });
    const kisi = id => v.kisiler.find(k => k.id === id);
    const kisiAd = id => kisi(id).ad + (kisi(id).aciklama ? ' (' + kisi(id).aciklama + ')' : '');
    const sor = x => x.sorumlular ? x.sorumlular.split(',').map(kisiAd).join(',') : '';
    assert.deepStrictEqual(v.kisiler.map(k => k.ad + '|' + k.aciklama + '|' + k.takmaAdlar), [
      'Yiğit||', 'Atacan||', 'Hilal||Hilo', 'Buğra Cemil||Buğra', 'Mehmet|Mekanik|', 'Mehmet|Elektrik|', 'Mehmet|Tasarım|Memo', 'Cemil||']);
    const pompa = v.ekipmanlar.find(e => e.ad === 'POMPA-1');
    assert.strictEqual(pompa.grup, 'POMPA');
    assert.deepStrictEqual(v.kodlar.filter(k => k.ekipmanId === pompa.id).map(k => k.kod + '=' + k.anlam), ['P1=Test Sistemine Takılacak', 'P2=Uçağa Verilecek']);
    const bul = t => v.isler.filter(x => x.tanim === t);
    assert.strictEqual(sor(bul('Pasivasyon & Temizlik')[0]), 'Atacan,Hilal');
    assert.strictEqual(bul('Pasivasyon & Temizlik')[0].ilkBitis, '2026-12-03');
    const hava = bul('Hava testi')[0];
    assert.deepStrictEqual([hava.durum, hava.gercekBitis, sor(hava)], ['BITTI', '2026-12-01', 'Yiğit']);
    const montajlar = bul('Montaj');
    assert.deepStrictEqual(montajlar.map(x => x.kod + ':' + sor(x)).sort(), [':Mehmet (Mekanik)', 'P1:Yiğit']);
    assert.ok(v.notlar.some(n => n.isId === montajlar.find(x => x.kod === 'P1').id && n.metin === 'deneme kodları bekliyor'));
    assert.strictEqual(sor(bul('Kontrol')[0]), '', 'elle boş bırakılan sorumlu');
    assert.strictEqual(sor(bul('Kalibrasyon')[0]), '');
    assert.strictEqual(bul('Kablo-Pompa bağlantısı').length, 1);
    assert.deepStrictEqual(bul('Test').map(sor), ['Buğra Cemil,Cemil', 'Buğra Cemil']);
    const ont = bul('Ön tasarım')[0];
    assert.deepStrictEqual([ont.baslangicTipi, ont.baslangic, sor(ont)], ['YOK', '', 'Mehmet (Tasarım)']);
    assert.deepStrictEqual(bul('Test-Ekipman').map(x => x.baslangicTipi + sor(x)), ['YOK']);
    assert.strictEqual(bul('Üretimde').length, 1, 'yinelenen iş aktarılmamalı');
    assert.ok(g.kok.altlar['Yedekler'].dosyalar.some(f => f.ad.includes('ICE_AKTARMA_ONCESI')), 'içe aktarma öncesi Drive yedeği alınmalı');
    // Rapor: tarihsiz işler en altta tarihsiz satırda; aynı isimli kişiler açıklamayla
    const alt = await p.evaluate(async () => {
      const wb = PT.Excel.olustur(await PT.Excel.kutuphane(), { raporTarihi: '2026-12-04', baslangic: '2026-11-30', bitis: '2026-12-10' });
      const ws = wb.worksheets[0], son = ws.getRow(ws.rowCount);
      const m = c => { const v = son.getCell(c).value; return v && v.richText ? v.richText.map(r => r.text).join('') : (v || ''); };
      return { b: m(2), hucreler: [4, 5, 6, 7, 8, 9].map(m).filter(x => x), montaj: JSON.stringify(ws.getSheetValues()).includes('Montaj - Mehmet (Mekanik)') };
    });
    assert.strictEqual(alt.b, '');
    assert.ok(alt.hucreler.includes('Ön tasarım - Mehmet (Tasarım)'), JSON.stringify(alt));
    assert.ok(alt.hucreler.some(h => h.includes('Yedek parça listesi - sahibi yok') && h.includes('Test-Ekipman - sahibi yok')), JSON.stringify(alt));
    assert.ok(alt.montaj, 'aynı isimli kişi raporda açıklamayla yazılmalı');
    // Listede tarihsiz iş "Tarih yok", filtre "Planlanacak"
    await p.click('#sekmeler a[data-ekran=liste]');
    await p.click('#fDurum'); await p.click('.coklu-panel label:has-text("Planlanacak")'); await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.querySelectorAll('#listeTablo tbody tr[data-id]').length === 3);
    assert.strictEqual(await p.locator('#listeTablo tbody .tarihsiz:has-text("Tarih yok")').count(), 3);
    // Çekmecede tarihsiz iş: "Planlanacak" seçili; tarih verilince normal işe döner
    await p.click('#listeTablo tbody tr[data-id="' + ont.id + '"] .k-tanim');
    assert.ok(await p.isChecked('.c-form [name=baslangicTipi][value=YOK]'));
    await p.waitForSelector('#cOnizleme:has-text("Planlanacak")');
    await p.check('.c-form [name=baslangicTipi][value=TARIH]');
    await p.fill('.c-form [name=baslangic]', '2026-12-07');
    await p.waitForSelector('#cOnizleme:has-text("07.12.2026")');
    await p.click('.c-form button[type=submit]');
    await p.waitForFunction(id => PT.S.isMap[id].baslangicTipi === 'TARIH' && PT.S.isMap[id].ilkBaslangic === '2026-12-07', ont.id);
    await p.keyboard.press('Escape');
    await p.click('#fTemizle');
  } else console.log('(Excel testi atlandı: EXCELJS_PATH yok)');

  // ---- Gantt ----
  await p.click('#sekmeler a[data-ekran=gantt]');
  await p.waitForSelector('.g-satir[data-id]');
  assert.ok(await p.locator('.g-oklar path[d]').count() >= 1, 'bağımlılık oku çizilmeli');
  await p.screenshot({ path: EKRAN + '/6-gantt.png' });
  await p.click('.g-satir[data-id="' + c.id + '"] .ac-kapa');
  await p.waitForFunction(() => !document.querySelector('.g-satir[data-id="100004"]'));
  await p.click('.g-satir[data-id="' + c.id + '"] .ac-kapa');
  await p.click('.g-satir[data-id="' + a.id + '"] .g-ad');
  await p.waitForSelector('#cekmece.acik');
  await p.keyboard.press('Escape');
  await p.click('[data-olcek=hafta]');
  await p.screenshot({ path: EKRAN + '/7-gantt-hafta.png' });

  // ---- Arşiv ve yedek ----
  assert.ok(g.ctx.arsivle_(0) >= 1, 'biten iş arşivlenmeli'); // 0 gün eşiği: oturum süresini aşmamak için saat ilerletilmiyor
  await p.click('#sekmeler a[data-ekran=tanimlar]');
  await p.click('#tanimSekmeler button[data-s=arsiv]');
  await p.waitForSelector('#arsivListe tr[data-id]');
  await p.click('#arsivListe tr[data-id]');
  await p.waitForSelector('#cekmece.acik .c-id:has-text("Arşiv")');
  await p.screenshot({ path: EKRAN + '/8-arsiv.png' });
  await p.keyboard.press('Escape');
  await p.click('#tanimSekmeler button[data-s=yedek]');
  const [yd] = await Promise.all([p.waitForEvent('download'), p.click('#yedekIndir')]);
  const yedekYol = EKRAN + '/yedek.json';
  await yd.saveAs(yedekYol);
  assert.strictEqual(JSON.parse(fs.readFileSync(yedekYol, 'utf8')).meta.uygulama, 'Proje Takip');
  await p.setInputFiles('#yedekDosya', yedekYol);
  await p.waitForSelector('.modal:has-text("GERİ YÜKLE")');
  await p.fill('#gyOnay', 'geri yükle');
  await p.click('.modal button:has-text("Geri Yükle")');
  await p.waitForSelector('.toast:has-text("Geri yükleme tamamlandı")');
  await p.click('#sekmeler a[data-ekran=liste]');

  assert.deepStrictEqual(hatalar, []);
  await b.close();
  sunucu.close();
  console.log('ARAYÜZ TESTLERİ GEÇTİ');
})().catch(e => { console.error(e); process.exit(1); });
