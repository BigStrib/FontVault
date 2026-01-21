// FontVault – clean, working build with:
// - open APIs (GWFH + Fontsource)
// - in-memory saved fonts (no localStorage)
// - copy via small icons only
// - confirm dialogs
// - scroll-to-top on font select
// - 10 fonts per batch + load more

const PER_PAGE = 10;

const APIS = {
  gwfh: "https://gwfh.mranftl.com/api/fonts",
  fontsource: "https://api.fontsource.org/v1/fonts"
};

let allFonts = [];
let filteredFonts = [];
let savedFonts = [];
let currentFont = null;
let currentSize = 64;
let renderedCount = 0;

const loadedGoogleFamilies = new Set();
const loadedFontsourceIds = new Set();
let confirmAction = null;
let modalFont = null;

// DOM references
const grid = document.getElementById("grid");
const fontCountEl = document.getElementById("font-count");

const previewTextInput = document.getElementById("preview-text");
const previewEl = document.getElementById("preview");
const currentFontEl = document.getElementById("current-font");
const sizeValueEl = document.getElementById("size-value");

const embedCard = document.getElementById("embed-card");
const selectedFontEl = document.getElementById("selected-font");
const codeHeadEl = document.getElementById("code-head");
const codeCssEl = document.getElementById("code-css");
const copyHeadEmbedBtn = document.getElementById("copy-head-embed");
const copyCssEmbedBtn = document.getElementById("copy-css-embed");

const searchEl = document.getElementById("search");
const categoryEl = document.getElementById("category");
const sourceEl = document.getElementById("source");

const saveInlineBtn = document.getElementById("save-inline");

const openSavedBtn = document.getElementById("open-saved");
const savedCountTop = document.getElementById("saved-count-top");
const savedCountDrawer = document.getElementById("saved-count-drawer");

const drawerOverlay = document.getElementById("drawer-overlay");
const drawer = document.getElementById("drawer");
const drawerClose = document.getElementById("drawer-close");
const savedList = document.getElementById("saved-list");

const importBtn = document.getElementById("import-btn");
const exportBtn = document.getElementById("export-btn");
const clearBtn = document.getElementById("clear-btn");
const importFile = document.getElementById("import-file");

const modalOverlay = document.getElementById("modal-overlay");
const modal = document.getElementById("modal");
const modalClose = document.getElementById("modal-close");
const modalTitle = document.getElementById("modal-title");
const modalPreview = document.getElementById("modal-preview");
const modalHead = document.getElementById("modal-head");
const modalCss = document.getElementById("modal-css");
const modalImport = document.getElementById("modal-import");
const modalRemove = document.getElementById("modal-remove");
const modalCopyAll = document.getElementById("modal-copy-all");
const copyHeadModalBtn = document.getElementById("copy-head-modal");
const copyCssModalBtn = document.getElementById("copy-css-modal");
const copyImportModalBtn = document.getElementById("copy-import-modal");

const confirmOverlay = document.getElementById("confirm-overlay");
const confirmBox = document.getElementById("confirm");
const confirmTitle = document.getElementById("confirm-title");
const confirmText = document.getElementById("confirm-text");
const confirmCancel = document.getElementById("confirm-cancel");
const confirmOk = document.getElementById("confirm-ok");

const toast = document.getElementById("toast");
const toastMsg = document.getElementById("toast-msg");

// Utility
function toastShow(msg) {
  toastMsg.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toast.classList.remove("show"), 2200);
}

function encodeFamilyForGoogleCSS(family) {
  return encodeURIComponent(family).replace(/%20/g, "+");
}

function normalizeFont(f) {
  return {
    family: String(f.family || "").trim(),
    category: String(f.category || "sans-serif").trim() || "sans-serif",
    source: f.source === "fontsource" ? "fontsource" : "google",
    id: String(f.id || "").trim()
  };
}

