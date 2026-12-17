/* =========================================================
   HR DASHBOARD V2
   PARTICIPANT DASHBOARD MODULEfunction hrSelectAnswerCorrection
   File: HR-Dashboard/js/hr-dashboard.js
========================================================= */

"use strict";

let HR_DASHBOARD_PAGE_SIZE = 15;
let HR_DASHBOARD_PAGE = 1;


/* =========================================================
   01. DASHBOARD CONFIGURATION
/* =========================================================
   HR DASHBOARD V2
   PARTICIPANT DASHBOARD MODULEfunction hrSelectAnswerCorrection
   File: HR-Dashboard/js/hr-dashboard.js
========================================================= */

"use strict";


/* =========================================================
   01. DASHBOARD CONFIGURATION
========================================================= */

const HR_DASHBOARD_CONFIG = Object.freeze({

  REQUIRED_HEADERS: [
    "Waktu",
    "Token",
    "Employed ID",
    "Nama",
    "Total",
    "IQ Final",
    "Kategori IQ Final",
    "Score Math"
  ],

  DATE_FILTER_MODE: "local-date",

  PAGE_SIZE: 50,

  // Refresh otomatis tanpa mengganggu aktivitas HR.
  AUTO_REFRESH_INTERVAL_MS: 15000

});


/* =========================================================
   02. HEADER INDEX HELPER
========================================================= */

function hrDashboardHeaderIndex(name) {

  return HR_STATE.headers.indexOf(name);

}


/* =========================================================
   03. GET VALUE FROM ROW
========================================================= */

function hrDashboardValue(row, headerName) {

  const index = hrDashboardHeaderIndex(headerName);

  if (index < 0 || !Array.isArray(row)) {
    return "";
  }

  return row[index] ?? "";

}


/* =========================================================
   04. DATE PARSER
========================================================= */

/**
 * Convert a date value to a local YYYY-MM-DD string.
 * Handles common date display formats returned by Sheets.
 */

function hrDashboardGetDateKey(value) {

  if (!value) return "";

  const text = String(value).trim();

  /*
   * ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
   */
  const isoMatch = text.match(
    /^(\d{4})-(\d{2})-(\d{2})/
  );

  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  /*
   * Indonesian display format:
   * DD/MM/YYYY or DD-MM-YYYY
   */
  const indoMatch = text.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/
  );

  if (indoMatch) {

    const day = indoMatch[1].padStart(2, "0");
    const month = indoMatch[2].padStart(2, "0");
    const year = indoMatch[3];

    return `${year}-${month}-${day}`;

  }

  /*
   * Fallback for other valid date strings.
   */
  const date = new Date(text);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;

}



/* =========================================================
   04A. TABLE SORTING
   Sort is applied only to the currently filtered rows.
========================================================= */

let HR_DASHBOARD_SORT_STATE = {
  column: "",
  direction: "asc"
};

function hrDashboardResolveHeader(names) {
  const candidates = Array.isArray(names) ? names : [names];
  for (const name of candidates) {
    const index = HR_STATE.headers.indexOf(name);
    if (index >= 0) return index;
  }
  return -1;
}

function hrDashboardSortValue(row, headerName) {
  const index = hrDashboardResolveHeader([
    headerName,
    ...(headerName === "Employed ID"
      ? ["Employee ID", "ID Karyawan", "NIK Karyawan"]
      : [])
  ]);
  return index >= 0 && Array.isArray(row) ? (row[index] ?? "") : "";
}

function hrDashboardCompareValues(a, b, column) {
  const left = String(a ?? "").trim();
  const right = String(b ?? "").trim();

  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;

  if (column === "Waktu" || column === "Tanggal Tes") {
    const leftKey = hrDashboardGetDateKey(left);
    const rightKey = hrDashboardGetDateKey(right);
    if (leftKey && rightKey) return leftKey.localeCompare(rightKey);
  }

  if (["IQ Final", "IQ", "Score Math", "Total"].includes(column)) {
    const toNumber = value => {
      const normalized = String(value).replace(",", ".").replace(/[^\d.-]/g, "");
      const number = Number(normalized);
      return Number.isFinite(number) ? number : null;
    };
    const leftNumber = toNumber(left);
    const rightNumber = toNumber(right);
    if (leftNumber !== null && rightNumber !== null) {
      return leftNumber - rightNumber;
    }
  }

  // Urutan kategori IQ mengikuti hierarki CFIT 3B, bukan alfabet.
  if (
    column === "Kategori IQ Final" ||
    column === "Kategori IQ"
  ) {
    const categoryOrder = [
      "Mentally Retardation",
      "Borderline Defective",
      "Low Average",
      "Average",
      "High Average",
      "Superior",
      "Very Superior",
      "Genius"
    ];

    const leftRank = categoryOrder.findIndex(
      item => item.toLowerCase() === left.toLowerCase()
    );
    const rightRank = categoryOrder.findIndex(
      item => item.toLowerCase() === right.toLowerCase()
    );

    const normalizedLeft = leftRank < 0 ? categoryOrder.length : leftRank;
    const normalizedRight = rightRank < 0 ? categoryOrder.length : rightRank;

    return normalizedLeft - normalizedRight;
  }

  return left.localeCompare(right, "id", {
    numeric: true,
    sensitivity: "base"
  });
}

function hrDashboardGetSortedRows(rows) {
  const state = HR_DASHBOARD_SORT_STATE;
  if (!state.column) return rows.slice();

  const index = hrDashboardResolveHeader([
    state.column,
    ...(state.column === "Employed ID"
      ? ["Employee ID", "ID Karyawan", "NIK Karyawan"]
      : []),
    ...(state.column === "IQ Final" ? ["IQ"] : []),
    ...(state.column === "Kategori IQ Final" ? ["Kategori IQ"] : [])
  ]);

  if (index < 0) return rows.slice();

  const direction = state.direction === "desc" ? -1 : 1;
  return rows.slice().sort((a, b) =>
    hrDashboardCompareValues(a[index], b[index], state.column) * direction
  );
}

function hrDashboardUpdateSortIcons() {
  document.querySelectorAll("#participantTable .table-sort-button[data-sort]")
    .forEach(button => {
      const column = button.dataset.sort || "";
      const icon = button.querySelector(".sort-icon");
      const active = HR_DASHBOARD_SORT_STATE.column === column;
      const direction = active ? HR_DASHBOARD_SORT_STATE.direction : "";

      button.setAttribute(
        "aria-sort",
        active
          ? (direction === "desc" ? "descending" : "ascending")
          : "none"
      );

      if (icon) {
        icon.textContent = !active ? "↕" : (direction === "desc" ? "↓" : "↑");
      }
    });
}

function hrDashboardBindSorting() {
  document.querySelectorAll("#participantTable .table-sort-button[data-sort]")
    .forEach(button => {
      if (button.dataset.sortBound === "true") return;
      button.dataset.sortBound = "true";

      button.addEventListener("click", () => {
        const column = button.dataset.sort || "";
        if (!column) return;

        if (HR_DASHBOARD_SORT_STATE.column === column) {
          HR_DASHBOARD_SORT_STATE.direction =
            HR_DASHBOARD_SORT_STATE.direction === "asc" ? "desc" : "asc";
        } else {
          HR_DASHBOARD_SORT_STATE.column = column;
          HR_DASHBOARD_SORT_STATE.direction = "asc";
        }

        hrApplyDashboardFilters();
      });
    });

  hrDashboardUpdateSortIcons();
}


