
const NOMBRE_CARPETA = "Cuentas_Deudores_Mily_Backups";
const ZONA_HORARIA = "America/Argentina/Buenos_Aires";

function doPost(e) {
  try {
    const datos = JSON.parse(e.postData.contents || "{}");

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

    // Buscar carpeta
    const carpetas = DriveApp.getFoldersByName(NOMBRE_CARPETA);

    if (!carpetas.hasNext()) {
      if (datos.action === "list") {
        return respuesta({ ok: true, backups: [] });
      }

      throw new Error("No existe la carpeta de backups.");
    }

    const carpeta = carpetas.next();

    // LISTAR BACKUPS
    if (datos.action === "list") {
      const archivos = carpeta.getFiles();
      const backups = [];

      while (archivos.hasNext()) {
        const archivo = archivos.next();

        if (!archivo.getName().toLowerCase().endsWith(".json")) {
          continue;
        }

        backups.push({
          id: archivo.getId(),
          name: archivo.getName(),
          created_at: Utilities.formatDate(
            archivo.getDateCreated(),
            ZONA_HORARIA,
            "yyyy-MM-dd HH:mm:ss"
          )
        });
      }

      backups.sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      );

      return respuesta({
        ok: true,
        backups: backups
      });
    }

    // RESTAURAR BACKUP
    if (datos.action === "restore") {
      if (!datos.id) {
        throw new Error("No se recibió el ID del backup.");
      }

      const archivo = DriveApp.getFileById(datos.id);

      // Verificar que el archivo pertenezca a la carpeta de backups
      const padres = archivo.getParents();
      let pertenece = false;

      while (padres.hasNext()) {
        if (padres.next().getId() === carpeta.getId()) {
          pertenece = true;
          break;
        }
      }

      if (!pertenece) {
        throw new Error("El archivo no pertenece a la carpeta de backups.");
      }

      const contenido = archivo.getBlob().getDataAsString("UTF-8");
      const data = JSON.parse(contenido);

      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        !Array.isArray(data.clientes) ||
        !Array.isArray(data.envases)
      ) {
        throw new Error("El archivo no contiene datos válidos.");
      }

      return respuesta({
        ok: true,
        data: data,
        archivo: archivo.getName()
      });
    }

    // CREAR BACKUP (comportamiento original)
    if (!datos.data || typeof datos.data !== "object") {
      return respuesta({
        ok: false,
        error: "Datos JSON inválidos"
      });
    }

    const fecha = new Date();

    const marcaTiempo = Utilities.formatDate(
      fecha,
      ZONA_HORARIA,
      "yyyy-MM-dd_HH-mm-ss"
    );

    const nombreArchivo = `deudas_${marcaTiempo}.json`;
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
