const API_URL = "https://cuentas-mily.onrender.com";
const BACKUP_API = API_URL;
const botonGuardar = document.getElementById("btnGuardar");
const recordName = document.getElementById("recordName");

recordName.addEventListener("input", function () {
  this.value = this.value.toUpperCase();
});

const $ = (id) => document.getElementById(id);

const state = {
  data: {
    clientes: [],
    envases: [],
  },
  section: "clientes",
  busy: false,
};

const today = () => new Date().toLocaleDateString("en-CA");

const money = (n) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(Number(n || 0));

const list = () => state.data[state.section];

const balance = (item) =>
  Math.max(
    0,
    Number(item.deuda || 0) -
      (item.pagos || []).reduce((s, p) => s + Number(p.importe || 0), 0),
  );

const showToast = (msg) => {
  $("toast").textContent = msg;
  $("toast").classList.add("show");

  setTimeout(() => $("toast").classList.remove("show"), 3200);
};

const setStatus = (msg, warning = false) => {
  $("saveStatus").textContent = msg;
  $("saveStatus").classList.toggle("warning", warning);
};

// ==============================
// CONEXIÓN CON RENDER
// ==============================

async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || "No se pudo completar la operación.");
  }

  return result;
}

// ==============================
// CARGAR DATOS
// ==============================

async function loadData() {
  setStatus("Cargando…");

  state.data = await api("/api/data");

  state.data.clientes ||= [];
  state.data.envases ||= [];

  render();

  setStatus("Datos actualizados");
}

// ==============================
// GUARDAR DATOS
// ==============================

async function saveData() {
  if (state.busy) return false;

  state.busy = true;

  setStatus("Guardando…");
  botonGuardar.disabled = true;
  botonGuardar.classList.remove("primary");
  botonGuardar.classList.add("disabled");

  try {
    const result = await api("/api/data", {
      method: "PUT",
      body: JSON.stringify(state.data),
    });

    if (result.backup?.ok) {
      setStatus("Guardado y respaldado");

      showToast("Cambios guardados y backup realizado.");
    } else {
      setStatus("Guardado; backup pendiente", true);

      showToast(
        "Los datos se guardaron en GitHub, pero falló el backup: " +
          (result.backup?.message || "sin confirmación"),
      );
    }

    return true;
  } catch (err) {
    setStatus("Error al guardar", true);

    showToast(err.message);

    return false;
  } finally {
    botonGuardar.disabled = false;
    botonGuardar.classList.add("primary");
    botonGuardar.classList.remove("disabled");
    state.busy = false;
  }
}

// ==============================
// MOSTRAR REGISTROS
// ==============================