/* =========================================================
   05. LOAD DASHBOARD DATA
========================================================= */

// Mencegah request manual dan otomatis berjalan bersamaan.
let HR_DASHBOARD_LOAD_IN_PROGRESS = false;
let HR_DASHBOARD_AUTO_REFRESH_TIMER = null;

async function hrLoadDashboardData(options = {}) {
  const silent = options.silent === true;

  if (!HR_STATE.isAuthenticated || !HR_STATE.idToken) {

    hrNotify(
      "Silakan login terlebih dahulu.",
      "warning"
    );

    return;

  }

  if (HR_DASHBOARD_LOAD_IN_PROGRESS || HR_STATE.isLoading) {
    return false;
  }

  HR_DASHBOARD_LOAD_IN_PROGRESS = true;

  if (!silent) {
    hrShowLoading("Mengambil data peserta...");
    hrSetDashboardMessage(
      "Menghubungi server dan mengambil data peserta..."
    );
  }

  try {

    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.DATA,
      {
        idToken: HR_STATE.idToken
      }
    );

    const validated =
      hrValidateDashboardResponse(result);

    /*
     * Synchronize role and identity from backend.
     */
    HR_STATE.role = validated.role;

    if (validated.email) {
      HR_STATE.email = validated.email;
    }

    /*
     * Plant Head receives summary only.
     */
    if (
      validated.role ===
      HR_CONFIG.ROLES.PLANT_HEAD
    ) {

      HR_STATE.summary = validated.summary;

      HR_STATE.headers = [];
      HR_STATE.peserta = [];
      HR_STATE.filteredPeserta = [];

      hrRenderPlantHeadSummary(
        validated.summary
      );

      hrUpdateConnectionStatus(true);

      hrSetDashboardMessage(
        "Ringkasan hasil peserta berhasil dimuat."
      );

      HR_STATE.lastDataUpdate = new Date();

      hrApplyRoleVisibility();
      window.dispatchEvent(new Event("hr:data-loaded"));
      return true;

    }

    /*
     * HR Admin and HR Viewer receive table data.
     */
    HR_STATE.headers = validated.headers;
    HR_STATE.peserta = validated.data;

    HR_STATE.filteredPeserta =
      validated.data.slice();

    HR_STATE.summary = null;

    HR_STATE.lastDataUpdate = new Date();

    /*
     * Reset category options based on fresh data.
     */
    hrPopulateCategoryFilter();

    /*
     * Render dashboard.
     */
    hrRenderSummary();

    hrApplyDashboardFilters();

    hrUpdateConnectionStatus(true);

    hrApplyRoleVisibility();
    window.dispatchEvent(new Event("hr:data-loaded"));
    return true;

  } catch (error) {

    hrUpdateConnectionStatus(false);

    hrSetDashboardMessage(
      "Gagal mengambil data: " +
      (error.message || "Kesalahan server.")
    );

    hrHandleError(
      error,
      "Load Dashboard Data"
    );
    return false;

  } finally {

    HR_DASHBOARD_LOAD_IN_PROGRESS = false;

    if (!silent) {
      hrHideLoading();
    }

  }

}


/* =========================================================
   06. DASHBOARD MESSAGE
========================================================= */

function hrSetDashboardMessage(message) {

  const element = $("dashboardMessage");

  if (!element) return;

  element.textContent = String(message || "");

}


/* =========================================================
   07. CONNECTION STATUS
========================================================= */

function hrUpdateConnectionStatus(connected) {

  const indicator = $("connectionIndicator");
  const label = $("connectionStatus");

  if (indicator) {

    indicator.style.background =
      connected ? "#22c55e" : "#ef4444";

    indicator.style.boxShadow = connected
      ? "0 0 10px rgba(34,197,94,.4)"
      : "0 0 10px rgba(239,68,68,.4)";

  }

  if (label) {

    label.textContent = connected
      ? "Terhubung ke server"
      : "Koneksi bermasalah";

  }

}


/* =========================================================
   08. POPULATE CATEGORY FILTER
========================================================= */


function hrPopulateCategoryFilter() {

  const select = $("filterKategori");

  if (!select) return;

  const currentValue = select.value;

  // Urutan kategori tetap sesuai norma CFIT 3B.
  const categories = [
    "Mentally Retardation",
    "Borderline Defective",
    "Low Average",
    "Average",
    "High Average",
    "Superior",
    "Very Superior",
    "Genius"
  ];

  select.innerHTML =
    '<option value="">Semua Kategori</option>' +
    categories.map(category => {
      const safe = hrEscape(category);

      return `
        <option value="${safe}">${safe}</option>
      `;
    }).join("");

  // Pertahankan pilihan filter sebelumnya.
  if (categories.includes(currentValue)) {
    select.value = currentValue;
  }

}

/* =========================================================
   09. RENDER SUMMARY
========================================================= */

function hrRenderSummary() {

  const totalElement = $("totalPeserta");
  const averageElement = $("rataRataIQ");
  const lastElement = $("dataTerakhir");

  const data = HR_STATE.peserta;

  if (totalElement) {
    totalElement.textContent =
      hrFormatNumber(data.length);
  }

  const iqValues = data
    .map(row => {

      const value = hrDashboardValue(
        row,
        "IQ Final"
      );

      const number = Number(value);

      return Number.isFinite(number)
        ? number
        : null;

    })
    .filter(value => value !== null);

  const average = iqValues.length
    ? iqValues.reduce((sum, value) => sum + value, 0)
      / iqValues.length
    : null;

  if (averageElement) {

    averageElement.textContent =
      average === null
        ? "-"
        : hrFormatNumber(average, 1);

  }

  const timestamps = data
    .map(row => hrDashboardValue(row, "Waktu"))
    .filter(Boolean);

  if (lastElement) {

    lastElement.textContent = timestamps.length
      ? hrFormatDateTime(timestamps[timestamps.length - 1])
      : "-";

  }

}


/* =========================================================
   10. PLANT HEAD SUMMARY
========================================================= */

function hrRenderPlantHeadSummary(summary) {

  const totalElement = $("totalPeserta");
  const averageElement = $("rataRataIQ");
  const lastElement = $("dataTerakhir");

  if (totalElement) {

    totalElement.textContent =
      hrFormatNumber(summary.totalPeserta || 0);

  }

  /*
   * Current backend only supplies total and category counts.
   * Do not fabricate average IQ or latest date.
   */

  if (averageElement) {
    averageElement.textContent = "-";
  }

  if (lastElement) {
    lastElement.textContent = "-";
  }

  const message = $("dashboardMessage");

  if (message) {

    const categories =
      summary.kategori || {};

    const categoryText =
      Object.entries(categories)
        .map(([name, count]) =>
          `${name}: ${count}`
        )
        .join(" | ");

    message.textContent = categoryText
      ? "Distribusi kategori IQ Final — " + categoryText
      : "Belum ada distribusi kategori.";

  }

}


/* =========================================================
   11. APPLY DASHBOARD FILTERS
========================================================= */

