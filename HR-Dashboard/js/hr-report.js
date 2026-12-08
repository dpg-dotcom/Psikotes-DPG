/* =========================================================
   HR DASHBOARD V2
   DIRECT EXCEL REPORT MODULE
   PT DHARMA PERKASA GEMILANG
   File: HR-Dashboard/js/hr-report.js
========================================================= */

"use strict";

const HR_REPORT_CONFIG = Object.freeze({
  SUMMARY_COLUMN_COUNT: 7,
  SUMMARY_TITLE: "Rekap Hasil Psikotes CFIT 3B",
  HEADERS: [
    "Tanggal Tes",
    "Token",
    "Employed ID",
    "Nama",
    "IQ",
    "Kategori IQ",
    "Score Math"
  ]
});

/* =========================================================
   01. REPORT ACCESS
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

/* =========================================================
   02. GET FILTERED DATA
========================================================= */

function hrGetReportData() {
  if (!Array.isArray(HR_STATE.filteredPeserta)) {
    return [];
  }

  return HR_STATE.filteredPeserta.map((row, index) => {
    if (!Array.isArray(row) || row.length < 8) {
      throw new Error(
        `Format data peserta pada baris ${index + 1} tidak sesuai.`
      );
    }

    // Resolve by header name so legacy and updated backend column
    // orders both work. The Total column is excluded from Excel.
    const getValue = names => {
      const headerIndex = hrDashboardResolveHeader(names);
      return headerIndex >= 0 ? (row[headerIndex] ?? "") : "";
    };

    return [
      getValue(["Waktu", "Tanggal Tes"]),
      getValue(["Token"]),
      getValue(["Employed ID", "Employee ID", "ID Karyawan", "NIK Karyawan"]),
      getValue(["Nama", "Nama Peserta"]),
      getValue(["IQ Final", "IQ"]),
      getValue(["Kategori IQ Final", "Kategori IQ"]),
      getValue(["Score Math"])
    ];
  });
}

/* =========================================================
   03. BUILD REPORT OBJECT
========================================================= */

function hrCreateCurrentReport() {
  if (!hrCanPreviewSummary()) {
    throw new Error(
      "Akun ini tidak memiliki akses untuk mengunduh rekap peserta."
    );
  }

  if (HR_STATE.role === HR_CONFIG.ROLES.PLANT_HEAD) {
    throw new Error(
      "Plant Head hanya memiliki akses ringkasan agregat."
    );
  }

  const data = hrGetReportData();

  if (!data.length) {
    throw new Error(
      "Tidak ada hasil tes yang dapat diunduh. Periksa filter atau data peserta."
    );
  }

  const report = {
    title: HR_REPORT_CONFIG.SUMMARY_TITLE,
    headers: HR_REPORT_CONFIG.HEADERS.slice(),
    data,
    includeDetails: false,
    generatedAt: new Date(),
    role: HR_STATE.role,
    email: HR_STATE.email
  };

  HR_STATE.currentReport = report;
  HR_STATE.reportIncludeDetails = false;

  return report;
}

/* =========================================================
   04. DIRECT DOWNLOAD
========================================================= */

async function hrDownloadCurrentReport() {
  if (!hrCanPreviewSummary()) {
    hrNotify(
      "Anda tidak memiliki akses untuk mengunduh laporan.",
      "warning"
    );
    return;
  }

  if (typeof hrExportExcel !== "function") {
    hrNotify(
      "Modul Excel belum tersedia. Periksa pemuatan hr-excel.js.",
      "error"
    );
    return;
  }

  try {
    const report = hrCreateCurrentReport();
    await hrExportExcel(report);
  } catch (error) {
    hrHandleError(error, "Direct Excel Report");
  }
}

/* =========================================================
   05. EVENT LISTENERS
========================================================= */

function hrBindReportEvents() {
  /*
   * btnDownloadReport is the current dashboard button ID.
   * The other IDs are retained as compatibility fallbacks
   * for older copies of hr.html.
   */
  const buttonIds = [
    "btnDownloadReport",
    "btnDownloadExcel",
    "btnPreviewReport"
  ];

  const buttons = buttonIds
    .map(id => $(id))
    .filter(Boolean);

  const uniqueButtons = [...new Set(buttons)];

  uniqueButtons.forEach(button => {
    if (button.dataset.hrReportBound === "true") return;

    button.addEventListener("click", hrDownloadCurrentReport);
    button.dataset.hrReportBound = "true";
  });

  if (!uniqueButtons.length) {
    console.error(
      "Tombol unduh laporan tidak ditemukan. " +
      "Gunakan id='btnDownloadReport' pada tombol Unduh Rekap Excel."
    );
  }
}

/* =========================================================
   06. REPORT MODULE CHECK
========================================================= */

function hrReportModuleCheck() {
  const checks = [
    {
      name: "Validasi akses rekap",
      passed: typeof hrCanPreviewSummary === "function"
    },
    {
      name: "Pengambilan data terfilter",
      passed: typeof hrGetReportData === "function"
    },
    {
      name: "Pemetaan tujuh kolom Excel",
      passed: HR_REPORT_CONFIG.HEADERS.length === 7
    },
    {
      name: "Unduh Excel langsung",
      passed: typeof hrDownloadCurrentReport === "function"
    },
    {
      name: "Event listener tombol unduh",
      passed: typeof hrBindReportEvents === "function"
    }
  ];

  const passed = checks.filter(item => item.passed).length;
  const result = {
    module: "hr-report.js",
    status: passed === checks.length ? "PASS" : "FAIL",
    passed,
    total: checks.length,
    checks
  };

  console.table(checks);
  return result;
}

/* =========================================================
   END OF HR-REPORT.JS
========================================================= */
