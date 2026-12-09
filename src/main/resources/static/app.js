const API_BASE = "";

const state = {
  tariffs: {},
  customer: null,
  selectedMsisdn: null,
  activeTab: "transactions",
};

const els = {
  tariffsBar: document.getElementById("tariffs-bar"),
  searchForm: document.getElementById("search-form"),
  searchMode: document.getElementById("search-mode"),
  searchValue: document.getElementById("search-value"),
  searchError: document.getElementById("search-error"),
  emptyState: document.getElementById("empty-state"),
  workspace: document.getElementById("workspace"),
  customerName: document.getElementById("customer-name"),
  customerId: document.getElementById("customer-id"),
  customerDoc: document.getElementById("customer-doc"),
  customerEmail: document.getElementById("customer-email"),
  customerStatus: document.getElementById("customer-status"),
  linesGrid: document.getElementById("lines-grid"),
  lineWorkspace: document.getElementById("line-workspace"),
  rechargeMsisdn: document.getElementById("recharge-msisdn"),
  simulateMsisdn: document.getElementById("simulate-msisdn"),
  rechargeForm: document.getElementById("recharge-form"),
  rechargeType: document.getElementById("recharge-type"),
  rechargeAmount: document.getElementById("recharge-amount"),
  rechargeAmountLabel: document.getElementById("recharge-amount-label"),
  rechargeHint: document.getElementById("recharge-hint"),
  rechargeSubmit: document.getElementById("recharge-submit"),
  rechargeFeedback: document.getElementById("recharge-feedback"),
  simulateForm: document.getElementById("simulate-form"),
  simulateType: document.getElementById("simulate-type"),
  simulateQuantity: document.getElementById("simulate-quantity"),
  simulateQuantityLabel: document.getElementById("simulate-quantity-label"),
  simulateHint: document.getElementById("simulate-hint"),
  simulateSubmit: document.getElementById("simulate-submit"),
  simulateFeedback: document.getElementById("simulate-feedback"),
  txCount: document.getElementById("tx-count"),
  rcCount: document.getElementById("rc-count"),
  txTbody: document.getElementById("tx-tbody"),
  rcTbody: document.getElementById("rc-tbody"),
  tabTransactions: document.getElementById("tab-transactions"),
  tabRecharges: document.getElementById("tab-recharges"),
  refreshHistory: document.getElementById("refresh-history"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatUsd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return `$${Number(value).toFixed(2)}`;
}

function formatMb(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return `${Number(value).toLocaleString("en-US")} MB`;
}

function formatGbSub(mb) {
  if (!mb || mb < 1024) return "";
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("es-SV", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}

function statusBadgeClass(status) {
  if (status === "ACTIVE" || status === "COMPLETED") return "badge badge-ok";
  if (status === "SUSPENDED") return "badge badge-warn";
  if (status === "BLOCKED" || status === "REJECTED") return "badge badge-err";
  return "badge badge-neutral";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const err = new Error(data?.message || `Error HTTP ${response.status}`);
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data;
}

async function loadTariffs() {
  try {
    const list = await apiRequest("/api/tariffs");
    const active = list.filter((t) => t.active);
    state.tariffs = {};
    for (const tariff of active) {
      state.tariffs[tariff.transactionType] = tariff;
    }

    if (active.length === 0) {
      els.tariffsBar.innerHTML = `<span class="muted">Sin tarifas activas</span>`;
      return;
    }

    els.tariffsBar.innerHTML = active
      .map(
        (t) =>
          `<span class="tariff-chip">${escapeHtml(t.transactionType)} <strong>${formatUsd(t.costUsd)}/${escapeHtml(t.unitLabel)}</strong></span>`
      )
      .join("");

    updateSimulateHint();
  } catch (err) {
    els.tariffsBar.innerHTML = `<span class="muted">No se pudo cargar el tarifario</span>`;
  }
}

function updateSearchPlaceholder() {
  const placeholders = {
    id: "Ej. 1",
    documentNumber: "Ej. 06123456-3",
    msisdn: "Ej. 50370001111",
  };
  els.searchValue.placeholder = placeholders[els.searchMode.value] || "";
}

async function fetchCustomer(mode, rawValue) {
  const value = rawValue.trim();
  if (!value) {
    showSearchError("Ingresa un valor para consultar.");
    return;
  }

  hideSearchError();

  let url;
  if (mode === "id") {
    if (!/^\d+$/.test(value)) {
      showSearchError("El ID de cliente debe ser un número entero.");
      return;
    }
    url = `/api/customers/${encodeURIComponent(value)}`;
  } else if (mode === "documentNumber") {
    url = `/api/customers?documentNumber=${encodeURIComponent(value)}`;
  } else {
    url = `/api/customers?msisdn=${encodeURIComponent(value)}`;
  }

  try {
    const customer = await apiRequest(url);
    state.customer = customer;

    let defaultLine = null;
    if (mode === "msisdn") {
      defaultLine = customer.lines.find((l) => l.msisdn === value) || null;
    }
    if (!defaultLine && state.selectedMsisdn) {
      defaultLine = customer.lines.find((l) => l.msisdn === state.selectedMsisdn) || null;
    }
    if (!defaultLine) {
      defaultLine = customer.lines.find((l) => l.primary) || customer.lines[0] || null;
    }

    state.selectedMsisdn = defaultLine ? defaultLine.msisdn : null;
    clearFeedbacks();
    renderCustomer();

    if (state.selectedMsisdn) {
      await loadLineHistory(state.selectedMsisdn);
    }
  } catch (err) {
    showSearchError(err.message);
  }
}

async function refreshCurrentCustomer() {
  if (!state.customer) return;
  const customer = await apiRequest(`/api/customers/${state.customer.id}`);
  state.customer = customer;
  renderCustomer();
}

function showSearchError(message) {
  els.searchError.textContent = message;
  els.searchError.classList.remove("hidden");
}

function hideSearchError() {
  els.searchError.textContent = "";
  els.searchError.classList.add("hidden");
}

function clearFeedbacks() {
  els.rechargeFeedback.classList.add("hidden");
  els.simulateFeedback.classList.add("hidden");
}

function getSelectedLine() {
  if (!state.customer || !state.selectedMsisdn) return null;
  return state.customer.lines.find((l) => l.msisdn === state.selectedMsisdn) || null;
}

function renderCustomer() {
  const c = state.customer;
  if (!c) {
    els.emptyState.classList.remove("hidden");
    els.workspace.classList.add("hidden");
    return;
  }

  els.emptyState.classList.add("hidden");
  els.workspace.classList.remove("hidden");

  els.customerName.textContent = c.fullName;
  els.customerId.textContent = c.id;
  els.customerDoc.textContent = c.documentNumber;
  els.customerEmail.textContent = c.email;
  els.customerStatus.textContent = c.status;
  els.customerStatus.className = statusBadgeClass(c.status);

  els.linesGrid.innerHTML = c.lines
    .map((line) => {
      const selected = line.msisdn === state.selectedMsisdn;
      const balanceHtml = line.balance
        ? `
          <div class="line-balances">
            <div>
              <span class="metric-label">Saldo USD</span>
              <span class="metric-value">${formatUsd(line.balance.balanceUsd)}</span>
            </div>
            <div>
              <span class="metric-label">Paquete datos</span>
              <span class="metric-value">${formatMb(line.balance.dataMb)}</span>
              ${formatGbSub(line.balance.dataMb) ? `<span class="metric-sub">${formatGbSub(line.balance.dataMb)}</span>` : ""}
            </div>
          </div>`
        : `<div class="no-balance">Sin registro de saldo en line_balances</div>`;

      return `
        <button type="button" class="line-card ${selected ? "selected" : ""}" data-msisdn="${escapeHtml(line.msisdn)}">
          <div class="line-card-top">
            <span class="line-msisdn">${escapeHtml(line.msisdn)}</span>
            <div class="line-tags">
              ${line.primary ? `<span class="badge badge-neutral">Principal</span>` : ""}
              <span class="${statusBadgeClass(line.lineStatus)}">${escapeHtml(line.lineStatus)}</span>
            </div>
          </div>
          ${balanceHtml}
        </button>`;
    })
    .join("");

  if (state.selectedMsisdn) {
    els.lineWorkspace.classList.remove("hidden");
    els.rechargeMsisdn.textContent = state.selectedMsisdn;
    els.simulateMsisdn.textContent = state.selectedMsisdn;
    updateRechargeHint();
    updateSimulateHint();
  } else {
    els.lineWorkspace.classList.add("hidden");
  }
}

function updateRechargeHint() {
  const type = els.rechargeType.value;
  const val = Number(els.rechargeAmount.value);

  if (type === "BALANCE_USD") {
    els.rechargeAmountLabel.textContent = "Monto (USD)";
    els.rechargeAmount.step = "0.01";
    els.rechargeAmount.placeholder = "Ej. 5.00";
    els.rechargeHint.textContent =
      val > 0 ? `Se acreditarán ${formatUsd(val)} al saldo.` : "Acredita saldo monetario en dólares.";
  } else if (type === "DATA_MB") {
    els.rechargeAmountLabel.textContent = "Cantidad (MB)";
    els.rechargeAmount.step = "1";
    els.rechargeAmount.placeholder = "Ej. 500";
    els.rechargeHint.textContent =
      val > 0 ? `Se acreditarán ${formatMb(Math.trunc(val))} al paquete.` : "Acredita megabytes directos.";
  } else {
    els.rechargeAmountLabel.textContent = "Cantidad (GB)";
    els.rechargeAmount.step = "0.5";
    els.rechargeAmount.placeholder = "Ej. 2";
    const mb = val > 0 ? Math.trunc(val * 1024) : 0;
    els.rechargeHint.textContent =
      val > 0
        ? `Equivale a ${formatMb(mb)} (1 GB = 1024 MB).`
        : "Conversión binaria: 1 GB = 1024 MB.";
  }
}

function updateSimulateHint() {
  const type = els.simulateType.value;
  const qty = Number(els.simulateQuantity.value);
  const tariff = state.tariffs[type];
  const line = getSelectedLine();

  if (type === "CALL_MIN") {
    els.simulateQuantityLabel.textContent = "Cantidad (minutos)";
    els.simulateQuantity.step = "1";
    els.simulateQuantity.placeholder = "Ej. 3";
  } else if (type === "SMS") {
    els.simulateQuantityLabel.textContent = "Cantidad (SMS)";
    els.simulateQuantity.step = "1";
    els.simulateQuantity.placeholder = "Ej. 5";
  } else {
    els.simulateQuantityLabel.textContent = "Cantidad (MB)";
    els.simulateQuantity.step = "1";
    els.simulateQuantity.placeholder = "Ej. 150";
  }

  if (!tariff) {
    els.simulateHint.textContent = "";
    return;
  }

  if (!(qty > 0)) {
    els.simulateHint.textContent = `Tarifa activa: ${formatUsd(tariff.costUsd)} por ${tariff.unitLabel}.`;
    return;
  }

  if (type === "NAVIGATION_MB" && line?.balance) {
    const pkg = Number(line.balance.dataMb);
    const fromPkg = Math.min(pkg, Math.trunc(qty));
    const excess = Math.max(0, Math.trunc(qty) - fromPkg);
    const estimated = excess * Number(tariff.costUsd);
    els.simulateHint.textContent =
      excess > 0
        ? `Del paquete: ${fromPkg} MB · Excedente: ${excess} MB (${formatUsd(estimated)}).`
        : `Cubierto por el paquete disponible (${fromPkg} MB · $0.00).`;
  } else {
    const estimated = qty * Number(tariff.costUsd);
    els.simulateHint.textContent = `Cargo estimado: ${formatUsd(estimated)} (${formatUsd(tariff.costUsd)}/${tariff.unitLabel}).`;
  }
}

async function handleRechargeSubmit(event) {
  event.preventDefault();
  if (!state.selectedMsisdn) return;

  const rechargeType = els.rechargeType.value;
  const raw = els.rechargeAmount.value.trim();
  if (raw === "") {
    renderErrorFeedback(els.rechargeFeedback, "Ingresa un monto o cantidad.");
    return;
  }

  els.rechargeSubmit.disabled = true;
  try {
    const result = await apiRequest(`/api/lines/${encodeURIComponent(state.selectedMsisdn)}/recharges`, {
      method: "POST",
      body: JSON.stringify({ rechargeType, amountInput: Number(raw) }),
    });

    els.rechargeFeedback.className = "feedback feedback-ok";
    els.rechargeFeedback.innerHTML = `
      <div class="feedback-title">
        <span>Recarga aplicada</span>
        <span class="mono">#${escapeHtml(result.operationId)}</span>
      </div>
      <div class="feedback-details">
        <span>Acreditado USD: <strong>${formatUsd(result.convertedUsd)}</strong></span>
        <span>Acreditado MB: <strong>${formatMb(result.convertedMb)}</strong></span>
        <span>Saldo resultante: <strong>${formatUsd(result.balanceUsd)}</strong></span>
        <span>Datos resultantes: <strong>${formatMb(result.dataMb)}</strong></span>
      </div>`;

    els.rechargeAmount.value = "";
    updateRechargeHint();
    await refreshCurrentCustomer();
    await loadLineHistory(state.selectedMsisdn);
  } catch (err) {
    renderErrorFeedback(els.rechargeFeedback, `${err.status ? `HTTP ${err.status} — ` : ""}${err.message}`);
  } finally {
    els.rechargeSubmit.disabled = false;
  }
}

async function handleSimulateSubmit(event) {
  event.preventDefault();
  if (!state.selectedMsisdn) return;

  const transactionType = els.simulateType.value;
  const raw = els.simulateQuantity.value.trim();
  if (raw === "") {
    renderErrorFeedback(els.simulateFeedback, "Ingresa una cantidad.");
    return;
  }

  els.simulateSubmit.disabled = true;
  try {
    const result = await apiRequest(
      `/api/lines/${encodeURIComponent(state.selectedMsisdn)}/transactions/simulate`,
      {
        method: "POST",
        body: JSON.stringify({ transactionType, quantity: Number(raw) }),
      }
    );

    const isRejected = result.status === "REJECTED";
    els.simulateFeedback.className = `feedback ${isRejected ? "feedback-warn" : "feedback-ok"}`;
    els.simulateFeedback.innerHTML = `
      <div class="feedback-title">
        <span>${isRejected ? `Consumo rechazado (${escapeHtml(result.failureReason || "REJECTED")})` : "Consumo completado"}</span>
        <span class="mono">#${escapeHtml(result.transactionId)}</span>
      </div>
      <div class="feedback-details">
        <span>Cobro USD: <strong>${formatUsd(result.chargedUsd)}</strong></span>
        <span>Datos consumidos: <strong>${formatMb(result.dataMbConsumed)}</strong></span>
        <span>Saldo resultante: <strong>${formatUsd(result.balanceUsd)}</strong></span>
        <span>Datos resultantes: <strong>${formatMb(result.dataMb)}</strong></span>
      </div>`;

    els.simulateQuantity.value = "";
    updateSimulateHint();
    await refreshCurrentCustomer();
    await loadLineHistory(state.selectedMsisdn);
  } catch (err) {
    renderErrorFeedback(els.simulateFeedback, `${err.status ? `HTTP ${err.status} — ` : ""}${err.message}`);
  } finally {
    els.simulateSubmit.disabled = false;
  }
}

function renderErrorFeedback(container, message) {
  container.className = "feedback feedback-error";
  container.textContent = message;
}

async function loadLineHistory(msisdn) {
  try {
    const [transactions, recharges] = await Promise.all([
      apiRequest(`/api/lines/${encodeURIComponent(msisdn)}/transactions`),
      apiRequest(`/api/lines/${encodeURIComponent(msisdn)}/recharges`),
    ]);

    els.txCount.textContent = transactions.length;
    els.rcCount.textContent = recharges.length;

    if (transactions.length === 0) {
      els.txTbody.innerHTML = `<tr><td colspan="8" class="table-empty">Sin transacciones registradas para esta línea.</td></tr>`;
    } else {
      els.txTbody.innerHTML = transactions
        .map((tx) => {
          const id = tx.transactionId ?? tx.id;
          return `
            <tr>
              <td class="mono">${escapeHtml(id)}</td>
              <td class="mono">${escapeHtml(tx.transactionType)}</td>
              <td class="num">${escapeHtml(tx.quantity)}</td>
              <td class="num">${formatUsd(tx.chargedUsd)}</td>
              <td class="num">${formatMb(tx.dataMbConsumed)}</td>
              <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
              <td class="mono muted">${escapeHtml(tx.failureReason || "—")}</td>
              <td class="mono muted">${formatDate(tx.createdAt)}</td>
            </tr>`;
        })
        .join("");
    }

    if (recharges.length === 0) {
      els.rcTbody.innerHTML = `<tr><td colspan="6" class="table-empty">Sin recargas registradas para esta línea.</td></tr>`;
    } else {
      els.rcTbody.innerHTML = recharges
        .map((rc) => {
          const id = rc.operationId ?? rc.id;
          return `
            <tr>
              <td class="mono">${escapeHtml(id)}</td>
              <td class="mono">${escapeHtml(rc.rechargeType)}</td>
              <td class="num">${escapeHtml(rc.amountInput)}</td>
              <td class="num">${formatUsd(rc.convertedUsd)}</td>
              <td class="num">${formatMb(rc.convertedMb)}</td>
              <td class="mono muted">${formatDate(rc.createdAt)}</td>
            </tr>`;
        })
        .join("");
    }
  } catch (err) {
    els.txTbody.innerHTML = `<tr><td colspan="8" class="table-empty">No se pudo cargar el historial: ${escapeHtml(err.message)}</td></tr>`;
    els.rcTbody.innerHTML = `<tr><td colspan="6" class="table-empty">No se pudo cargar el historial: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  els.tabTransactions.classList.toggle("hidden", tabName !== "transactions");
  els.tabRecharges.classList.toggle("hidden", tabName !== "recharges");
}

els.searchMode.addEventListener("change", updateSearchPlaceholder);

els.searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  fetchCustomer(els.searchMode.value, els.searchValue.value);
});

document.querySelectorAll(".link-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    els.searchMode.value = btn.dataset.mode;
    els.searchValue.value = btn.dataset.value;
    updateSearchPlaceholder();
    fetchCustomer(btn.dataset.mode, btn.dataset.value);
  });
});

els.linesGrid.addEventListener("click", async (e) => {
  const card = e.target.closest(".line-card");
  if (!card) return;
  const msisdn = card.dataset.msisdn;
  if (!msisdn || msisdn === state.selectedMsisdn) return;
  state.selectedMsisdn = msisdn;
  clearFeedbacks();
  renderCustomer();
  await loadLineHistory(msisdn);
});

els.rechargeType.addEventListener("change", updateRechargeHint);
els.rechargeAmount.addEventListener("input", updateRechargeHint);
els.rechargeForm.addEventListener("submit", handleRechargeSubmit);

els.simulateType.addEventListener("change", updateSimulateHint);
els.simulateQuantity.addEventListener("input", updateSimulateHint);
els.simulateForm.addEventListener("submit", handleSimulateSubmit);

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

els.refreshHistory.addEventListener("click", async () => {
  if (!state.selectedMsisdn) return;
  await refreshCurrentCustomer();
  await loadLineHistory(state.selectedMsisdn);
});

updateSearchPlaceholder();
updateRechargeHint();
loadTariffs();