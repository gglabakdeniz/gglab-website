/* ==========================================================================
   GG Lab Bağlantılar Sayfası — Google E-Tablolar & Google Drive Dinamik Yükleyici
   ========================================================================== */
(() => {
  'use strict';

  const appEl = document.getElementById('linksApp');

  /**
   * KOLAY ÖZELLEŞTİRME AYARLARI
   * - sheetsPubUrl: "Dosya -> Paylaş -> Web'de yayınla" ile alınan .../pub adresi.
   * - profilGid:    "link_profil" sekmesinin URL'deki gid=... numarası.
   * - linklerGid:   "linkler" sekmesinin URL'deki gid=... numarası.
   * Not: index.html içindeki data-sheets, data-profil-gid ve data-linkler-gid
   * öznitelikleri doluysa öncelikli olarak onlar kullanılır.
   */
  const CONFIG = {
    sheetsPubUrl: (appEl?.dataset.sheets || '').trim(),
    profilGid: (appEl?.dataset.profilGid || '').trim(),
    linklerGid: (appEl?.dataset.linklerGid || '').trim(),
    fetchTimeoutMs: 8000,
    defaultLogo: '../assets/img/logo-yazisiz.png',

    // Tablo henüz bağlanmadığında veya geçici erişim hatasında gösterilecek yedek veriler
    fallbackProfile: {
      logo: '../assets/img/logo-yazisiz.png',
      baslik: 'GG Lab Akdeniz',
      aciklama: 'Akdeniz Üniversitesi Oyun ve Oyunlaştırma Topluluğu',
    },
    fallbackLinks: [
      {
        baslik: 'Üyelik Başvuru Formu',
        aciklama: 'Topluluğumuza katıl, atölye ve etkinliklerden haberdar ol',
        link: 'https://gglabakdeniz.com/uyelik',
        gorsel: '../assets/img/logo-yazisiz.png',
        oncelik: '1',
      },
      {
        baslik: 'Resmi Web Sitemiz',
        aciklama: 'Projeler, yaklaşan etkinlikler ve galeri',
        link: 'https://gglabakdeniz.com/',
        gorsel: '../assets/img/icons/link.svg',
        oncelik: '2',
      },
      {
        baslik: 'Instagram',
        aciklama: '@gglabakdeniz',
        link: 'https://www.instagram.com/gglabakdeniz/',
        gorsel: '../assets/img/icons/instagram.svg',
        oncelik: '3',
      },
      {
        baslik: 'YouTube',
        aciklama: '@GGLabAkdeniz',
        link: 'https://www.youtube.com/@GGLabAkdeniz',
        gorsel: '../assets/img/icons/youtube.svg',
        oncelik: '4',
      },
    ],
  };

  // Gömülü mod (?embed=1) kontrolü
  const params = new URLSearchParams(window.location.search);
  if (params.get('embed') === '1') {
    document.body.classList.add('is-embed');
  }

  // Alt bilgi yılı
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  // DOM referansları
  const profileLogoEl = document.getElementById('profileLogo');
  const profileTitleEl = document.getElementById('profileTitle');
  const profileDescEl = document.getElementById('profileDesc');
  const linksListEl = document.getElementById('linksList');
  const statusEl = document.getElementById('linksStatus');
  const copyToastEl = document.getElementById('copyToast');

  // HTML'deki başlangıç profil değerlerini sayfa bazlı varsayılan olarak koru
  CONFIG.defaultLogo = (profileLogoEl?.getAttribute('src') || CONFIG.defaultLogo).trim();
  CONFIG.fallbackProfile = {
    logo: CONFIG.defaultLogo,
    baslik: (profileTitleEl?.textContent || CONFIG.fallbackProfile.baslik).trim(),
    aciklama: (profileDescEl?.textContent || '').trim(),
  };

  let toastTimer = null;

  /* --------------------------------------------------------------------------
     Yardımcı Fonksiyonlar: CSV Ayrıştırma, Metin Normalleştirme, URL Güvenliği
     -------------------------------------------------------------------------- */

  /** Türkçe karakterleri sadeleştirerek sütun adlarını eşleştirir ("Öncelik" -> "oncelik") */
  const plain = (str) =>
    String(str || '')
      .trim()
      .toLocaleLowerCase('tr')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i');

  /** Tırnaklı alanları ve hücre içi virgül/satır sonlarını destekleyen CSV ayrıştırıcı */
  const parseCSV = (text) => {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') {
          cell += ch;
        } else if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    if (cell || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter((r) => r.some((v) => v.trim() !== ''));
  };

  /** CSV metnini [{ sutun: deger }] nesne dizisine çevirir */
  const sheetRows = (csvText) => {
    const [head = [], ...rows] = parseCSV(csvText);
    const keys = head.map((h) => plain(h).replace(/\s+/g, ''));
    return rows.map((r) =>
      Object.fromEntries(keys.map((k, idx) => [k, (r[idx] || '').trim()]))
    );
  };

  /** Yalnızca geçerli http(s) ve güvenli yerel bağlantılara izin verir (XSS ve zararlı protokol korumalı) */
  const safeLink = (raw) => {
    const v = (raw || '').trim();
    if (!v) return '';

    // Yalnızca projenin kendi assets klasörüne giden göreceli yollara izin ver
    if (/^(?:\.\.\/|\/)?assets\/[\w\-./]+\.(pdf|docx?|zip|webp|png|jpe?g|svg)$/i.test(v)) {
      try {
        const u = new URL(v, window.location.href);
        // Sadece sitenin kendi protokolü ve adresinde kaldığından emin ol
        if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin === window.location.origin) {
          return u.href;
        }
      } catch {
        return '';
      }
      return '';
    }

    // Harici web bağlantıları için yalnızca standart http ve https protokollerine izin ver
    try {
      const u = new URL(v);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  };

  /** Google Drive paylaşım linklerinden dosya ID'sini çıkarır */
  const extractDriveId = (urlObj) => {
    if (urlObj.hostname !== 'drive.google.com') return '';
    const pathMatch = urlObj.pathname.match(/\/(?:file\/)?d\/([\w-]+)/);
    if (pathMatch && pathMatch[1]) return pathMatch[1];
    return urlObj.searchParams.get('id') || '';
  };

  /**
   * Görsel adresini çözümler ve kırık görsel riskine karşı yedek URL listesi döndürür.
   * - Yerel yollar ("assets/..." veya "../assets/...") desteklenir.
   * - Google Drive linkleri doğrudan görüntülenebilir URL'lere dönüştürülür.
   */
  const resolveImageCandidates = (raw, width = 200) => {
    const s = (raw || '').trim();
    if (!s) return [];

    // Yerel görsel yolu kontrolü
    if (/^[\w\-./]+\.(webp|avif|jpe?g|png|gif|svg)$/i.test(s) && !s.startsWith('/') && !s.includes('..')) {
      return [s.startsWith('assets/') ? `../${s}` : s];
    }
    if (/^\.\.\/[\w\-./]+\.(webp|avif|jpe?g|png|gif|svg)$/i.test(s)) {
      return [s];
    }

    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return [];
      const driveId = extractDriveId(u);
      if (driveId) {
        return [
          `https://lh3.googleusercontent.com/d/${driveId}=w${width}`,
          `https://drive.google.com/thumbnail?id=${driveId}&sz=w${width}`,
        ];
      }
      return [u.href];
    } catch {
      return [];
    }
  };

  /** Görseli yükler; hata durumunda sıradaki adayı dener, hepsi başarısız olursa fallback çalıştırır */
  const applyImageWithFallback = (imgEl, rawUrl, width, onAllFailed) => {
    const candidates = resolveImageCandidates(rawUrl, width);
    if (!candidates.length) {
      if (onAllFailed) onAllFailed();
      return;
    }

    let index = 0;
    const tryNext = () => {
      if (index >= candidates.length) {
        if (onAllFailed) onAllFailed();
        return;
      }
      const src = candidates[index++];
      if (src.toLowerCase().endsWith('.svg')) {
        imgEl.classList.add('is-icon');
      }
      imgEl.src = src;
    };

    imgEl.onerror = tryNext;
    tryNext();
  };

  const buildSheetCsvUrl = (gid) => {
    if (!CONFIG.sheetsPubUrl || !gid) return '';
    const sep = CONFIG.sheetsPubUrl.includes('?') ? '&' : '?';
    return `${CONFIG.sheetsPubUrl}${sep}gid=${encodeURIComponent(gid)}&single=true&output=csv`;
  };

  const fetchCsvText = (url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CONFIG.fetchTimeoutMs);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .finally(() => clearTimeout(timer));
  };

  /* --------------------------------------------------------------------------
     UI Yardımcıları: Toast, Menü Yönetimi, Varsayılan İkon SVG
     -------------------------------------------------------------------------- */

  const showToast = (message = 'Kopyalandı!') => {
    if (!copyToastEl) return;
    copyToastEl.textContent = message;
    copyToastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      copyToastEl.hidden = true;
    }, 2200);
  };

  const copyToClipboard = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Yedek yönteme düş
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  };

  const createSvgIcon = (pathD) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  };

  const createDefaultLinkIcon = () => {
    const svg = createSvgIcon('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71');
    const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p2.setAttribute('d', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71');
    svg.appendChild(p2);
    svg.classList.add('link-card-fallback-icon');
    return svg;
  };

  const closeAllMenus = (exceptCard = null) => {
    document.querySelectorAll('.link-card.menu-open').forEach((card) => {
      if (card === exceptCard) return;
      card.classList.remove('menu-open');
      const btn = card.querySelector('.link-menu-btn');
      const menu = card.querySelector('.link-dropdown');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (menu) menu.hidden = true;
    });
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.link-card-actions')) {
      closeAllMenus();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllMenus();
    }
  });

  /* --------------------------------------------------------------------------
     Veri İşleme ve Arayüz Oluşturma
     -------------------------------------------------------------------------- */

  const isRowActive = (row) => {
    const raw = plain(row.aktif ?? row.durum ?? '');
    if (!raw) return true; // Boş bırakılırsa aktif sayılır
    return !['hayir', 'pasif', 'false', '0', 'kapali', 'no'].includes(raw);
  };

  const parsePriority = (val) => {
    const num = Number(String(val || '').replace(',', '.').trim());
    return Number.isFinite(num) ? num : Number.POSITIVE_INFINITY;
  };

  const renderProfile = (profile) => {
    const data = { ...CONFIG.fallbackProfile, ...profile };
    if (profileTitleEl && data.baslik) {
      profileTitleEl.textContent = data.baslik;
      document.title = `${data.baslik} — Bağlantılar`;
    }
    if (profileDescEl) {
      profileDescEl.textContent = data.aciklama || '';
      profileDescEl.hidden = !data.aciklama;
    }
    if (profileLogoEl) {
      profileLogoEl.alt = `${data.baslik || 'Profil'} Logosu`;
      applyImageWithFallback(profileLogoEl, data.logo, 320, () => {
        if (profileLogoEl.getAttribute('src') !== CONFIG.defaultLogo) {
          profileLogoEl.src = CONFIG.defaultLogo;
        }
      });
    }
  };

  const createLinkCard = (item) => {
    const card = document.createElement('article');
    card.className = 'link-card';

    // Tıklanabilir ana gövde (Sol Görsel + Orta Başlık/Açıklama)
    const anchor = document.createElement('a');
    anchor.className = 'link-card-anchor';
    anchor.href = item.href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';

    const media = document.createElement('div');
    media.className = 'link-card-media';
    media.setAttribute('aria-hidden', 'true');

    if (item.gorsel) {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
      applyImageWithFallback(img, item.gorsel, 160, () => {
        media.replaceChildren(createDefaultLinkIcon());
      });
    } else {
      media.appendChild(createDefaultLinkIcon());
    }

    const body = document.createElement('div');
    body.className = 'link-card-body';

    const title = document.createElement('span');
    title.className = 'link-card-title';
    title.textContent = item.baslik;
    body.appendChild(title);

    if (item.aciklama) {
      const sub = document.createElement('span');
      sub.className = 'link-card-subtitle';
      sub.textContent = item.aciklama;
      body.appendChild(sub);
    }

    anchor.append(media, body);

    // Sağ Üç Nokta (⋮) Menü Butonu ve Açılır Menü
    const actions = document.createElement('div');
    actions.className = 'link-card-actions';

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'link-menu-btn';
    menuBtn.setAttribute('aria-label', `${item.baslik} seçenekleri`);
    menuBtn.setAttribute('aria-haspopup', 'menu');
    menuBtn.setAttribute('aria-expanded', 'false');

    const dotsSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    dotsSvg.setAttribute('viewBox', '0 0 24 24');
    dotsSvg.setAttribute('width', '20');
    dotsSvg.setAttribute('height', '20');
    dotsSvg.setAttribute('fill', 'currentColor');
    dotsSvg.setAttribute('aria-hidden', 'true');
    [5, 12, 19].forEach((cy) => {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', String(cy));
      c.setAttribute('r', '1.8');
      dotsSvg.appendChild(c);
    });
    menuBtn.appendChild(dotsSvg);

    const dropdown = document.createElement('div');
    dropdown.className = 'link-dropdown';
    dropdown.setAttribute('role', 'menu');
    dropdown.hidden = true;

    // 1) Linki Kopyala
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'link-dropdown-item';
    copyBtn.setAttribute('role', 'menuitem');
    copyBtn.append(
      createSvgIcon('M8 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-2M16 4h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'),
      document.createTextNode('Linki Kopyala')
    );
    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await copyToClipboard(item.href);
      closeAllMenus();
      showToast(ok ? 'Kopyalandı!' : 'Kopyalanamadı');
    });

    // 2) Paylaş
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'link-dropdown-item';
    shareBtn.setAttribute('role', 'menuitem');
    shareBtn.append(
      createSvgIcon('M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13'),
      document.createTextNode('Paylaş')
    );
    shareBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      closeAllMenus();
      if (navigator.share) {
        try {
          await navigator.share({
            title: item.baslik,
            text: item.aciklama || item.baslik,
            url: item.href,
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      const ok = await copyToClipboard(item.href);
      showToast(ok ? 'Paylaşım linki kopyalandı!' : 'Paylaşılamadı');
    });

    // 3) Yeni Sekmede Aç
    const openItem = document.createElement('a');
    openItem.className = 'link-dropdown-item';
    openItem.setAttribute('role', 'menuitem');
    openItem.href = item.href;
    openItem.target = '_blank';
    openItem.rel = 'noopener noreferrer';
    openItem.append(
      createSvgIcon('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3'),
      document.createTextNode('Yeni Sekmede Aç')
    );
    openItem.addEventListener('click', () => closeAllMenus());

    dropdown.append(copyBtn, shareBtn, openItem);

    menuBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = dropdown.hidden;
      closeAllMenus(card);
      dropdown.hidden = !willOpen;
      menuBtn.setAttribute('aria-expanded', String(willOpen));
      card.classList.toggle('menu-open', willOpen);
    });

    actions.append(menuBtn, dropdown);
    card.append(anchor, actions);
    return card;
  };

  const renderLinks = (rawRows) => {
    if (!linksListEl) return;

    const prepared = rawRows
      .map((row, idx) => ({
        baslik: (row.baslik || '').trim(),
        aciklama: (row.aciklama || '').trim(),
        href: safeLink(row.link),
        gorsel: (row.gorsel || '').trim(),
        priority: parsePriority(row.oncelik),
        active: isRowActive(row),
        idx,
      }))
      .filter((item) => item.active && item.baslik && item.href)
      .sort((a, b) => a.priority - b.priority || a.idx - b.idx);

    if (!prepared.length) {
      linksListEl.replaceChildren();
      if (statusEl) {
        statusEl.textContent = 'Şu anda görüntülenecek aktif bağlantı bulunmuyor.';
        statusEl.hidden = false;
      }
      return;
    }

    if (statusEl) statusEl.hidden = true;
    const fragment = document.createDocumentFragment();
    prepared.forEach((item) => fragment.appendChild(createLinkCard(item)));
    linksListEl.replaceChildren(fragment);
  };

  const renderSkeletons = (count = 4) => {
    if (!linksListEl) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const sk = document.createElement('div');
      sk.className = 'link-skeleton';
      sk.setAttribute('aria-hidden', 'true');
      frag.appendChild(sk);
    }
    linksListEl.replaceChildren(frag);
  };

  /**
   * "link_profil" sekmesini çözer.
   * Hem (alan | deger) dikey yapısını hem de (logo | baslik | aciklama) yatay yapısını destekler.
   */
  const parseProfileSheet = (csvText) => {
    const rows = sheetRows(csvText);
    if (!rows.length) return {};

    // Yatay tek satır formatı kontrolü
    const first = rows[0];
    if ('baslik' in first || 'logo' in first || 'aciklama' in first) {
      return {
        logo: first.logo || first.gorsel || '',
        baslik: first.baslik || '',
        aciklama: first.aciklama || '',
      };
    }

    // Dikey (alan / deger) formatı
    const out = {};
    rows.forEach((r) => {
      const key = plain(r.alan || r.anahtar || '');
      const val = (r.deger || r.icerik || '').trim();
      if (key && val) out[key] = val;
    });
    return out;
  };

  /* --------------------------------------------------------------------------
     Başlatma
     -------------------------------------------------------------------------- */
  const init = async () => {
    const profilUrl = buildSheetCsvUrl(CONFIG.profilGid);
    const linklerUrl = buildSheetCsvUrl(CONFIG.linklerGid);

    // Henüz GID girilmemişse doğrudan yedek verilerle temiz bir görünüm sun
    if (!profilUrl && !linklerUrl) {
      renderProfile(CONFIG.fallbackProfile);
      renderLinks(CONFIG.fallbackLinks);
      return;
    }

    renderSkeletons(4);

    const [profilRes, linklerRes] = await Promise.allSettled([
      profilUrl ? fetchCsvText(profilUrl) : Promise.resolve(''),
      linklerUrl ? fetchCsvText(linklerUrl) : Promise.resolve(''),
    ]);

    if (profilRes.status === 'fulfilled' && profilRes.value) {
      renderProfile(parseProfileSheet(profilRes.value));
    } else {
      renderProfile(CONFIG.fallbackProfile);
    }

    if (linklerRes.status === 'fulfilled' && linklerRes.value) {
      renderLinks(sheetRows(linklerRes.value));
    } else {
      renderLinks(CONFIG.fallbackLinks);
      if (linklerUrl && statusEl) {
        statusEl.textContent = 'Canlı tablo şu anda yüklenemedi; varsayılan bağlantılar gösteriliyor.';
        statusEl.hidden = false;
      }
    }
  };

  init();
})();
