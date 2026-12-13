// Uçtan uca arayüz testi: gerçek Code.gs sahte Google Tablo üzerinde çalışır, tarayıcı (Playwright) arayüzü kullanır.
// Çalıştırma: node tests/ui.test.js   (ekran görüntüleri: tests/ekran/ klasörüne)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const g = require('./gas-mock')();
const KOK = path.join(__dirname, '..');
const EKRAN = path.join(__dirname, 'ekran');
fs.mkdirSync(EKRAN, { recursive: true });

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
    const y = g.istek(JSON.parse(r.request().postData()));
    await r.fulfill({ contentType: 'application/json', body: JSON.stringify(y) });
  });
  // Tarayıcı saati sahte sunucu saatiyle aynı güne sabitlenir (test gerçek tarihten bağımsız olsun)
  await p.clock.setFixedTime(new Date('2026-12-04T10:00:00Z'));
  await p.goto('http://127.0.0.1:' + sunucu.address().port + '/index.html');
  await p.fill('#apiUrl', 'https://script.google.com/macros/s/test/exec');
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

    // ---- Excel'den içe aktarma: eski elle tutulan Excel (renkli satırlar, yazım hatalı / yinelenen isimler) ----
    const b64 = await p.evaluate(async () => {
      const X = await PT.Excel.kutuphane();
      const wb = new X.Workbook(), ws = wb.addWorksheet('Plan');
      ws.mergeCells('B2:C2'); ws.mergeCells('B3:C3');
      ['ANA TEST SİSTEMİ', 'KOMPRESÖR', 'POMPA-1\nP1: Test Sistemine Takılacak', 'asd'].forEach((h, i) => { ws.getCell(2, 4 + i).value = h; });
      ws.getCell(3, 6).value = 'P2: Uçağa Verilecek';
      ws.getCell(2, 7).border = { left: { style: 'double' } };
      const R = { K: 'FFFF0000', Y: 'FF00B050', S: 'FFBF8F00', B: 'FF000000' };
      const satir = (t, r) => ({ text: t, font: { color: { argb: R[r] } } });
      const yaz = (gun, sutun, satirlar) => {
        const c = ws.getCell(4 + gun, sutun);
        c.value = { richText: satirlar.map((x, j) => satir(x[0] + (j < satirlar.length - 1 ? '\n' : ''), x[1])) };
      };
      for (let i = 0; i < 7; i++) { ws.getCell(4 + i, 2).value = new Date(Date.UTC(2026, 10, 30 + i)); ws.getCell(4 + i, 3).value = 'gün'; }
      // KOMPRESÖR: Pzt-Sal yeşil (Bitti) + boş kod satırı
      yaz(0, 5, [['P1: Hava testi - Yiğit', 'Y'], ['P2: ', 'B']]); yaz(1, 5, [['P1: Hava testi - Yiğit', 'Y'], ['P2:', 'B']]);
      // ANA: Pzt-Çar siyah, Per-Cum kırmızı (gecikmiş, ilk plan bitişi Perşembe)
      ['B', 'B', 'B', 'K', 'K'].forEach((r, i) => yaz(i, 4, [['Pasivasyon & Temizlik - Atacan, Hilal', r]]));
      // POMPA-1: sarı (Devam) + parantez not + yazım hatası "Yigit"; "Test" iki ayrı dönem, "Bugra"/"Buğra" ~ mevcut "Buğra Cemil" (ad eşleşmesi)
      yaz(0, 6, [['Test - Buğra.Cemil', 'B']]);
      yaz(1, 6, [['P1: Montaj (deneme kodları bekliyor) - Yigit', 'S']]); yaz(2, 6, [['P1: Montaj (deneme kodları bekliyor) - Yigit', 'S']]);
      yaz(3, 6, [['Test - Bugra', 'B']]); yaz(4, 6, [['Test - Bugra', 'B']]);
      // asd (mevcut "ASD" ile eşleşmeli): sistemde zaten olan iş
      for (let i = 1; i < 7; i++) yaz(i, 7, [['Üretimde', 'S']]);
      const buf = await wb.xlsx.writeBuffer();
      let s = ''; new Uint8Array(buf).forEach(x => { s += String.fromCharCode(x); }); return btoa(s);
    });
    const eskiYol = EKRAN + '/eski-plan.xlsx';
    fs.writeFileSync(eskiYol, Buffer.from(b64, 'base64'));
    await p.click('#sekmeler a[data-ekran=tanimlar]');
    await p.click('#tanimSekmeler button[data-s=iceaktar]');
    await p.setInputFiles('#iaDosya', eskiYol);
    await p.waitForSelector('#iaKaydet');
    const oneri = await p.evaluate(() => ({
      ekp: PT.IceAktar.durum.ekp.map(e => e.ad + '>' + e.hedef + '|' + e.grup),
      kisi: PT.IceAktar.durum.kisi.map(k => k.ad + '>' + k.hedef),
      isler: PT.IceAktar.durum.isler.map(x => [x.tanim, x.kod, x.baslangic, x.planBitis, x.durum, x.gunTipi, x.sure, x.secili].join('|'))
    }));
    assert.deepStrictEqual(oneri.ekp, ['ANA TEST SİSTEMİ>ANA TEST SİSTEMİ|ANA TEST SİSTEMİ', 'KOMPRESÖR>KOMPRESÖR|ANA TEST SİSTEMİ', 'POMPA-1>POMPA-1|ANA TEST SİSTEMİ', 'asd>ASD|asd']);
    assert.deepStrictEqual(oneri.kisi.sort(), ['Atacan>Atacan', 'Bugra>Buğra Cemil', 'Buğra>Buğra Cemil', 'Cemil>Cemil', 'Hilal>Hilal', 'Yigit>Yiğit', 'Yiğit>Yiğit']);
    assert.ok(oneri.isler.includes('Pasivasyon & Temizlik||2026-11-30|2026-12-03|BASLANMADI|IS|4|true'), oneri.isler.join('\n'));
    assert.ok(oneri.isler.includes('Hava testi|P1|2026-11-30|2026-12-01|BITTI|IS|2|true'));
    assert.ok(oneri.isler.includes('Montaj|P1|2026-12-01|2026-12-02|DEVAM|IS|2|true'));
    assert.ok(oneri.isler.includes('Test||2026-11-30|2026-11-30|BASLANMADI|IS|1|true'));
    assert.ok(oneri.isler.includes('Test||2026-12-03|2026-12-04|BASLANMADI|IS|2|true'));
    assert.ok(oneri.isler.includes('Üretimde||2026-12-01|2026-12-06|DEVAM|TAKVIM|6|false'), 'sistemde olan iş seçilmemeli');
    await p.fill('[data-ekp-grup]:not([disabled]) >> nth=0', 'POMPA');
    await p.screenshot({ path: EKRAN + '/9-iceaktar.png', fullPage: true });
    await p.click('#iaKaydet');
    await p.click('.modal button:has-text("İçe Aktar")');
    await p.waitForSelector('.toast:has-text("İçe aktarıldı: 5 iş, 1 ekipman, 1 kişi, 2 kod, 1 not")');
    const v = g.istek({ islem: 'hepsiniGetir', token: tok });
    const kisiAd = id => v.kisiler.find(k => k.id === id).ad;
    assert.deepStrictEqual(v.kisiler.map(k => k.ad), ['Yiğit', 'Atacan', 'Hilal', 'Buğra Cemil', 'Cemil']);
    const pompa = v.ekipmanlar.find(e => e.ad === 'POMPA-1');
    assert.strictEqual(pompa.grup, 'POMPA');
    assert.deepStrictEqual(v.kodlar.filter(k => k.ekipmanId === pompa.id).map(k => k.kod + '=' + k.anlam), ['P1=Test Sistemine Takılacak', 'P2=Uçağa Verilecek']);
    const bul = t => v.isler.filter(x => x.tanim === t);
    const pas = bul('Pasivasyon & Temizlik')[0];
    assert.strictEqual(pas.ilkBitis, '2026-12-03'); assert.strictEqual(pas.sorumlular.split(',').map(kisiAd).join(','), 'Atacan,Hilal');
    const hava = bul('Hava testi')[0];
    assert.strictEqual(hava.durum, 'BITTI'); assert.strictEqual(hava.gercekBitis, '2026-12-01'); assert.strictEqual(kisiAd(hava.sorumlular), 'Yiğit');
    const montaj = bul('Montaj')[0];
    assert.strictEqual(montaj.durum, 'DEVAM'); assert.strictEqual(kisiAd(montaj.sorumlular), 'Yiğit');
    assert.ok(v.notlar.some(n => n.isId === montaj.id && n.metin === 'deneme kodları bekliyor'));
    assert.deepStrictEqual(bul('Test').map(x => x.sorumlular.split(',').map(kisiAd).join(',')), ['Buğra Cemil,Cemil', 'Buğra Cemil']);
    assert.strictEqual(bul('Üretimde').length, 1, 'yinelenen iş aktarılmamalı');
    assert.ok(g.kok.altlar['Yedekler'].dosyalar.some(f => f.ad.includes('ICE_AKTARMA_ONCESI')), 'içe aktarma öncesi Drive yedeği alınmalı');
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
