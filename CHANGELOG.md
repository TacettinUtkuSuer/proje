# Değişiklik Geçmişi

Biçim: her sürümde **Kurulum gerekiyor mu?** satırı kullanıcının ne yapması gerektiğini söyler
(bkz. docs/KURULUM.md → "Güncelleme Nasıl Yapılır?").

## v1.3.0 — 2026-12-13 — Güvenli hızlandırma (veri kaybı riski olmadan)

**Kurulum gerekiyor mu?** Evet, iki adım:
1. Apps Script'e yeni `Code.gs`'i yapıştırın → **Dağıt → Dağıtımları yönet → Düzenle → Sürüm: Yeni sürüm → Dağıt** (adres değişmez).
2. Google Tablo'da **Proje Takip → 1) Kurulumu Çalıştır / Güncelle** (bir kez). `LogKuyruk` sekmesini ve 10 dakikalık log taşıma zamanlayıcısını kurar.
   Kurulum çalıştırılmasa da kayıt ve loglar kaybolmaz: loglar `LogKuyruk`'ta bekler, gece arşivi veya menüden "Logları Şimdi Aktar" ile taşınır.

Kayıt ekranında iyimser (beklemeden "kaydedildi" gösteren) arayüz **kullanılmadı**. "Kaydedildi" mesajı hâlâ yalnızca sunucu kaydı doğruladıktan sonra çıkar.

### Değişenler
- **Log kuyruğu:**
  - Kayıt sırasında log artık ayrı yıllık LOG dosyasını açmıyor. Bu, kaydın en yavaş adımıydı.
  - Log, kaydın kendisiyle aynı kilit altında ana dosyadaki `LogKuyruk` sekmesine yazılır.
  - `logKuyrugunuTasi` zamanlayıcısı 10 dakikada bir logları yıllık LOG dosyasına taşır. Gece arşivi de aynı taşımayı yapar.
  - Kuyruk satırları **ancak** yıllık dosyaya yazıldıktan sonra silinir. Yazma hata verirse satırlar kuyrukta kalır ve sonra tekrar denenir. En kötü durumda bir log iki kez yazılır; hiçbir zaman kaybolmaz.
  - Kuyruğa yazılamazsa log eskisi gibi doğrudan yıllık dosyaya yazılır.