function uniqueByKey(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const k = keyFn(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

function isSameFont(a, b) {
  return a && b && a.source === b.source && a.family.toLowerCase() === b.family.toLowerCase();
}

function isSaved(font) {
  return savedFonts.some(s => isSameFont(s, font));
}

// Font CSS loading
function ensureFontCSS(font) {
  if (font.source === "google") {
    const key = font.family.toLowerCase();
    if (loadedGoogleFamilies.has(key)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeFamilyForGoogleCSS(font.family)}:wght@400;700&display=swap`;
    document.head.appendChild(link);
    loadedGoogleFamilies.add(key);
  } else {
    const key = font.id;
    if (!key || loadedFontsourceIds.has(key)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://cdn.jsdelivr.net/npm/@fontsource/${key}/index.css`;
    document.head.appendChild(link);
    loadedFontsourceIds.add(key);
  }
}

// Embed code
function getEmbedCode(font) {
  if (font.source === "google") {
    const head = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeFamilyForGoogleCSS(font.family)}:wght@400;700&display=swap">`;
    const css = `font-family: '${font.family}', sans-serif;`;
    const imp = `@import url('https://fonts.googleapis.com/css2?family=${encodeFamilyForGoogleCSS(font.family)}:wght@400;700&display=swap');`;
    return { head, css, imp };
  }
  const head = `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/${font.id}/index.css">`;
  const css = `font-family: '${font.family}', sans-serif;`;
  const imp = `@import url('https://cdn.jsdelivr.net/npm/@fontsource/${font.id}/index.css');`;
  return { head, css, imp };
}

// Confirm dialog
function openConfirm({ title, text, okText = "Confirm", onOk }) {
  confirmTitle.textContent = title;
  confirmText.textContent = text;
  confirmOk.innerHTML = `<i class="fa-solid fa-trash"></i> ${okText}`;
  confirmAction = onOk;
  confirmOverlay.classList.add("open");
  confirmBox.classList.add("open");
}
function closeConfirm() {
  confirmOverlay.classList.remove("open");
  confirmBox.classList.remove("open");
  confirmAction = null;
}

// Drawer
function openDrawer() {
  drawerOverlay.classList.add("open");
  drawer.classList.add("open");
  renderSavedList();
}
function closeDrawer() {
  drawerOverlay.classList.remove("open");
  drawer.classList.remove("open");
}

// Modal
function openModal(font) {
  modalFont = font;
  ensureFontCSS(font);
  const { head, css, imp } = getEmbedCode(font);
  modalTitle.textContent = font.family;
  modalPreview.textContent = previewTextInput.value || "The quick brown fox jumps over the lazy dog";
  modalPreview.style.fontFamily = `'${font.family}', sans-serif`;
  modalHead.textContent = head;
  modalCss.textContent = css;
  modalImport.textContent = imp;
  modalOverlay.classList.add("open");
  modal.classList.add("open");
}
function closeModal() {
  modalOverlay.classList.remove("open");
  modal.classList.remove("open");
  modalFont = null;
}

// Saved counters
function updateSavedCountsUI() {
  savedCountTop.textContent = String(savedFonts.length);
  savedCountDrawer.textContent = String(savedFonts.length);
}

// Save button for current font
function setSaveButtonsForCurrent() {
  const disabled = !currentFont;
  saveInlineBtn.disabled = disabled;
  if (!currentFont) {
    saveInlineBtn.innerHTML = `<i class="fa-regular fa-bookmark"></i> Save`;
    return;
  }
  const saved = isSaved(currentFont);
  saveInlineBtn.innerHTML = saved
    ? `<i class="fa-solid fa-bookmark"></i> Saved`
    : `<i class="fa-regular fa-bookmark"></i> Save`;
}

// Save logic
function toggleSave(font, { confirmIfRemoving = true } = {}) {
  const already = isSaved(font);
  if (already && confirmIfRemoving) {
    openConfirm({
      title: "Remove saved font?",
      text: `Are you sure you want to remove "${font.family}" from your saved list?`,
      okText: "Remove",
      onOk: () => {
        savedFonts = savedFonts.filter(s => !isSameFont(s, font));
        updateSavedCountsUI();
        setSaveButtonsForCurrent();
        updateBookmarkIconsInGrid();
        renderSavedList();
        closeConfirm();
        toastShow(`Removed: ${font.family}`);
      }
    });
    return;
  }
  if (already) {
    savedFonts = savedFonts.filter(s => !isSameFont(s, font));
    toastShow(`Removed: ${font.family}`);
  } else {
    savedFonts.push(font);
    toastShow(`Saved: ${font.family}`);
  }
  updateSavedCountsUI();
  setSaveButtonsForCurrent();
  updateBookmarkIconsInGrid();
  renderSavedList();
}

// Import/Export
function exportSaved() {
  if (savedFonts.length === 0) {
    toastShow("No saved fonts to export");
    return;
  }
  const payload = {
    app: "FontVault",
    version: 1,
    exportedAt: new Date().toISOString(),
    fonts: savedFonts
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fontvault-saved-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toastShow(`Exported ${savedFonts.length} font(s)`);
}

function importSavedFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const incoming = Array.isArray(data) ? data : data.fonts;
      if (!Array.isArray(incoming)) throw new Error("Invalid");
      const normalized = incoming
        .map(normalizeFont)
        .filter(f => f.family && f.source && (f.source !== "fontsource" || f.id));
      const merged = [...savedFonts];
      for (const f of normalized) {
        if (!merged.some(s => isSameFont(s, f))) merged.push(f);
      }
      savedFonts = merged;
      updateSavedCountsUI();
      setSaveButtonsForCurrent();
      updateBookmarkIconsInGrid();
      renderSavedList();
      toastShow(`Imported ${normalized.length} item(s)`);
    } catch {
      toastShow("Import failed: invalid JSON");
    }
  };
  reader.readAsText(file);
}

