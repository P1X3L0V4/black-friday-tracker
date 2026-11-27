const STORAGE_KEY = "bf2026_empty_shopping_list_v1";
const VIEW_MODE_KEY = "bf2026_empty_view_mode_v1";

const DEFAULT_PRODUCTS = [];

let products = loadLocalBackup();
let activeCategory = "Wszystkie";
let viewMode = localStorage.getItem(VIEW_MODE_KEY) === "horizontal" ? "horizontal" : "vertical";
let usingFileServer = false;
let fileHandle = null;

// DOM elements
const gridEl = document.getElementById("products-grid");
const emptyEl = document.getElementById("empty-state");
const categoryPillsEl = document.getElementById("category-pills");
const searchInput = document.getElementById("search-input");
const statusFilter = document.getElementById("status-filter");
const sortSelect = document.getElementById("sort-select");

const statTotalEl = document.getElementById("stat-total");
const statDealsEl = document.getElementById("stat-deals");
const statBoughtEl = document.getElementById("stat-bought");

// Modal elements
const modalEl = document.getElementById("product-modal");
const modalTitleEl = document.getElementById("modal-title");
const formEl = document.getElementById("product-form");
const fieldId = document.getElementById("field-id");
const fieldName = document.getElementById("field-name");
const fieldCategory = document.getElementById("field-category");
const fieldVariant = document.getElementById("field-variant");
const fieldBestUrl = document.getElementById("field-best-url");
const fieldManufacturerUrl = document.getElementById("field-manufacturer-url");
const fieldImageUrl = document.getElementById("field-image-url");
const fieldCeneo = document.getElementById("field-ceneo");
const fieldAllegro = document.getElementById("field-allegro");
const fieldAmazon = document.getElementById("field-amazon");
const fieldTarget = document.getElementById("field-target");
const fieldCurrent = document.getElementById("field-current");
const fieldStatus = document.getElementById("field-status");
const computedAvgPreview = document.getElementById("computed-avg-preview");

const storageStatusEl = document.getElementById("storage-status");
const btnConnectFile = document.getElementById("btn-connect-file");

function updateStorageStatus(text) {
  if (storageStatusEl) {
    storageStatusEl.textContent = text;
  }
}

function loadLocalBackup() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function initProductsFromFile() {
  if (window.location.protocol.startsWith("http")) {
    try {
      const res = await fetch("/api/products", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          usingFileServer = true;
          products = data;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
          updateStorageStatus("Zapis automatyczny do pliku: products.json");
          render();
          return;
        }
      }
    } catch {
      // Fallback poniżej
    }
  }

  if (btnConnectFile && typeof window.showOpenFilePicker === "function") {
    btnConnectFile.classList.remove("hidden");
  }
  updateStorageStatus("Zapis w pamięci przeglądarki (kliknij „Podłącz plik products.json” obok)");
}

async function saveProducts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
  if (usingFileServer) {
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(products)
      });
      if (res.ok) {
        updateStorageStatus("Zapisano automatycznie w pliku: products.json");
      }
    } catch {
      updateStorageStatus("Błąd zapisu do products.json (zapisano kopię w pamięci przeglądarki)");
    }
    return;
  }

  if (fileHandle) {
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(products, null, 2) + "\n");
      await writable.close();
      updateStorageStatus(`Zapisano automatycznie w pliku: ${fileHandle.name}`);
    } catch {
      updateStorageStatus("Brak uprawnień do zapisu pliku (zapisano kopię w pamięci przeglądarki)");
    }
  }
}

if (btnConnectFile) {
  btnConnectFile.addEventListener("click", async () => {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: "Plik JSON", accept: { "application/json": [".json"] } }]
      });
      const file = await handle.getFile();
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        alert("Wybrany plik nie zawiera listy produktów JSON.");
        return;
      }
      fileHandle = handle;
      products = parsed;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
      btnConnectFile.classList.add("hidden");
      updateStorageStatus(`Podłączono plik: ${fileHandle.name} (zapis automatyczny)`);
      render();
    } catch (err) {
      if (err && err.name !== "AbortError") {
        alert("Nie udało się podłączyć pliku.");
      }
    }
  });
}

