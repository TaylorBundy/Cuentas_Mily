import os
import json
import base64
from datetime import datetime, timezone

import requests
from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)

# CORS: FRONTEND_ORIGIN debe contener el dominio de GitHub Pages,
# por ejemplo: https://taylorbundy.github.io
frontend_origin = os.getenv("FRONTEND_ORIGIN", "*").strip()
# CORS(
#     app,
#     resources={r"/api/*": {"origins": frontend_origin or "*"}},
#     methods=["GET", "PUT", "OPTIONS"],
#     allow_headers=["Content-Type"],
# )
CORS(
    app,
    resources={r"/api/*": {"origins": frontend_origin or "*"}},
    methods=["GET", "PUT", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "").strip()
GITHUB_OWNER = os.getenv("GITHUB_OWNER", "").strip()
GITHUB_REPO = os.getenv("GITHUB_REPO", "").strip()
GITHUB_BRANCH = os.getenv("GITHUB_BRANCH", "main").strip()
GITHUB_FILE = os.getenv("GITHUB_FILE", "backend/data/deudas.json").strip()
BACKUP_URL = os.getenv("BACKUP_URL", "").strip()
BACKUP_SECRET = os.getenv("BACKUP_SECRET", "").strip()

GITHUB_API_BASE = "https://api.github.com"


def github_headers():
    if not GITHUB_TOKEN:
        raise RuntimeError("Falta configurar la variable GITHUB_TOKEN en Render.")

    return {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


def github_file_url():
    if not GITHUB_OWNER or not GITHUB_REPO:
        raise RuntimeError("Faltan configurar GITHUB_OWNER o GITHUB_REPO en Render.")

    return (
        f"{GITHUB_API_BASE}/repos/{GITHUB_OWNER}/{GITHUB_REPO}/contents/{GITHUB_FILE}"
    )


def read_data_from_github():
    response = requests.get(
        github_file_url(),
        headers=github_headers(),
        params={"ref": GITHUB_BRANCH},
        timeout=30,
    )

    if response.status_code == 404:
        raise RuntimeError(
            f"No se encontró el archivo {GITHUB_FILE} en la rama {GITHUB_BRANCH}."
        )

    response.raise_for_status()
    file_info = response.json()
    content = file_info.get("content", "")
    decoded = base64.b64decode(content).decode("utf-8")
    data = json.loads(decoded)

    if not isinstance(data, dict):
        raise RuntimeError("El contenido de deudas.json no tiene un formato válido.")

    return data


def write_data_to_github(data):
    # Consultar el SHA actual es necesario para actualizar un archivo existente.
    response = requests.get(
        github_file_url(),
        headers=github_headers(),
        params={"ref": GITHUB_BRANCH},
        timeout=30,
    )
    response.raise_for_status()
    file_info = response.json()
    sha = file_info.get("sha")

    content_text = json.dumps(data, ensure_ascii=False, indent=2)
    content_encoded = base64.b64encode(content_text.encode("utf-8")).decode("ascii")

    payload = {
        "message": "Actualizar datos de Cuentas Deudores Mily",
        "content": content_encoded,
        "branch": GITHUB_BRANCH,
    }
    if sha:
        payload["sha"] = sha

    update_response = requests.put(
        github_file_url(),
        headers=github_headers(),
        json=payload,
        timeout=30,
    )
    update_response.raise_for_status()
    return update_response.json()


def backup_to_google_drive(data):
    """Envía una copia del JSON a Google Apps Script. No revierte el guardado en GitHub."""
    if not BACKUP_URL:
        return {"ok": False, "message": "BACKUP_URL no está configurada en Render."}

    if not BACKUP_SECRET:
        return {"ok": False, "message": "BACKUP_SECRET no está configurada en Render."}

    try:
        response = requests.post(
            BACKUP_URL,
            json={"secret": BACKUP_SECRET, "data": data},
            headers={"Content-Type": "application/json"},
            timeout=45,
        )
        response.raise_for_status()

        try:
            result = response.json()
        except ValueError:
            result = {"message": response.text[:500]}

        if isinstance(result, dict):
            result.setdefault("ok", True)
            return result

        return {"ok": True, "message": "Backup enviado."}

    except requests.RequestException as error:
        return {"ok": False, "message": f"No se pudo realizar el backup: {error}"}


def call_google_drive(payload):
    if not BACKUP_URL:
        raise RuntimeError("BACKUP_URL no está configurada en Render.")

    if not BACKUP_SECRET:
        raise RuntimeError("BACKUP_SECRET no está configurada en Render.")

    datos = {"secret": BACKUP_SECRET, **payload}

    response = requests.post(
        BACKUP_URL,
        json=datos,
        headers={"Content-Type": "application/json"},
        timeout=45,
    )
    response.raise_for_status()

    result = response.json()

    if not isinstance(result, dict) or not result.get("ok"):
        raise RuntimeError(
            result.get("error", "Google Drive no pudo completar la operación.")
            if isinstance(result, dict)
            else "Respuesta inválida de Google Drive."
        )

    return result


@app.get("/api/backups")
def list_backups():
    try:
        result = call_google_drive({"action": "list"})
        return jsonify(result)

    except (requests.RequestException, ValueError, RuntimeError) as error:
        app.logger.exception("Error listando backups")
        return jsonify({"ok": False, "error": str(error)}), 502


@app.post("/api/restore-backup")
def restore_backup():
    body = request.get_json(silent=True) or {}
    backup_id = body.get("id")

    if not backup_id:
        return jsonify({"ok": False, "error": "No se recibió el ID del backup."}), 400

    try:
        # Descargar y validar el backup solicitado
        result = call_google_drive({"action": "restore", "id": backup_id})

        data = result.get("data")

        if (
            not isinstance(data, dict)
            or not isinstance(data.get("clientes"), list)
            or not isinstance(data.get("envases"), list)
        ):
            raise RuntimeError("El backup no contiene datos válidos.")

        # Crear una copia de seguridad del estado actual antes de reemplazarlo
        backup_actual = read_data_from_github()
        # backup_previo = backup_to_google_drive(backup_actual)

        # # Restaurar el contenido en GitHub
        # data["updated_at"] = datetime.now(timezone.utc).isoformat()
        # write_data_to_github(data)
        backup_previo = backup_to_google_drive(backup_actual)

        if not backup_previo.get("ok"):
            raise RuntimeError(
                "No se pudo respaldar el estado actual. "
                "La restauración fue cancelada por seguridad."
            )

        # Restaurar el contenido en GitHub
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        write_data_to_github(data)

        return jsonify(
            {
                "ok": True,
                "message": "Backup restaurado correctamente.",
                "archivo": result.get("archivo"),
                "backup_previo": backup_previo,
            }
        )

    except requests.RequestException as error:
        app.logger.exception("Error restaurando backup")
        return jsonify({"ok": False, "error": f"Error de comunicación: {error}"}), 502

    except (RuntimeError, ValueError, KeyError) as error:
        app.logger.exception("Error restaurando backup")
        return jsonify({"ok": False, "error": str(error)}), 500


@app.get("/")
def home():
    return jsonify({"ok": True, "service": "Cuentas_Deudores_Mily API"})


@app.get("/api/health")
def health():
    return jsonify({"ok": True, "status": "online"})


@app.get("/api/data")
def get_data():
    try:
        data = read_data_from_github()
        data.setdefault("clientes", [])
        data.setdefault("envases", [])
        return jsonify(data)

    except requests.RequestException as error:
        app.logger.exception("Error consultando GitHub")
        return (
            jsonify({"ok": False, "error": f"Error al consultar GitHub: {error}"}),
            502,
        )
    except (RuntimeError, ValueError, KeyError) as error:
        app.logger.exception("Error leyendo los datos")
        return jsonify({"ok": False, "error": str(error)}), 500


@app.put("/api/data")
def put_data():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return (
            jsonify(
                {
                    "ok": False,
                    "error": "El cuerpo de la solicitud debe ser un JSON válido.",
                }
            ),
            400,
        )

    if not isinstance(data.get("clientes"), list) or not isinstance(
        data.get("envases"), list
    ):
        return (
            jsonify(
                {
                    "ok": False,
                    "error": "El JSON debe contener las listas 'clientes' y 'envases'.",
                }
            ),
            400,
        )

    data["updated_at"] = datetime.now(timezone.utc).isoformat()

    try:
        write_data_to_github(data)
    except requests.RequestException as error:
        app.logger.exception("Error guardando los datos en GitHub")
        return (
            jsonify(
                {
                    "ok": False,
                    "error": f"No se pudieron guardar los datos en GitHub: {error}",
                }
            ),
            502,
        )
    except RuntimeError as error:
        app.logger.exception("Configuración incompleta")
        return jsonify({"ok": False, "error": str(error)}), 500

    # El guardado en GitHub ya se completó. Si Drive falla, se informa
    # como backup pendiente, pero no se presenta el guardado como fallido.
    backup_result = backup_to_google_drive(data)

    return jsonify(
        {
            "ok": True,
            "message": "Datos guardados correctamente.",
            "backup": backup_result,
        }
    )


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port)
