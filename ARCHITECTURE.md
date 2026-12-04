# Mimari

## Genel yapı

```
Tarayıcı (GitHub Pages, statik HTML/CSS/JS)
   │  POST, Content-Type: text/plain, gövde: {"islem","veri","token"}
   ▼
Google Apps Script Web App (Code.gs)  — "Ben olarak çalıştır", erişim "Herkes"
   │  oturum doğrulama → LockService → sadece değişen satır
   ▼
Gizli Google Tablo (ana veri)   +   Yıllık LOG ve ARSIV dosyaları (ayrı Google Tablolar)   +   Drive/Yedekler
                                     ▲ Zamanlayıcılar: gunlukArsiv (her gece 02:00), haftalikYedek (Pazar 03:00)
```

- **Framework yok, derleme yok.** Yıllarca bağımlılık güncellemesi gerektirmeden çalışması için düz JS.
- **API tek giriş noktası:** `doPost` → `ISLEMLER` tablosu. Yanıt her zaman `{ok:true,...}` veya `{ok:false,kod,mesaj}`.
- `doGet` yalnızca sağlık kontrolü/sürüm döner.

## Güvenlik

- Tablo kimseyle paylaşılmaz. Web App sahibin yetkisiyle çalışır; erişim kontrolü tamamen koddadır.
- Şifre: kullanıcıya özel rastgele `salt` + SHA-256, 300 tur. Düz şifre hiçbir yerde saklanmaz/loglanmaz.
- Giriş başarılıysa 64 karakterlik rastgele **token** verilir (Script Properties + 6 saatlik Cache), 30 gün geçerli.
  Tarayıcı `localStorage`'da saklar; her istekte gönderir. Kullanıcı pasif yapılırsa token anında geçersizleşir.
- Hatalı giriş denemesi sınırı **yok** (kullanıcı kararı).
- Formül enjeksiyonu: `= + - @` ile başlayan metinlere `'` öneki.
- Depo public olabilir: içinde sır yok; `config.js`'teki API adresi tek başına veri erişimi sağlamaz.

## Eşzamanlılık ve veri bütünlüğü

- Her yazma işlemi `LockService.getScriptLock()` altında (30 sn bekleme; dolarsa "MESGUL").
- Her iş satırında `rev`. İstemci kaydederken elindeki `baseRev`'i yollar; farklıysa `CAKISMA` + güncel kayıt döner.
  Arayüz kullanıcıya gösterir; kullanıcı isterse `zorla: true` ile yine de kaydeder (kullanıcı kararı: gün sonu zorunlu değişiklikler).
- Kısmi güncelleme: sadece gönderilen alanlar değişir (ör. listeden durum değiştirme sadece `durum` yollar).
- Her yazma `VERI_SURUMU`'nu artırır. İstemci (Faz 2) önce önbellekten gösterir, sonra `veriSurumu` ile tazeliği kontrol eder;
  her kayıt sunucuda `rev` ile doğrulandığı için eski önbellek veri ezemez.

## İş kuralları (kesinleşmiş kararlar)

### Tarihler
- Tüm tarih/zamanlar **metin**. Saat dilimi `Europe/Istanbul` (sabit UTC+3).
- `gunTipi = IS`: Cumartesi/Pazar ve `Tatiller` (aktif, `calisilacak ≠ EVET`) atlanır. Başlangıç tatile denk gelirse ilk iş gününe kayar.
- `gunTipi = TAKVIM`: her gün sayılır.
- Bitiş = başlangıç + (süre − 1) çalışma günü.
- Başlangıç **ya** elle tarih (`TARIH`) **ya da** öncül iş (`ONCUL`) — ikisi aynı anda değil; iş bazında seçilir.
- `ONCUL`: öncülün bitişinden sonraki ilk çalışma günü + `bekleme` çalışma günü.
- Döngü (A → B → A) engellenir (`DONGU`).
- **Zincirleme kayma:** bir işin tarihi değişince öncülü o olan tüm işler (zincir boyunca) yeniden hesaplanır.
  `BITTI` ve `IPTAL` işlerin tarihleri oynamaz (ama onlardan sonraki zincir takip edilir).
  Kayan işler logda `ZINCIR` olarak, `kullanici` alanında "(öncül <id>)" notuyla görünür.
- **İlk plan (baseline):** iş oluşturulduktan sonra **8 saat** boyunca plan ile birlikte güncellenir (deneme/fikir değiştirme), sonra kilitlenir.
  Kayma göstergesi = `bitis − ilkBitis`.
