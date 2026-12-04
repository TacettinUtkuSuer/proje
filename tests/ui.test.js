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
