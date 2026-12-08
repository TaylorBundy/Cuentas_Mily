// Google Apps Script: implementar como aplicación web.
// Cada modificación crea un archivo JSON independiente en la carpeta de Drive.
const FOLDER_NAME = "Cuentas_Deudores_Mily_Backups";
const BACKUP_SECRET = "CAMBIAR_POR_UN_SECRETO_LARGO_IGUAL_AL_DE_RENDER";

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!BACKUP_SECRET || body.secret !== BACKUP_SECRET) {
      return jsonResponse({ok:false, message:"No autorizado"});
    }
    if (!body.data || !Array.isArray(body.data.clientes) || !Array.isArray(body.data.envases)) {
      return jsonResponse({ok:false, message:"Datos inválidos"});
    }
    const folder = getOrCreateFolder_();
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd_HH-mm-ss");
    const millis = new Date().getTime();
    const filename = `deudas_${stamp}_${millis}.json`;
    const file = folder.createFile(filename, JSON.stringify(body.data, null, 2), MimeType.JSON);
    return jsonResponse({ok:true, fileId:file.getId(), filename:filename});
  } catch (err) {
    return jsonResponse({ok:false, message:String(err)});
  }
}
function getOrCreateFolder_() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
}
function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