- **Gerçek bitiş:** durum `BITTI` yapılınca o gün yazılır; **8 saat** içinde düzeltilebilir (bugünden ileri olamaz), sonra kilitlenir.
  Bitmiş iş yeniden açılırsa gerçek bitiş temizlenir (logda kalır).
- **Hiyerarşi:** `ustIsId` ile en fazla 3 seviye; tarihlerden **bağımsız** (üst işin tarihi alt işlerden hesaplanmaz).

### Durumlar ve renkler
| Durum | Saklanan değer | Arayüz | Excel yazı rengi |
|---|---|---|---|
| Başlanmadı | BASLANMADI | gri/siyah | siyah |
| Devam Ediyor | DEVAM | sarı | koyu sarı `#BF8F00` |
| Bitti | BITTI | yeşil | yeşil |
| Süresi Geçti | (hesaplanır) | kırmızı | kırmızı |
| Askıda | ASKIDA | mor | mor |
| İptal | IPTAL | mavi | mavi |

### Excel raporu
- Dosya: `MMU Günlük Takip Planı GG.AA.xlsx`. Aptos Narrow, metni kaydır.
- Satır 2: ekipman adları (14 pt kalın), satır 3: kod anlamları (12 pt kalın), satır 4+: her gün bir satır.
- B: tarih `gg.aa.yyyy` (kalın), C: Türkçe gün adı (otomatik hesaplanır).
- Ekipman sütunları `Ekipmanlar.sira`'ya göre; `grup` değiştiğinde çift dikey çizgi. Zebra sütun dolgusu.
- Bölmeleri dondur **D4** (ilk 3 satır ve A–C sütunları sabit). Hiçbir satır/sütun gizlenmez.
- Hücre içeriği: o gün o ekipmandaki işler **alt alta**, her satır kendi durum renginde (zengin metin).
  Satır metni: `[Kod: ]Tanım - Sorumlu1, Sorumlu2`; sorumlu yoksa `- sahibi yok`. Takip edenler Excel'e yazılmaz. Boş kod satırı yazılmaz.
- Rapor sade: yalnızca tanım + sorumlu (not, parantez açıklaması yok).
- Geciken iş: bitene kadar bugüne kadar her gün **kırmızı** tekrar yazılır. İptal işler de görünür (mavi).
- Tarih aralığı: seçilen başlangıçtan 31 Aralık'a (işler aşarsa son işin bitişine) kadar.
- "İş günü" tipindeki işler hafta sonu/tatil satırlarına yazılmaz (gecikme kırmızıları hariç).
- Gün bazlı renk algoritması `js/excel.js → X.isGunleri`: gecikme başlangıcı = min(ilkBitis, bitis); bitmemiş işte bu gün rapor tarihinden
  önceyse o günden rapor tarihine kadar kırmızı. Bitmiş işte ilkBitis ≤ gün < gercekBitis kırmızı, diğerleri yeşil.
  Ekipmanı seçilmemiş işler rapora girmez. Liste filtreleri rapora uygulanmaz.

### Arşiv ve yedek
- **Arşiv:** `BITTI` / `IPTAL` işler `durumZamani`'ndan 30 gün sonra (`ARSIV_GUN`) her gece `gunlukArsiv` ile, kilit altında,
  yıllık `<ad> - ARSIV <yıl>` dosyasına (sekmeler `Isler`, `Notlar`; 50.000 satırda `Isler_2`...) taşınır ve ana sekmeden silinir.
  Aktif kalan bir işin `ustIsId`'si veya `onculId`'si olan işler taşınmaz (zincir/hiyerarşi kopmaz). Arşiv satırlarına `arsivZamani` eklenir.
  Arayüz arşivi salt okunur gösterir; Excel isteğe bağlı olarak arşivdeki işleri de rapora katar.