function hrApplyDashboardFilters() {

  const searchElement = $("searchInput");
  const categoryElement = $("filterKategori");
  const dateElement = $("filterTanggal");

  const search = (
    searchElement?.value || ""
  ).trim().toLowerCase();

  const selectedCategory =
    categoryElement?.value || "";

  const selectedDate =
    dateElement?.value || "";

  const nameIndex =
    hrDashboardHeaderIndex("Nama");

  const tokenIndex =
    hrDashboardHeaderIndex("Token");

  const employedIdIndex = hrDashboardResolveHeader([
    "Employed ID", "Employee ID", "ID Karyawan", "NIK Karyawan"
  ]);

  const categoryIndex =
    hrDashboardHeaderIndex("Kategori IQ Final");

  const timeIndex =
    hrDashboardHeaderIndex("Waktu");

  if (
    nameIndex < 0 ||
    tokenIndex < 0 ||
    categoryIndex < 0 ||
    timeIndex < 0
  ) {

    throw new Error(
      "Kolom pencarian atau filter tidak lengkap."
    );

  }

  const typeHeader = ["Jenis Peserta", "Jenis", "Tipe Peserta"].find(name =>
    HR_STATE.headers.includes(name)
  );
  const activeMode = hrGetParticipantMode();
  const sourceData = typeHeader
    ? HR_STATE.peserta.filter(row =>
        String(row[HR_STATE.headers.indexOf(typeHeader)] || "")
          .trim().toUpperCase().includes(activeMode)
      )
    : HR_STATE.peserta;

  const filtered = sourceData.filter(row => {

    const name = String(
      row[nameIndex] || ""
    ).toLowerCase();

    const token = String(
      row[tokenIndex] || ""
    ).toLowerCase();

    const category = String(
      row[categoryIndex] || ""
    ).trim();

    const dateKey = hrDashboardGetDateKey(
      row[timeIndex]
    );

    const matchSearch =
      !search ||
      name.includes(search) ||
      token.includes(search) ||
      (employedIdIndex >= 0 &&
        String(row[employedIdIndex] || "").toLowerCase().includes(search));

    const matchCategory =
      !selectedCategory ||
      category === selectedCategory;

    const matchDate =
      !selectedDate ||
      dateKey === selectedDate;

    return (
      matchSearch &&
      matchCategory &&
      matchDate
    );

  });

  const sorted = hrDashboardGetSortedRows(filtered);
  HR_STATE.filteredPeserta = sorted;

  const pageSize = HR_DASHBOARD_PAGE_SIZE;
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(sorted.length / pageSize));
  HR_DASHBOARD_PAGE = Math.min(Math.max(1, HR_DASHBOARD_PAGE), totalPages);
  const start = pageSize === "all" ? 0 : (HR_DASHBOARD_PAGE - 1) * pageSize;
  const pageRows = pageSize === "all" ? sorted : sorted.slice(start, start + pageSize);

  hrRenderParticipantTable(pageRows, start);
  hrDashboardUpdateSortIcons();
  hrUpdateTableInformation(filtered.length);
  hrRenderParticipantPagination(filtered.length, totalPages);

}


/* =========================================================
   12. RENDER PARTICIPANT TABLE
========================================================= */

function hrRenderParticipantTable(data, pageOffset = 0) {

  hrDashboardBindSorting();

  const tbody = $("participantTableBody");

  if (!tbody) return;

  const isAdmin = hrCanReadDetails();

  if (!data.length) {

    tbody.innerHTML = `
      <tr>
        <td colspan="${isAdmin ? 8 : 7}" class="empty-state">
          Tidak ada peserta yang sesuai dengan filter.
        </td>
      </tr>
    `;

    hrSetDashboardMessage(
      HR_STATE.peserta.length
        ? "Tidak ada peserta yang sesuai dengan filter."
        : "Belum ada hasil peserta."
    );

    return;

  }

  const fragment = document.createDocumentFragment();

  data.forEach((row, localIndex) => {
    const index = pageOffset + localIndex;

    const tr = document.createElement("tr");

    const values = [
      hrDashboardValue(row, "Waktu"),
      hrDashboardValue(row, "Token"),
      hrDashboardSortValue(row, "Employed ID"),
      hrDashboardValue(row, "Nama"),
      hrDashboardValue(row, "IQ Final"),
      hrDashboardValue(row, "Kategori IQ Final"),
      hrDashboardValue(row, "Score Math")
    ];

    values.forEach((value, cellIndex) => {

      const td = document.createElement("td");

      td.textContent = String(value || "-");

      tr.appendChild(td);

    });

    if (isAdmin) {

      const td = document.createElement("td");

      const button = document.createElement("button");

      button.type = "button";
      button.className = "btn btn-secondary";
      button.textContent = "Lihat";

      button.addEventListener("click", () => {

        hrToggleParticipantDetail(
          index,
          button
        );

      });

      td.appendChild(button);

      tr.appendChild(td);

    }

    fragment.appendChild(tr);

    /*
     * Admin answer detail row.
     */

    if (isAdmin) {

      const detailRow = document.createElement("tr");

      detailRow.hidden = true;

      detailRow.dataset.detailIndex = String(index);

      const detailCell = document.createElement("td");

      detailCell.colSpan = 8;

      const detailContainer = document.createElement("div");

      detailContainer.className = "detail";

      detailContainer.textContent =
        "Klik Lihat untuk menampilkan detail jawaban.";

      detailCell.appendChild(detailContainer);

      detailRow.appendChild(detailCell);

      fragment.appendChild(detailRow);

    }

  });

  tbody.replaceChildren(fragment);

  hrSetDashboardMessage("");

}


/* =========================================================
   13. ADMIN PARTICIPANT DETAIL
========================================================= */

/* =========================================================
   13A. PARTICIPANT ANSWER DETAIL MODAL
========================================================= */

function hrCloseParticipantDetailModal(detailRow) {
  if (!detailRow) return;

  const overlay = detailRow._modalOverlay;
  if (!overlay) return;

  if (detailRow._modalKeyHandler) {
    document.removeEventListener("keydown", detailRow._modalKeyHandler);
  }

  overlay.remove();

  if (detailRow._openButton) {
    detailRow._openButton.textContent = "Lihat";
    detailRow._openButton.setAttribute("aria-expanded", "false");
  }

  detailRow._modalOverlay = null;
  detailRow._modalKeyHandler = null;
}

function hrOpenParticipantDetailModal(index, button, row) {
  const overlay = document.createElement("div");
  overlay.className = "hr-answer-modal-overlay";
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "100000",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px",
    background: "rgba(2, 8, 20, .78)",
    backdropFilter: "blur(5px)"
  });

  const modal = document.createElement("section");
  modal.className = "hr-answer-modal";
  Object.assign(modal.style, {
    position: "relative",
    width: "min(1440px, 96vw)",
    maxHeight: "min(90vh, 1000px)",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    background: "#111d30",
    border: "1px solid #33445f",
    borderRadius: "16px",
    boxShadow: "0 24px 80px rgba(0,0,0,.48)"
  });

  const topbar = document.createElement("div");
  Object.assign(topbar.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    flex: "0 0 auto",
    padding: "12px 16px 0"
  });

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "btn btn-secondary";
  closeButton.setAttribute("aria-label", "Tutup rincian jawaban");
  closeButton.title = "Tutup (Esc)";
  closeButton.innerHTML = '<span aria-hidden="true" style="font-size:20px;line-height:1">×</span>';
  Object.assign(closeButton.style, {
    width: "38px",
    height: "38px",
    padding: "0",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "22px",
    borderRadius: "10px"
  });

  const scrollArea = document.createElement("div");
  scrollArea.className = "hr-answer-modal-scroll";
  Object.assign(scrollArea.style, {
    minHeight: "0",
    overflowY: "auto",
    overflowX: "hidden",
    padding: "0 20px 22px"
  });

  const detailRow = document.createElement("div");
  detailRow.className = "hr-answer-modal-content";

  const detailContainer = document.createElement("div");
  detailContainer.className = "detail";
  detailRow.appendChild(detailContainer);

  detailRow._openButton = button;
  detailRow._modalOverlay = overlay;
  detailRow._participantIndex = index;
  detailRow._participantRow = row;

  closeButton.addEventListener("click", () => {
    hrRequestCloseParticipantDetail(detailRow, row);
  });

  detailRow._modalKeyHandler = event => {
    if (event.key === "Escape") {
      event.preventDefault();
      hrRequestCloseParticipantDetail(detailRow, row);
    }
  };

  document.addEventListener("keydown", detailRow._modalKeyHandler);

  topbar.appendChild(closeButton);
  scrollArea.appendChild(detailRow);
  modal.append(topbar, scrollArea);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  button.textContent = "Tutup";
  button.setAttribute("aria-expanded", "true");

  hrRenderParticipantAnswers(detailRow, row);
  closeButton.focus();

  return detailRow;
}

