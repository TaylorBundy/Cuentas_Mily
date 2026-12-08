# Cuentas_Deudores_Mily

Aplicación web interna y sencilla para administrar cuentas de clientes y de envases.

## Arquitectura
- Frontend estático en GitHub Pages.
- Backend Flask en Render.
- `backend/data/deudas.json` guardado en GitHub mediante GitHub Contents API.
- Backup automático en Google Drive mediante Google Apps Script: cada modificación genera un JSON fechado independiente.

## 1. Preparar GitHub
1. Crear un repositorio llamado `Cuentas_Deudores_Mily` (o usar otro nombre).
2. Subir todo el contenido de esta carpeta a la raíz del repositorio.
3. En GitHub, habilitar Pages desde Settings → Pages → Deploy from a branch → `main` → `/frontend` no siempre está disponible como carpeta de publicación directa. Recomendado: usar GitHub Actions para publicar `frontend/` (ver sección 2).

### GitHub Pages con Actions
Crear `.github/workflows/pages.yml` con:

```yaml
name: Publicar frontend
on:
  push:
    branches: [main]
    paths: ['frontend/**', '.github/workflows/pages.yml']
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: frontend
      - id: deployment
        uses: actions/deploy-pages@v4
```

Luego Settings → Pages → Build and deployment → Source: GitHub Actions.

## 2. Configurar backend en Render
Crear un Web Service conectado al repositorio:
- Root Directory: `backend`
- Build Command: `pip install -r requirements.txt`
- Start Command: `gunicorn app:app`

Variables de entorno:
- `GITHUB_TOKEN`: fine-grained personal access token con permiso Contents: Read and write para este repositorio.
- `GITHUB_OWNER`: usuario u organización dueña del repositorio.
- `GITHUB_REPO`: nombre del repositorio.
- `GITHUB_BRANCH`: `main`
- `GITHUB_FILE`: `backend/data/deudas.json`
- `ADMIN_USER`: usuario de acceso de los dueños.
- `ADMIN_PASSWORD`: contraseña de acceso.
- `SECRET_KEY`: cadena aleatoria larga y privada.
- `FRONTEND_ORIGIN`: URL exacta de GitHub Pages, por ejemplo `https://USUARIO.github.io` o `https://USUARIO.github.io/REPO` según la publicación.
- `BACKUP_URL`: URL de implementación de Google Apps Script terminada en `/exec`.
- `BACKUP_SECRET`: mismo secreto configurado en `google_drive/Code.gs`.

No subir tokens, contraseñas ni secretos al repositorio.

## 3. Configurar Google Drive
1. Abrir https://script.google.com/ y crear un proyecto.
2. Copiar el contenido de `google_drive/Code.gs`.
3. Cambiar `BACKUP_SECRET` por una clave larga y privada.
4. En Configuración del proyecto, establecer la zona horaria correcta (por ejemplo `America/Argentina/Buenos_Aires`).
5. Implementar → Nueva implementación → Aplicación web.
6. Ejecutar como: Yo. Quién tiene acceso: Cualquier usuario (la validación se realiza con BACKUP_SECRET).
7. Autorizar el acceso a Google Drive y copiar la URL `/exec`.
8. Poner esa URL en `BACKUP_URL` de Render y el mismo secreto en `BACKUP_SECRET`.

## 4. Conectar frontend con Render
Editar `frontend/js/app.js` y reemplazar:
`const API_URL = "PEGAR_URL_DE_RENDER";`
por la URL HTTPS del servicio de Render, sin barra final. Ejemplo: `https://cuentas-deudores-mily-api.onrender.com`.

Hacer commit y esperar la publicación de GitHub Pages.

## 5. Uso
- Ingresar con el usuario y contraseña configurados en Render.
- Elegir Deudas de clientes o Deudas de envases.
- Agregar o editar una cuenta.
- Registrar pagos: se guarda fecha, importe y observación.
- El saldo se calcula como deuda inicial menos pagos acumulados.
- Al guardar, primero se actualiza el JSON de GitHub y luego se solicita un backup independiente en Drive.

## Consideraciones
- La eliminación de una cuenta elimina también su historial de pagos. Confirmar antes de eliminar.
- El backup se intenta inmediatamente después de cada escritura. Si Drive falla, la pantalla lo informa: el JSON ya quedó guardado en GitHub, por lo que hay que revisar y volver a respaldar.
- Para uso simultáneo por varias personas, conviene agregar control de concurrencia más estricto y evitar que dos operadores guarden exactamente al mismo tiempo.
- Render Free puede dormir por inactividad; el primer acceso puede tardar.
