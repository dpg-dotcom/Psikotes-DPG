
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

  PAGE_SIZE: 50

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

async function hrLoadDashboardData() {

  if (!HR_STATE.isAuthenticated || !HR_STATE.idToken) {

    hrNotify(
      "Silakan login terlebih dahulu.",
      "warning"
    );

    return;

  }

  if (HR_STATE.isLoading) {
    return;
  }

  hrShowLoading("Mengambil data peserta...");

  hrSetDashboardMessage(
    "Menghubungi server dan mengambil data peserta..."
  );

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

    hrHideLoading();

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
      value.textContent = String(item.value || "-");

      Object.assign(value.style, {
        fontSize: "15px",
        fontWeight: "600",
        color: "#ffffff"
      });

      const correctionItem = state.incorrect[item.header];

      const correctedValue = correctionItem
        ? state.corrections[correctionItem.questionId]
        : undefined;

      const isCorrected = correctedValue !== undefined;

      const isEditable =
        group.key !== "MTK" &&
        state.editMode &&
        Boolean(correctionItem);

      // WARNA JAWABAN SALAH
      if (isEditable && !isCorrected) {

        card.classList.add("is-wrong");

        Object.assign(card.style, {
          background: "#7f1d1d",
          border: "1px solid #ef4444",
          cursor: "pointer"
        });

        card.title = "Klik untuk mengubah menjadi jawaban benar";
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");

        value.textContent =
          String(item.value || "-");

      }

      // WARNA JAWABAN YANG SUDAH DIPILIH UNTUK DIKOREKSI
      if (isEditable && isCorrected) {

        card.classList.add("is-corrected");

        Object.assign(card.style, {
          background: "#14532d",
          border: "1px solid #22c55e",
          cursor: "pointer"
        });

        card.title =
          "Klik kembali untuk membatalkan koreksi jawaban ini";

        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");

        value.textContent = correctedValue;

      }

      // KLIK MERAH = KOREKSI
      // KLIK HIJAU = KEMBALIKAN KE JAWABAN AWAL
      if (isEditable) {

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

 const confirmed = await hrShowCorrectionConfirmModal({
  title: "Konfirmasi Penyuntingan",
  message: "Apakah Anda yakin ingin menyunting jawaban peserta ini?",
  confirmText: "Ya, Lanjutkan",
  cancelText: "Batal"
});

if (!confirmed) return;

  const state = detailRow._correctionState;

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
        result?.msg ||
        "Pemeriksaan jawaban gagal."
      );
    }

   
    // Validasi struktur pemetaan 50 soal Subtes 1–4.
    const expectedCounts = {
      1: 13,
      2: 14,
      3: 13,
      4: 10
    };

    const availableHeaders = new Set(
      HR_STATE.headers
        .filter(header =>
          /^S[1-4]_\d{2}$/.test(header)
        )
    );

    const expectedTotal = 50;

    if (availableHeaders.size !== expectedTotal) {
      throw new Error(
        "Struktur header koreksi tidak sesuai. " +
        "Seharusnya tersedia 50 header Subtes 1–4."
      );
    }

    const incorrect = {};
    const received = result.incorrect || [];

    if (!Array.isArray(received)) {
      throw new Error(
        "Format daftar jawaban salah dari backend tidak valid."
      );
    }

    received.forEach(item => {

      const questionId = String(
        item.questionId || ""
      ).trim();

      const subtest = Number(item.subtest);

      const suffix = questionId.match(/(\d+)$/);

      if (!suffix) {
        throw new Error(
          "ID soal tidak memiliki nomor yang valid: " +
          questionId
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

      incorrect[header] = {
        questionId,
        currentAnswer: item.currentAnswer,
        correctAnswer: item.correctAnswer
      };

    });

    if (
      result.incorrectCount !== undefined &&
      Number(result.incorrectCount) !== received.length
    ) {
      throw new Error(
        "Jumlah jawaban salah dari backend tidak konsisten."
      );
    }

    state.incorrect = incorrect;
    state.corrections = {};
    state.editMode = true;

    hrRenderParticipantAnswers(detailRow, row);

    if (!result.incorrectCount) {
      hrNotify(
        "Tidak ditemukan jawaban salah pada Subtes 1–4.",
        "success"
      );
    } else {
      hrNotify(
        result.incorrectCount +
        " jawaban salah ditemukan. Pilih jawaban yang ingin dikoreksi.",
        "warning",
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

  const isAlreadyCorrected =
    Object.prototype.hasOwnProperty.call(
      state.corrections,
      item.questionId
    );

  if (isAlreadyCorrected) {

    // HIJAU DIKLIK KEMBALI MENJADI MERAH
    // Hapus koreksi sementara dan kembalikan jawaban awal.

    delete state.corrections[item.questionId];

    hrRenderParticipantAnswers(detailRow, row);

    hrNotify(
      "Koreksi " + header +
      " dibatalkan. Jawaban awal peserta dikembalikan.",
      "warning"
    );

    return;
  }

  // MERAH DIKLIK MENJADI HIJAU
  // Simpan kunci jawaban ke perubahan sementara.

  state.corrections[item.questionId] =
    item.correctAnswer;

  hrRenderParticipantAnswers(detailRow, row);

  hrNotify(
    "Jawaban " + header +
    " dipilih untuk dikoreksi.",
    "success"
  );

}
/* =========================================================
   14C. FINISH AND SAVE CORRECTIONS
========================================================= */

async function hrFinishAnswerCorrection(detailRow, row) {

  const state = detailRow._correctionState;

  const corrections = state.corrections || {};
  const correctionCount = Object.keys(corrections).length;

  // Jika tidak ada jawaban dipilih, cukup keluar dari mode sunting.
  if (!correctionCount) {

    state.editMode = false;
    state.incorrect = {};
    state.corrections = {};

    hrRenderParticipantAnswers(detailRow, row);

    hrNotify(
      "Mode penyuntingan selesai. Tidak ada perubahan disimpan."
    );

    return;

  }

  const note = window.prompt(
    "Tuliskan alasan koreksi jawaban peserta (minimal 5 karakter):"
  );

  if (note === null) return;

  if (note.trim().length < 5) {
    hrNotify(
      "Alasan koreksi minimal 5 karakter.",
      "warning"
    );
    return;
  }


  const participantName =
    hrDashboardValue(row, "Nama") || "-";

  const confirmed = await hrShowCorrectionConfirmModal({

    title: "Konfirmasi Penyimpanan Koreksi",

    message:
      "Pastikan identitas peserta sudah benar sebelum menyimpan.\n\n" +
      "Nama peserta: " + participantName + "\n" +
      "Token: " + state.token + "\n" +
      "Jumlah jawaban dikoreksi: " + correctionCount + "\n" +
      "Alasan: " + note.trim() + "\n\n" +
      "Jawaban yang dipilih akan disimpan dan nilai peserta dihitung ulang.\n\n" +
      "Apakah Anda yakin ingin menyimpan koreksi ini?",

    confirmText: "Ya, Simpan Koreksi",
    cancelText: "Periksa Kembali"

  });


  if (!confirmed) return;

  try {

    hrAdminRequireAccess("correction.write");

    hrShowLoading("Menyimpan koreksi jawaban...");

    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.CORRECTION,
      {
        idToken: HR_STATE.idToken,
        token: state.token,
        corrections,
        note: note.trim()
      }
    );

    if (!result || result.ok !== true) {
      throw new Error(
        result?.msg ||
        "Backend menolak penyimpanan koreksi."
      );
    }

    hrNotify(
      "Koreksi berhasil disimpan. IQ Final: " +
      (result.iqFinal ?? "-"),
      "success",
      6000
    );

    state.editMode = false;
    state.incorrect = {};
    state.corrections = {};

    // Tutup loading sebelum memuat ulang dashboard.
    hrHideLoading();

    await hrLoadDashboardData();

  } catch (error) {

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

  console.info("HR Dashboard events initialized.");
});

/* =========================================================
   END OF HR-DASHBOARD.JS
========================================================= */