- **Hızlı kayıt yolu:**
  - Tarihi etkilemeyen değişikliklerde (tanım, durum, sorumlu, takip eden, ekipman, kod, kapsam, gerçek bitiş) tüm iş tablosu okunmuyor. Yalnızca o işin satırı (ve varsa öncülünün satırı) okunur.
  - Sunucu, işin tarihlerini yine de yeniden hesaplar. Sonuç mevcut tarihlerle birebir aynı değilse ya da emin olunamazsa (Bitti/İptal'den çıkış, öncül bulunamadı vb.) hiçbir şey yazmadan eski tam yola döner.
  - Sonuç iki yolda da aynıdır; bu, testlerde aynı senaryo iki yoldan çalıştırılıp karşılaştırılarak doğrulanır.
- **Tatil önbelleği:**
  - Tatil listesi 10 dakika önbellekte tutulur.
  - Uygulamadan tatil eklenince/değişince, tatil yüklemede, geri yüklemede ve Kurulum'da önbellek hemen temizlenir.
  - Tatiller sekmesi elle düzenlenirse değişiklik en geç 10 dakikada geçerli olur.
- **Kayıt sürerken koruma:**
  - Kaydet düğmesi kilitlenir ve "Kaydediliyor…" yazar.
  - Kayıt bitmeden çekmece kapanmaz ve başka işe geçilmez; "Kayıt sürüyor" uyarısı çıkar.
  - Bekleyen bir kayıt varken sekme veya tarayıcı kapatılmak istenirse tarayıcı uyarı verir.
- **Süre ölçümü:**
  - Yazma yanıtlarında sunucu süresi var: `sure.toplamMs` ve `sure.kilitBeklemeMs`. `isKaydet` yanıtında ayrıca `hizliYol` var.
  - Tanımlar → Hesabım'da son 20 kaydın toplam, sunucu ve kilit bekleme süreleri ile hızlı/tam yol bilgisi görünür.
- **Önbellek kırıcı:** `index.html`'deki tüm js/css adreslerine `?v=sürüm` eklendi; yeni sürüm tarayıcıda eski dosyalarla karışmaz.
- Menü: "Logları Şimdi Aktar". "Sürüm Bilgisi" kuyrukta bekleyen log sayısını gösterir; kuyruk 2000'i aşarsa uyarı verir.

### Testler
- Yeni `tests/hiz.test.js`:
  - Log kuyruğu: taşıma, hata durumunda kuyruğun korunması, kuyruk hatasında doğrudan yazma, gece arşivinde taşıma, yıl geçişi.
  - Hızlı yolun tam yolla birebir aynı sonucu vermesi.
  - Tatil önbelleğinin temizlenmesi.
- `ui.test.js`:
  - Kayıt sürerken düğme kilidi ve ESC koruması.
  - Ölçüm kaydı.
  - `?v=` ile config sürümünün uyumu.

## v1.2.0 — 2026-12-13 — Gerçek Excel yerleşimi, akıllı kişi eşleme, tarihsiz işler

**Kurulum gerekiyor mu?** Evet. Apps Script güncellenmeli (docs/KURULUM.md → "Güncelleme Nasıl Yapılır?").
Kurulumu yeniden çalıştırmak **gerekmez**: `Kisiler` sekmesindeki yeni sütunları sunucu ilk kullanımda kendisi ekler.

### Eklenenler
- **Planlanacak (tarihsiz) işler:** çekmecede Başlangıç → "Planlanacak (tarih yok)".
  - Listede "Tarih yok" görünür ve sıralamada sona gider. Durum filtresinde "Planlanacak" seçeneği var.
  - Gantt'ta ve "Yapılmadı ve Yaklaşan"da yer almaz.
  - Excel raporunda en altta, tarih sütunu boş satırda durum renginde yazılır.
  - Tarih verilince ilk plan o an oluşur. Bağlı işi olan iş tarihsiz yapılamaz.
- **Kişilerde açıklama ve takma adlar:**
  - Aynı isimde birden çok kişi olabilir; Açıklama (soyad/birim) ile ayrılır. Listelerde, seçimlerde ve raporda "Ad (Açıklama)" görünür.
  - Takma adlar / Excel'deki yazılışlar (ör. "Memo") içe aktarmada otomatik eşleşir.
- **İçe aktarma, tahmin + onay ekranı:**
  - Her kişi yazılışı için 🟢 Kesin, 🟡 Tahmin, 🔴 Seçim gerekli veya 🔵 Elle seçildi gösterilir; nedeni yanında yazar (aynı ad, takma ad, benzer yazılış %, ekipman geçmişi).
  - Seçenekler: sistemdeki kişi, yeni kişi (ad + açıklama), başka yazılışla aynı yeni kişi, **boş bırak**, **kişi değil** (tireden sonrası tanıma geri eklenir), **işe göre**.
  - Aynı isimli kişilerde, o ekipmanın işlerinde sorumlu olan önerilir.
  - Her işin sorumlusu ayrıca elle seçilebilir veya boşaltılabilir.
  - "Sadece kontrol gerekenler" filtresi var. Seçim yapılmamış kişi kalırsa aktarım yapılamaz.
  - "Hatırla": yazılış o kişinin takma adı olarak kaydedilir.

### Değişenler
- **İçe aktarma yerleşimi otomatik bulunuyor:**
  - Tarih sütunu A ya da B olabilir; gün adı sütunu atlanır.
  - Başlık ve kod anlamı satırları kendiliğinden tespit edilir (gerçek "Günlük Plan" düzeni: A tarih, B gün, C+ ekipman).
  - Gizli sayfalar atlanır.
  - Tarih satırlarının altındaki tarihsiz maddeler "Planlanacak" iş olarak alınır.
- **Kişi ayırma:**
  - Tire her boşlukla tanınır: `- Ad`, `-Ad`, `- Ad` ve `-Ad`. Satırdaki son tire esas alınır.
  - `sahibi yok`, `Sahibi Yok`, `sahipsiz`, `yok`, `atanmadı`, `?` sorumlusuz sayılır.
  - "CHECK-VALFLER", "POMPA-1 ..." gibi metinler bölünmez.
  - Boşluksuz tire veya küçük harfli ad "olası kişi" olarak işaretlenir.
- Sunucu içe aktarmada kişileri artık adla birleştirmez; eşleme arayüzde onaylanır.
- Tanımlar'da aynı isimli ikinci kişi, açıklama yazılırsa eklenebilir.
- Arayüz testi, `config.js`'de API adresi tanımlıyken de çalışır.

## v1.1.0 — 2026-12-13 — Excel'den içe aktarma, rapor biçimi şablona eşitlendi

**Kurulum gerekiyor mu?** Evet. Apps Script güncellenmeli (yeni `iceAktar` işlemi). Bkz. docs/KURULUM.md → "Güncelleme Nasıl Yapılır?".
Kurulumu yeniden çalıştırmak gerekmez.

### Eklenenler
- **Excel'den İçe Aktar** (Tanımlar → Excel'den İçe Aktar): elle tutulan eski yönetici Excel'i sisteme alınır.
  - Dosya tarayıcıda okunur. Ekipmanlar, sistem grupları (çift çizgiden), kod anlamları (başlık ve 3. satırdaki `P1: ...` satırları) ve işler çıkarılır.
  - Hücredeki her satır bir iştir: `[Kod: ]Tanım[ (not)] - Kişi1, Kişi2`. Ayraç olarak `,` `.` `/` `&` `ve` kabul edilir. `- sahibi yok` sorumlusuz demektir. Parantez içi not olarak eklenir. Boş kod satırları atlanır.
  - Art arda günlerde aynı sütunda tekrar eden aynı kod+tanım tek iş yapılır; araya yalnızca hafta sonu/tatil girebilir. Hafta sonuna yayılan iş "Takvim günü" olur.
  - Durum yazı renginden okunur: yeşil Bitti (son yeşil gün = gerçek bitiş), kırmızı gecikmiş (ilk kırmızı gün = ilk plan bitişi), sarı/turuncu Devam, mavi İptal, mor Askıda, siyah Başlanmadı.
  - **Kişi eşleme:** yinelenen ve yanlış yazılmış isimler yakalanır. Türkçe karakter, büyük/küçük harf, noktalama ve tek harf hataları yok sayılır (`Yigit` → `Yiğit`). Sadece ad yazılmışsa mevcut tam ada bağlanır (`Buğra` → `Buğra Cemil`); soyadla eşleşme yapılmaz.
    Önce mevcut kişilere, sonra Excel'de daha sık geçen yazılışa bağlanır. Her satır elle değiştirilebilir veya yok sayılabilir. Aynı hedefe yazılan yazılışlar tek kişi olur.
  - Ekipman eşleme (mevcut / yeni + grup), iş önizleme (seç, tanım ve durum düzelt). Sistemde zaten olan işler (aynı ekipman + kod + tanım) seçilmez.
  - Sunucu tek kilit altında toplu yazar. Önce tüm satırları doğrular; hata varsa hiçbir şey yazılmaz. Aktarımdan önce otomatik Drive yedeği alınır (`ICE_AKTARMA_ONCESI`). Aynı adlı ekipman, kişi ve kodlar tekrar eklenmez.
