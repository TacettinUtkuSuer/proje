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
- Kilit altında olup olmadığı `_kilitte` bayrağıyla izlenir. `kilitle_` iç içe çağrılırsa kilidi yeniden istemez.
- **Log kuyruğu:**
  - Log, kaydın kendisiyle aynı kilit altında ana dosyadaki `LogKuyruk` sekmesine eklenir. Bu sekme `SEMA` dışındadır; JSON yedeğe ve geri yüklemeye girmez, Drive yedeğinde dosyayla birlikte kopyalanır.
  - `logKuyrugunuTasi` (10 dk zamanlayıcı + gece arşivi + menü) kilit altında çalışır:
    - Baştan itibaren aynı yıla ait ardışık satırları yıllık LOG dosyasına yazar.
    - Yazma başarılı olursa `flush` eder ve sonra o satırları siler. Yazma hata verirse silmez.
  - Sonuç: log kaybı yok. En kötü ihtimal, yazma ile silme arasında bir kesintide tekrar eden log satırıdır.
  - Kilit dışında (ör. Apps Script editöründen) çağrılan `logYaz_` ve kuyruğa yazılamayan loglar doğrudan yıllık dosyaya yazılır.
- Her yazma `VERI_SURUMU`'nu artırır. İstemci (Faz 2) önce önbellekten gösterir, sonra `veriSurumu` ile tazeliği kontrol eder;
  her kayıt sunucuda `rev` ile doğrulandığı için eski önbellek veri ezemez.

## İş kuralları (kesinleşmiş kararlar)

### Tarihler
- Tüm tarih/zamanlar **metin**. Saat dilimi `Europe/Istanbul` (sabit UTC+3).
- `gunTipi = IS`: Cumartesi/Pazar ve `Tatiller` (aktif, `calisilacak ≠ EVET`) atlanır. Başlangıç tatile denk gelirse ilk iş gününe kayar.
- `gunTipi = TAKVIM`: her gün sayılır.
- Bitiş = başlangıç + (süre − 1) çalışma günü.
- Başlangıç **ya** elle tarih (`TARIH`) **ya da** öncül iş (`ONCUL`) — ikisi aynı anda değil; iş bazında seçilir.
- **Planlanacak (`YOK`):** henüz tarih verilemeyen iş. `baslangic`/`bitis`/ilk plan boştur; listede "Tarih yok" (sıralamada sonda, Durum filtresinde "Planlanacak"),
  Gantt'ta gösterilmez, "Yapılmadı ve Yaklaşan"a girmez. Öncülü olamaz; bağlı işi olan iş tarihsiz yapılamaz. Tarih verilince ilk plan o an oluşur.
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
- Dosya: `MMU Günlük Takip Planı GG.AA.xlsx`. Aptos Narrow, metni kaydır, yatay sola / dikey ortalı (başlıklar ortalı). Biçim örnek şablonla eşittir:
  genişlik A 8,89 / B 10,11 / C 9,89 / ekipman 35,78; yükseklik en az 54,6 / 47,4 / 28,8; %80 yakınlaştırma; B2–B3 #D9D9D9, zebra #F2F2F2;
  siyah ince çizgi, 2.–3. satır ve dış çerçeve kalın, veri satırlarında üst çizgi yok.
- **Planlanacak (tarihsiz) işler** son tarih satırının altında, tarih sütunu boş tek satırda (ekipman sütununa, durum renginde). Bitti olan tarihsiz iş
  bu satırda görünmez; gerçek bitiş gününün satırında yeşil yazılır.
- Aynı adda birden çok aktif kişi varsa kişi adı `Ad (Açıklama)` yazılır (`S.kisiAdi`).
- Satır 2: ekipman adları (14 pt kalın), satır 3: kod anlamları (12 pt kalın italik), satır 4+: her gün bir satır.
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

### Excel'den içe aktarma (`js/iceaktar.js`, API `iceAktar`)
- Ayrıştırma tarayıcıda (ExcelJS). Gizli sayfalar atlanır. **Yerleşim otomatik:** A–D arasında en az 2 tarih içeren ilk sütun tarih sütunudur;
  yanındaki sütun gün adıysa atlanır, sağındaki dolu başlıklar ekipmandır. Veri başlangıcının üstündeki satır tamamen `KOD: anlam` satırlarından
  oluşuyorsa kod anlamı satırıdır, onun üstü başlıktır (yoksa hemen üstü başlık). Başlıkta ilk satır ekipman adı, `KOD: anlam` satırları kod anlamıdır.
  Çift kenarlık yeni grup başlatır; grup adı grubun ilk ekipmanıdır.