async function hrRequestCloseParticipantDetail(detailRow, row) {
  if (!detailRow || !detailRow._modalOverlay || detailRow._closePromptOpen) return;

  const state = detailRow._correctionState;
  const changeCount = Object.keys(state?.corrections || {}).length;

  // Tidak ada perubahan: tutup langsung, tanpa konfirmasi.
  if (!state?.editMode || changeCount === 0) {
    if (state?.editMode) {
      state.editMode = false;
      state.incorrect = {};
      state.corrections = {};
    }
    hrCloseParticipantDetailModal(detailRow);
    return;
  }

  detailRow._closePromptOpen = true;
  try {
    const decision = await hrShowUnsavedCorrectionModal(detailRow, row);

    if (decision === "save") {
      await hrFinishAnswerCorrection(detailRow, row, {
        skipConfirm: true,
        closeAfterSave: true
      });
      return;
    }

    if (decision === "discard") {
      state.editMode = false;
      state.incorrect = {};
      state.corrections = {};
      hrCloseParticipantDetailModal(detailRow);
    }
  } finally {
    detailRow._closePromptOpen = false;
  }
}

function hrToggleParticipantDetail(index, button) {
  if (!hrCanReadDetails()) {
    hrNotify(
      "Akses detail jawaban hanya tersedia untuk HR Admin.",
      "error"
    );
    return;
  }

  if (button.getAttribute("aria-expanded") === "true") return;

  const participant = HR_STATE.filteredPeserta[index];
  if (!participant) return;

  hrOpenParticipantDetailModal(index, button, participant);
}

/* =========================================================
   13B. UNSAVED CORRECTION CONFIRMATION
========================================================= */

function hrShowUnsavedCorrectionModal(detailRow, row) {
  return new Promise(resolve => {
    const state = detailRow._correctionState;
    const count = Object.keys(state?.corrections || {}).length;
    const name = hrDashboardValue(row, "Nama") || "-";
    const token = hrDashboardValue(row, "Token") || "-";
    const employedId = hrDashboardSortValue(row, "Employed ID") || "-";

    const overlay = document.createElement("div");
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "100010",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      background: "rgba(2, 8, 20, .72)",
      backdropFilter: "blur(4px)"
    });

    const dialog = document.createElement("div");
    Object.assign(dialog.style, {
      width: "min(480px, 94vw)",
      padding: "26px",
      color: "#e5edf8",
      background: "#17263d",
      border: "1px solid #3a506e",
      borderRadius: "16px",
      boxShadow: "0 20px 65px rgba(0,0,0,.45)"
    });

    const title = document.createElement("h3");
    title.textContent = "Simpan Revisi Jawaban?";
    Object.assign(title.style, {
      margin: "0 0 18px",
      fontSize: "19px",
      color: "#f1f5f9"
    });

    const intro = document.createElement("p");
    intro.textContent = "Terdapat perubahan jawaban untuk peserta:";
    Object.assign(intro.style, {
      margin: "0 0 14px",
      color: "#b8c7dc",
      fontSize: "14px"
    });

    const identity = document.createElement("div");
    Object.assign(identity.style, {
      padding: "13px 14px",
      marginBottom: "16px",
      background: "#101c2e",
      border: "1px solid #30445f",
      borderRadius: "10px",
      fontSize: "13px",
      lineHeight: "1.8"
    });

    [
      ["Nama Peserta", name],
      ["Employed ID", employedId],
      ["Token", token]
    ].forEach(([label, value]) => {
      const line = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      const span = document.createElement("span");
      span.textContent = value;
      line.append(strong, span);
      identity.appendChild(line);
    });

    const countLine = document.createElement("p");
    countLine.append("Melakukan revisi/pembetulan jawaban sebanyak ");

    const countStrong = document.createElement("strong");
    countStrong.textContent = String(count);
    Object.assign(countStrong.style, {
      color: "#fbbf24",
      fontSize: "18px",
      fontWeight: "800"
    });

    countLine.append(countStrong, " jawaban.");
    Object.assign(countLine.style, {
      margin: "0 0 12px",
      color: "#e2e8f0",
      fontSize: "14px",
      lineHeight: "1.6"
    });

    const question = document.createElement("p");
    question.textContent = "Apakah revisi jawaban ini ingin disimpan?";
    Object.assign(question.style, {
      margin: "0 0 22px",
      color: "#b8c7dc",
      fontSize: "14px"
    });

    const actions = document.createElement("div");
    Object.assign(actions.style, {
      display: "flex",
      flexWrap: "wrap",
      justifyContent: "flex-end",
      gap: "10px"
    });

    const discardButton = document.createElement("button");
    discardButton.type = "button";
    discardButton.className = "btn btn-secondary";
    discardButton.textContent = "Batalkan Pengeditan";
    Object.assign(discardButton.style, {
      border: "1px solid #64748b",
      color: "#dbe5f2"
    });

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "btn btn-primary";
    saveButton.textContent = "Ya, Simpan";
    Object.assign(saveButton.style, {
      background: "#2563eb",
      borderColor: "#2563eb",
      color: "#ffffff"
    });

    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      overlay.remove();
      resolve(value);
    };

    discardButton.addEventListener("click", () => finish("discard"));
    saveButton.addEventListener("click", () => finish("save"));

    actions.append(discardButton, saveButton);
    dialog.append(title, intro, identity, countLine, question, actions);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    saveButton.focus();
  });
}


/* =========================================================
   14. RENDER ADMIN ANSWERS & INLINE CORRECTION
========================================================= */


