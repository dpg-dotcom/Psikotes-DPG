
/* =========================================================
   HR DASHBOARD V2
   REPORT PREVIEW MODULE
   File: HR-Dashboard/js/hr-report.js
========================================================= */

"use strict";


/* =========================================================
   01. REPORT CONFIGURATION
========================================================= */

const HR_REPORT_CONFIG = Object.freeze({

  SUMMARY_COLUMN_COUNT: 7,

  ANSWER_COLUMN_COUNT: 66,

  SUMMARY_TITLE:
    "Pratinjau Rekap Hasil Psikotes CFIT 3B",

  DETAIL_TITLE:
    "Pratinjau Detail Jawaban Psikotes CFIT 3B"

});


/* =========================================================
   02. REPORT ACCESS VALIDATION
========================================================= */

function hrCanPreviewSummary() {

  return (
    HR_STATE.isAuthenticated &&
    (
      HR_STATE.role === HR_CONFIG.ROLES.ADMIN ||
      HR_STATE.role === HR_CONFIG.ROLES.VIEWER
    )
  );

}


function hrCanPreviewDetails() {

  return (
    HR_STATE.isAuthenticated &&
    hrCanReadDetails() &&
    hrIsAdmin()
  );

}


/* =========================================================
   03. GET FILTERED REPORT DATA
========================================================= */

/**
 * Use the same filtered dataset currently displayed
 * in the dashboard.
 *
 * Never use unfiltered browser data for the report.
 */

function hrGetReportData() {

  if (!Array.isArray(HR_STATE.filteredPeserta)) {
    return [];
  }

  return HR_STATE.filteredPeserta.slice();

}


/* =========================================================
   04. GET REPORT HEADERS
========================================================= */

function hrGetReportHeaders(includeDetails = false) {

  const headers = HR_STATE.headers;

  if (!Array.isArray(headers) || headers.length < 7) {
    throw new Error(
      "Struktur header laporan belum tersedia."
    );
  }

  if (!includeDetails) {

    return headers.slice(
      0,
      HR_REPORT_CONFIG.SUMMARY_COLUMN_COUNT
    );

  }

  if (!hrCanPreviewDetails()) {

    throw new Error(
      "Akses laporan detail hanya tersedia untuk HR Admin."
    );

  }

  if (
    headers.length !==
    HR_REPORT_CONFIG.SUMMARY_COLUMN_COUNT +
    HR_REPORT_CONFIG.ANSWER_COLUMN_COUNT
  ) {

    throw new Error(
      "Jumlah kolom laporan detail tidak sesuai."
    );

  }

  return headers.slice();

}


/* =========================================================
   05. VALIDATE REPORT ROWS
========================================================= */

function hrValidateReportRows(rows, includeDetails = false) {

  const expectedLength = includeDetails
    ? HR_REPORT_CONFIG.SUMMARY_COLUMN_COUNT +
      HR_REPORT_CONFIG.ANSWER_COLUMN_COUNT
    : HR_REPORT_CONFIG.SUMMARY_COLUMN_COUNT;

  for (const row of rows) {

    if (!Array.isArray(row)) {
      throw new Error(
        "Format baris laporan tidak valid."
      );
    }

    if (row.length < expectedLength) {
      throw new Error(
        "Jumlah kolom data tidak sesuai dengan laporan."
      );
    }

  }

  return true;

}


/* =========================================================
   06. OPEN REPORT PREVIEW
========================================================= */

function hrOpenReportPreview(includeDetails = false) {

  try {

    if (!HR_STATE.isAuthenticated) {

      throw new Error(
        "Silakan login terlebih dahulu."
      );

    }

    /*
     * Plant Head receives aggregate summary only.
     * Do not expose participant rows.
     */

    if (
      HR_STATE.role ===
      HR_CONFIG.ROLES.PLANT_HEAD
    ) {

      throw new Error(
        "Plant Head hanya memiliki akses ringkasan agregat, " +
        "bukan laporan tabel peserta."
      );

    }

    if (includeDetails && !hrCanPreviewDetails()) {

      throw new Error(
        "Anda tidak memiliki akses melihat detail jawaban."
      );

    }

    if (!includeDetails && !hrCanPreviewSummary()) {

      throw new Error(
        "Anda tidak memiliki akses melihat laporan."
      );

    }

    const rows = hrGetReportData();

    if (!rows.length) {

      throw new Error(
        "Tidak ada data peserta untuk ditampilkan pada laporan."
      );

    }

    const headers =
      hrGetReportHeaders(includeDetails);

    hrValidateReportRows(
      rows,
      includeDetails
    );

    /*
     * Store current report data in memory.
     * This is the exact dataset used by Excel export.
     */

    HR_STATE.currentReport = {
      title: includeDetails
        ? HR_REPORT_CONFIG.DETAIL_TITLE
        : HR_REPORT_CONFIG.SUMMARY_TITLE,

      headers: headers.slice(),

      data: rows.map(row =>
        row.slice(0, headers.length)
      ),

      includeDetails,

      generatedAt: new Date(),

      role: HR_STATE.role,

      email: HR_STATE.email

    };

    HR_STATE.reportIncludeDetails =
      includeDetails;

    hrRenderReportPreview(
      HR_STATE.currentReport
    );

    const modal = $("previewModal");

    if (!modal) {

      throw new Error(
        "Elemen pratinjau laporan tidak ditemukan."
      );

    }

    modal.hidden = false;

    document.body.style.overflow = "hidden";

  } catch (error) {

    hrHandleError(
      error,
      "Open Report Preview"
    );

  }

}