- Tarih sütunu boş satırlardaki maddeler **Planlanacak** (`baslangicTipi = YOK`) iş olur (aynı sütun+kod+tanım tek iş).
- Satır biçimi `[Kod: ]Tanım[ (not)] - İsimler`; satırdaki **son** tire esas alınır, tire her boşlukla tanınır (`" - "`, `" -"`, `"- "`, `"-"`).
  Kod `P1`, `P1&P2`, `P1, P2` gibi harf+rakam(+birleşim) olmalı. Tireden sonrası şu durumlarda kişidir: sistemde (ad/açıklama/takma ad) bilinen ad;
  baş harfi büyük 1–3 kelime; ya da iki yanı boşluklu tireden sonra küçük harfli tek kelime (olası kişi). Ayraçlar `, ; / & + . ve`.
  `sahibi yok`, `sahipsiz`, `yok`, `atanmadı`, `?` gibi yazılışlar sorumlusuzdur. Boşluksuz tire veya küçük harfli ad "olası kişi" olarak işaretlenir.
- Birleştirme anahtarı: sütun + kod + normalize tanım. Ardışık günler (aradaki yalnızca çalışılmayan günler) tek iştir.
  `gunTipi` = plan günlerinde hafta sonu/tatil varsa TAKVIM, yoksa IS. `sure` = başlangıç→plan bitişi arası (gün tipine göre) gün sayısı.
- Renk → durum: HSV tonuna göre. Yeşil varsa BITTI (gercekBitis = son yeşil). Kırmızı varsa ilk kırmızı gün = plan bitişi (gecikme raporda aynen yeniden üretilir).
  Sonra mavi İPTAL, mor ASKIDA, sarı DEVAM, kalanlar BASLANMADI. Tema renklerinden yalnızca "Vurgu 6" yeşil kabul edilir.
- Kişi yazılışları normalize anahtara göre tek satırdır (Yigit/Yiğit aynı satır, tüm yazılışlar altında listelenir).
- İsim benzerliği (`I.benzerlik`): Türkçe karakter/büyük-küçük/noktalama normalize, Levenshtein oranı. Tek harf farkı ≥ 0,85. Ad öneki
  (`Buğra` ~ `Buğra Cemil`, yalnızca baştaki kelimeler) 0,9. Eşik 0,8.
- **Tahmin (`I.kisiOner`)** her yazılış için `{secim, guven, neden}` üretir:
  1. Ad, "ad açıklama" veya takma adla birebir tek kişi → 🟢 kesin.
  2. Birden çok aday (aynı isimli kişiler): o Excel sütununun eşlendiği ekipmanın işlerinde sorumlu olan tek aday varsa 🟡 tahmin, yoksa 🔴 seçim gerekli.
  3. Benzer yazılış (≥ 0,8; en iyiye 0,03 yakın adaylar arasında yine ekipman geçmişiyle ayırma) → 🟡 / 🔴.
  4. Excel'de daha sık geçen benzer yazılışla "aynı yeni kişi" → 🟡. 5. Aksi hâlde yeni kişi (baş harf büyük) → 🟡.
  Kullanıcı değiştirince 🔵 elle. Seçenekler: sistemdeki kişi, yeni kişi (ad + açıklama), başka satırdaki yeni kişiyle aynı, boş bırak, kişi değil
  (tanım tireli tam metne döner), işe göre (o yazılışı içeren her iş için ayrı seçim). İş satırında sorumlu elle değiştirilebilir/boşaltılabilir
  (`sorumluOzel`). Seçim gerekli kişi veya sorumlusu seçilmemiş "işe göre" iş varken aktarım düğmesi kapalıdır.