function hrRenderParticipantAnswers(detailRow, row) {

  const container = detailRow.querySelector(".detail");
  if (!container) return;

  const answerHeaders = HR_STATE.headers
    .map((header, index) => ({
      header,
      value: row[index]
    }))
    .filter(item =>
      /^S[1-4]_\d{2}$|^MTK_\d{2}$/.test(item.header)
    );

  if (answerHeaders.length !== 66) {
    container.textContent =
      "Struktur 66 kolom jawaban tidak sesuai.";
    return;
  }

  const token = hrDashboardValue(row, "Token");
  const participantName =
    hrDashboardValue(row, "Nama") || "-";
  const employedId =
    hrDashboardSortValue(row, "Employed ID") || "-";

  if (!detailRow._correctionState) {
    detailRow._correctionState = {
      token,
      editMode: false,
      incorrect: {},
      corrections: {}
    };
  }

  const state = detailRow._correctionState;

  // HEADER
  const headingRow = document.createElement("div");
  headingRow.className = "answer-heading-row";

  Object.assign(headingRow.style, {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
    marginBottom: "12px"
  });

  const headingInfo = document.createElement("div");

  const heading = document.createElement("strong");
  heading.textContent = "Rincian Jawaban Peserta";

  const identity = document.createElement("div");
  identity.textContent =
    "Nama: " + participantName +
    " | Employed ID: " + employedId +
    " | Token: " + token;

  Object.assign(identity.style, {
    fontSize: "12px",
    color: "#94a3b8",
    marginTop: "5px"
  });

  headingInfo.append(heading, identity);

  const actionGroup = document.createElement("div");

  Object.assign(actionGroup.style, {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px"
  });

  const actionButton = document.createElement("button");
  actionButton.type = "button";
  actionButton.className = "btn btn-secondary";

  if (state.editMode) {
    actionButton.textContent = "Simpan / Selesai";
  } else {
    actionButton.innerHTML =
      '<svg viewBox="0 0 24 24" width="15" height="15" ' +
      'fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 20h9"/>' +
      '<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/>' +
      '</svg><span>Edit</span>';
    Object.assign(actionButton.style, {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "8px",
      marginTop: "14px",
      minWidth: "92px"
    });
    actionButton.setAttribute("aria-label", "Edit jawaban peserta");
    actionButton.title = "Edit jawaban peserta";
  }

  actionButton.addEventListener("click", () => {
    if (state.editMode) {
      hrFinishAnswerCorrection(detailRow, row);
    } else {
      hrStartAnswerCorrection(detailRow, row);
    }
  });

  actionGroup.appendChild(actionButton);

  headingRow.append(headingInfo, actionGroup);

  // KELOMPOK SUBTES
  const groups = [
    { key: "S1", title: "Subtes 1", expected: 13 },
    { key: "S2", title: "Subtes 2", expected: 14 },
    { key: "S3", title: "Subtes 3", expected: 13 },
    { key: "S4", title: "Subtes 4", expected: 10 },
    { key: "MTK", title: "MTK", expected: 16 }
  ];

  const content = document.createElement("div");
  content.className = "answer-groups";

  groups.forEach(group => {

    const items = answerHeaders.filter(item =>
      item.header.startsWith(group.key + "_")
    );

    if (items.length !== group.expected) {
      throw new Error(
        "Jumlah jawaban " + group.title +
        " tidak sesuai. Ditemukan: " + items.length
      );
    }

    // SECTION
    const section = document.createElement("section");
    section.className = "answer-section";

    Object.assign(section.style, {
      marginTop: "18px",
      width: "100%"
    });

    const sectionTitle = document.createElement("strong");
    sectionTitle.textContent =
      group.title + " — " + group.expected + " Soal";

    Object.assign(sectionTitle.style, {
      display: "block",
      marginBottom: "10px",
      fontSize: "14px"
    });

    // GRID
    const grid = document.createElement("div");
    grid.className = "answer-grid";

    Object.assign(grid.style, {
      display: "grid",
      gridTemplateColumns:
        "repeat(auto-fit, minmax(110px, 1fr))",
      gap: "8px",
      width: "100%"
    });

    items.forEach(item => {

      const card = document.createElement("div");
      card.className = "answer";

      Object.assign(card.style, {
        minWidth: "0",
        minHeight: "68px",
        padding: "12px",
        border: "1px solid #33445f",
        borderRadius: "8px",
        background: "#1e293b",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: "8px",
        boxSizing: "border-box",
        transition: "all 0.2s ease"
      });

      const label = document.createElement("b");
      label.textContent = item.header;

      Object.assign(label.style, {
        fontSize: "12px",
        color: "#a9bdd8"
      });

      const value = document.createElement("span");

      Object.assign(value.style, {
        fontSize: "15px",
        fontWeight: "600",
        color: "#ffffff"
      });

      const correctionItem = state.incorrect[item.header];

      const isEditable =
        group.key !== "MTK" &&
        state.editMode &&
        Boolean(correctionItem);

      // NILAI DEFAULT
      let displayValue = String(item.value || "-");

      // STATUS KOREKSI
      let isCorrected = false;

      if (correctionItem) {

        const questionId = correctionItem.questionId;

        const hasPendingChange =
          Object.prototype.hasOwnProperty.call(
            state.corrections,
            questionId
          );

        // Jika ada perubahan sementara, gunakan perubahan tersebut.
        // Jika tidak, gunakan status koreksi yang sudah tersimpan.
        isCorrected = hasPendingChange
          ? state.corrections[questionId] !== null
          : Boolean(correctionItem.isCorrected);

        // Tampilkan jawaban sesuai status yang diinginkan.
        displayValue = isCorrected
          ? String(correctionItem.correctAnswer || "-")
          : String(
              correctionItem.originalAnswer ??
              item.value ??
              "-"
            );
      }

      value.textContent = displayValue;

      // WARNA MERAH: BELUM DIKOREKSI
      if (isEditable && !isCorrected) {

        card.classList.add("is-wrong");

        Object.assign(card.style, {
          background: "#7f1d1d",
          border: "1px solid #ef4444",
          cursor: "pointer"
        });

        card.title =
          "Klik untuk mengubah menjadi jawaban benar";

      }

      // WARNA HIJAU: SUDAH DIKOREKSI
      if (isEditable && isCorrected) {

        card.classList.add("is-corrected");

        Object.assign(card.style, {
          background: "#14532d",
          border: "1px solid #22c55e",
          cursor: "pointer"
        });

        card.title =
          "Klik kembali untuk membatalkan koreksi jawaban ini";

      }

      // INTERAKSI KOREKSI
      if (isEditable) {

        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");

        const toggleCorrection = () => {
          hrSelectAnswerCorrection(
            detailRow,
            row,
            item.header
          );
        };

        card.addEventListener("click", toggleCorrection);

        card.addEventListener("keydown", event => {
          if (
            event.key === "Enter" ||
            event.key === " "
          ) {
            event.preventDefault();
            toggleCorrection();
          }
        });

      }

      card.append(label, value);
      grid.appendChild(card);

    });

    section.append(sectionTitle, grid);
    content.appendChild(section);

  });

  container.replaceChildren(headingRow, content);
}
/* =========================================================
   CUSTOM CONFIRMATION MODAL - HR CORRECTION
========================================================= */

