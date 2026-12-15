/*
 * GGJ27 BAŞVURU KAYIT SERVİSİ
 *
 * Akış:
 *  1. Başvuru önce E-Tablodaki "basvurular" sekmesine yazılır (kesin kayıt).
 *  2. Yazılan satır geri okunup doğrulanır. Doğrulanamazsa "error" döner,
 *     site kullanıcıya "gönderilemedi" der (asla yanlış "alındı" demez).
 *  3. Kayıt doğrulandıktan sonra, ikinci kopya olarak Google Form'a da iletilir
 *     (Yanıtlar sekmesi). Bu adım başarısız olsa bile başvuru kaybolmaz.
 *
 * Aynı başvuru numarası (submissionId) tekrar gelirse yeniden yazılmaz;
 * kullanıcı "tekrar dene" dediğinde çift kayıt oluşmaz.
 *
 * ÇAKIŞMA UYARISI: Aynı e-posta, telefon veya GGJ kullanıcı adı daha önceki bir
 * başvuruda (lider ya da takım arkadaşı olarak) geçiyorsa yeni satır sarıya
 * boyanır ve en sağdaki "Çakışma Uyarısı" sütununa neyin, hangi satırla
 * çakıştığı yazılır. Başvuru REDDEDİLMEZ (bilgisini düzeltmek için tekrar
 * başvuran biri kaybolmasın diye); karar ekibe aittir.
 *
 * Değişiklikten sonra yayına almak için:
 *  Dağıt → Dağıtımları yönet → kalem simgesi → Sürüm: "Yeni sürüm" → Dağıt
 */

var SPREADSHEET_ID = "1kXGfi825e-c9TSz0YEU6lgAXfNzPzg-__YOmwmgWXek";
var SHEET_NAME = "basvurular";
var TIMEZONE = "Europe/Istanbul";
var FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSfkOgCkpMYZ9gA0aBbfutLg7HTju5x2HThv128ED1-JptEbPw/formResponse";
var MAX_TEAM_SIZE = 5;
var WARN_HEADER = "Çakışma Uyarısı";
var WARN_COLOR = "#fff2cc";

// Sütun sırası: [başlık, sitedeki alan adı]
// Mevcut satırlar kaymasın diye YENİ ALANLAR HEP SONA eklenir, araya eklenmez.
var FIELDS = [
  ["Takım Durumu",                         "entry.1997965049"],
  ["Ekip Adı",                             "entry.1184375414"],
  ["Ekip Kişi Sayısı",                     "entry.1134329616"],
  ["Ad Soyad (Başvuran)",                  "entry.1931800937"],
  ["Telefon Numarası",                     "entry.1902448112"],
  ["E-Posta Adresi",                       "entry.1688247342"],
  ["GGJ Kullanıcı Adları",                 "entry.825839302"],
  ["Takım Arkadaşları Adı Soyadı",         "entry.2134735804"],
  ["Takım Arkadaşları Telefon Numarası",   "entry.668568936"],
  ["Deneyimler",                           "entry.1128498041"],
  ["Portfolyo",                            "entry.779154997"],
  ["Jam Deneyimi",                         "entry.803991046"],
  ["Rol",                                  "entry.495135122"],
  ["Sorular / Eklemek İstedikleriniz",     "entry.1752156407"],
  ["Etkinlikten Nasıl Haberdar Oldunuz",   "entry.151869497"],
  ["Şehir",                                "sehir"],
  ["Üniversite",                           "universite"],
  ["Bölüm",                                "bolum"]
];

// Google Form'da bu üç soru açıldığında entry numaraları buraya yazılır.
// Boş ("") bırakılan alan Form kopyasına gönderilmez; "basvurular" sekmesine yine yazılır.
var FORM_ENTRY_FOR = {
  "sehir":      "entry.1417372065",
  "universite": "entry.634313934",
  "bolum":      "entry.1843455967"
};

// Form'da zorunlu olan bu sorular boş gönderilirse Form kopyayı sessizce reddeder.
// (Önbellekteki eski bir sayfadan gelen başvuruda bu alanlar boş olur.)
// Bu yüzden Form'a giderken boşsa bu yazı konur. "basvurular" sekmesi etkilenmez.
var FORM_EMPTY_FILL = "Belirtilmedi";

// Bu alanlar boşsa başvuru kabul edilmez (tarayıcı kontrolü atlatılsa bile)
var REQUIRED = ["entry.1997965049", "entry.1931800937", "entry.1902448112", "entry.1688247342"];

