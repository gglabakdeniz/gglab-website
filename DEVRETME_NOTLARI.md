# GG Lab — Linktree & Google E-Tablo Entegrasyonu Devretme Rehberi

Bu belge, **GG Lab Akdeniz** web sitesine eklenen Linktree benzeri bağlantı sayfalarının (`/linkler` ve `/ggj27linkler`) mimarisini, mevcut durumunu ve projeyi devralacak kişinin/AI asistanının kaldığı yerden devam edebilmesi için gereken tüm detayları içerir.

---

## 1. Proje Özeti ve Teknoloji Yığını

- **Site:** Akdeniz Üniversitesi Oyun ve Oyunlaştırma Topluluğu (GG Lab) resmi web sitesi.
- **Teknoloji:** Saf HTML5, Modern CSS ve Vanilla JavaScript (ES6+). Derleyici (Webpack/Vite), Node/npm veya framework (React/Next) bağımlılığı **yoktur**.
- **Yayınlama / Dağıtım:** **Cloudflare Pages** (`production` dalına push yapıldığında canlıya çıkar; değişiklikler önce `main`'de kontrol edilir).
- **Yerel Çalıştırma:**
  ```bash
  python3 -m http.server 4173
  # Tarayıcıda: http://localhost:4173/linkler/ ve http://localhost:4173/ggj27linkler/
  ```

---

## 2. Neler Yapıldı? (Mevcut Durum)

İki adet bağımsız çalışabilen veya `iframe` ile gömülebilen Linktree sayfası hazırlandı:

1. **Ana Topluluk Bağlantıları (`/linkler`):**
   - Dizin: `linkler/index.html`, `linkler/links.css`, `linkler/links.js`
   - Bağlı Tablo: `linkler` sekmesi (`gid=812579149`)
   - Logo: Topluluk logosu (`../assets/img/logo-yazisiz.png`)

2. **Global Game Jam 27 Bağlantıları (`/ggj27linkler`):**
   - Dizin: `ggj27linkler/index.html` (Stil ve mantık için `../linkler/links.css` ve `../linkler/links.js` kullanır)
   - Bağlı Tablo: `linkler-ggj27` sekmesi (`gid=1113999154`)
   - Logo: GGJ logosu (`../assets/img/ggj-logo.png`)
   - Alt buton: `← GG Lab Ana Sayfasına Dön` (`../index.html`)

3. **Derleme Betiği (`build.sh`):**
   - `build.sh` içine `linkler` ve `ggj27linkler` klasörleri eklendi.

---

## 3. Google E-Tablolar & Google Drive Entegrasyon Mimarisi

Veriler canlı bir Google E-Tablosundan (`pubhtml` / CSV uç noktası) dinamik olarak çekilir:

- **Canlı E-Tablo Base URL:**
  `https://docs.google.com/spreadsheets/d/e/2PACX-1vQYcHtkd72JI4csMB-9wqnWK6Vy93kgGUiOgyNKxqhwf9q1ifC_QCoQEmoYLSgjwOJI05SOu9kH7YdU/pub`

### Sekmeler ve GID Numaraları
| Sayfa | Sekme Adı | GID | HTML Özniteliği |
|---|---|---|---|
| `/linkler` | `linkler` | `812579149` | `data-linkler-gid="812579149"` |
| `/ggj27linkler` | `linkler-ggj27` | `1113999154` | `data-linkler-gid="1113999154"` |

### E-Tablo Sütun Yapısı (`linkler` ve `linkler-ggj27`)
| Sütun | Zorunlu? | Açıklama |
|---|---|---|
| `baslik` | Evet | Butonda görünecek ana metin. |
| `aciklama` | Hayır | Başlığın altındaki kısa açıklama (boş bırakılabilir). |
| `link` | Evet | Yönlendirilecek URL (`https://...`). |
| `gorsel` | Hayır | Google Drive linki veya yerel yol (`../assets/img/icons/...`). Boşsa varsayılan link ikonu çıkar. |
| `oncelik` | Hayır | Sıralama numarası (küçükten büyüğe: 1, 2, 3...). Sayı yoksa en sona atılır. |
| `aktif` | Hayır | `evet` (varsayılan) veya `hayir` / `pasif`. Pasif satırlar sayfada gizlenir. |

> **Profil (Logo / Başlık / Açıklama) Yönetimi (İsteğe Bağlı):**
> İstenirse tabloda dikey (`alan`, `deger`) veya yatay (`logo`, `baslik`, `aciklama`) yapıda bir profil sekmesi açılıp GID'si `data-profil-gid=""` içine yazılabilir. GID boş bırakıldığında sayfa kendi HTML'indeki başlık, logo ve açıklamayı kullanır.

### Google Drive Görsel Çözümleme & Fallback Mantığı (`links.js`)
- Google Drive paylaşım linkleri (`https://drive.google.com/file/d/DOSYA_ID/view...`) otomatik olarak `https://lh3.googleusercontent.com/d/{DOSYA_ID}=w{width}` ve yedek olarak `https://drive.google.com/thumbnail?id={DOSYA_ID}` adreslerine dönüştürülür.
- Drive dosyalarının paylaşım ayarı **"Bağlantıya sahip olan herkes görüntüleyebilir"** olmalıdır.
- Görsel yüklenemezse veya link bozuksa sayfa kırılmaz; fallback olarak şık bir SVG link ikonu gösterilir.

---

## 4. Kullanıcı Arayüzü Özellikleri (`links.js` / `links.css`)

- **Kart Düzeni:** Sol (ikon/görsel), Orta (başlık ve alt açıklama), Sağ (üç nokta `⋮` menü).
- **Tıklama:** Kartın gövdesine tıklandığında hedef link yeni sekmede (`_blank`) açılır.
- **Üç Nokta Menüsü (`⋮`):**
  - **Linki Kopyala:** `navigator.clipboard` (ve yedek textarea) ile kopyalar, ekranda "Kopyalandı!" toast bildirimi gösterir.
  - **Paylaş:** Mobil cihazlarda yerel Web Share API (`navigator.share`) çalıştırır, desteklenmiyorsa linki kopyalar.
  - **Yeni Sekmede Aç:** Doğrudan link erişimi.
- **Gömülü Mod (`?embed=1`):** Sayfa iframe içine gömülecekse URL'ye `?embed=1` eklendiğinde alt bilgi gizlenir ve padding optimize edilir.

---

## 5. Sıradaki Görevler (Kaldığımız Yer / Yapılacaklar)

Projeyi devralan kişinin/AI'ın tamamlaması gereken noktalar:

1. **`linkler-ggj27` Sekmesi İçeriği:**
   - Google Drive tablosundaki `linkler-ggj27` sekmesine şu an şablon satırlar kopyalanmış durumda. GGJ 27'ye özel bağlantılar (Jam kayıt formu, Jam Discord kanalı, Tema duyurusu, Kurallar vb.) eklenmeli.
2. **Cloudflare Pages Ayarları:**
   - Cloudflare panelinde **Workers & Pages → gglab-website → Settings → Build settings** kısmındaki Build command kontrol edilmeli. Şu şekilde olmalıdır:
     ```bash
     mkdir -p dist && cp -r index.html 404.html oyun.html uyelik ggj27 linkler ggj27linkler css js assets dist/
     ```
3. **Sosyal Medya ve Yerel İkonlar:**
   - `assets/img/icons/` altında hazır SVG ikonlar mevcuttur: `instagram.svg`, `youtube.svg`, `discord.svg`, `whatsapp.svg`, `x.svg`, `linkedin.svg`, `tiktok.svg`, `link.svg`. Tablodaki `gorsel` hücresine `../assets/img/icons/instagram.svg` şeklinde yazılarak kullanılabilir.
4. **Opsiyonel İyileştirmeler:**
   - Link tıklama analitiği (Google Analytics veya Cloudflare Web Analytics etkinlik takibi).
   - Ana sitedeki (`index.html`) footer veya iletişim bölümüne `/linkler` yönlendirmesi ekleme.

---

## 6. Yeni AI Asistanı İçin Talimatlar

- Proje saf Vanilla JS ve CSS'tir. Webpack, Vite, Tailwind veya npm derleme adımları eklemeyin.
- Dosya yollarını ve bağıl referansları (`../assets/`, `../linkler/`) bozmayın.
- Değişiklik yaptığınızda `build.sh` dosyasının `dist/` kopyalama listesini güncel tutun.
- Yerel test için `python3 -m http.server 4173` kullanabilirsiniz.