function hrShowCorrectionConfirmModal(options = {}) {
  return new Promise((resolve) => {
    const {
      title = "Konfirmasi",
      message = "Apakah Anda yakin?",
      confirmText = "Ya, Lanjutkan",
      cancelText = "Batal"
    } = options;

    // Mencegah modal ganda
    const existingModal = document.getElementById(
      "hr-correction-confirm-modal"
    );

    if (existingModal) {
      existingModal.remove();
    }

    const overlay = document.createElement("div");
    overlay.id = "hr-correction-confirm-modal";

    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "100020",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      background: "rgba(15, 23, 42, 0.78)",
      backdropFilter: "blur(4px)"
    });

    const modal = document.createElement("div");

    Object.assign(modal.style, {
      width: "100%",
      maxWidth: "420px",
      background: "#ffffff",
      borderRadius: "14px",
      padding: "28px",
      boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
      fontFamily: "Arial, sans-serif",
      animation: "hrModalFadeIn 0.2s ease"
    });

    const heading = document.createElement("h3");
    heading.textContent = title;

    Object.assign(heading.style, {
      margin: "0 0 12px",
      fontSize: "19px",
      fontWeight: "700",
      color: "#172033"
    });

    const description = document.createElement("p");
    description.textContent = message;

    Object.assign(description.style, {
      margin: "0 0 26px",
      fontSize: "14px",
      lineHeight: "1.6",
      color: "#64748b"
    });

    const buttonContainer = document.createElement("div");

    Object.assign(buttonContainer.style, {
      display: "flex",
      justifyContent: "flex-end",
      gap: "10px"
    });

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.textContent = cancelText;

    Object.assign(cancelButton.style, {
      padding: "10px 18px",
      border: "1px solid #cbd5e1",
      borderRadius: "8px",
      background: "#ffffff",
      color: "#334155",
      fontSize: "14px",
      fontWeight: "600",
      cursor: "pointer"
    });

    const confirmButton = document.createElement("button");
    confirmButton.type = "button";
    confirmButton.textContent = confirmText;

    Object.assign(confirmButton.style, {
      padding: "10px 18px",
      border: "none",
      borderRadius: "8px",
      background: "#2563eb",
      color: "#ffffff",
      fontSize: "14px",
      fontWeight: "600",
      cursor: "pointer"
    });

    let completed = false;

    function closeModal(result) {
      if (completed) return;

      completed = true;
      document.removeEventListener("keydown", handleKeydown);
      overlay.remove();
      resolve(result);
    }

    function handleKeydown(event) {
      if (event.key === "Escape") {
        closeModal(false);
      }

      if (event.key === "Enter") {
        closeModal(true);
      }
    }

    cancelButton.addEventListener("click", () => {
      closeModal(false);
    });

    confirmButton.addEventListener("click", () => {
      closeModal(true);
    });

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        closeModal(false);
      }
    });

    buttonContainer.append(cancelButton, confirmButton);
    modal.append(heading, description, buttonContainer);
    overlay.appendChild(modal);

    document.body.appendChild(overlay);

    document.addEventListener("keydown", handleKeydown);

    cancelButton.focus();
  });
}

/* =========================================================
   14A. START CORRECTION MODE
========================================================= */


async function hrStartAnswerCorrection(detailRow, row) {

  if (!hrCanReadDetails() || !hrIsAdmin()) {
    hrNotify(
      "Fitur penyuntingan hanya tersedia untuk HR Admin.",
      "error"
    );
    return;
  }

  const state = detailRow._correctionState;

  const participantName =
    hrDashboardValue(row, "Nama") || "-";

  const confirmed = await hrShowCorrectionConfirmModal({
    title: "Konfirmasi Peserta",

    message:
      "Pastikan peserta yang akan disunting sudah benar.\n\n" +
      "Nama peserta: " + participantName + "\n" +
      "Token: " + state.token + "\n\n" +
      "Apakah Anda ingin melanjutkan penyuntingan?",

    confirmText: "Ya, Lanjutkan",
    cancelText: "Kembali"
  });

  if (!confirmed) return;

  try {

    hrShowLoading("Memeriksa jawaban peserta...");

    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.CORRECTION_CHECK,
      {
        idToken: HR_STATE.idToken,
        token: state.token
      }
    );

    if (!result || result.ok !== true) {
      throw new Error(
        result?.msg || "Pemeriksaan jawaban gagal."
      );
    }

    const expectedCounts = {
      1: 13,
      2: 14,
      3: 13,
      4: 10
    };

    const availableHeaders = new Set(
      HR_STATE.headers.filter(header =>
        /^S[1-4]_\d{2}$/.test(header)
      )
    );

    if (availableHeaders.size !== 50) {
      throw new Error(
        "Struktur header koreksi tidak sesuai. " +
        "Seharusnya tersedia 50 header Subtes 1–4."
      );
    }

    const incorrect = {};
    const receivedIncorrect = result.incorrect || [];
    const receivedCorrected = result.corrected || [];

    if (
      !Array.isArray(receivedIncorrect) ||
      !Array.isArray(receivedCorrected)
    ) {
      throw new Error(
        "Format data jawaban dari backend tidak valid."
      );
    }

    function registerCorrectionItem(item, isCorrected) {

      const questionId = String(
        item.questionId || ""
      ).trim();

      const subtest = Number(item.subtest);

      const suffix = questionId.match(/(\d+)$/);

      if (!suffix) {
        throw new Error(
          "ID soal tidak valid: " + questionId
        );
      }

      if (!Object.prototype.hasOwnProperty.call(
        expectedCounts,
        subtest
      )) {
        throw new Error(
          "Subtes tidak boleh dikoreksi: " + subtest
        );
      }

      const questionNo = Number(suffix[1]);

      if (
        !Number.isInteger(questionNo) ||
        questionNo < 1 ||
        questionNo > expectedCounts[subtest]
      ) {
        throw new Error(
          "Nomor soal di luar rentang Subtes " +
          subtest + ": " + questionId
        );
      }

      const header =
        "S" + subtest + "_" +
        String(questionNo).padStart(2, "0");

      if (!availableHeaders.has(header)) {
        throw new Error(
          "Header jawaban tidak ditemukan: " + header
        );
      }

      if (incorrect[header]) {
        throw new Error(
          "Pemetaan soal ganda ditemukan: " + header
        );
      }

      const originalAnswer =
        item.originalAnswer ?? item.currentAnswer ?? "";

      const correctAnswer =
        item.correctAnswer ?? "";

      if (
        String(correctAnswer).trim() === ""
      ) {
        throw new Error(
          "Kunci jawaban kosong untuk soal " + questionId
        );
      }

      incorrect[header] = {
        questionId,
        originalAnswer,
        currentAnswer: item.currentAnswer ?? originalAnswer,
        correctAnswer,
        isCorrected
      };

    }

    // Jawaban salah yang belum pernah dikoreksi.
    receivedIncorrect.forEach(item => {
      registerCorrectionItem(item, false);
    });

    // Jawaban salah yang sudah pernah dikoreksi dan disimpan.
    receivedCorrected.forEach(item => {
      registerCorrectionItem(item, true);
    });

    const totalIncorrect =
      receivedIncorrect.length + receivedCorrected.length;

    if (
      result.incorrectCount !== undefined &&
      Number(result.incorrectCount) !== receivedIncorrect.length
    ) {
      throw new Error(
        "Jumlah jawaban salah yang belum dikoreksi tidak konsisten."
      );
    }

    // Simpan status awal dari backend.
    state.incorrect = incorrect;

    // Perubahan sementara dimulai dalam keadaan kosong.
    // Status koreksi tersimpan tetap dibaca dari item.isCorrected.
    state.corrections = {};

    state.editMode = true;

    hrRenderParticipantAnswers(detailRow, row);

    if (totalIncorrect === 0) {

      hrNotify(
        "Tidak ditemukan jawaban salah pada Subtes 1–4.",
        "success"
      );

    } else {

      hrNotify(
        totalIncorrect +
        " jawaban salah ditemukan, termasuk " +
        receivedCorrected.length +
        " jawaban yang sudah pernah dikoreksi.",
        "success",
        5000
      );

    }

  } catch (error) {

    hrHandleError(error, "Pemeriksaan Jawaban");

  } finally {

    hrHideLoading();

  }

}
/* =========================================================
   14B. SELECT ONE ANSWER TO CORRECT
========================================================= */