- **Drive yedeği:** `haftalikYedek` her Pazar ana tablonun kopyasını `Yedekler` klasörüne alır; en yeni 12 dosya (`YEDEK_SAKLA`) tutulur, eskiler çöp kutusuna gider.
- **JSON yedek:** `yedekAl` tüm ana sekmeleri (kullanıcı hash'leri dahil) ve ID sayacını döner.
  `yedekGeriYukle` önce Drive yedeği alır, sonra yedekteki sekmelerin içeriğini değiştirir (boş `Kullanicilar` gelirse mevcutlar korunur),
  ID sayacını asla geriye almaz. Arayüz önizleme ve "GERİ YÜKLE" yazılı onay ister.

## Performans ilkeleri
- Okuma: her sekme tek `getDisplayValues()` çağrısıyla. Yazma: sadece değişen satır (`setValues` tek satır).
- Notlar ayrı sekmede (iş satırı şişmez); log alan bazlı ve ana dosyanın dışında (yıllık dosya).
- İstemci: önbellekten anında gösterim + `veriSurumu` ile hafif tazelik kontrolü (60 sn + pencere odağı). ExcelJS yalnızca export anında yüklenir.
- Kilit süreleri istemcide sunucu saatine göre hesaplanır (`S.saatFarki`).
- Ana dosyayı küçük tutan üç mekanizma: notlar ayrı sekme, log yıllık ayrı dosya, eski işler yıllık arşiv dosyası.

## Arayüz mimarisi
- Tek sayfa, hash ile ekran: `#liste`, `#gantt`, `#tanimlar`. Ekran modülleri `PT.ekranEkle(ad, {baslat, goster, veriDegisti})` ile kaydolur.
- Global ad alanı `window.PT`: `PT.S` (veri deposu), `PT.UI`, `PT.T` (tarih), `PT.Filtre`, `PT.Agac`, `PT.Liste`, `PT.Cekmece`, `PT.Islem`,
  `PT.Tanimlar`, `PT.Excel`, `PT.Gantt`, `PT.Arsiv`. Betik sırası `index.html`'de; `app.js` ekranlardan önce yüklenir, başlangıç `DOMContentLoaded`'da.
- Veri akışı: `PT.S.veri` (sunucudan `hepsiniGetir`) → `S.indeksle()` (isMap, cocuklar, bagli, notMap, ad haritaları) → `S.dinle` ile ekranlar yeniden çizilir.
  Yazma: API → `S.yazmaSonrasi(y, uygula)`; araya başka yazma girdiyse (`veriSurumu` atladıysa) tam veri tazelenir.
- ESC davranışı tek yerde: `PT.UI.escEkle` yığını (en son açılan pencere/menü/çekmece kapanır).
- Liste ve Gantt aynı filtreyi (`PT.Filtre.d`, localStorage `pt_filtre`) ve aç/kapa durumunu (`pt_kapali`) kullanır.
- localStorage anahtarları: `pt_oturum`, `pt_api_url`, `pt_veri` (önbellek), `pt_tema`, `pt_filtre`, `pt_kapali`, `pt_siralama`, `pt_gantt`, `pt_excel`, `pt_tanim_sekme`.

## Dosyalar
| Dosya | Görev |
|---|---|
| `apps-script/Code.gs` | Tüm backend: API, auth, tarih motoru, log, arşiv, yedek, zamanlayıcılar, kurulum menüsü |
| `index.html` | Tek sayfa iskeleti |
| `js/*.js` | Bkz. README → Dosya Yapısı |
| `assets/style.css` | CSS değişkenleriyle koyu/açık tema |

## Sürümleme
`APP_VERSION` (Code.gs) ve `VERSION` (config.js) aynı tutulur; her değişiklikte artırılır ve CHANGELOG'a yazılır.
Git akışı: geliştirme dalında çalışılır, iş bitince `main`'e merge edilir (GitHub Pages `main`'den yayınlar).

## Test
- `tests/gas-mock.js`: Code.gs'i Node içinde bellek içi sahte SpreadsheetApp/Drive/Properties/Cache/Lock/ScriptApp ile çalıştırır.
- `node tests/backend.test.js`: tarih motoru, döngü, hiyerarşi, zincirleme kayma, baseline/gerçek bitiş kilidi, çakışma, giriş/oturum, tanımlar.
- `node tests/arsiv-yedek.test.js`: arşiv kuralları, Drive yedek saklama, JSON yedek/geri yükleme, ID sayacı.
- `node tests/ui.test.js`: Playwright ile uçtan uca (giriş, iş ekleme, not, ESC, zincirleme uyarı, hızlı durum, filtreler, tema,
  tanımlar, Excel, Gantt, arşiv, yedek indir/geri yükle). Ekran görüntüleri `tests/ekran/` (git dışı).
  Excel adımı için ExcelJS dosyası gerekir: `EXCELJS_PATH=/yol/exceljs.min.js node tests/ui.test.js`.
Her değişiklikten sonra üçü de çalıştırılmalı.