// Saved drawer list
function renderSavedList() {
  if (!drawer.classList.contains("open")) return;
  if (savedFonts.length === 0) {
    savedList.innerHTML = `
      <div class="saved-empty">
        <i class="fa-regular fa-bookmark"></i>
        <div style="font-weight:900; margin:8px 0 4px;">No saved fonts</div>
        <div>Save fonts with the bookmark icon, then export or import anytime.</div>
      </div>
    `;
    return;
  }
  savedFonts.slice(0, 25).forEach(ensureFontCSS);
  const sample = (previewTextInput.value || "The quick brown fox").slice(0, 34);
  savedList.innerHTML = savedFonts.map((f, idx) => `
    <div class="saved-item" data-idx="${idx}">
      <div class="saved-preview" style="font-family:'${escapeHtml(f.family)}',sans-serif">${escapeHtml(sample)}</div>
      <div class="saved-row">
        <div class="saved-name">${escapeHtml(f.family)}</div>
        <button class="saved-remove" title="Remove">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
  `).join("");
  savedList.querySelectorAll(".saved-item").forEach(item => {
    const idx = Number(item.dataset.idx);
    const font = savedFonts[idx];
    item.addEventListener("click", (e) => {
      const r = e.target.closest(".saved-remove");
      if (r) {
        e.stopPropagation();
        toggleSave(font, { confirmIfRemoving: true });
        return;
      }
      openModal(font);
    });
  });
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// Grid rendering
function getSample() {
  const t = previewTextInput.value.trim();
  if (!t) return "Abg";
  return t.length > 28 ? t.slice(0, 28) + "…" : t;
}

function updateBookmarkIconsInGrid() {
  document.querySelectorAll(".bookmark").forEach(btn => {
    const source = btn.dataset.source;
    const family = btn.dataset.family;
    const id = btn.dataset.id;
    const font = { source, family, id };
    const saved = isSaved(font);
    btn.classList.toggle("saved", saved);
    btn.innerHTML = saved
      ? `<i class="fa-solid fa-bookmark"></i>`
      : `<i class="fa-regular fa-bookmark"></i>`;
    btn.title = saved ? "Remove from saved" : "Save font";
  });
}

function renderNextPage() {
  const slice = filteredFonts.slice(renderedCount, renderedCount + PER_PAGE);
  if (slice.length === 0) return;
  const existingMore = document.getElementById("load-more");
  if (existingMore) existingMore.remove();
  for (const font of slice) {
    ensureFontCSS(font);
    const card = document.createElement("article");
    card.className = "font-card";
    if (currentFont && isSameFont(currentFont, font)) card.classList.add("active");
    const saved = isSaved(font);
    card.innerHTML = `
      <button class="bookmark ${saved ? "saved" : ""}"
              title="${saved ? "Remove from saved" : "Save font"}"
              data-family="${escapeHtml(font.family)}"
              data-source="${font.source}"
              data-id="${escapeHtml(font.id || "")}">
        ${saved ? `<i class="fa-solid fa-bookmark"></i>` : `<i class="fa-regular fa-bookmark"></i>`}
      </button>
      <div class="card-preview" style="font-family:'${escapeHtml(font.family)}',sans-serif">
        ${escapeHtml(getSample())}
      </div>
      <div class="card-info">
        <div class="card-name">${escapeHtml(font.family)}</div>
        <div class="tag">${escapeHtml(font.category)}</div>
      </div>
    `;
    card.addEventListener("click", (e) => {
      if (e.target.closest(".bookmark")) return;
      selectFont(font, card);
    });
    card.querySelector(".bookmark").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSave(font, { confirmIfRemoving: true });
    });
    grid.appendChild(card);
  }
  renderedCount += slice.length;
  if (renderedCount < filteredFonts.length) {
    const more = document.createElement("div");
    more.id = "load-more";
    more.innerHTML = `<button class="btn"><i class="fa-solid fa-angles-down"></i> Load more</button>`;
    more.querySelector("button").addEventListener("click", () => renderNextPage());
    grid.appendChild(more);
  }
}