function hrSelectAnswerCorrection(detailRow, row, header) {

  const state = detailRow._correctionState;

  if (!state || !state.editMode) return;

  const item = state.incorrect[header];

  if (!item) return;

  const questionId = item.questionId;

  if (!questionId) {
    console.error(
      "Question ID tidak ditemukan untuk:",
      header
    );
    return;
  }

  // Periksa apakah sudah ada perubahan sementara.
  const hasPendingChange =
    Object.prototype.hasOwnProperty.call(
      state.corrections,
      questionId
    );

  // Tentukan status koreksi saat ini.
  const currentlyCorrected = hasPendingChange
    ? state.corrections[questionId] !== null
    : Boolean(item.isCorrected);

  // Balik status koreksi.
  const desiredCorrected = !currentlyCorrected;

  // Jika status yang dipilih sama dengan status tersimpan,
  // hapus perubahan sementara.
  if (desiredCorrected === Boolean(item.isCorrected)) {

    delete state.corrections[questionId];

  } else {

    // Jika dikoreksi, kirim jawaban benar.
    // Jika dibatalkan, kirim null.
    state.corrections[questionId] = desiredCorrected
      ? item.correctAnswer
      : null;

  }

  // Perbarui tampilan tanpa mengubah Google Sheets.
  hrRenderParticipantAnswers(detailRow, row);
}
/* =========================================================
   14C. FINISH AND SAVE CORRECTIONS
========================================================= */

async function hrFinishAnswerCorrection(detailRow, row, options = {}) {

  const { skipConfirm = false, closeAfterSave = false } = options;
  const state = detailRow._correctionState;

  if (!state || !state.editMode) return;

  const corrections = state.corrections || {};

  // Hitung seluruh perubahan, termasuk pembatalan koreksi.
  const correctionEntries = Object.entries(corrections);
  const correctionCount = correctionEntries.length;

  const applyCount = correctionEntries.filter(
    ([, value]) => value !== null && value !== ""
  ).length;

  const revertCount = correctionEntries.filter(
    ([, value]) => value === null || value === ""
  ).length;

  // Tidak ada perubahan sementara.
  if (correctionCount === 0) {

    state.editMode = false;
    state.incorrect = {};
    state.corrections = {};

    hrRenderParticipantAnswers(detailRow, row);

    hrNotify(
      "Mode penyuntingan selesai. Tidak ada perubahan disimpan."
    );

    return;
  }

  const participantName =
    hrDashboardValue(row, "Nama") || "-";

  const participantToken = state.token;

  // Pastikan identitas peserta tersedia.
  if (!participantToken) {
    hrNotify(
      "Token peserta tidak ditemukan. Penyimpanan dibatalkan.",
      "error"
    );
    return;
  }

  // Catatan otomatis untuk kompatibilitas backend.
  const note = "Koreksi jawaban oleh HR Admin";

  // Konfirmasi standar hanya digunakan saat tombol Simpan diklik langsung.
  if (!skipConfirm) {
    const confirmed = await hrShowCorrectionConfirmModal({
      title: "Konfirmasi Penyimpanan Perubahan",
      message:
        "Nama peserta: " + participantName + "\\n" +
        "Token: " + participantToken + "\\n" +
        "Jumlah revisi jawaban: " + correctionCount + "\\n\\n" +
        "Apakah Anda yakin ingin menyimpan perubahan?",
      confirmText: "Ya, Simpan",
      cancelText: "Kembali"
    });

    if (!confirmed) return;
  }

  try {

    hrAdminRequireAccess("correction.write");

    hrShowLoading("Menyimpan perubahan jawaban...");

    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.CORRECTION,
      {
        idToken: HR_STATE.idToken,
        token: participantToken,
        corrections: corrections,
        note: note
      }
    );

    if (!result || result.ok !== true) {
      throw new Error(
        result?.msg ||
        "Backend menolak penyimpanan perubahan jawaban."
      );
    }

    // Berhasil disimpan.
    hrNotify(
      "Perubahan jawaban berhasil disimpan. IQ Final: " +
      (result.iqFinal ?? "-"),
      "success",
      6000
    );

    state.editMode = false;
    state.incorrect = {};
    state.corrections = {};

    hrHideLoading();

    if (closeAfterSave) {
      hrCloseParticipantDetailModal(detailRow);
    } else {
      state.editMode = false;
      state.incorrect = {};
      state.corrections = {};
      hrRenderParticipantAnswers(detailRow, row);
    }

    // Muat ulang data agar tampilan menggunakan data terbaru.
    await hrLoadDashboardData();

  } catch (error) {

    // Jika gagal, perubahan sementara tidak dihapus.
    // HR dapat mencoba menyimpan kembali.
    hrHandleError(error, "Penyimpanan Koreksi");

  } finally {

    hrHideLoading();

  }

}
/* =========================================================
   14D. CANCEL ANSWER CORRECTION
========================================================= */

function hrCancelAnswerCorrection(detailRow, row) {
  const state = detailRow._correctionState;
  if (!state || !state.editMode) return;

  state.editMode = false;
  state.incorrect = {};
  state.corrections = {};

  hrRenderParticipantAnswers(detailRow, row);
  hrNotify("Pengeditan dibatalkan. Perubahan sementara tidak disimpan.", "warning");
}


/* =========================================================
   PARTICIPANT TABLE PAGINATION
========================================================= */
function hrRenderParticipantPagination(totalRows, totalPages) {
  const host = $("participantPagination");
  if (!host) return;
  const options = [10, 15, 20, 50, 100, "all"];
  host.innerHTML = `
    <div class="participant-pagination-inner" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 0">
      <label style="display:flex;align-items:center;gap:8px;color:var(--text-muted,#9fb0c5);font-size:13px">
        Tampilkan
        <select id="participantPageSize" aria-label="Jumlah hasil per halaman" style="padding:7px 10px;border:1px solid rgba(148,163,184,.3);border-radius:8px;background:#17263d;color:#edf4ff">
          ${options.map(value => `<option value="${value}" ${String(HR_DASHBOARD_PAGE_SIZE)===String(value)?"selected":""}>${value==="all"?"Semua":value}</option>`).join("")}
        </select>
        data
      </label>
      <div style="display:flex;align-items:center;gap:8px">
        <button type="button" class="btn btn-secondary" id="participantPrevPage" ${HR_DASHBOARD_PAGE<=1?"disabled":""}>‹ Sebelumnya</button>
        <span style="font-size:13px;color:var(--text-muted,#9fb0c5)">Halaman ${totalRows?HR_DASHBOARD_PAGE:0} / ${totalRows?totalPages:0}</span>
        <button type="button" class="btn btn-secondary" id="participantNextPage" ${HR_DASHBOARD_PAGE>=totalPages?"disabled":""}>Berikutnya ›</button>
      </div>
    </div>`;
  $("participantPageSize")?.addEventListener("change", event => {
    HR_DASHBOARD_PAGE_SIZE = event.target.value === "all" ? "all" : Number(event.target.value);
    HR_DASHBOARD_PAGE = 1;
    hrApplyDashboardFilters();
  });
  $("participantPrevPage")?.addEventListener("click", () => {
    HR_DASHBOARD_PAGE = Math.max(1, HR_DASHBOARD_PAGE - 1);
    hrApplyDashboardFilters();
  });
  $("participantNextPage")?.addEventListener("click", () => {
    HR_DASHBOARD_PAGE = Math.min(totalPages, HR_DASHBOARD_PAGE + 1);
    hrApplyDashboardFilters();
  });
}

