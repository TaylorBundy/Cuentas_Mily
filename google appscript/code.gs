
const NOMBRE_CARPETA = "Cuentas_Deudores_Mily_Backups";
const ZONA_HORARIA = "America/Argentina/Buenos_Aires";

function doPost(e) {
  try {
    const datos = JSON.parse(e.postData.contents);

    // Validar secreto
    const secretoConfigurado = PropertiesService
      .getScriptProperties()
      .getProperty("BACKUP_SECRET");

    if (!secretoConfigurado || datos.secret !== secretoConfigurado) {
      return respuesta({
        ok: false,
        error: "Acceso no autorizado"
      });
    }

    // Validar información
    if (!datos.data || typeof datos.data !== "object") {
      return respuesta({
        ok: false,
        error: "Datos JSON inválidos"
      });
    }

    // Buscar o crear carpeta
    const carpetas = DriveApp.getFoldersByName(NOMBRE_CARPETA);

    const carpeta = carpetas.hasNext()
      ? carpetas.next()
      : DriveApp.createFolder(NOMBRE_CARPETA);

    // Crear nombre del archivo
    const fecha = new Date();

    const marcaTiempo = Utilities.formatDate(
      fecha,
      ZONA_HORARIA,
      "yyyy-MM-dd_HH-mm-ss"
    );

    const nombreArchivo = `deudas_${marcaTiempo}.json`;

    // Guardar copia
    const contenido = JSON.stringify(datos.data, null, 2);

    const archivo = carpeta.createFile(
      nombreArchivo,
      contenido,
      MimeType.PLAIN_TEXT
    );

    return respuesta({
      ok: true,
      mensaje: "Backup realizado correctamente",
      archivo: nombreArchivo,
      id: archivo.getId()
    });

  } catch (error) {
    return respuesta({
      ok: false,
      error: error.message
    });
  }
}

function respuesta(datos) {
  return ContentService
    .createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);
}