function calcAvgPrice(prices, fallbackAvg = null) {
  const vals = [prices?.ceneo, prices?.allegro, prices?.amazon]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (vals.length === 0) {
    const fb = Number(fallbackAvg);
    return Number.isFinite(fb) && fb > 0 ? Math.round(fb) : 0;
  }
  return Math.round(vals.reduce((sum, v) => sum + v, 0) / vals.length);
}

function formatPln(val) {
  if (val === null || val === undefined || val === "" || Number.isNaN(Number(val))) {
    return "—";
  }
  const num = Math.round(Number(val) * 100) / 100;
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return `${num.toLocaleString("pl-PL", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2
  })} zł`;
}

function calcDefaultTarget(avg) {
  return avg > 0 ? Math.round(avg * 0.6) : null;
}

function calcDiscountInfo(product) {
  const avg = calcAvgPrice(product.prices, product.avgPrice);
  const curr = Number(product.currentPrice);
  if (!avg || !Number.isFinite(curr) || curr <= 0) {
    return { hasCurrent: false, diffPct: 0, diffPln: 0, isDeal: false };
  }
  const diffPln = avg - curr;
  const diffPct = Math.round((diffPln / avg) * 100);
  const target = product.targetPrice || calcDefaultTarget(avg);
  const hitsTarget = target ? curr <= Number(target) : false;
  return {
    hasCurrent: true,
    diffPct,
    diffPln,
    isDeal: diffPct >= 40 || hitsTarget
  };
}

function renderStats() {
  const total = products.length;
  const deals = products.filter((p) => calcDiscountInfo(p).isDeal).length;
  const bought = products.filter((p) => p.status === "bought").length;

  statTotalEl.textContent = String(total);
  statDealsEl.textContent = String(deals);
  statBoughtEl.textContent = String(bought);
}

function renderCategories() {
  const counts = new Map();
  counts.set("Wszystkie", products.length);
  for (const p of products) {
    const cat = (p.category || "Inne").trim();
    counts.set(cat, (counts.get(cat) || 0) + 1);
  }

  if (!counts.has(activeCategory)) {
    activeCategory = "Wszystkie";
  }

  categoryPillsEl.innerHTML = "";
  for (const [cat, count] of counts.entries()) {
    const btn = document.createElement("button");
    btn.className = `pill ${cat === activeCategory ? "active" : ""}`;
    btn.textContent = `${cat} (${count})`;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      render();
    });
    categoryPillsEl.appendChild(btn);
  }
}