- "Hatırla" (varsayılan açık): hedef addan farklı yazılışlar hedef kişinin `takmaAdlar`'ına eklenir; sonraki aktarımda kesin eşleşir.
- Sunucu (`iceAktar_`): önce tüm işleri doğrular, sonra Drive yedeği alır (başarısız olursa yine devam eder).
  Ekipman ve kod oluşturur (aynı ad / aynı ekipman+kod varsa mevcut kullanılır). **Kişiler adla birleştirilmez**; yalnızca ad+açıklama birebir aynıysa
  mevcut kullanılır. Takma adları ekler (tekil). İstemcinin `y:`/`k:` ref'lerini ID'ye çevirir.
  İşleri `bitisHesapla_` ile yazar: ilk plan = güncel plan, BITTI'de gercekBitis ≤ bugün. Notları ekler. Hepsi tek kilit ve toplu `setValues`. Log `ICE_AKTAR`.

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
- **Kayıt hızı (v1.3.0):** Kaydın bekleme süresinin büyük kısmı Google'ın Web App yönlendirmesi, kilit ve dosya açma maliyetidir.
  - Yıllık LOG dosyasını açmak (`openById`) kayıttan çıkarıldı; yerine log kuyruğu kullanılıyor (bkz. Eşzamanlılık).
  - **`isKaydet` hızlı yolu:**
    - Koşul: mevcut işte `ustIsId`, `sure`, `gunTipi`, `baslangicTipi`, `baslangic`, `onculId` ve `bekleme` gönderilmemiş ya da mevcutla aynı olmalı. Bitti/İptal'den çıkışta hızlı yol kullanılmaz.
    - Okuma: iş satırı ve varsa öncülü `TextFinder` ile bulunur (`satirBul_`).
    - Kontrol: tarihler yeniden hesaplanır. Mevcutla birebir aynı değilse hiçbir şey yazılmadan tam yola dönülür (tüm tablo, öncül/döngü/hiyerarşi kontrolleri, zincir).
    - Hata ve çakışma (`CAKISMA`, `EKSIK_ALAN`…) davranışı iki yolda aynıdır. Yanıtta `hizliYol` vardır.
  - Tatil kümesi `CacheService` (`TATIL_SET`, 10 dk). Tatil yazan her işlem önbelleği temizler.
  - Yazma yanıtları sunucu sürelerini (`sure.toplamMs`, `sure.kilitBeklemeMs`) döner. İstemci gidiş-dönüş süresini ölçer (`API.olcumler()`) ve Tanımlar → Hesabım'da gösterir.
  - **İyimser arayüz bilinçli olarak yok:** "Kaydedildi" yalnızca sunucu onayından sonra çıkar.
  - Kayıt sürerken Kaydet düğmesi kilitlenir, çekmece kapanmaz. Bekleyen yazma varken (`API.bekleyenYazma()`) sayfa kapatılırsa tarayıcı uyarır.
- Statik dosyalar `?v=<VERSION>` ile yüklenir (tarayıcı önbelleği yeni sürümde eski dosya kullanmaz). Sürüm artırılınca `index.html`'deki `?v=` de güncellenir (test kontrol eder).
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
- localStorage anahtarları: `pt_oturum`, `pt_api_url`, `pt_veri` (önbellek), `pt_tema`, `pt_filtre`, `pt_kapali`, `pt_siralama`, `pt_gantt`, `pt_excel`, `pt_tanim_sekme`. (İçe aktarma ekranı durumu yalnızca bellekte tutulur.)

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
  tanımlar, Excel, Excel'den içe aktarma, Gantt, arşiv, yedek indir/geri yükle). Tarayıcı saati 04.12.2026'ya sabitlenir. Ekran görüntüleri `tests/ekran/` (git dışı).
- `node tests/hiz.test.js`: log kuyruğu (taşıma, hata durumunda koruma, doğrudan yazma yedeği, yıl geçişi), hızlı yol = tam yol karşılaştırması, tatil önbelleği.
- `node tests/iceaktar.test.js`: içe aktarma doğrulaması (yarım yazım yok), tekrar eden ad/kod, ref çözümleme, tarih hesabı, not, Drive yedeği.
  Excel adımı için ExcelJS dosyası gerekir: `EXCELJS_PATH=/yol/exceljs.min.js node tests/ui.test.js`.
Her değişiklikten sonra beşi de çalıştırılmalı.