// Satır dizisindeki (0 tabanlı) yerler: [0]=Zaman, [1]=Başvuru No, [2..]=FIELDS sırası, son=uyarı
function idx_(param) {
  for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i][1] === param) return i + 2;
  throw new Error("Bilinmeyen alan: " + param);
}
var IDX = {
  teamSize: idx_("entry.1134329616"),
  name:     idx_("entry.1931800937"),
  phone:    idx_("entry.1902448112"),
  email:    idx_("entry.1688247342"),
  ggj:      idx_("entry.825839302"),
  memberTel: idx_("entry.668568936"),
  warn:     FIELDS.length + 2
};
var TOTAL_COLS = FIELDS.length + 3; // Zaman + No + alanlar + uyarı

function allHeaders_() {
  return ["Zaman", "Başvuru No"].concat(FIELDS.map(function (f) { return f[0]; })).concat([WARN_HEADER]);
}

function getSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  var headers = allHeaders_();
  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setNumberFormat("@").setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    // Yeni sütun eklendiyse başlığı tamamla (mevcut başlıklara dokunmaz)
    var current = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    for (var c = 0; c < headers.length; c++) {
      if (!String(current[c] || "").trim()) {
        sheet.getRange(1, c + 1).setNumberFormat("@").setValue(headers[c]);
      }
    }
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Çakışma kontrolü ---------- */

function phoneKey_(s) {
  var d = String(s || "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
}

// Bir satırdaki kişi anahtarları: { "e:ali@x.com": "e-posta", "t:5321234567": "telefon", "g:alik": "GGJ kullanıcı adı" }
function keysOfRow_(r) {
  var keys = {};
  var email = String(r[IDX.email] || "").trim().toLowerCase();
  if (email) keys["e:" + email] = "e-posta";

  var tel = phoneKey_(r[IDX.phone]);
  if (tel) keys["t:" + tel] = "telefon";

  // Takım arkadaşı telefonları: "1. Ad Soyad (0532 ...)" satırları
  var memberTel = String(r[IDX.memberTel] || "");
  var re = /\(([^)]*)\)/g, m;
  while ((m = re.exec(memberTel)) !== null) {
    var t = phoneKey_(m[1]);
    if (t) keys["t:" + t] = "telefon";
  }

  // GGJ kullanıcı adları: bireyselde tek değer, takımda "1. [Lider] Ad: kullanici" satırları
  var lines = String(r[IDX.ggj] || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var c = line.lastIndexOf(":");
    var user = (c >= 0 ? line.slice(c + 1) : line).trim().toLowerCase().replace(/^@/, "");
    if (user && user.indexOf("yok") !== 0) keys["g:" + user] = "GGJ kullanıcı adı";
  }
  return keys;
}

// Yeni satırı mevcut satırlarla karşılaştırır. Hata verirse boş döner: kayıt asla engellenmez.
function findConflicts_(newRow, existing, firstDataRow) {
  var out = [];
  try {
    var mine = keysOfRow_(newRow);
    for (var i = 0; i < existing.length; i++) {
      var other = keysOfRow_(existing[i]);
      var labels = {}, any = false;
      for (var k in mine) {
        if (other[k]) { labels[mine[k]] = true; any = true; }
      }
      if (any) {
        out.push({
          row: firstDataRow + i,
          name: String(existing[i][IDX.name] || "").trim(),
          what: Object.keys(labels)
        });
      }
    }
  } catch (err) {
    Logger.log("ÇAKIŞMA KONTROLÜ HATASI: " + err);
  }
  return out;
}

