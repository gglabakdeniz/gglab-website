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
 * Değişiklikten sonra yayına almak için:
 *  Dağıt → Dağıtımları yönet → kalem simgesi → Sürüm: "Yeni sürüm" → Dağıt
 */

var SPREADSHEET_ID = "1kXGfi825e-c9TSz0YEU6lgAXfNzPzg-__YOmwmgWXek";
var SHEET_NAME = "basvurular";
var TIMEZONE = "Europe/Istanbul";
var FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSfkOgCkpMYZ9gA0aBbfutLg7HTju5x2HThv128ED1-JptEbPw/formResponse";

// Sütun sırası: [başlık, Google Form entry adı]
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
  ["Etkinlikten Nasıl Haberdar Oldunuz",   "entry.151869497"]
];

// Bu alanlar boşsa başvuru kabul edilmez (tarayıcı kontrolü atlatılsa bile)
var REQUIRED = ["entry.1997965049", "entry.1931800937", "entry.1902448112", "entry.1688247342"];

function getSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    var headers = ["Zaman", "Başvuru No"].concat(FIELDS.map(function (f) { return f[0]; }));
    sheet.getRange(1, 1, 1, headers.length).setNumberFormat("@").setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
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
  var row = [Utilities.formatDate(new Date(), TIMEZONE, "dd.MM.yyyy HH:mm:ss"), submissionId].concat(values);
  var isNew = false;

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);

    var sheet = getSheet_();
    var lastRow = sheet.getLastRow();

    // Aynı başvuru numarası daha önce yazılmış mı? (tekrar deneme / çift tıklama)
    var alreadyThere = false;
    if (lastRow > 1) {
      var ids = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
      for (var j = 0; j < ids.length; j++) {
        if (String(ids[j][0]) === submissionId) { alreadyThere = true; break; }
      }
    }

    if (!alreadyThere) {
      var target = lastRow + 1;
      // Düz metin biçimi: telefondaki baştaki 0 silinmez, "=" ile başlayan metin formül olmaz
      sheet.getRange(target, 1, 1, row.length).setNumberFormat("@").setValues([row]);
      SpreadsheetApp.flush();

      // Doğrulama: satır gerçekten yazıldı mı?
      var back = sheet.getRange(target, 1, 1, row.length).getValues()[0];
      if (String(back[1]) !== submissionId || String(back[5]) !== String(row[5])) {
        throw new Error("Yazılan satır doğrulanamadı: " + submissionId);
      }
      isNew = true;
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
      FIELDS.forEach(function (f) { payload[f[1]] = String(p[f[1]] || ""); });
      UrlFetchApp.fetch(FORM_URL, { method: "post", payload: payload, muteHttpExceptions: true, followRedirects: true });
    } catch (err2) {
      Logger.log("FORM KOPYASI GÖNDERİLEMEDİ " + submissionId + ": " + err2);
    }
  }

  return json_({ result: "success", id: submissionId });
}

function doGet(e) {
  return ContentService
    .createTextOutput("GGJ27 Başvuru Kayıt Servisi Aktif.")
    .setMimeType(ContentService.MimeType.TEXT);
}
