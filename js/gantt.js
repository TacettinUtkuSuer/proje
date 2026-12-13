/**
 * Gantt ekranı: zaman çizelgesi, hiyerarşi (aç/kapat, liste ile ortak), bağımlılık okları, ilk plan gölgesi.
 * Liste filtreleri burada da geçerlidir.
 */
(function (PT) {
  var S = function () { return PT.S; };
  var G = {};
  var ayar = Object.assign({ olcek: 'gun', askida: false, iptal: false, bitti: true }, PT.yerel.al('pt_gantt', {}));
  var SATIR = 30, SOL = 340, UST = 46;
  var ilkCizim = true;

  function kaydet() { PT.yerel.yaz('pt_gantt', ayar); }
  G.gorunur = function () { var e = PT.$('#ekran-gantt'); return e && !e.classList.contains('gizli'); };

  G.baslat = function () {
    var e = PT.$('#ekran-gantt');
    e.innerHTML = '<div class="gantt-arac">' +
      '<span class="secim-grup"><button class="btn kucuk" data-olcek="gun">Gün</button><button class="btn kucuk" data-olcek="hafta">Hafta</button><button class="btn kucuk" data-olcek="ay">Ay</button></span>' +
      '<label class="satir-secim"><input type="checkbox" data-gs="bitti"> Bitenler</label>' +
      '<label class="satir-secim"><input type="checkbox" data-gs="askida"> Askıdakiler</label>' +
      '<label class="satir-secim"><input type="checkbox" data-gs="iptal"> İptaller</label>' +
      '<button class="btn kucuk" id="gBugun">Bugüne git</button>' +
      '<span class="gantt-lejant">' + ['BASLANMADI', 'DEVAM', 'GECIKTI', 'BITTI', 'ASKIDA', 'IPTAL'].map(function (d) { return '<span><i class="g-renk ' + PT.DURUM[d].sinif + '"></i>' + PT.DURUM[d].ad + '</span>'; }).join('') +
      '<span><i class="g-renk g-ilk-ornek"></i>İlk plan</span></span></div>' +
      '<div class="gantt-kap" id="ganttKap"></div>';
    PT.$$('[data-olcek]', e).forEach(function (b) { b.onclick = function () { ayar.olcek = b.dataset.olcek; kaydet(); G.ciz(true); }; });
    PT.$$('[data-gs]', e).forEach(function (c) { c.checked = !!ayar[c.dataset.gs]; c.onchange = function () { ayar[c.dataset.gs] = c.checked; kaydet(); G.ciz(); }; });
    PT.$('#gBugun').onclick = function () { bugunGit(); };
    var kap = PT.$('#ganttKap');
    kap.addEventListener('click', function (ev) {
      var ak = ev.target.closest('.ac-kapa');
      var satir = ev.target.closest('[data-id]');
      if (!satir) return;
      if (ak) { PT.Agac.degistir(satir.dataset.id); G.ciz(); PT.Liste.ciz(); return; }
      PT.Cekmece.ac(satir.dataset.id);
    });
  };

  function gunGenislik() { return ayar.olcek === 'gun' ? 32 : ayar.olcek === 'hafta' ? 12 : 4; }

  function bugunGit() {
    var kap = PT.$('#ganttKap');
    if (!kap || !G._bas) return;
    kap.scrollLeft = Math.max(0, PT.T.fark(G._bas, PT.T.bugun()) * gunGenislik() - 7 * gunGenislik());
  }

  G.ciz = function (olcekDegisti) {
    if (!S().veri || !G.gorunur()) return;
    var kap = PT.$('#ganttKap');
    var T = PT.T, bugun = T.bugun(), gw = gunGenislik();
    PT.$$('[data-olcek]').forEach(function (b) { b.classList.toggle('aktif', b.dataset.olcek === ayar.olcek); });
    var gizle = function (x) {
      return x.baslangicTipi === 'YOK' || (!ayar.bitti && x.durum === 'BITTI') || (!ayar.askida && x.durum === 'ASKIDA') || (!ayar.iptal && x.durum === 'IPTAL');
    };
    var satirlar = PT.Agac.satirlar(S().veri.isler, function (x) { return PT.Filtre.eslesir(x, bugun); },
      function (a, b) { return String(a.baslangic).localeCompare(String(b.baslangic)) || parseInt(a.id, 10) - parseInt(b.id, 10); }, gizle);
    // Tarih aralığı
    var min = bugun, max = T.gunEkle(bugun, 14);
    satirlar.forEach(function (r) {
      [r.is.baslangic, r.is.ilkBaslangic].forEach(function (d) { if (T.gecerli(d) && d < min) min = d; });
      [r.is.bitis, r.is.ilkBitis].forEach(function (d) { if (T.gecerli(d) && d > max) max = d; });
    });
    var bas = T.gunEkle(min, -3);
    if (ayar.olcek !== 'gun') bas = T.gunEkle(bas, -((T.haftaGunu(bas) + 6) % 7)); // pazartesiye hizala
    var gunSayisi = Math.min(T.fark(bas, max) + 15, 3 * 366);
    var genislik = SOL + gunSayisi * gw, yukseklik = UST + Math.max(1, satirlar.length) * SATIR;
    var eskiSol = kap.scrollLeft, eskiUst = kap.scrollTop, eskiBas = G._bas;
    G._bas = bas;

    var h = [];
    h.push('<div class="g-ic" style="width:' + genislik + 'px;height:' + yukseklik + 'px">');
    // Arka plan: hafta sonu / tatil sütunları, bugün çizgisi
    var arka = [];
    var ay = [], ust2 = [];
    for (var i = 0; i < gunSayisi; i++) {
      var d = T.gunEkle(bas, i), hg = T.haftaGunu(d), x = SOL + i * gw;
      if (hg === 0 || hg === 6 || S().tatilSet[d]) arka.push('<div class="g-tatil" style="left:' + x + 'px;width:' + gw + 'px" title="' + (S().tatilSet[d] ? 'Tatil' : '') + '"></div>');
      var p = d.split('-');
      if (p[2] === '01' || i === 0) ay.push('<div class="g-ay" style="left:' + x + 'px">' + T.AYLAR[+p[1] - 1] + ' ' + p[0] + '</div>');
      if (ayar.olcek === 'gun') ust2.push('<div class="g-gun' + (hg === 0 || hg === 6 ? ' hs' : '') + (d === bugun ? ' bugun' : '') + '" style="left:' + x + 'px;width:' + gw + 'px">' + (+p[2]) + '</div>');
      else if (ayar.olcek === 'hafta' && hg === 1) ust2.push('<div class="g-gun" style="left:' + x + 'px;width:' + (7 * gw) + 'px">' + p[2] + '.' + p[1] + '</div>');
    }
    h.push('<div class="g-arka" style="height:' + yukseklik + 'px">' + arka.join('') +
      '<div class="g-bugun" style="left:' + (SOL + T.fark(bas, bugun) * gw + gw / 2) + 'px"></div></div>');
    // Başlık
    h.push('<div class="g-baslik" style="width:' + genislik + 'px"><div class="g-kose">İş</div>' + ay.join('') + ust2.join('') + '</div>');
    // Satırlar
    var konum = {};
    satirlar.forEach(function (r, idx) {
      var is = r.is, gd = PT.gorunenDurum(is, bugun), y = UST + idx * SATIR;
      konum[is.id] = { y: y };
      var bar = '';
      if (T.gecerli(is.baslangic) && T.gecerli(is.bitis)) {
        var x1 = SOL + T.fark(bas, is.baslangic) * gw, w = (T.fark(is.baslangic, is.bitis) + 1) * gw;
        konum[is.id].x1 = x1; konum[is.id].x2 = x1 + w;
        if (T.gecerli(is.ilkBaslangic) && T.gecerli(is.ilkBitis) && (is.ilkBaslangic !== is.baslangic || is.ilkBitis !== is.bitis)) {
          var ix = SOL + T.fark(bas, is.ilkBaslangic) * gw, iw = (T.fark(is.ilkBaslangic, is.ilkBitis) + 1) * gw;
          bar += '<div class="g-ilk" style="left:' + ix + 'px;width:' + iw + 'px" title="İlk plan: ' + T.tr(is.ilkBaslangic) + ' – ' + T.tr(is.ilkBitis) + '"></div>';
        }
        var etiket = PT.esc(is.tanim);
        var ic = w > 90 ? '<span class="g-bar-metin">' + etiket + '</span>' : '';
        bar += '<div class="g-bar ' + PT.DURUM[gd].sinif + '" style="left:' + x1 + 'px;width:' + Math.max(w - 2, 3) + 'px" title="' + PT.esc(is.id + ' · ' + is.tanim + '\n' +
          T.tr(is.baslangic) + ' – ' + T.tr(is.bitis) + ' · ' + PT.DURUM[gd].ad) + '">' + ic + '</div>';
        if (!ic) bar += '<div class="g-dis-metin" style="left:' + (x1 + w + 4) + 'px">' + etiket + '</div>';
      }
      h.push('<div class="g-satir' + (r.soluk ? ' soluk-satir' : '') + (PT.Cekmece.acikId() === is.id ? ' secili' : '') + '" data-id="' + is.id + '" style="top:' + y + 'px;width:' + genislik + 'px">' +
        '<div class="g-ad" style="padding-left:' + (8 + (r.seviye - 1) * 18) + 'px">' +
        (r.cocukVar ? '<button class="ac-kapa">' + (r.acik ? '▾' : '▸') + '</button>' : '<span class="ac-bos"></span>') +
        '<span class="g-id">' + is.id + '</span><span class="kirp">' + PT.esc(is.tanim) + '</span></div>' + bar + '</div>');
    });
    if (!satirlar.length) h.push('<div class="g-bos" style="top:' + UST + 'px">Gösterilecek iş yok (filtreleri ve üstteki seçenekleri kontrol edin).</div>');
    // Bağımlılık okları
    var oklar = [];
    satirlar.forEach(function (r) {
      var is = r.is;
      if (is.baslangicTipi !== 'ONCUL' || !konum[is.onculId] || !konum[is.id] || konum[is.id].x1 === undefined || konum[is.onculId].x2 === undefined) return;
      var a = konum[is.onculId], b = konum[is.id];
      var x1 = a.x2, y1 = a.y + SATIR / 2, x2 = b.x1, y2 = b.y + SATIR / 2, ara = x1 + 8;
      var yol = x2 - 8 >= ara ? 'M' + x1 + ' ' + y1 + ' H' + (x2 - 8) + ' V' + y2 + ' H' + (x2 - 2)
        : 'M' + x1 + ' ' + y1 + ' H' + ara + ' V' + (y2 - SATIR / 2 + 2) + ' H' + (x2 - 10) + ' V' + y2 + ' H' + (x2 - 2);
      oklar.push('<path d="' + yol + '"/>');
    });
    h.push('<svg class="g-oklar" width="' + genislik + '" height="' + yukseklik + '"><defs><marker id="okUcu" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z"/></marker></defs>' + oklar.join('') + '</svg>');
    h.push('</div>');
    kap.innerHTML = h.join('');
    if (ilkCizim || olcekDegisti) { ilkCizim = false; bugunGit(); kap.scrollTop = 0; }
    else {
      kap.scrollLeft = eskiSol + (eskiBas ? T.fark(bas, eskiBas) * gw : 0);
      kap.scrollTop = eskiUst;
    }
  };

  G.goster = function () { G.ciz(); };
  G.veriDegisti = function () { if (G.gorunur()) G.ciz(); };

  PT.Gantt = G;
  PT.ekranEkle('gantt', G);
})(window.PT);