function renderReset() {
  grid.innerHTML = "";
  renderedCount = 0;
  if (filteredFonts.length === 0) {
    grid.innerHTML = `<div class="no-results"><i class="fa-regular fa-face-frown"></i> No fonts found.</div>`;
    return;
  }
  renderNextPage();
}

// Selecting fonts
function selectFont(font, cardEl) {
  currentFont = font;
  ensureFontCSS(font);
  document.querySelectorAll(".font-card.active").forEach(n => n.classList.remove("active"));
  if (cardEl) cardEl.classList.add("active");
  previewEl.style.fontFamily = `'${font.family}', sans-serif`;
  currentFontEl.textContent = font.family;
  selectedFontEl.textContent = font.family;
  const { head, css } = getEmbedCode(font);
  codeHeadEl.textContent = head;
  codeCssEl.textContent = css;
  embedCard.classList.add("active");
  setSaveButtonsForCurrent();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Filters
function populateCategories() {
  const cats = uniqueByKey(allFonts.map(f => f.category), c => c)
    .filter(Boolean)
    .sort((a,b) => a.localeCompare(b));
  categoryEl.innerHTML = `<option value="">All categories</option>` +
    cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
}

function applyFilters() {
  const term = searchEl.value.trim().toLowerCase();
  const cat = categoryEl.value;
  const src = sourceEl.value;
  filteredFonts = allFonts.filter(f => {
    const okTerm = !term || f.family.toLowerCase().includes(term);
    const okCat = !cat || f.category === cat;
    const okSrc = !src || f.source === src;
    return okTerm && okCat && okSrc;
  });
  renderReset();
}

// Load fonts from open APIs
async function fetchJson(url) {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadFonts() {
  try {
    const results = await Promise.allSettled([
      fetchJson(APIS.gwfh),
      fetchJson(APIS.fontsource),
    ]);
    const gwfh = results[0].status === "fulfilled" ? results[0].value : null;
    const fontsource = results[1].status === "fulfilled" ? results[1].value : null;
    const fromGWFH = Array.isArray(gwfh) ? gwfh : (gwfh ? Object.values(gwfh) : []);
    const fromFontsource = Array.isArray(fontsource) ? fontsource : (fontsource ? Object.values(fontsource) : []);
    const gwfhFonts = fromGWFH
      .filter(f => f && f.family)
      .map(f => normalizeFont({
        family: f.family,
        category: f.category || "sans-serif",
        source: "google",
        id: f.family
      }));
    const fontsourceFonts = fromFontsource
      .filter(f => f && (f.family || f.id))
      .slice(0, 1800)
      .map(f => normalizeFont({
        family: f.family || String(f.id).replace(/-/g, " "),
        category: f.category || "sans-serif",
        source: "fontsource",
        id: f.id
      }))
      .filter(f => f.id);
    allFonts = uniqueByKey([...gwfhFonts, ...fontsourceFonts], f => `${f.source}:${f.family.toLowerCase()}`);
    allFonts.sort((a,b) => a.family.localeCompare(b.family));
    fontCountEl.textContent = String(allFonts.length);
    populateCategories();
    filteredFonts = allFonts;
    renderReset();
  } catch {
    grid.innerHTML = `<div class="no-results"><i class="fa-solid fa-triangle-exclamation"></i> Failed to load fonts. Try running via a local server.</div>`;
  }
}

// Events
function bindEvents() {
  // Preview text
  previewTextInput.addEventListener("input", () => {
    previewEl.textContent = previewTextInput.value || "The quick brown fox jumps over the lazy dog";
    document.querySelectorAll(".card-preview").forEach(el => el.textContent = getSample());
    if (drawer.classList.contains("open")) renderSavedList();
    if (modal.classList.contains("open")) {
      modalPreview.textContent = previewTextInput.value || "The quick brown fox jumps over the lazy dog";
    }
  });

  // Size
  document.getElementById("size-down").addEventListener("click", () => setSize(currentSize - 8));
  document.getElementById("size-up").addEventListener("click", () => setSize(currentSize + 8));
  function setSize(v) {
    currentSize = Math.max(24, Math.min(120, v));
    sizeValueEl.textContent = String(currentSize);
    previewEl.style.fontSize = currentSize + "px";
  }
  previewEl.style.fontSize = currentSize + "px";

  // Filters
  searchEl.addEventListener("input", applyFilters);
  categoryEl.addEventListener("change", applyFilters);
  sourceEl.addEventListener("change", applyFilters);

  // Save current
  saveInlineBtn.addEventListener("click", () => {
    if (!currentFont) return;
    toggleSave(currentFont, { confirmIfRemoving: true });
  });

  // Copy icons in embed panel
  copyHeadEmbedBtn.addEventListener("click", async () => {
    if (!currentFont) return;
    await navigator.clipboard.writeText(codeHeadEl.textContent);
    toastShow("HTML code copied");
  });
  copyCssEmbedBtn.addEventListener("click", async () => {
    if (!currentFont) return;
    await navigator.clipboard.writeText(codeCssEl.textContent);
    toastShow("CSS code copied");
  });

  // Drawer
  openSavedBtn.addEventListener("click", openDrawer);
  drawerClose.addEventListener("click", closeDrawer);
  drawerOverlay.addEventListener("click", closeDrawer);

  // Import/Export
  exportBtn.addEventListener("click", exportSaved);
  importBtn.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importSavedFile(file);
    importFile.value = "";
  });

  // Clear all
  clearBtn.addEventListener("click", () => {
    if (savedFonts.length === 0) return;
    openConfirm({
      title: "Clear all saved fonts?",
      text: `This will remove all ${savedFonts.length} saved font(s).`,
      okText: "Clear all",
      onOk: () => {
        savedFonts = [];
        updateSavedCountsUI();
        setSaveButtonsForCurrent();
        updateBookmarkIconsInGrid();
        renderSavedList();
        closeConfirm();
        toastShow("Saved fonts cleared");
      }
    });
  });

  // Modal
  modalClose.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", closeModal);

  copyHeadModalBtn.addEventListener("click", async () => {
    await navigator.clipboard.writeText(modalHead.textContent);
    toastShow("HTML code copied");
  });
  copyCssModalBtn.addEventListener("click", async () => {
    await navigator.clipboard.writeText(modalCss.textContent);
    toastShow("CSS code copied");
  });
  copyImportModalBtn.addEventListener("click", async () => {
    await navigator.clipboard.writeText(modalImport.textContent);
    toastShow("@import copied");
  });

  modalCopyAll.addEventListener("click", async () => {
    if (!modalFont) return;
    const { head, css } = getEmbedCode(modalFont);
    const txt = `<!-- 1) Put this in <head> -->\n${head}\n\n/* 2) Then use this in CSS */\n${css}`;
    await navigator.clipboard.writeText(txt);
    toastShow("All code copied");
  });

  modalRemove.addEventListener("click", () => {
    if (!modalFont) return;
    closeModal();
    toggleSave(modalFont, { confirmIfRemoving: true });
  });

  // Confirm events
  confirmCancel.addEventListener("click", closeConfirm);
  confirmOverlay.addEventListener("click", closeConfirm);
  confirmOk.addEventListener("click", () => {
    if (typeof confirmAction === "function") confirmAction();
    else closeConfirm();
  });
}

// Boot
(async function boot() {
  updateSavedCountsUI();
  bindEvents();
  await loadFonts();
})();