/* =========================================================
   15. TABLE INFORMATION
========================================================= */

function hrUpdateTableInformation(count) {

  const element = $("tableInformation");

  if (!element) return;

  const pageSize = HR_DASHBOARD_PAGE_SIZE;
  const start = count ? (pageSize === "all" ? 1 : (HR_DASHBOARD_PAGE - 1) * pageSize + 1) : 0;
  const end = pageSize === "all" ? count : Math.min(count, HR_DASHBOARD_PAGE * pageSize);
  element.textContent =
    `Menampilkan ${hrFormatNumber(start)}–${hrFormatNumber(end)} dari ` +
    `${hrFormatNumber(count)} peserta`;

}


/* =========================================================
   16. RESET FILTERS
========================================================= */

function hrResetDashboardFilters() {
  HR_DASHBOARD_PAGE = 1;

  const search = $("searchInput");
  const category = $("filterKategori");
  const date = $("filterTanggal");

  if (search) search.value = "";

  if (category) category.value = "";

  if (date) date.value = "";

  hrApplyDashboardFilters();

}


/* =========================================================
   16A. AUTOMATIC DASHBOARD REFRESH
========================================================= */

/**
 * Memuat ulang data secara berkala agar hasil peserta yang baru
 * menyelesaikan tes muncul tanpa HR menekan tombol Refresh.
 *
 * Polling hanya berjalan ketika halaman terlihat dan HR sudah login.
 * Refresh otomatis tidak menampilkan overlay loading.
 */
function hrDashboardHasOpenDetails() {
  const tbody = $("participantTableBody");
  if (!tbody) return false;

  // Jangan mengganti isi tabel ketika HR sedang membaca atau
  // menyunting detail jawaban peserta.
  return Boolean(
    tbody.querySelector('tr[data-detail-index]:not([hidden])')
  );
}

function hrStartDashboardAutoRefresh() {
  if (HR_DASHBOARD_AUTO_REFRESH_TIMER) {
    clearInterval(HR_DASHBOARD_AUTO_REFRESH_TIMER);
  }

  HR_DASHBOARD_AUTO_REFRESH_TIMER = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (!HR_STATE.isAuthenticated || !HR_STATE.idToken) return;
    if (hrDashboardHasOpenDetails()) return;

    hrLoadDashboardData({ silent: true });
  }, HR_DASHBOARD_CONFIG.AUTO_REFRESH_INTERVAL_MS);
}

/**
 * Saat HR kembali ke tab dashboard, ambil data terbaru jika
 * data terakhir sudah lebih lama dari interval polling.
 */
function hrHandleDashboardVisibility() {
  if (document.visibilityState !== "visible") return;
  if (!HR_STATE.isAuthenticated || !HR_STATE.idToken) return;
  if (hrDashboardHasOpenDetails()) return;

  const lastUpdate = HR_STATE.lastDataUpdate instanceof Date
    ? HR_STATE.lastDataUpdate.getTime()
    : 0;

  const age = Date.now() - lastUpdate;

  if (age >= HR_DASHBOARD_CONFIG.AUTO_REFRESH_INTERVAL_MS) {
    hrLoadDashboardData({ silent: true });
  }
}


/* =========================================================
   17. PST / KRT MODE SWITCH
   Visual mode only. Dataset separation is applied only when
   the API response supplies a participant-type column.
========================================================= */

function hrGetParticipantMode() { return "PST"; }
function hrSetParticipantMode() {
  document.documentElement.dataset.hrMode = "PST";
  const heading = document.querySelector(".page-intro h2");
  if (heading) heading.textContent = "Hasil Psikotes Karyawan";
  HR_STATE.modeFilteredPeserta = null;
}
function hrBindParticipantModeSwitch() { hrSetParticipantMode("PST"); }


/* =========================================================
   18. EVENT LISTENERS
========================================================= */

async function hrRefreshAllDashboardData(button) {
  if (button?.dataset.busy === "1") return;
  if (button) {
    button.dataset.busy = "1";
    button.disabled = true;
    button.dataset.originalLabel = button.dataset.originalLabel || button.innerHTML;
    button.innerHTML = '<span class="hr-refresh-spinner" aria-hidden="true"></span> Memuat...';
  }
  try {
    const ok = await hrLoadDashboardData();
    if (ok) {
      // Schedule refresh is explicit; background dashboard polling does not refresh it.
      if (typeof hrScheduleLoad === "function") await hrScheduleLoad({force:true});
      hrSetDashboardMessage("Data dashboard dan jadwal berhasil diperbarui.");
    }
  } finally {
    if (button) {
      button.dataset.busy = "0";
      button.disabled = false;
      button.innerHTML = button.dataset.originalLabel || "Muat Ulang";
    }
  }
}


function hrBindDashboardEvents() {

  const search = $("searchInput");
  const category = $("filterKategori");
  const date = $("filterTanggal");

  const refresh = $("btnRefresh");
  const refreshData = $("btnRefreshData");

  const reset = $("btnResetFilter");

  if (search) {

    search.addEventListener(
      "input",
      hrApplyDashboardFilters
    );

  }

  if (category) {

    category.addEventListener(
      "change",
      hrApplyDashboardFilters
    );

  }

  if (date) {

    date.addEventListener(
      "change",
      hrApplyDashboardFilters
    );

  }

  if (refresh) {

    refresh.addEventListener(
      "click",
      () => hrRefreshAllDashboardData(refresh)
    );

  }

  if (refreshData) {

    refreshData.addEventListener(
      "click",
      () => hrRefreshAllDashboardData(refreshData)
    );

  }

  if (reset) {

    reset.addEventListener(
      "click",
      hrResetDashboardFilters
    );

  }

}


/* =========================================================
   18. DASHBOARD MODULE CHECK
========================================================= */

function hrDashboardModuleCheck() {

  const checks = [

    {
      name: "Load dashboard data",
      passed:
        typeof hrLoadDashboardData === "function"
    },

    {
      name: "Render summary",
      passed:
        typeof hrRenderSummary === "function"
    },

    {
      name: "Category filter",
      passed:
        typeof hrPopulateCategoryFilter === "function"
    },

    {
      name: "Search and date filters",
      passed:
        typeof hrApplyDashboardFilters === "function"
    },

    {
      name: "Participant table",
      passed:
        typeof hrRenderParticipantTable === "function"
    },

    {
      name: "Admin answer detail",
      passed:
        typeof hrRenderParticipantAnswers === "function"
    },

    {
      name: "Reset filters",
      passed:
        typeof hrResetDashboardFilters === "function"
    }

  ];

  const passed = checks.filter(
    item => item.passed
  ).length;

  const report = {
    module: "hr-dashboard.js",
    status:
      passed === checks.length
        ? "PASS"
        : "FAIL",
    passed,
    total: checks.length,
    checks
  };

  console.table(checks);

  return report;

}
document.addEventListener("DOMContentLoaded", () => {
  hrBindParticipantModeSwitch();
  hrBindDashboardEvents();
  hrStartDashboardAutoRefresh();

  document.addEventListener(
    "visibilitychange",
    hrHandleDashboardVisibility
  );

  console.info(
    "HR Dashboard events initialized. Auto-refresh: " +
    HR_DASHBOARD_CONFIG.AUTO_REFRESH_INTERVAL_MS + " ms."
  );
});

/* =========================================================
   END OF HR-DASHBOARD.JS
========================================================= */
