# Proje Takip ve Planlama

Jira / MS Project gibi ağır araçlara gerek kalmadan, **yalnızca proje yöneticilerinin** kullandığı sade ve hızlı
iş takip ve planlama uygulaması. Üst yönetime giden **"MMU Günlük Takip Planı GG.AA.xlsx"** raporunu tek tıkla üretir.

- **Arayüz:** Statik HTML/CSS/JS — GitHub Pages (framework ve derleme adımı yok)
- **Veri:** Gizli Google Tablo (+ yıllık LOG ve ARSIV dosyaları, haftalık Drive yedeği)
- **API:** Google Apps Script Web App (kimlik doğrulama, kilit, sürüm kontrolü, log)

Güncel sürüm: **v1.0.0** (bkz. [CHANGELOG.md](CHANGELOG.md))

## Kurulum

Adım adım rehber: **[docs/KURULUM.md](docs/KURULUM.md)**

Özet: Google Tablo aç → Apps Script'e `apps-script/Code.gs` yapıştır → Tablo menüsünden
*Proje Takip → Kurulumu Çalıştır* → *Yönetici Ekle* → Web Uygulaması olarak dağıt →
URL'yi `js/config.js`'e yaz → GitHub Pages'i aç.

## Kullanım

### İlk açılışta
1. **Tanımlar → Ekipmanlar:** ekipmanları Excel'deki sırayla ekleyin; *Sistem grubu* (ör. ANA / ASD / WS) değiştiğinde raporda çift çizgi çekilir.
2. **Tanımlar → Kod Anlamları:** her ekipman için P1, P2, P1&P2... anlamlarını girin (Excel 3. satıra yazılır).
3. **Tanımlar → Kapsamlar** ve **Proje Kişileri** (sorumlu / takip eden olarak atanacak kişiler).
4. **Tanımlar → Tatiller:** dini bayram tarihlerini Diyanet takvimiyle kontrol edin; tatilde çalışılacaksa "Çalışılacak"ı açın.

### Günlük kullanım
| İşlem | Nasıl |
|---|---|
| Yeni iş | Sağ üst **＋ Yeni İş** veya klavyede `N` |
| İş detayı / düzenleme | Satıra tıklayın → sağdan çekmece açılır. `Ctrl+Enter` kaydet, `ESC` kapat |
| Hızlı durum değiştirme | Listede durum rozetine tıklayın |
| Alt iş | Çekmecede **＋ Alt İş Ekle** (en fazla 3 seviye) |
| Bağlı iş (öncül) | Çekmecede **＋ Bu işten sonra başlayacak iş** ya da Başlangıç → "Öncül işe bağla" |
| Not ekleme | Çekmecenin altında; her not tarih/saat ve yazan kişiyle kaydedilir |
| Yapılmadı ve Yaklaşan | Filtre çubuğundaki ⚑ tuşu (gün sayısı yanındaki kutudan) |
| Zaman çizelgesi | Üst menü **Gantt** |
| Yönetici raporu | Sağ üst **⤓ Excel** → rapor tarihi ve başlangıç seçin → İndir |
| Yedek | Tanımlar → Yedekleme |
| Henüz tarihi belli olmayan iş | Çekmecede Başlangıç → **Planlanacak (tarih yok)**. Listede "Tarih yok", Excel'de en altta |
| Aynı isimde iki kişi / lakaplar | Tanımlar → Proje Kişileri → **Açıklama** (soyad/birim) ve **Takma adlar** |
| Eski Excel'i aktarma | Tanımlar → **Excel'den İçe Aktar** → dosya seç → ekipman/kişi eşlemelerini kontrol et → İçe Aktar |

### Kurallar (kısaca)
- **İlk plan** iş oluşturulduktan **8 saat** sonra kilitlenir (o süre içinde serbestçe denenebilir). Sonraki kaymalar listede `+3g` olarak görünür.
- **Gerçek bitiş** "Bitti" yapıldığı gündür; **8 saat** içinde düzeltilebilir.
- Öncül işin tarihi değişince bağlı tüm işler **zincirleme kayar** (önce uyarı gösterilir).
- **Süresi Geçti** otomatik hesaplanır. Bitti/İptal işler **1 ay** sonra arşive taşınır.
- Hiçbir kayıt silinmez; tanımlar "Aktif" anahtarıyla pasifleştirilir. Tüm değişiklikler loglanır.
- İki kişi aynı işi aynı anda değiştirirse uyarı çıkar; "Yine de kaydet" ile bilerek üzerine yazılabilir.

## Dosya Yapısı

```
index.html             Tek sayfa uygulama
assets/style.css       Tema (koyu varsayılan / açık)
js/config.js           API adresi ve sürüm
js/api.js              Apps Script ile iletişim (text/plain POST, oturum)
js/util.js             Yardımcılar, tarih fonksiyonları, tarih motoru (Code.gs ile aynı), durumlar
js/ui.js               Toast, pencere, açılır menü, çoklu seçim, ESC yığını
js/store.js            Veri deposu: önbellek, tazelik kontrolü, indeksler
js/islem.js            Kaydetme (çakışma), hızlı durum, etki uyarıları
js/liste.js            Filtreler, hiyerarşi ağacı, ana liste
js/cekmece.js          Detay çekmecesi (form, önizleme, notlar, ilişkiler)
js/app.js              Giriş, ekran geçişleri, üst menü
js/tanimlar.js         Tanımlar ve yönetim ekranı
js/excel.js            Excel raporu (ExcelJS, isteğe bağlı yüklenir)
js/gantt.js            Gantt ekranı
js/arsiv.js            Arşiv görüntüleme, yedekleme / geri yükleme
js/iceaktar.js         Eski Excel'den içe aktarma (ayrıştırma, isim eşleme, önizleme)
apps-script/Code.gs    Backend (Google Apps Script'e yapıştırılır)
docs/KURULUM.md        Kurulum ve güncelleme rehberi
tests/                 Node + Playwright testleri (aşağıda)
ARCHITECTURE.md        Mimari, güvenlik, akışlar, iş kuralları
DATA_SCHEMA.md         Sekme/sütun şemaları ve şema geçmişi
CHANGELOG.md           Sürüm geçmişi
```

## Testler (geliştirici)

```bash
node tests/backend.test.js        # API, tarih motoru, kilitler, çakışma
node tests/arsiv-yedek.test.js    # arşiv, Drive yedeği, JSON yedek/geri yükleme
node tests/iceaktar.test.js       # Excel'den içe aktarma (sunucu tarafı)
node tests/hiz.test.js            # log kuyruğu, hızlı kayıt yolu, tatil önbelleği
node tests/ui.test.js             # uçtan uca arayüz (Playwright). Excel adımı için: EXCELJS_PATH=.../exceljs.min.js
```

## Geliştirici / AI için

Projeye devam etmeden önce sırasıyla oku: `ARCHITECTURE.md` → `DATA_SCHEMA.md` → `CHANGELOG.md`.
Kurallar: geriye dönük uyumluluk (sütun silme/yeniden adlandırma yok, sadece sona ekleme),
fiziksel silme yok (tek istisna: arşive taşıma ve onaylı geri yükleme, ikisi de öncesinde kopyalar),
her sürümde `APP_VERSION` (Code.gs) + `VERSION` (config.js) + CHANGELOG güncellenir, testler çalıştırılır.
Kullanıcı mesajının başında `CODE` yoksa dosya değiştirilmez.