function doPost(e) {
  var p = (e && e.parameter) || {};
  var submissionId = String(p.submissionId || "").replace(/[^A-Za-z0-9\-]/g, "").slice(0, 64);
  if (!submissionId) submissionId = Utilities.getUuid();

  for (var i = 0; i < REQUIRED.length; i++) {
    if (!String(p[REQUIRED[i]] || "").trim()) {
      return json_({ result: "error", message: "Zorunlu alanlar eksik. Lütfen formu kontrol edip tekrar deneyiniz." });
    }
  }

  var values = FIELDS.map(function (f) { return String(p[f[1]] || ""); });
  var row = [Utilities.formatDate(new Date(), TIMEZONE, "dd.MM.yyyy HH:mm:ss"), submissionId].concat(values).concat([""]);
  var isNew = false;
  var duplicate = false;

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);

    var sheet = getSheet_();
    var lastRow = sheet.getLastRow();

    // Mevcut satırları bir kez oku
    var existing = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, TOTAL_COLS).getValues() : [];

    // Aynı başvuru numarası daha önce yazılmış mı? (tekrar deneme / çift tıklama)
    var alreadyThere = false;
    for (var j = 0; j < existing.length; j++) {
      if (String(existing[j][1]) === submissionId) { alreadyThere = true; break; }
    }

    if (!alreadyThere) {
      var target = lastRow + 1;

      // Uyarılar: çakışma + takım büyüklüğü. Hiçbiri başvuruyu engellemez.
      var warnings = [];
      var conflicts = findConflicts_(row, existing, 2);
      for (var c = 0; c < conflicts.length && c < 5; c++) {
        warnings.push("Satır " + conflicts[c].row + (conflicts[c].name ? " (" + conflicts[c].name + ")" : "") +
          " ile çakışıyor: " + conflicts[c].what.join(", "));
      }
      duplicate = conflicts.length > 0;
      var size = parseInt(row[IDX.teamSize], 10);
      if (size > MAX_TEAM_SIZE) warnings.push("Takım " + MAX_TEAM_SIZE + " kişiden büyük (" + size + " kişi)");
      row[IDX.warn] = warnings.join(" | ");

      // Düz metin biçimi: telefondaki baştaki 0 silinmez, "=" ile başlayan metin formül olmaz
      sheet.getRange(target, 1, 1, row.length).setNumberFormat("@").setValues([row]);
      SpreadsheetApp.flush();

      // Doğrulama: satır gerçekten yazıldı mı?
      var back = sheet.getRange(target, 1, 1, row.length).getValues()[0];
      if (String(back[1]) !== submissionId || String(back[IDX.name]) !== String(row[IDX.name])) {
        throw new Error("Yazılan satır doğrulanamadı: " + submissionId);
      }
      isNew = true;

      // Görsel işaretleme (başarısız olsa bile kayıt zaten yazıldı)
      try {
        if (warnings.length) sheet.getRange(target, 1, 1, TOTAL_COLS).setBackground(WARN_COLOR);
        for (var k = 0; k < conflicts.length && k < 5; k++) {
          var prev = conflicts[k].row;
          sheet.getRange(prev, 1, 1, TOTAL_COLS).setBackground(WARN_COLOR);
          var cell = sheet.getRange(prev, IDX.warn + 1);
          var old = String(cell.getValue() || "");
          cell.setNumberFormat("@").setValue((old ? old + " | " : "") +
            "Sonradan gelen satır " + target + " (" + String(row[IDX.name]).trim() + ") ile çakışıyor: " + conflicts[k].what.join(", "));
        }
      } catch (markErr) {
        Logger.log("İŞARETLEME HATASI " + submissionId + ": " + markErr);
      }
    }
  } catch (err) {
    Logger.log("KAYIT HATASI " + submissionId + ": " + err);
    return json_({ result: "error", message: "Başvurunuz kaydedilemedi. Lütfen birkaç dakika sonra tekrar deneyiniz." });
  } finally {
    try { lock.releaseLock(); } catch (x) { /* kilit alınamadıysa yok say */ }
  }

  // İkinci kopya: Google Form (Yanıtlar sekmesi). Başarısızlığı başvuruyu etkilemez.
  if (isNew) {
    try {
      var payload = { "fvv": "1", "pageHistory": "0", "fbzx": "3500432648877954196" };
      FIELDS.forEach(function (f) {
        var isNewField = f[1].indexOf("entry.") !== 0;
        var formKey = isNewField ? FORM_ENTRY_FOR[f[1]] : f[1];
        if (!formKey) return;
        var val = String(p[f[1]] || "");
        if (isNewField && !val.trim()) val = FORM_EMPTY_FILL;
        payload[formKey] = val;
      });
      UrlFetchApp.fetch(FORM_URL, { method: "post", payload: payload, muteHttpExceptions: true, followRedirects: true });
    } catch (err2) {
      Logger.log("FORM KOPYASI GÖNDERİLEMEDİ " + submissionId + ": " + err2);
    }
  }

  return json_({ result: "success", id: submissionId, duplicate: duplicate });
}

function doGet(e) {
  return ContentService
    .createTextOutput("GGJ27 Başvuru Kayıt Servisi Aktif.")
    .setMimeType(ContentService.MimeType.TEXT);
}
