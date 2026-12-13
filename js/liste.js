/** Filtreler, hiyerarşi ağacı ve Ana Liste ekranı. Filtre ve açık/kapalı durumu Gantt ile ortaktır. */
(function (PT) {
  var S = function () { return PT.S; };

  // ================= FİLTRE =================
  var F = {};
  var BOS = { metin: '', ekipman: [], kod: [], kapsam: [], sorumlu: [], takip: [], durum: [], tarihBas: '', tarihBit: '', ozet: false, ozetGun: 7 };
  F.d = Object.assign({}, BOS, PT.yerel.al('pt_filtre', {}));
  F.kaydet = function () { PT.yerel.yaz('pt_filtre', F.d); };
  F.aktif = function () {
    var d = F.d;
    return !!(d.metin || d.ekipman.length || d.kod.length || d.kapsam.length || d.sorumlu.length || d.takip.length || d.durum.length || d.tarihBas || d.tarihBit || d.ozet);
  };
  F.temizle = function () { var g = F.d.ozetGun; F.d = Object.assign({}, BOS, { ozetGun: g }); F.kaydet(); };
  function kesisir(liste, secili) { if (!secili.length) return true; var l = PT.idListe(liste); return l.some(function (x) { return secili.indexOf(x) >= 0; }); }
  F.eslesir = function (is, bugun) {
    var d = F.d;
    if (d.ekipman.length && d.ekipman.indexOf(is.ekipmanId || '-') < 0) return false;
    if (d.kod.length && d.kod.indexOf(String(is.kod || '-').toUpperCase()) < 0) return false;
    if (d.kapsam.length && d.kapsam.indexOf(is.kapsamId || '-') < 0) return false;
    if (!kesisir(is.sorumlular, d.sorumlu)) return false;
    if (!kesisir(is.takipEdenler, d.takip)) return false;
    var gd = PT.gorunenDurum(is, bugun);
    if (d.durum.length && d.durum.indexOf(gd) < 0 && !(d.durum.indexOf('TARIHSIZ') >= 0 && is.baslangicTipi === 'YOK')) return false;
    if (d.tarihBas && is.bitis && is.bitis < d.tarihBas) return false;
    if (d.tarihBit && is.baslangic && is.baslangic > d.tarihBit) return false;
    if (d.ozet) {
      if (gd !== 'GECIKTI') {
        if (is.durum !== 'BASLANMADI' && is.durum !== 'DEVAM') return false;
        if (!is.baslangic) return false; // planlanacak (tarihsiz) işler yaklaşan sayılmaz
        if (is.baslangic > PT.T.gunEkle(bugun, parseInt(d.ozetGun, 10) || 7)) return false;
      }
    }
    if (d.metin) {
      var q = d.metin.toLocaleLowerCase('tr');
      var notlar = (S().notMap[is.id] || []).map(function (n) { return n.metin; }).join(' ');
      var metin = [is.id, is.tanim, is.kod, S().ekipmanAdi(is.ekipmanId), S().kapsamAdi(is.kapsamId),
        S().kisiAdlari(is.sorumlular).join(' '), S().kisiAdlari(is.takipEdenler).join(' '), notlar].join(' ').toLocaleLowerCase('tr');
      if (metin.indexOf(q) < 0) return false;
    }
    return true;
  };
  PT.Filtre = F;

  // ================= AĞAÇ (hiyerarşi) =================
  var A = {};
  A.kapali = new Set(PT.yerel.al('pt_kapali', []));
  A.degistir = function (id) { if (A.kapali.has(id)) A.kapali.delete(id); else A.kapali.add(id); PT.yerel.yaz('pt_kapali', Array.from(A.kapali)); };
  /** isler -> [{is, seviye, cocukVar, soluk}] (filtreye uyanlar + üst işleri) */
  A.satirlar = function (isler, eslesir, karsilastir, gizle) {
    var map = {}, eslesen = {}, dahil = {};
    isler.forEach(function (x) { map[x.id] = x; });
    isler.forEach(function (x) {
      if (gizle && gizle(x)) return;
      if (!eslesir(x)) return;
      eslesen[x.id] = true;
      var d = x.id, n = 0;
      while (d && map[d] && !dahil[d] && n++ < 10) { dahil[d] = true; d = map[d].ustIsId; }
    });
    var cocuk = {}, kokler = [];
    Object.keys(dahil).forEach(function (id) {
      var u = map[id].ustIsId;
      if (u && dahil[u]) (cocuk[u] = cocuk[u] || []).push(map[id]); else kokler.push(map[id]);
    });
    var filtreli = F.aktif(), sonuc = [];
    function gez(liste, seviye) {
      liste.sort(karsilastir).forEach(function (x) {
        var c = cocuk[x.id] || [];
        sonuc.push({ is: x, seviye: seviye, cocukVar: c.length > 0, acik: filtreli || !A.kapali.has(x.id), soluk: !eslesen[x.id] });
        if (c.length && (filtreli || !A.kapali.has(x.id))) gez(c, seviye + 1);
      });
    }
    gez(kokler, 1);
    return sonuc;
  };
  PT.Agac = A;

  // ================= LİSTE EKRANI =================
  var L = { siralama: PT.yerel.al('pt_siralama', { alan: 'baslangic', yon: 1 }) };
  var secimler = {};

  var KOLONLAR = [
    { alan: 'id', baslik: 'ID', sinif: 'k-id' },
    { alan: 'tanim', baslik: 'Tanım', sinif: 'k-tanim' },
    { alan: 'ekipman', baslik: 'Ekipman', sinif: 'k-ekp' },
    { alan: 'kod', baslik: 'Kod', sinif: 'k-kod' },
    { alan: 'kapsam', baslik: 'Kapsam', sinif: 'k-kapsam' },
    { alan: 'sorumlu', baslik: 'Sorumlu', sinif: 'k-kisi' },
    { alan: 'baslangic', baslik: 'Başlangıç', sinif: 'k-tarih' },
    { alan: 'bitis', baslik: 'Bitiş', sinif: 'k-tarih' },
    { alan: 'durum', baslik: 'Durum', sinif: 'k-durum' },
    { alan: 'not', baslik: 'Son Not', sinif: 'k-not' }
  ];

  function siralamaDegeri(is, alan) {
    switch (alan) {
      case 'ekipman': return S().ekipmanAdi(is.ekipmanId);
      case 'kapsam': return S().kapsamAdi(is.kapsamId);
      case 'sorumlu': return S().kisiAdlari(is.sorumlular).join(', ');
      case 'durum': return PT.DURUM_SIRA.indexOf(PT.gorunenDurum(is)) + (PT.gorunenDurum(is) === 'GECIKTI' ? -10 : 0);
      case 'id': return parseInt(is.id, 10);
      case 'not': var n = S().notMap[is.id]; return n ? n[n.length - 1].zaman : '';
      case 'baslangic': case 'bitis': return is[alan] || '9999'; // tarihsizler sonda
      default: return is[alan] || '';
    }
  }
  L.karsilastir = function (a, b) {
    var s = L.siralama, va = siralamaDegeri(a, s.alan), vb = siralamaDegeri(b, s.alan);
    var r = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb), 'tr');
    if (!r) r = String(a.baslangic).localeCompare(String(b.baslangic)) || (parseInt(a.id, 10) - parseInt(b.id, 10));
    return r * s.yon;
  };

  /** Bitiş hücresindeki kayma işareti (ilk plana göre). */
  L.kaymaHtml = function (is) {
    if (!is.ilkBitis || !is.bitis || is.ilkBitis === is.bitis) return '';
    var f = PT.T.fark(is.ilkBitis, is.bitis);
    var zincir = is.baslangicTipi === 'ONCUL' ? '⛓ ' : '';
    return ' <span class="kayma ' + (f > 0 ? 'ileri' : 'geri') + '" title="İlk plan: ' + PT.T.tr(is.ilkBaslangic) + ' – ' + PT.T.tr(is.ilkBitis) +
      (zincir ? '\nÖncül iş nedeniyle kaydı' : '') + '">' + zincir + (f > 0 ? '+' : '') + f + 'g</span>';
  };

  function filtreCubugu() {
    var c = PT.$('#filtreCubugu');
    c.innerHTML =
      '<input type="search" id="fMetin" placeholder="Ara (ID, tanım, kişi, not...)">' +
      '<button class="btn filtre" id="fEkipman"></button><button class="btn filtre" id="fKod"></button>' +
      '<button class="btn filtre" id="fKapsam"></button><button class="btn filtre" id="fSorumlu"></button>' +
      '<button class="btn filtre" id="fTakip"></button><button class="btn filtre" id="fDurum"></button>' +
      '<span class="tarih-aralik"><input type="date" id="fBas" title="Bu tarihten sonra biten"> – <input type="date" id="fBit" title="Bu tarihten önce başlayan"></span>' +
      '<span class="ozet-grup"><button class="btn" id="fOzet" title="Süresi geçmiş + yaklaşan işler">⚑ Yapılmadı ve Yaklaşan</button>' +
      '<input type="number" id="fOzetGun" min="1" max="365" title="Kaç gün içinde yaklaşan"><span class="soluk">gün</span></span>' +
      '<button class="btn hayalet" id="fTemizle">Filtreleri temizle</button>';
    var d = F.d;
    var metin = PT.$('#fMetin'), zam;
    metin.value = d.metin;
    metin.oninput = function () { clearTimeout(zam); zam = setTimeout(function () { d.metin = metin.value.trim(); degisti(); }, 200); };
    var ekle = function (id, baslik, alan, secenekler) {
      secimler[alan] = PT.UI.cokluSecim(PT.$('#' + id), { baslik: baslik, secili: d[alan], secenekler: secenekler, degisti: function (v) { d[alan] = v; degisti(); } });
    };
    ekle('fEkipman', 'Ekipman', 'ekipman', function () {
      return S().sirali(S().veri.ekipmanlar).filter(function (e) { return e.aktif !== 'HAYIR'; }).map(function (e) { return { deger: e.id, etiket: e.ad }; })
        .concat([{ deger: '-', etiket: '(Ekipmansız)' }]);
    });
    ekle('fKod', 'Kod/Faz', 'kod', function () {
      var k = {};
      S().veri.kodlar.forEach(function (x) { if (x.aktif !== 'HAYIR') k[String(x.kod).toUpperCase()] = 1; });
      S().veri.isler.forEach(function (x) { if (x.kod) k[String(x.kod).toUpperCase()] = 1; });
      return Object.keys(k).sort().map(function (x) { return { deger: x, etiket: x }; }).concat([{ deger: '-', etiket: '(Kodsuz)' }]);
    });
    ekle('fKapsam', 'Kapsam', 'kapsam', function () {
      return S().sirali(S().aktifler(S().veri.kapsamlar)).map(function (e) { return { deger: e.id, etiket: e.ad }; }).concat([{ deger: '-', etiket: '(Kapsamsız)' }]);
    });
    var kisiler = function () { return S().sirali(S().aktifler(S().veri.kisiler)).map(function (e) { return { deger: e.id, etiket: S().kisiEtiket(e) }; }); };
    ekle('fSorumlu', 'Sorumlu', 'sorumlu', kisiler);
    ekle('fTakip', 'Takip Eden', 'takip', kisiler);
    ekle('fDurum', 'Durum', 'durum', function () {
      return ['GECIKTI'].concat(PT.DURUM_SIRA).map(function (k) { return { deger: k, etiket: PT.DURUM[k].ad, html: PT.rozet(k) }; })
        .concat([{ deger: 'TARIHSIZ', etiket: 'Planlanacak (tarihsiz)', html: '<span class="tarihsiz">Planlanacak (tarihsiz)</span>' }]);
    });
    PT.$('#fBas').value = d.tarihBas; PT.$('#fBit').value = d.tarihBit;
    PT.$('#fBas').onchange = function () { d.tarihBas = this.value; degisti(); };
    PT.$('#fBit').onchange = function () { d.tarihBit = this.value; degisti(); };
    PT.$('#fOzetGun').value = d.ozetGun;
    PT.$('#fOzetGun').onchange = function () { d.ozetGun = Math.max(1, parseInt(this.value, 10) || 7); this.value = d.ozetGun; degisti(); };
    PT.$('#fOzet').onclick = function () { d.ozet = !d.ozet; degisti(); };
    PT.$('#fTemizle').onclick = function () {
      F.temizle(); d = F.d;
      metin.value = ''; PT.$('#fBas').value = ''; PT.$('#fBit').value = '';
      Object.keys(secimler).forEach(function (k) { secimler[k].ayarla([]); });
      degisti();
    };
  }

  function degisti() {
    F.kaydet();
    PT.$('#fOzet').classList.toggle('aktif', F.d.ozet);
    PT.$('#fTemizle').classList.toggle('gizli', !F.aktif());
    L.ciz();
    if (PT.Gantt && PT.Gantt.gorunur()) PT.Gantt.ciz();
  }
  L.filtreDegisti = degisti;

  L.baslat = function () {
    filtreCubugu();
    PT.$('#fOzet').classList.toggle('aktif', F.d.ozet);
    PT.$('#fTemizle').classList.toggle('gizli', !F.aktif());
    var thead = PT.$('#listeTablo thead');
    thead.innerHTML = '<tr>' + KOLONLAR.map(function (k) { return '<th class="' + k.sinif + '" data-alan="' + k.alan + '">' + k.baslik + '<span class="sirala"></span></th>'; }).join('') + '</tr>';
    thead.onclick = function (e) {
      var th = e.target.closest('th'); if (!th) return;
      var a = th.dataset.alan;
      L.siralama = L.siralama.alan === a ? { alan: a, yon: -L.siralama.yon } : { alan: a, yon: 1 };
      PT.yerel.yaz('pt_siralama', L.siralama);
      L.ciz();
    };
    var tbody = PT.$('#listeTablo tbody');
    tbody.onclick = function (e) {
      var tr = e.target.closest('tr[data-id]'); if (!tr) return;
      var id = tr.dataset.id, is = S().isMap[id];
      if (e.target.closest('.ac-kapa')) { e.stopPropagation(); A.degistir(id); L.ciz(); if (PT.Gantt && PT.Gantt.gorunur()) PT.Gantt.ciz(); return; }
      if (e.target.closest('.rozet')) { e.stopPropagation(); PT.Islem.durumMenusu(e.target.closest('.rozet'), is); return; }
      PT.Cekmece.ac(id);
    };
  };

  L.ciz = function () {
    if (!S().veri) return;
    var bugun = PT.T.bugun();
    var s = L.siralama;
    Object.keys(secimler).forEach(function (k) { secimler[k].yenile(); });
    PT.$$('#listeTablo th').forEach(function (th) { th.querySelector('.sirala').textContent = th.dataset.alan === s.alan ? (s.yon > 0 ? ' ▲' : ' ▼') : ''; });
    var satirlar;
    if (F.d.ozet) {
      satirlar = S().veri.isler.filter(function (x) { return F.eslesir(x, bugun); })
        .sort(function (a, b) { return String(a.bitis).localeCompare(String(b.bitis)); })
        .map(function (x) { return { is: x, seviye: 1, cocukVar: false, acik: true }; });
    } else {
      satirlar = A.satirlar(S().veri.isler, function (x) { return F.eslesir(x, bugun); }, L.karsilastir);
    }
    var secili = PT.Cekmece && PT.Cekmece.acikId();
    var html = satirlar.map(function (r) {
      var is = r.is, gd = PT.gorunenDurum(is, bugun);
      var notlar = S().notMap[is.id], son = notlar ? notlar[notlar.length - 1] : null;
      var kodAnlam = S().kodAnlami(is.ekipmanId, is.kod);
      var sorumlu = S().kisiAdlari(is.sorumlular).join(', ');
      return '<tr data-id="' + is.id + '" class="sv' + r.seviye + (r.soluk ? ' soluk-satir' : '') + (secili === is.id ? ' secili' : '') + '">' +
        '<td class="k-id">' + is.id + '</td>' +
        '<td class="k-tanim"><div class="tanim-ic" style="padding-left:' + ((r.seviye - 1) * 22) + 'px">' +
          (r.cocukVar ? '<button class="ac-kapa" title="Aç / kapat">' + (r.acik ? '▾' : '▸') + '</button>' : '<span class="ac-bos"></span>') +
          '<span class="kirp" title="' + PT.esc(is.tanim) + '">' + PT.esc(is.tanim) + '</span></div></td>' +
        '<td class="k-ekp"><span class="kirp">' + PT.esc(S().ekipmanAdi(is.ekipmanId)) + '</span></td>' +
        '<td class="k-kod" title="' + PT.esc(kodAnlam) + '">' + PT.esc(is.kod) + '</td>' +
        '<td class="k-kapsam"><span class="kirp">' + PT.esc(S().kapsamAdi(is.kapsamId)) + '</span></td>' +
        '<td class="k-kisi"><span class="kirp" title="' + PT.esc(sorumlu) + '">' + PT.esc(sorumlu) + '</span></td>' +
        (is.baslangicTipi === 'YOK' ? '<td class="k-tarih" colspan="2"><span class="tarihsiz" title="Planlanacak: henüz tarih verilmedi">Tarih yok</span></td>' :
        '<td class="k-tarih">' + PT.T.kisa(is.baslangic) + '</td>' +
        '<td class="k-tarih">' + PT.T.kisa(is.bitis) + L.kaymaHtml(is) + '</td>') +
        '<td class="k-durum">' + PT.rozet(gd) + '</td>' +
        '<td class="k-not"><span class="kirp" title="' + (son ? PT.esc(PT.T.zaman(son.zaman) + ' - ' + S().kullaniciAdi(son.kullanici) + ': ' + son.metin) : '') + '">' +
          (son ? PT.esc(son.metin) : '') + '</span></td></tr>';
    }).join('');
    PT.$('#listeTablo tbody').innerHTML = html || '<tr class="bos"><td colspan="10">' +
      (S().veri.isler.length ? 'Filtrelere uyan iş yok.' : 'Henüz iş yok. "+ Yeni İş" ile başlayın.') + '</td></tr>';
    PT.$('#listeSayac').textContent = satirlar.filter(function (r) { return !r.soluk; }).length + ' iş' + (F.aktif() ? ' (filtreli)' : '');
  };

  PT.Liste = L;
})(window.PT);