function render() {
  const isClients = state.section === "clientes";

  $("sectionTitle").textContent = isClients
    ? "Deudas de clientes"
    : "Deudas de envases";

  $("sectionDescription").textContent = isClients
    ? "Personas que tienen una cuenta pendiente."
    : "Cuentas pendientes por envases.";

  $("envaseFields").classList.toggle("hidden", isClients);

  document.querySelectorAll(".tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.section === state.section);
  });

  const q = $("searchInput").value.trim().toLowerCase();

  const rows = list()
    .filter((x) => x.nombre.toLowerCase().includes(q))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const total = rows.reduce((s, x) => s + balance(x), 0);
  console.log(rows.length);

  $("summary").innerHTML = `
    <span>
      ${rows.length} ${isClients ? "clientes" : "registros"}
    </span>

    <strong>
      Total pendiente: ${money(total)}
    </strong>
  `;

  $("records").innerHTML = rows
    .map((x, index) => {
      const bal = balance(x);

      const paid = (x.pagos || []).reduce(
        (s, p) => s + Number(p.importe || 0),
        0,
      );

      const meta = [
        x.detalle,
        x.fecha ? `Fecha: ${formatDate(x.fecha)}` : "",
        !isClients && x.cantidad ? `Cantidad: ${x.cantidad}` : "",
        paid ? `Pagado: ${money(paid)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      return `
      <article class="record" id="record-${index + 1}" style="background: ${(index + 1) % 2 !== 0 ? "#bae5c9" : "#c6e3d0"};">

        <div class="record-info">
          <div class="record-name">
            ${escapeHtml(x.nombre)}
          </div>

          <div class="record-meta">
            ${escapeHtml(meta || "Sin detalles adicionales")}
          </div>
        </div>

        <div class="record-balance ${bal === 0 ? "zero" : ""}">
          ${money(bal)}
        </div>

        <div class="record-actions">

          <button class="small-button pay"
            data-action="pay"
            data-id="${x.id}"
            title="Ingresar un pago para esta cuenta">
            <img id="btnImage" src="icons/registrar-pago.avif" />
            Registrar pago
          </button>

          <button class="small-button"
            data-action="history"
            data-id="${x.id}"
            title="Ver historial de pagos">
            <img id="btnImage" src="icons/info-pago.avif" />
            Ver Pagos
          </button>

          <button class="small-button"
            data-action="edit"
            data-id="${x.id}"
            title="Editar esta cuenta">
            <img id="btnImage" src="icons/edit.avif">
            Editar
          </button>

          <button class="small-button"
            data-action="delete"
            data-id="${x.id}"
            title="Eliminar esta cuenta.\nCuenta: ${escapeHtml(x.nombre)}\nSaldo pendiente: ${money(x.deuda)}">
            <img id="btnImage" src="icons/borrar.avif">
            Eliminar
          </button>

        </div>

      </article>
    `;
    })
    .join("");

  $("emptyMessage").classList.toggle("hidden", rows.length !== 0);
}

// ==============================
// FUNCIONES AUXILIARES
// ==============================

function escapeHtml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}

function formatDate(s) {
  if (!s) return "";

  const [y, m, d] = s.split("-");

  return `${d}/${m}/${y}`;
}

// ==============================
// AGREGAR / EDITAR CUENTA
// ==============================

function openRecord(item = null) {
  $("recordForm").reset();

  $("recordError").textContent = "";

  $("recordDialogTitle").textContent = item
    ? "Editar cuenta"
    : "Agregar cuenta";

  $("recordId").value = item?.id || "";

  $("recordName").value = item?.nombre || "";

  $("recordAmount").value = item ? item.deuda : "";

  $("recordDate").value = item?.fecha || today();

  $("recordQuantity").value = item?.cantidad || "";

  $("recordDetail").value = item?.detalle || "";

  $("recordDialog").showModal();
  recordName.focus();
}

async function submitRecord2(e) {
  e.preventDefault();

  const id = $("recordId").value;

  const old = id ? list().find((x) => x.id === id) : null;

  const amount = Number($("recordAmount").value);

  const item = {
    ...(old || {}),

    id: id || crypto.randomUUID(),

    nombre: $("recordName").value.trim(),

    deuda: amount,

    fecha: $("recordDate").value || null,

    cantidad: Number($("recordQuantity").value || 0),

    detalle: $("recordDetail").value.trim(),

    pagos: old?.pagos || [],

    created_at: old?.created_at || new Date().toISOString(),

    updated_at: new Date().toISOString(),
  };

  if (!item.nombre || !Number.isFinite(amount) || amount < 0) {
    $("recordError").textContent = "Revisá el nombre y el importe.";

    return;
  }

  const idx = list().findIndex((x) => x.id === id);

  if (idx >= 0) {
    list()[idx] = item;
  } else {
    list().push(item);
  }

  if (await saveData()) {
    $("recordDialog").close();

    render();
  }
}

async function submitRecord(e) {
  e.preventDefault();

  const id = $("recordId").value;

  const nombre = $("recordName").value.trim();

  const amount = Number($("recordAmount").value);

  if (!nombre || !Number.isFinite(amount) || amount < 0) {
    $("recordError").textContent = "Revisá el nombre y el importe.";
    return;
  }

  const registros = list();

  const old = id ? registros.find((x) => x.id === id) : null;

  // Buscar cliente existente por nombre (ignorando mayúsculas)
  const existente = !id
    ? registros.find(
        (x) => x.nombre.trim().toLowerCase() === nombre.toLowerCase(),
      )
    : null;

  if (existente) {
    // Sumar el nuevo importe a la deuda existente
    existente.deuda = Number(existente.deuda || 0) + amount;

    existente.cantidad =
      Number(existente.cantidad || 0) + Number($("recordQuantity").value || 0);

    const detalle = $("recordDetail").value.trim();

    if (detalle) {
      existente.detalle = [existente.detalle, detalle]
        .filter(Boolean)
        .join(" | ");
    }

    existente.updated_at = new Date().toISOString();
  } else {
    const item = {
      ...(old || {}),

      id: id || crypto.randomUUID(),

      nombre,

      deuda: amount,

      fecha: $("recordDate").value || null,

      cantidad: Number($("recordQuantity").value || 0),

      detalle: $("recordDetail").value.trim(),

      pagos: old?.pagos || [],

      created_at: old?.created_at || new Date().toISOString(),

      updated_at: new Date().toISOString(),
    };

    const idx = registros.findIndex((x) => x.id === id);

    if (idx >= 0) {
      registros[idx] = item;
    } else {
      registros.push(item);
    }
  }

  if (await saveData()) {
    $("recordDialog").close();
    render();
  }
}

// ==============================
// REGISTRAR PAGO
// ==============================

function openPayment(item) {
  $("paymentForm").reset();

  $("paymentError").textContent = "";

  $("paymentCustomer").textContent =
    `${item.nombre} · Saldo actual: ${money(balance(item))}`;

  $("paymentDate").value = today();

  $("paymentAmount").max = balance(item);

  $("paymentDialog").dataset.id = item.id;

  $("paymentDialog").showModal();
}

async function submitPayment(e) {
  e.preventDefault();

  const item = list().find((x) => x.id === $("paymentDialog").dataset.id);

  const amount = Number($("paymentAmount").value);

  if (!item || amount <= 0 || amount > balance(item) + 0.00001) {
    $("paymentError").textContent =
      "El importe debe ser mayor a cero y no superar el saldo pendiente.";

    return;
  }

  item.pagos ||= [];

  item.pagos.push({
    id: crypto.randomUUID(),

    importe: amount,

    fecha: $("paymentDate").value,

    observacion: $("paymentNote").value.trim(),

    created_at: new Date().toISOString(),
  });

  item.updated_at = new Date().toISOString();

  if (await saveData()) {
    $("paymentDialog").close();

    render();
  }
}

// ==============================
// HISTORIAL DE PAGOS
// ==============================

function showHistory(item) {
  $("historyCustomer").textContent =
    `${item.nombre} · Deuda: ${money(item.deuda)} · Saldo: ${money(balance(item))}`;

  const payments = [...(item.pagos || [])].sort((a, b) =>
    (b.fecha || "").localeCompare(a.fecha || ""),
  );

  $("paymentHistory").innerHTML = payments.length
    ? payments
        .map(
          (p) => `

        <div class="history-item">

          <div>
            <b>${formatDate(p.fecha)}</b>

            <div class="record-meta">
              ${escapeHtml(p.observacion || "Pago registrado")}
            </div>
          </div>

          <strong>
            ${money(p.importe)}
          </strong>

        </div>

      `,
        )
        .join("")
    : "<p class='empty'>Todavía no hay pagos registrados.</p>";

  $("historyDialog").showModal();
}

// ==============================
// ACCIONES DE LOS REGISTROS
// ==============================

async function handleRecordAction(e) {
  const btn = e.target.closest("button[data-action]");

  if (!btn) return;

  const item = list().find((x) => x.id === btn.dataset.id);

  if (!item) return;

  if (btn.dataset.action === "pay") {
    openPayment(item);
  }

  if (btn.dataset.action === "history") {
    showHistory(item);
  }

  if (btn.dataset.action === "edit") {
    openRecord(item);
  }

  if (btn.dataset.action === "delete") {
    if (
      !confirm(
        `¿Eliminar la cuenta de ${item.nombre}? Esta acción también eliminará su historial de pagos.`,
      )
    )
      return;

    const index = list().findIndex((x) => x.id === item.id);

    list().splice(index, 1);

    if (await saveData()) {
      render();
    }
  }
}

// ==============================
// EVENTOS
// ==============================

$("addBtn").addEventListener("click", () => openRecord());

$("recordForm").addEventListener("submit", submitRecord);

$("paymentForm").addEventListener("submit", submitPayment);

$("records").addEventListener("click", handleRecordAction);

$("searchInput").addEventListener("input", render);

document.querySelectorAll(".tab").forEach((b) => {
  b.addEventListener("click", () => {
    state.section = b.dataset.section;

    $("searchInput").value = "";

    render();
  });
});

[
  ["closeRecord", "recordDialog"],
  ["cancelRecord", "recordDialog"],
  ["closePayment", "paymentDialog"],
  ["cancelPayment", "paymentDialog"],
  ["closeHistory", "historyDialog"],
].forEach(([btn, dlg]) => {
  $(btn).addEventListener("click", () => $(dlg).close());
});

// ==============================
// FUNCIONES DE RESPALDO
function openRestoreBackupModal() {
  document.getElementById("restoreBackupModal").classList.add("active");

  loadDriveBackups();
}

function closeRestoreBackupModal() {
  document.getElementById("restoreBackupModal").classList.remove("active");
}

async function loadDriveBackups2() {
  const loading = document.getElementById("backupLoading");
  const empty = document.getElementById("backupEmpty");
  const error = document.getElementById("backupError");
  const tbody = document.getElementById("backupTableBody");

  loading.hidden = false;
  empty.hidden = true;
  error.hidden = true;
  tbody.innerHTML = "";

  try {
    const response = await fetch(`${BACKUP_API}/api/backups`);
    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No se pudieron consultar los backups.");
    }

    const backups = result.backups || [];

    backups.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (!backups.length) {
      empty.hidden = false;
      return;
    }

    backups.forEach((backup) => {
      const tr = document.createElement("tr");

      const date = new Date(backup.created_at);

      const fecha = Number.isNaN(date.getTime())
        ? backup.created_at
        : date.toLocaleString("es-AR");

      const tdFecha = document.createElement("td");
      tdFecha.textContent = fecha;

      const tdArchivo = document.createElement("td");
      tdArchivo.textContent = backup.name;

      const tdAccion = document.createElement("td");

      const button = document.createElement("button");
      button.className = "backup-btn-restore";
      button.textContent = "Restaurar";

      button.addEventListener("click", () => {
        restoreDriveBackup(backup.id, backup.name);
      });

      tdAccion.appendChild(button);

      tr.append(tdFecha, tdArchivo, tdAccion);
      tbody.appendChild(tr);
    });
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    loading.hidden = true;
  }
}

async function loadDriveBackups() {
  const loading = document.getElementById("backupLoading");
  const empty = document.getElementById("backupEmpty");
  const error = document.getElementById("backupError");
  const tbody = document.getElementById("backupTableBody");

  loading.hidden = false;
  empty.hidden = true;
  error.hidden = true;
  tbody.innerHTML = "";

  try {
    const response = await fetch(`${BACKUP_API}/api/backups`);
    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No se pudieron consultar los backups.");
    }

    const backups = result.backups || [];

    backups.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (!backups.length) {
      empty.hidden = false;
      return;
    }

    backups.forEach((backup) => {
      const tr = document.createElement("tr");

      const date = new Date(backup.created_at);

      const fecha = Number.isNaN(date.getTime())
        ? backup.created_at
        : date.toLocaleString("es-AR");

      // Fecha
      const tdFecha = document.createElement("td");
      tdFecha.textContent = fecha;

      // Archivo
      const tdArchivo = document.createElement("td");
      tdArchivo.textContent = backup.name;

      // Modificación
      const tdModificacion = document.createElement("td");
      tdModificacion.textContent = backup.modificacion || "Sin información";
      tdModificacion.classList.add("backup-modificacion");

      // Restaurar
      const tdAccion = document.createElement("td");

      const button = document.createElement("button");
      button.className = "backup-btn-restore";
      button.textContent = "Restaurar";

      button.addEventListener("click", () => {
        restoreDriveBackup(backup.id, backup.name);
      });

      tdAccion.appendChild(button);

      tr.append(tdFecha, tdModificacion, tdArchivo, tdAccion);

      tbody.appendChild(tr);
    });
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    loading.hidden = true;
  }
}

async function restoreDriveBackup(id, name) {
  const confirmar = confirm(
    `¿Deseás restaurar este backup?\n\n${name}\n\n` +
      "Los datos actuales serán reemplazados.",
  );

  if (!confirmar) return;

  try {
    const response = await fetch(`${BACKUP_API}/api/restore-backup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id }),
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No se pudo restaurar el backup.");
    }

    alert("Backup restaurado correctamente.");

    closeRestoreBackupModal();

    // Recargar los datos de la aplicación.
    location.reload();
  } catch (err) {
    alert("Error al restaurar:\n" + err.message);
  }
}

// ==============================
// INICIO AUTOMÁTICO
// ==============================

(async () => {
  try {
    await loadData();
  } catch (e) {
    setStatus("Error de conexión", true);

    showToast(e.message);
  }
})();
