
/* =========================================================
   HR DASHBOARD V2
   PARTICIPANT DASHBOARD MODULEfunction hrSelectAnswerCorrection
   File: HR-Dashboard/js/hr-dashboard.js
========================================================= */

"use strict";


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
    return;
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

      return;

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

  const filtered = HR_STATE.peserta.filter(row => {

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
      token.includes(search);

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

  HR_STATE.filteredPeserta = filtered;

  hrRenderParticipantTable(filtered);

  hrUpdateTableInformation(filtered.length);

}


/* =========================================================
   12. RENDER PARTICIPANT TABLE
========================================================= */

function hrRenderParticipantTable(data) {

  const tbody = $("participantTableBody");

  if (!tbody) return;

  const isAdmin = hrCanReadDetails();

  if (!data.length) {

    tbody.innerHTML = `
      <tr>
        <td colspan="${isAdmin ? 7 : 6}" class="empty-state">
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

  data.forEach((row, index) => {

    const tr = document.createElement("tr");

    const values = [
      hrDashboardValue(row, "Waktu"),
      hrDashboardValue(row, "Token"),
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

      detailCell.colSpan = 7;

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

function hrToggleParticipantDetail(index, button) {

  if (!hrCanReadDetails()) {

    hrNotify(
      "Akses detail jawaban hanya tersedia untuk HR Admin.",
      "error"
    );

    return;

  }

  const rows = $("participantTableBody");

  if (!rows) return;

  const detailRow = rows.querySelector(
    `tr[data-detail-index="${index}"]`
  );

  if (!detailRow) return;

  const shouldOpen = detailRow.hidden;

  detailRow.hidden = !shouldOpen;

  button.textContent = shouldOpen
    ? "Tutup"
    : "Lihat";

  if (shouldOpen) {

    const participant =
      HR_STATE.filteredPeserta[index];

    hrRenderParticipantAnswers(
      detailRow,
      participant
    );

  }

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
    "Nama: " + participantName + " | Token: " + token;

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

  actionButton.textContent = state.editMode
    ? "Simpan / Selesai"
    : "Sunting";

  actionButton.addEventListener("click", () => {
    if (state.editMode) {
      hrFinishAnswerCorrection(detailRow, row);
    } else {
      hrStartAnswerCorrection(detailRow, row);
    }
  });

  actionGroup.appendChild(actionButton);

  // TOMBOL BATALKAN
  if (state.editMode) {

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "btn btn-secondary";
    cancelButton.textContent = "Batalkan";

    Object.assign(cancelButton.style, {
      border: "1px solid #ef4444",
      color: "#f87171"
    });

    cancelButton.addEventListener("click", () => {
      hrCancelAnswerCorrection(detailRow, row);
    });

    actionGroup.appendChild(cancelButton);
  }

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
      zIndex: "99999",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      background: "rgba(15, 23, 42, 0.65)",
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

async function hrFinishAnswerCorrection(detailRow, row) {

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

  // Konfirmasi sebelum menyimpan.
  const confirmed = await hrShowCorrectionConfirmModal({

    title: "Konfirmasi Penyimpanan Perubahan",

    message:
      "Pastikan identitas peserta sudah benar.\\n\\n" +
      "Nama peserta: " + participantName + "\\n" +
      "Token: " + participantToken + "\\n\\n" +
      "Rincian perubahan:\\n" +
      "• Koreksi jawaban baru: " + applyCount + "\\n" +
      "• Pembatalan koreksi lama: " + revertCount + "\\n" +
      "• Total perubahan: " + correctionCount + "\\n\\n" +
      "Nilai peserta akan dihitung ulang setelah perubahan disimpan.\\n\\n" +
      "Apakah Anda yakin ingin melanjutkan?",

    confirmText: "Ya, Simpan",
    cancelText: "Kembali"

  });

  // HR memilih kembali.
  // Perubahan sementara tetap tersedia untuk diedit.
  if (!confirmed) return;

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

async function hrCancelAnswerCorrection(detailRow, row) {

  const state = detailRow._correctionState;

  if (!state || !state.editMode) return;

  const correctionCount = Object.keys(
    state.corrections || {}
  ).length;

  const participantName =
    hrDashboardValue(row, "Nama") || "-";

  // Jika sudah ada perubahan sementara, minta konfirmasi.
  if (correctionCount > 0) {

    const confirmed = await hrShowCorrectionConfirmModal({

      title: "Konfirmasi Pembatalan",

      message:
        "Apakah Anda yakin ingin membatalkan penyuntingan?\n\n" +
        "Nama peserta: " + participantName + "\n" +
        "Token: " + state.token + "\n" +
        "Jumlah koreksi sementara: " + correctionCount + "\n\n" +
        "Seluruh perubahan sementara akan dibuang.\n" +
        "Tidak ada perubahan yang disimpan ke Google Sheets.",

      confirmText: "Ya, Batalkan",
      cancelText: "Kembali Menyunting"

    });

    if (!confirmed) return;

  }

  // Hapus seluruh perubahan sementara.
  state.editMode = false;
  state.incorrect = {};
  state.corrections = {};

  // Tampilkan kembali jawaban asli peserta.
  hrRenderParticipantAnswers(detailRow, row);

  hrNotify(
    "Penyuntingan dibatalkan. Tidak ada perubahan yang disimpan.",
    "warning"
  );

}




/* =========================================================
   15. TABLE INFORMATION
========================================================= */

function hrUpdateTableInformation(count) {

  const element = $("tableInformation");

  if (!element) return;

  element.textContent =
    `Menampilkan ${hrFormatNumber(count)} dari ` +
    `${hrFormatNumber(HR_STATE.peserta.length)} peserta`;

}


/* =========================================================
   16. RESET FILTERS
========================================================= */

function hrResetDashboardFilters() {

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
   17. EVENT LISTENERS
========================================================= */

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
      hrLoadDashboardData
    );

  }

  if (refreshData) {

    refreshData.addEventListener(
      "click",
      hrLoadDashboardData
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
========================================================= */

const HR_DASHBOARD_CONFIG = Object.freeze({

  REQUIRED_HEADERS: [
    "Waktu",
    "Token",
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
    return;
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

      return;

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

  const filtered = HR_STATE.peserta.filter(row => {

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
      token.includes(search);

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

  HR_STATE.filteredPeserta = filtered;

  hrRenderParticipantTable(filtered);

  hrUpdateTableInformation(filtered.length);

}


/* =========================================================
   12. RENDER PARTICIPANT TABLE
========================================================= */

function hrRenderParticipantTable(data) {

  const tbody = $("participantTableBody");

  if (!tbody) return;

  const isAdmin = hrCanReadDetails();

  if (!data.length) {

    tbody.innerHTML = `
      <tr>
        <td colspan="${isAdmin ? 7 : 6}" class="empty-state">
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

  data.forEach((row, index) => {

    const tr = document.createElement("tr");

    const values = [
      hrDashboardValue(row, "Waktu"),
      hrDashboardValue(row, "Token"),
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

      detailCell.colSpan = 7;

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

function hrToggleParticipantDetail(index, button) {

  if (!hrCanReadDetails()) {

    hrNotify(
      "Akses detail jawaban hanya tersedia untuk HR Admin.",
      "error"
    );

    return;

  }

  const rows = $("participantTableBody");

  if (!rows) return;

  const detailRow = rows.querySelector(
    `tr[data-detail-index="${index}"]`
  );

  if (!detailRow) return;

  const shouldOpen = detailRow.hidden;

  detailRow.hidden = !shouldOpen;

  button.textContent = shouldOpen
    ? "Tutup"
    : "Lihat";

  if (shouldOpen) {

    const participant =
      HR_STATE.filteredPeserta[index];

    hrRenderParticipantAnswers(
      detailRow,
      participant
    );

  }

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
    "Nama: " + participantName + " | Token: " + token;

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

  actionButton.textContent = state.editMode
    ? "Simpan / Selesai"
    : "Sunting";

  actionButton.addEventListener("click", () => {
    if (state.editMode) {
      hrFinishAnswerCorrection(detailRow, row);
    } else {
      hrStartAnswerCorrection(detailRow, row);
    }
  });

  actionGroup.appendChild(actionButton);

  // TOMBOL BATALKAN
  if (state.editMode) {

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "btn btn-secondary";
    cancelButton.textContent = "Batalkan";

    Object.assign(cancelButton.style, {
      border: "1px solid #ef4444",
      color: "#f87171"
    });

    cancelButton.addEventListener("click", () => {
      hrCancelAnswerCorrection(detailRow, row);
    });

    actionGroup.appendChild(cancelButton);
  }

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
      zIndex: "99999",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      background: "rgba(15, 23, 42, 0.65)",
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

async function hrFinishAnswerCorrection(detailRow, row) {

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

  // Konfirmasi sebelum menyimpan.
  const confirmed = await hrShowCorrectionConfirmModal({

    title: "Konfirmasi Penyimpanan Perubahan",

    message:
      "Pastikan identitas peserta sudah benar.\\n\\n" +
      "Nama peserta: " + participantName + "\\n" +
      "Token: " + participantToken + "\\n\\n" +
      "Rincian perubahan:\\n" +
      "• Koreksi jawaban baru: " + applyCount + "\\n" +
      "• Pembatalan koreksi lama: " + revertCount + "\\n" +
      "• Total perubahan: " + correctionCount + "\\n\\n" +
      "Nilai peserta akan dihitung ulang setelah perubahan disimpan.\\n\\n" +
      "Apakah Anda yakin ingin melanjutkan?",

    confirmText: "Ya, Simpan",
    cancelText: "Kembali"

  });

  // HR memilih kembali.
  // Perubahan sementara tetap tersedia untuk diedit.
  if (!confirmed) return;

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

async function hrCancelAnswerCorrection(detailRow, row) {

  const state = detailRow._correctionState;

  if (!state || !state.editMode) return;

  const correctionCount = Object.keys(
    state.corrections || {}
  ).length;

  const participantName =
    hrDashboardValue(row, "Nama") || "-";

  // Jika sudah ada perubahan sementara, minta konfirmasi.
  if (correctionCount > 0) {

    const confirmed = await hrShowCorrectionConfirmModal({

      title: "Konfirmasi Pembatalan",

      message:
        "Apakah Anda yakin ingin membatalkan penyuntingan?\n\n" +
        "Nama peserta: " + participantName + "\n" +
        "Token: " + state.token + "\n" +
        "Jumlah koreksi sementara: " + correctionCount + "\n\n" +
        "Seluruh perubahan sementara akan dibuang.\n" +
        "Tidak ada perubahan yang disimpan ke Google Sheets.",

      confirmText: "Ya, Batalkan",
      cancelText: "Kembali Menyunting"

    });

    if (!confirmed) return;

  }

  // Hapus seluruh perubahan sementara.
  state.editMode = false;
  state.incorrect = {};
  state.corrections = {};

  // Tampilkan kembali jawaban asli peserta.
  hrRenderParticipantAnswers(detailRow, row);

  hrNotify(
    "Penyuntingan dibatalkan. Tidak ada perubahan yang disimpan.",
    "warning"
  );

}




/* =========================================================
   15. TABLE INFORMATION
========================================================= */

function hrUpdateTableInformation(count) {

  const element = $("tableInformation");

  if (!element) return;

  element.textContent =
    `Menampilkan ${hrFormatNumber(count)} dari ` +
    `${hrFormatNumber(HR_STATE.peserta.length)} peserta`;

}


/* =========================================================
   16. RESET FILTERS
========================================================= */

function hrResetDashboardFilters() {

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
   17. EVENT LISTENERS
========================================================= */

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
      hrLoadDashboardData
    );

  }

  if (refreshData) {

    refreshData.addEventListener(
      "click",
      hrLoadDashboardData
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
