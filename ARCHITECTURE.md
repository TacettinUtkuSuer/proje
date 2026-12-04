# Mimari

## Genel yapı

```
Tarayıcı (GitHub Pages, statik HTML/CSS/JS)
   │  POST, Content-Type: text/plain, gövde: {"islem","veri","token"}
   ▼
Google Apps Script Web App (Code.gs)  — "Ben olarak çalıştır", erişim "Herkes"
   │  oturum doğrulama → LockService → sadece değişen satır
   ▼
Gizli Google Tablo (ana veri)   +   Yıllık LOG dosyaları (ayrı Google Tablo)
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

### Excel raporu (Faz 4 — kararlar)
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

### Arşiv ve yedek (Faz 5 — plan)
- `BITTI` / `IPTAL` işler `durumZamani`'ndan 1 ay sonra yıllık arşiv dosyasına taşınır (gece tetikleyicisi, kilit altında).
- Haftalık Drive yedeği `Yedekler` klasörüne; son 12 hafta tutulur.
- Lokal JSON yedek/geri yükleme: geri yüklemeden önce otomatik Drive yedeği + önizleme + onay.

## Performans ilkeleri
- Okuma: her sekme tek `getDisplayValues()` çağrısıyla. Yazma: sadece değişen satır (`setValues` tek satır).
- Notlar ayrı sekmede (iş satırı şişmez); log alan bazlı ve ana dosyanın dışında (yıllık dosya).
- İstemci: önbellekten anında gösterim + `veriSurumu` ile hafif tazelik kontrolü (Faz 2). ExcelJS yalnızca export anında yüklenir (Faz 4).

## Dosyalar
| Dosya | Görev |
|---|---|
| `apps-script/Code.gs` | Tüm backend: API, auth, tarih motoru, log, kurulum menüsü |
| `index.html` | Tek sayfa |
| `js/config.js` | `API_URL`, `VERSION` |
| `js/api.js` | `API.istek(islem, veri)`, oturum saklama |
| `js/app.js` | Ekranlar, toast, tema |
| `assets/style.css` | CSS değişkenleriyle koyu/açık tema |

## Sürümleme
`APP_VERSION` (Code.gs) ve `VERSION` (config.js) aynı tutulur; her değişiklikte artırılır ve CHANGELOG'a yazılır.
Git akışı: geliştirme dalında çalışılır, iş bitince `main`'e merge edilir (GitHub Pages `main`'den yayınlar).

## Test
`node tests/backend.test.js` — Code.gs'i bellek içi sahte Google Tablo ile çalıştırır (tarih motoru, döngü, hiyerarşi,
zincirleme kayma, baseline/gerçek bitiş kilidi, çakışma, giriş/oturum, tanımlar). Her backend değişikliğinden sonra çalıştırılmalı.