- API: `iceAktar`. Testler: `tests/iceaktar.test.js` ve `ui.test.js` içinde uçtan uca içe aktarma.

### Değişenler
- **Excel raporu biçimi örnek şablonla eşitlendi:**
  - Sütun genişlikleri A 8,89, B 10,11, C 9,89, ekipman 35,78. Satır yükseklikleri en az 54,6 / 47,4 / 28,8. Yakınlaştırma %80.
  - B2 ve B3 açık gri (#D9D9D9). Önceden B2 koyu griydi. B3 artık italik.
  - Bütün hücreler dikeyde ortalı. Önceden veri hücreleri ve 3. satır üste yaslıydı. Yatayda sola yaslı.
  - Çizgiler siyah ince. Önceden gri inceydi. 2. ve 3. satırın altı/üstü kalın. Veri satırlarında üst çizgi yok. B–C tarih/gün bloğu tek kutu gibi.
  - Bilinçli farklar: tarih biçimi `gg.aa.yyyy` (şablonda `aa-gg-yy`) ve dondurma D4 (şablonda D37).
- Arayüz testi tarayıcı saatini sabitler (gerçek tarihten bağımsız).

## v1.0.0 — 2026-12-04 — Faz 5: Gantt, arşiv, yedekleme

**Kurulum gerekiyor mu?** Evet — Apps Script güncellenmeli (docs/KURULUM.md → "Güncelleme Nasıl Yapılır?") ve ardından
tabloda **Proje Takip → 1) Kurulumu Çalıştır / Güncelle** çalıştırılmalı (zamanlayıcıları kurar; ilk seferde yeni bir izin ister).

### Eklenenler
- **Gantt ekranı:** gün / hafta / ay ölçeği, hiyerarşi (aç/kapat, liste ile ortak), durum renkli çubuklar, ilk plan (kesikli çerçeve),
  bağımlılık okları (öncül → bağlı iş), hafta sonu/tatil gölgesi, bugün çizgisi, "Bugüne git". Liste filtreleri Gantt'ta da geçerli.
  Bitenler / Askıdakiler / İptaller göster-gizle (Askıda ve İptal varsayılan gizli). Çubuğa tıklayınca detay çekmecesi.