/* =========================================================
   07. RENDER REPORT PREVIEW
========================================================= */

function hrRenderReportPreview(report) {

  const title = $("previewTitle");

  const information = $("previewInformation");

  const head = $("previewTableHead");

  const body = $("previewTableBody");

  if (!title || !information || !head || !body) {

    throw new Error(
      "Komponen tabel pratinjau belum tersedia."
    );

  }

  title.textContent = report.title;

  const reportType = report.includeDetails
    ? "Rekap beserta 66 jawaban"
    : "Rekap hasil peserta";

  information.textContent =
    `${report.data.length} peserta | ` +
    `${reportType} | ` +
    `Dibuat ${hrFormatDateTime(report.generatedAt)}`;

  /*
   * Build table header safely.
   */

  const headerRow = document.createElement("tr");

  report.headers.forEach(header => {

    const th = document.createElement("th");

    th.textContent = String(header);

    headerRow.appendChild(th);

  });

  head.replaceChildren(headerRow);

  /*
   * Build table body safely.
   */

  const fragment = document.createDocumentFragment();

  report.data.forEach(row => {

    const tr = document.createElement("tr");

    row.forEach(value => {

      const td = document.createElement("td");

      td.textContent =
        value === null ||
        value === undefined ||
        value === ""
          ? "-"
          : String(value);

      tr.appendChild(td);

    });

    fragment.appendChild(tr);

  });

  body.replaceChildren(fragment);

}


/* =========================================================
   08. CLOSE REPORT PREVIEW
========================================================= */

function hrCloseReportPreview() {

  const modal = $("previewModal");

  if (modal) {
    modal.hidden = true;
  }

  document.body.style.overflow = "";

}


/* =========================================================
   09. DOWNLOAD CURRENT REPORT
========================================================= */

async function hrDownloadCurrentReport() {

  if (!HR_STATE.currentReport) {

    hrNotify(
      "Tidak ada laporan yang sedang dibuka.",
      "warning"
    );

    return;

  }

  if (
    HR_STATE.currentReport.includeDetails &&
    !hrCanPreviewDetails()
  ) {

    hrNotify(
      "Akses ekspor detail tidak diizinkan.",
      "error"
    );

    return;

  }

  if (typeof hrExportExcel !== "function") {

    hrNotify(
      "Modul Excel belum tersedia.",
      "warning"
    );

    return;

  }

  await hrExportExcel(
    HR_STATE.currentReport
  );

}


/* =========================================================
   10. REPORT EVENT LISTENERS
========================================================= */

function hrBindReportEvents() {

  const summaryButton =
    $("btnPreviewReport");

  const detailButton =
    $("btnPreviewDetail");

  const closeButton =
    $("btnClosePreview");

  const backdrop =
    $("previewBackdrop");

  const downloadButton =
    $("btnDownloadExcel");

  if (summaryButton) {

    summaryButton.addEventListener(
      "click",
      () => hrOpenReportPreview(false)
    );

  }

  if (detailButton) {

    detailButton.addEventListener(
      "click",
      () => hrOpenReportPreview(true)
    );

  }

  if (closeButton) {

    closeButton.addEventListener(
      "click",
      hrCloseReportPreview
    );

  }

  if (backdrop) {

    backdrop.addEventListener(
      "click",
      hrCloseReportPreview
    );

  }

  if (downloadButton) {

    downloadButton.addEventListener(
      "click",
      hrDownloadCurrentReport
    );

  }

  /*
   * Close modal with Escape key.
   */

  document.addEventListener(
    "keydown",
    event => {

      if (
        event.key === "Escape" &&
        $("previewModal") &&
        !$("previewModal").hidden
      ) {

        hrCloseReportPreview();

      }

    }
  );

}


/* =========================================================
   11. CLEAR REPORT STATE
========================================================= */

function hrClearReportState() {

  HR_STATE.currentReport = null;

  HR_STATE.reportIncludeDetails = false;

  const head = $("previewTableHead");
  const body = $("previewTableBody");

  if (head) {
    head.replaceChildren();
  }

  if (body) {
    body.replaceChildren();
  }

  const information = $("previewInformation");

  if (information) {
    information.textContent = "";
  }

}


/* =========================================================
   12. REPORT MODULE CHECK
========================================================= */

function hrReportModuleCheck() {

  const checks = [

    {
      name: "Report access validation",
      passed:
        typeof hrCanPreviewSummary === "function" &&
        typeof hrCanPreviewDetails === "function"
    },

    {
      name: "Report data retrieval",
      passed:
        typeof hrGetReportData === "function"
    },

    {
      name: "Report header validation",
      passed:
        typeof hrGetReportHeaders === "function"
    },

    {
      name: "Report preview rendering",
      passed:
        typeof hrRenderReportPreview === "function"
    },

    {
      name: "Report preview closing",
      passed:
        typeof hrCloseReportPreview === "function"
    },

    {
      name: "Excel export handoff",
      passed:
        typeof hrDownloadCurrentReport === "function"
    }

  ];

  const passed = checks.filter(
    item => item.passed
  ).length;

  const report = {

    module: "hr-report.js",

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


/* =========================================================
   END OF HR-REPORT.JS
========================================================= */