function getFilteredProducts() {
  const q = searchInput.value.trim().toLowerCase();
  const statusVal = statusFilter.value;
  const sortVal = sortSelect.value;

  const filtered = products.filter((p) => {
    const cat = (p.category || "Inne").trim();
    if (activeCategory !== "Wszystkie" && cat !== activeCategory) return false;
    if (statusVal !== "all" && p.status !== statusVal) return false;
    if (q) {
      const hay = `${p.name} ${p.category} ${p.variant || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortVal === "deal-desc") {
    filtered.sort((a, b) => calcDiscountInfo(b).diffPct - calcDiscountInfo(a).diffPct);
  } else if (sortVal === "avg-asc") {
    filtered.sort((a, b) => calcAvgPrice(a.prices, a.avgPrice) - calcAvgPrice(b.prices, b.avgPrice));
  } else if (sortVal === "avg-desc") {
    filtered.sort((a, b) => calcAvgPrice(b.prices, b.avgPrice) - calcAvgPrice(a.prices, a.avgPrice));
  } else if (sortVal === "name-asc") {
    filtered.sort((a, b) => a.name.localeCompare(b.name, "pl"));
  }

  return filtered;
}

function statusLabel(status) {
  if (status === "bought") return "Kupione";
  if (status === "skipped") return "Odłożone";
  return "Szukam";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function normalizeUrl(raw) {
  const val = String(raw ?? "").trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  return `https://${val}`;
}

function buildPepperQuery(product) {
  if (product.pepperQuery && String(product.pepperQuery).trim()) {
    return String(product.pepperQuery).trim();
  }
  const cleaned = String(product.name || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}\s.-]+/gu, " ")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.slice(0, 3).join(" ");
}

function buildSearchLinks(product) {
  const q = encodeURIComponent(product.name || "");
  const pepperQ = buildPepperQuery(product);
  return {
    ceneo: `https://www.ceneo.pl/;szukaj-${q}`,
    allegro: `https://allegro.pl/listing?string=${q}`,
    amazon: `https://www.amazon.pl/s?k=${q}`,
    ggdeals: `https://gg.deals/games/?title=${q}`,
    pepper: `https://www.pepper.pl/search?q=${encodeURIComponent(pepperQ)}`,
    pepperQ
  };
}

function isSoftwareOrGame(product) {
  const cat = (product.category || "").toLowerCase();
  return cat.includes("gaming") || cat.includes("gry") || cat.includes("software");
}

const CATEGORY_ICONS = {
  "smart home": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-5.5h-5V21H4a1 1 0 0 1-1-1v-9.5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="12" cy="10.5" r="1.6" fill="#38bdf8"/>
  </svg>`,
  "elektronika": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" fill="rgba(56,189,248,0.12)" stroke="currentColor" stroke-width="1.5"/>
    <rect x="9.5" y="9.5" width="5" height="5" rx="1" stroke="#38bdf8" stroke-width="1.4"/>
    <path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  "audio": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
    <rect x="3" y="13" width="4" height="7" rx="1.5" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="1.4"/>
    <rect x="17" y="13" width="4" height="7" rx="1.5" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="1.4"/>
  </svg>`,
  "komputery": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="12" rx="2" fill="rgba(56,189,248,0.12)" stroke="currentColor" stroke-width="1.5"/>
    <path d="M8.5 20h7M12 16.5V20" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  "gaming": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2.5" y="7" width="19" height="10" rx="4" fill="rgba(56,189,248,0.12)" stroke="currentColor" stroke-width="1.5"/>
    <path d="M7.5 10v4m-2-2h4" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="15.5" cy="11" r="1" fill="#f472b6"/>
    <circle cx="17.5" cy="13" r="1" fill="#38bdf8"/>
  </svg>`,
  "software": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" stroke-width="1.5"/>
    <path d="M9 10l-2.5 2.5L9 15m6-5l2.5 2.5L15 15m-2-6l-2 7" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  "dom": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 11V7.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V11" stroke="currentColor" stroke-width="1.5"/>
    <path d="M3 11h18v5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16v-5z" fill="rgba(56,189,248,0.14)" stroke="currentColor" stroke-width="1.5"/>
    <path d="M6 17.5V20m12-2.5V20" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  "motoryzacja": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 13l2-5.5A2 2 0 0 1 7.9 6h8.2a2 2 0 0 1 1.9 1.5L20 13v5h-2v-1.5H6V18H4v-5z" fill="rgba(56,189,248,0.12)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="7.5" cy="13.5" r="1.2" fill="#38bdf8"/>
    <circle cx="16.5" cy="13.5" r="1.2" fill="#38bdf8"/>
  </svg>`,
  "spożywcze": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 9h10v6a5 5 0 0 1-10 0V9z" fill="rgba(56,189,248,0.14)" stroke="currentColor" stroke-width="1.5"/>
    <path d="M15 10h2a2 2 0 0 1 0 4h-2" stroke="currentColor" stroke-width="1.5"/>
    <path d="M8 5c0-1 .8-1.5.8-2.5M12 5c0-1 .8-1.5.8-2.5" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M4 20h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,
  "książki": `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z" fill="rgba(56,189,248,0.12)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M8 7.5h8M8 11h6" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`
};

function getProductGraphicSvg(product) {
  const cat = String(product.category || "").trim().toLowerCase();
  if (CATEGORY_ICONS[cat]) {
    return CATEGORY_ICONS[cat];
  }

  return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 7.5L12 3l8 4.5v9L12 21l-8-4.5v-9z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="currentColor" stroke-width="1.3"/>
  </svg>`;
}

function renderThumbHtml(product) {
  const safeImg = normalizeUrl(product.imageUrl);
  if (safeImg) {
    return `<div class="product-thumb"><img src="${escapeHtml(safeImg)}" alt="${escapeHtml(product.name)}" loading="lazy" /></div>`;
  }
  return `<div class="product-thumb">${getProductGraphicSvg(product)}</div>`;
}

function getBuyUrl(product, links) {
  const explicit = normalizeUrl(product.bestUrl);
  if (explicit) return explicit;
  const entries = [
    ["ceneo", Number(product.prices?.ceneo)],
    ["allegro", Number(product.prices?.allegro)],
    ["amazon", Number(product.prices?.amazon)]
  ].filter(([, val]) => Number.isFinite(val) && val > 0);
  if (entries.length > 0) {
    entries.sort((a, b) => a[1] - b[1]);
    return links[entries[0][0]];
  }
  return normalizeUrl(product.manufacturerUrl) || links.ceneo;
}

function renderProducts() {
  const list = getFilteredProducts();
  gridEl.innerHTML = "";

  const emptyTextEl = document.getElementById("empty-state-text");
  const btnEmptyAdd = document.getElementById("btn-empty-add");
  const btnEmptyHelp = document.getElementById("btn-empty-help");
  const btnResetFilters = document.getElementById("btn-reset-filters");

  if (list.length === 0) {
    const isCompletelyEmpty = products.length === 0;
    if (emptyTextEl) {
      emptyTextEl.textContent = isCompletelyEmpty
        ? "Twoja lista Black Friday 2026 jest jeszcze pusta."
        : "Brak produktów spełniających wybrane kryteria.";
    }
    if (btnEmptyAdd) btnEmptyAdd.classList.toggle("hidden", !isCompletelyEmpty);
    if (btnEmptyHelp) btnEmptyHelp.classList.toggle("hidden", !isCompletelyEmpty);
    if (btnResetFilters) btnResetFilters.classList.toggle("hidden", isCompletelyEmpty);
    emptyEl.classList.remove("hidden");
    return;
  }
  emptyEl.classList.add("hidden");

  for (const p of list) {
    const avg = calcAvgPrice(p.prices, p.avgPrice);
    const target = p.targetPrice || calcDefaultTarget(avg);
    const deal = calcDiscountInfo(p);
    const links = buildSearchLinks(p);
    const buyUrl = getBuyUrl(p, links);

    const card = document.createElement("article");
    card.className = "product-card";
    if (deal.isDeal) card.classList.add("is-deal");
    if (p.status === "bought") card.classList.add("is-bought");

    let dealPillHtml = "";
    if (deal.hasCurrent) {
      if (deal.diffPln > 0) {
        dealPillHtml = `<span class="deal-pill deal-good">-${deal.diffPct}% (-${formatPln(deal.diffPln)})</span>`;
      } else if (deal.diffPln < 0) {
        dealPillHtml = `<span class="deal-pill deal-bad">+${Math.abs(deal.diffPct)}%</span>`;
      } else {
        dealPillHtml = `<span class="deal-pill deal-neutral">= średnia</span>`;
      }
    }

    const statusBadgeHtml =
      p.status === "watching"
        ? ""
        : `<span class="status-badge status-${escapeHtml(p.status)}">${statusLabel(p.status)}</span>`;

    card.innerHTML = `
      <div class="card-group-info">
        <div class="card-top">
          <span class="category-tag">${escapeHtml(p.category || "Inne")}</span>
          ${statusBadgeHtml}
        </div>
        <div class="product-header-row">
          ${renderThumbHtml(p)}
          <div class="product-info">
            <h3 class="product-title">${escapeHtml(p.name)}</h3>
            ${p.variant ? `<p class="product-variant">${escapeHtml(p.variant)}</p>` : ""}
          </div>
        </div>
      </div>

      <a class="current-deal-banner ${deal.isDeal ? "is-deal-banner" : ""}" href="${escapeHtml(buyUrl)}" target="_blank" rel="noopener noreferrer" title="Otwórz ofertę zakupu">
        <div class="current-deal-main">
          <span class="current-deal-label">Obecna ↗</span>
          <strong class="current-deal-price ${deal.isDeal ? "is-deal-price" : ""}">${formatPln(p.currentPrice)}</strong>
        </div>
        ${dealPillHtml}
      </a>

      <div class="card-group-prices">
        <div class="sources-box">
          <div class="source-item">
            <span class="source-name">Ceneo</span>
            <span class="source-price">${formatPln(p.prices?.ceneo)}</span>
          </div>
          <div class="source-item">
            <span class="source-name">Allegro</span>
            <span class="source-price">${formatPln(p.prices?.allegro)}</span>
          </div>
          <div class="source-item">
            <span class="source-name">Amazon.pl</span>
            <span class="source-price">${formatPln(p.prices?.amazon)}</span>
          </div>
        </div>

        <div class="price-summary price-summary-two">
          <div class="price-col">
            <span class="avg-label">Średnia (rok)</span>
            <span class="avg-value">${formatPln(avg)}</span>
          </div>
          <div class="price-col price-col-right">
            <span class="avg-label">Cel (-40%)</span>
            <span class="target-value">${target ? `≤ ${formatPln(target)}` : "—"}</span>
          </div>
        </div>

        <div class="bf-input-row">
          <div class="bf-input-wrap">
            <label for="curr-${escapeHtml(p.id)}" class="avg-label" style="margin:0;">Zmień obecną:</label>
            <input
              id="curr-${escapeHtml(p.id)}"
              type="number"
              min="0"
              step="0.01"
              placeholder="zł"
              value="${p.currentPrice ?? ""}"
              data-action="quick-price"
              data-id="${escapeHtml(p.id)}"
            />
          </div>
        </div>
      </div>

      <div class="card-group-actions">
        <div class="quick-links">
          ${p.manufacturerUrl ? `<a class="quick-link quick-link-brand" href="${escapeHtml(normalizeUrl(p.manufacturerUrl))}" target="_blank" rel="noopener noreferrer" title="Strona producenta">Prod.</a>` : ""}
          ${isSoftwareOrGame(p) ? `<a class="quick-link" href="${links.ggdeals}" target="_blank" rel="noopener noreferrer" title="Szukaj na gg.deals">GG</a>` : ""}
          <a class="quick-link quick-link-pepper" href="${links.pepper}" target="_blank" rel="noopener noreferrer" title="Szukaj na Pepper.pl (${escapeHtml(links.pepperQ)})">Pepper</a>
          <a class="quick-link" href="${links.ceneo}" target="_blank" rel="noopener noreferrer">Ceneo</a>
          <a class="quick-link" href="${links.allegro}" target="_blank" rel="noopener noreferrer">Allegro</a>
          <a class="quick-link" href="${links.amazon}" target="_blank" rel="noopener noreferrer">Amazon</a>
        </div>

        <div class="card-actions">
          <button class="btn btn-ghost btn-sm" data-action="toggle-bought" data-id="${escapeHtml(p.id)}">
            ${p.status === "bought" ? "Cofnij" : "Kupione"}
          </button>
          <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(p.id)}">Edytuj</button>
          <button class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(p.id)}">Usuń</button>
        </div>
      </div>
    `;

    gridEl.appendChild(card);
  }
}

function render() {
  renderStats();
  renderCategories();
  renderProducts();
}

// Modal helpers
function updateAvgPreview() {
  const avg = calcAvgPrice({
    ceneo: fieldCeneo.value,
    allegro: fieldAllegro.value,
    amazon: fieldAmazon.value
  });
  const autoTarget = calcDefaultTarget(avg);
  computedAvgPreview.textContent = avg > 0
    ? `Wyliczona średnia roczna: ${formatPln(avg)} · Cel BF (-40%): ${formatPln(autoTarget)}`
    : "Wyliczona średnia roczna: —";
  fieldTarget.placeholder = autoTarget ? `${autoTarget} (domyślnie -40%)` : "auto -40%";
}

function openModal(product = null) {
  if (product) {
    modalTitleEl.textContent = "Edytuj produkt";
    fieldId.value = product.id;
    fieldName.value = product.name;
    fieldCategory.value = product.category || "";
    fieldVariant.value = product.variant || "";
    fieldBestUrl.value = product.bestUrl || "";
    fieldManufacturerUrl.value = product.manufacturerUrl || "";
    fieldImageUrl.value = product.imageUrl || "";
    fieldCeneo.value = product.prices?.ceneo ?? "";
    fieldAllegro.value = product.prices?.allegro ?? "";
    fieldAmazon.value = product.prices?.amazon ?? "";
    fieldTarget.value = product.targetPrice ?? "";
    fieldCurrent.value = product.currentPrice ?? "";
    fieldStatus.value = product.status || "watching";
  } else {
    modalTitleEl.textContent = "Dodaj produkt";
    formEl.reset();
    fieldId.value = "";
    fieldStatus.value = "watching";
  }
  updateAvgPreview();
  modalEl.classList.remove("hidden");
  fieldName.focus();
}

function closeModal() {
  modalEl.classList.add("hidden");
}

// Event listeners
document.getElementById("btn-add-product").addEventListener("click", () => openModal());
document.getElementById("btn-close-modal").addEventListener("click", closeModal);
document.getElementById("btn-cancel-modal").addEventListener("click", closeModal);
document.getElementById("modal-backdrop").addEventListener("click", closeModal);

[fieldCeneo, fieldAllegro, fieldAmazon].forEach((input) => {
  input.addEventListener("input", updateAvgPreview);
});

formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const id = fieldId.value || `prod-${Date.now()}`;
  const toNumOrNull = (v) => (v !== "" && Number(v) > 0 ? Math.round(Number(v) * 100) / 100 : null);

  const prices = {
    ceneo: toNumOrNull(fieldCeneo.value),
    allegro: toNumOrNull(fieldAllegro.value),
    amazon: toNumOrNull(fieldAmazon.value)
  };
  const avg = calcAvgPrice(prices);

  const item = {
    id,
    name: fieldName.value.trim(),
    category: fieldCategory.value.trim() || "Inne",
    variant: fieldVariant.value.trim(),
    prices,
    targetPrice: toNumOrNull(fieldTarget.value) ?? calcDefaultTarget(avg),
    currentPrice: toNumOrNull(fieldCurrent.value),
    bestUrl: normalizeUrl(fieldBestUrl.value),
    manufacturerUrl: normalizeUrl(fieldManufacturerUrl.value),
    imageUrl: normalizeUrl(fieldImageUrl.value),
    status: fieldStatus.value
  };

  const existingIdx = products.findIndex((p) => p.id === id);
  if (existingIdx >= 0) {
    products[existingIdx] = item;
  } else {
    products.unshift(item);
  }

  saveProducts();
  closeModal();
  render();
});

const deleteModalEl = document.getElementById("delete-modal");
const deleteModalMessageEl = document.getElementById("delete-modal-message");
let pendingDeleteId = null;

function openDeleteModal(product) {
  pendingDeleteId = product.id;
  deleteModalMessageEl.innerHTML = `Czy na pewno chcesz usunąć produkt <strong>${escapeHtml(product.name)}</strong> z listy?`;
  deleteModalEl.classList.remove("hidden");
}

function closeDeleteModal() {
  pendingDeleteId = null;
  deleteModalEl.classList.add("hidden");
}

document.getElementById("btn-close-delete-modal").addEventListener("click", closeDeleteModal);
document.getElementById("btn-cancel-delete").addEventListener("click", closeDeleteModal);
document.getElementById("delete-modal-backdrop").addEventListener("click", closeDeleteModal);

document.getElementById("btn-confirm-delete").addEventListener("click", () => {
  if (!pendingDeleteId) return;
  const idx = products.findIndex((p) => p.id === pendingDeleteId);
  if (idx >= 0) {
    products.splice(idx, 1);
    saveProducts();
    render();
  }
  closeDeleteModal();
});

const helpModalEl = document.getElementById("help-modal");

function openHelpModal() {
  if (helpModalEl) helpModalEl.classList.remove("hidden");
}

function closeHelpModal() {
  if (helpModalEl) helpModalEl.classList.add("hidden");
}

document.getElementById("btn-help")?.addEventListener("click", openHelpModal);
document.getElementById("btn-empty-help")?.addEventListener("click", openHelpModal);
document.getElementById("btn-close-help-modal")?.addEventListener("click", closeHelpModal);
document.getElementById("btn-ok-help")?.addEventListener("click", closeHelpModal);
document.getElementById("help-modal-backdrop")?.addEventListener("click", closeHelpModal);
document.getElementById("btn-empty-add")?.addEventListener("click", () => openModal());

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (helpModalEl && !helpModalEl.classList.contains("hidden")) closeHelpModal();
    if (!deleteModalEl.classList.contains("hidden")) closeDeleteModal();
    if (!modalEl.classList.contains("hidden")) closeModal();
  }
});

gridEl.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  const idx = products.findIndex((p) => p.id === id);
  if (idx < 0) return;

  if (action === "edit") {
    openModal(products[idx]);
  } else if (action === "delete") {
    openDeleteModal(products[idx]);
  } else if (action === "toggle-bought") {
    products[idx].status = products[idx].status === "bought" ? "watching" : "bought";
    saveProducts();
    render();
  }
});

gridEl.addEventListener("change", (e) => {
  const input = e.target.closest("input[data-action='quick-price']");
  if (!input) return;
  const id = input.dataset.id;
  const idx = products.findIndex((p) => p.id === id);
  if (idx < 0) return;

  const val = input.value.trim();
  products[idx].currentPrice = val !== "" && Number(val) > 0 ? Math.round(Number(val) * 100) / 100 : null;
  saveProducts();
  render();
});

[searchInput, statusFilter, sortSelect].forEach((el) => {
  el.addEventListener("input", renderProducts);
  el.addEventListener("change", renderProducts);
});

document.getElementById("btn-reset-filters").addEventListener("click", () => {
  activeCategory = "Wszystkie";
  searchInput.value = "";
  statusFilter.value = "all";
  sortSelect.value = "default";
  render();
});

document.getElementById("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(products, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "black-friday-2026-lista.json";
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("input-import").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error("Invalid format");
    products = parsed;
    saveProducts();
    render();
  } catch {
    alert("Nie udało się zaimportować pliku JSON. Upewnij się, że format jest poprawny.");
  } finally {
    e.target.value = "";
  }
});

const btnViewVertical = document.getElementById("btn-view-vertical");
const btnViewHorizontal = document.getElementById("btn-view-horizontal");

function applyViewMode() {
  const isHorizontal = viewMode === "horizontal";
  gridEl.classList.toggle("view-horizontal", isHorizontal);
  btnViewVertical.classList.toggle("active", !isHorizontal);
  btnViewHorizontal.classList.toggle("active", isHorizontal);
}

btnViewVertical.addEventListener("click", () => {
  viewMode = "vertical";
  localStorage.setItem(VIEW_MODE_KEY, viewMode);
  applyViewMode();
});

btnViewHorizontal.addEventListener("click", () => {
  viewMode = "horizontal";
  localStorage.setItem(VIEW_MODE_KEY, viewMode);
  applyViewMode();
});

applyViewMode();
render();
initProductsFromFile();