- **Otomatik arşiv:** Bitti/İptal işler 1 ay sonra her gece (02:00) yıllık arşiv dosyasına (`<ad> - ARSIV <yıl>`) notlarıyla birlikte taşınır.
  Aktif bir işin üst işi veya öncülü olan işler bağlantı kopmasın diye taşınmaz. Arşiv sekmesi 50.000 satırda bölünür.
- **Arşiv görüntüleme:** Tanımlar → Arşiv (yıl seçimi, arama, salt okunur detay). Excel'de "Arşivdeki işleri de dahil et" seçeneği.
- **Haftalık Drive yedeği:** her Pazar 03:00, tablonun klasöründeki `Yedekler` klasörüne tarihli kopya; son 12 yedek tutulur. Menüden/ekrandan elle de alınabilir.
- **Yerel yedek / geri yükleme (JSON):** Tanımlar → Yedekleme. Geri yüklemeden önce otomatik Drive yedeği, önizleme ve "GERİ YÜKLE" yazarak onay.
- Google Tablo menüsüne "Şimdi Drive'a Yedekle" ve "Şimdi Arşivle".
- API: `arsivGetir`, `yedekAl`, `yedekGeriYukle`, `driveYedekAl`. Test: `tests/arsiv-yedek.test.js`.

## v0.4.0 — 2026-12-04 — Faz 4: Tanımlar ekranı ve Excel raporu

**Kurulum gerekiyor mu?** Hayır (backend değişmedi).

### Eklenenler
- **Tanımlar ekranı** (üst menü → Tanımlar): Ekipmanlar (ad, sistem grubu, Excel sırası), Kod Anlamları (Ekipman + Kod = Anlam),
  Kapsamlar, Proje Kişileri, Tatiller (yıl seçimi, "çalışılacak" işareti, arife/resmi), Sistem Kullanıcıları (ekle, pasif yap, şifre sıfırla), Hesabım (şifre değiştir).
  Satır içi düzenleme; değişen satırda "Kaydet" çıkar, Enter ile kaydedilir. Silme yok, "Aktif" anahtarı ile pasifleştirme.
- **Excel raporu** (üst menü → ⤓ Excel): `MMU Günlük Takip Planı GG.AA.xlsx`
  - Aptos Narrow, metni kaydır; 1. satır ve A sütunu boş; bölmeler D4'ten dondurulur (başlıklar ve tarih/gün sütunları sabit).
  - 2. satır: B2:C2 birleşik koyu gri, ekipman adları (14 pt kalın, ortalı). 3. satır: B3:C3 birleşik gri, kod anlamları (12 pt kalın).
  - 4. satırdan itibaren her gün bir satır: B tarih `gg.aa.yyyy`, C Türkçe gün adı; ekipman sütunlarında zebra dolgu; sistem grubu değişiminde çift çizgi.
  - Hücrede aynı gün/ekipmandaki işler alt alta: `Kod: Tanım - Sorumlu1, Sorumlu2` (sorumlu yoksa `- sahibi yok`); her satır kendi durum renginde.
  - Gecikmiş işler bitene kadar rapor gününe kadar her gün kırmızı tekrar yazılır; geç biten işte gecikme günleri kırmızı kalır.
  - "İş günü" tipindeki işler hafta sonu/tatil satırlarına yazılmaz. Bitiş varsayılan 31 Aralık; işler aşarsa otomatik uzar.
  - ExcelJS sadece indirme anında yüklenir.

## v0.3.0 — 2026-12-04 — Faz 2 + 3: Ana liste, detay çekmecesi, tarih motoru arayüzü

**Kurulum gerekiyor mu?** Hayır (backend değişmedi; Apps Script'i en son sürümde bir kez güncellemeniz yeterli).
Faz 2 ve 3 birbirine bağlı olduğu için tek sürümde birleştirildi.

### Eklenenler
- **Ana liste:** sade tek satırlık iş satırları, uzun metinler `...` ile kısaltılır; ID, Tanım, Ekipman, Kod, Kapsam, Sorumlu, Başlangıç, Bitiş, Durum, Son Not.
  - Hiyerarşi: alt işler girintili, ▾/▸ ile aç/kapat (durum hatırlanır). Başlığa tıklayınca sıralama.
  - Durum rozetine tıklayarak çekmeceye girmeden hızlı durum değiştirme.
  - "Süresi Geçti" otomatik hesaplanır (bitiş geçmiş + bitmemiş).
  - İlk plana göre kayma işareti (`+3g`, öncül nedeniyle kaydıysa ⛓).
- **Filtreler** (birleştirilebilir, sayfa kaydırınca sabit): metin araması (ID, tanım, kişi, not), Ekipman, Kod/Faz, Kapsam, Sorumlu, Takip Eden, Durum, tarih aralığı;
  **"Yapılmadı ve Yaklaşan"** tuşu (süresi geçmiş + N gün içinde başlayacak/devam eden; N ayarlanabilir, varsayılan 7).
- **Detay çekmecesi** (sağdan kayar, ESC ile kapanır, liste kaydırma konumu korunur):
  tüm alanların düzenlenmesi, çoklu sorumlu/takip eden, iş günü/takvim günü, tarih veya öncül iş + bekleme,
  canlı bitiş tarihi önizlemesi, döngü uyarısı, "N bağlı işin tarihi kayacak" bilgisi, ilk plan kilidi geri sayımı,
  gerçek bitiş tarihi (8 saat düzeltme), ilişkiler (üst/alt/öncül/bağlı işler), "Alt İş Ekle", "Bu işten sonra başlayacak iş".
- **Notlar:** satır satır, her not `gg.aa SS:dd - Kişi: metin` biçiminde; Ctrl+Enter ile ekleme.
- **Uyarılar:** alt işi veya bağlı işi olan bir iş iptal/askıya alınırken ya da tarihi bağlı işleri kaydıracaksa onay penceresi.
- **Çakışma penceresi:** başkası değiştirdiyse "Güncel hâlini yükle" veya "Yine de kaydet".
- **Önbellek:** açılışta son veri anında gösterilir, arka planda tazelenir; 60 sn'de bir ve pencereye dönünce değişiklik kontrolü.
  Sağ üstte son güncelleme saati, tıklayınca yenileme. Kilit süreleri sunucu saatine göre hesaplanır.
- Kısayollar: `N` yeni iş, `Ctrl+Enter` kaydet, `ESC` kapat.
- Testler: `tests/gas-mock.js` (Code.gs'i sahte Google Tablo ile çalıştırır), `tests/ui.test.js` (uçtan uca arayüz testi).

## v0.1.0 — 2026-12-04 — Faz 1: Altyapı

**Kurulum gerekiyor mu?** Evet — ilk kurulum (docs/KURULUM.md baştan sona).

### Eklenenler
- **Apps Script API** (`apps-script/Code.gs`)
  - İşlemler: `surum, giris, cikis, ben, veriSurumu, hepsiniGetir, isKaydet, durumDegistir, notEkle, tanimKaydet, kullaniciKaydet, sifreDegistir`
  - Tüm POST istekleri `text/plain` JSON (CORS ön kontrolü yok).
  - `LockService` ile yazma kilidi, sadece değişen satırın yazılması.
  - Satır sürümü (`rev`) ile çakışma kontrolü; `zorla: true` ile bilerek üzerine yazma.
  - Şifreler: kullanıcıya özel salt + SHA-256 (300 tur). Oturum anahtarı 30 gün geçerli.
  - İş ID: 6 haneli, sıralı, 0 ile başlamaz (100001'den başlar).
  - Tarih motoru: İş günü / Takvim günü, Türkiye resmi tatilleri (arife dahil, "çalışılacak" ile istisna),
    öncül iş + bekleme, döngü engeli, 3 seviye hiyerarşi kontrolü, zincirleme kayma.
  - İlk plan (baseline) oluşturmadan 8 saat sonra kilitlenir; gerçek bitiş "Bitti"den 8 saat sonra kilitlenir.
  - Değişiklik logu: alan bazlı (eski → yeni), her yıl ayrı Google Tablo dosyası, 50.000 satırda yeni sekme.
  - Google Tablo menüsü: Kurulumu Çalıştır, Yönetici Ekle/Şifre Sıfırla, Resmi Tatilleri Yükle, Sürüm Bilgisi.
  - 2026-2030 resmi tatilleri otomatik yüklenir (dini bayramlar Diyanet'e göre kontrol edilmeli).
- **Web arayüzü (asgari):** giriş, bağlantı özeti, koyu/açık tema, çıkış, toast bildirimleri, sürüm gösterimi.
- **Dokümanlar:** README, ARCHITECTURE, DATA_SCHEMA, CHANGELOG, docs/KURULUM.
