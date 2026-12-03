
/* =========================================================
   HR DASHBOARD V2
   EXCEL EXPORT MODULE
   PT DHARMA PERKASA GEMILANG
   File: HR-Dashboard/js/hr-excel.js
========================================================= */

"use strict";


/* =========================================================
   01. EXCEL CONFIGURATION
========================================================= */

const HR_EXCEL_CONFIG = Object.freeze({

  COMPANY: "PT DHARMA PERKASA GEMILANG",

  SUMMARY_SHEET: "Rekap Hasil",

  DETAIL_SHEET: "Detail Jawaban",

  SUMMARY_COLUMNS: 7,

  ANSWER_COLUMNS: 66,

  LOGO_PATH: "HR-Dashboard/assets/dpg-logo.webp",

  COLORS: {
    NAVY: "FF172338",
    BLUE: "FF1E3A5F",
    GOLD: "FFD4A843",
    WHITE: "FFFFFFFF",
    TEXT: "FF334155",
    MUTED: "FF64748B",
    LIGHT: "FFEFF6FF",
    BORDER: "FFCBD5E1"
  }

});


/* =========================================================
   02. CHECK EXCELJS
========================================================= */

function hrExcelCheckLibrary() {

  if (
    typeof ExcelJS === "undefined" ||
    !ExcelJS.Workbook
  ) {

    throw new Error(
      "Library ExcelJS belum berhasil dimuat. " +
      "Periksa koneksi internet dan CDN."
    );

  }

  return true;

}


/* =========================================================
   03. SAFE EXCEL VALUE
========================================================= */

/**
 * Keep report values as literal text or numbers.
 * Do not interpret participant-provided strings
 * as spreadsheet formulas.
 */

function hrExcelSafeValue(value) {

  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return "";
  }

  if (typeof value === "number") {

    return Number.isFinite(value)
      ? value
      : "";

  }

  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }

  return String(value);

}


/* =========================================================
   04. LOAD LOGO AND CONVERT WEBP TO PNG
========================================================= */

/**
 * ExcelJS supports PNG/JPEG image embedding.
 * Convert the WebP logo into PNG in the browser.
 */

async function hrExcelLoadLogo() {

  try {

    const response = await fetch(
      HR_EXCEL_CONFIG.LOGO_PATH,
      {
        method: "GET",
        cache: "no-cache"
      }
    );

    if (!response.ok) {
      throw new Error(
        "Logo tidak dapat dimuat. HTTP " +
        response.status
      );
    }

    const blob = await response.blob();

    const objectUrl = URL.createObjectURL(blob);

    try {

      const image = new Image();

      await new Promise((resolve, reject) => {

        image.onload = resolve;
        image.onerror = () => reject(
          new Error("Gagal membaca gambar logo.")
        );

        image.src = objectUrl;

      });

      const canvas = document.createElement("canvas");

      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error(
          "Browser tidak mendukung konversi gambar."
        );
      }

      context.drawImage(
        image,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const pngBlob = await new Promise(resolve => {

        canvas.toBlob(
          resolve,
          "image/png"
        );

      });

      if (!pngBlob) {
        throw new Error(
          "Konversi logo ke PNG gagal."
        );
      }

      return await hrExcelBlobToBase64(pngBlob);

    } finally {

      URL.revokeObjectURL(objectUrl);

    }

  } catch (error) {

    console.warn(
      "Logo tidak dapat dimasukkan ke Excel:",
      error
    );

    /*
     * Logo is optional.
     * Report generation can continue without it.
     */

    return null;

  }

}


/* =========================================================
   05. BLOB TO BASE64
========================================================= */

function hrExcelBlobToBase64(blob) {

  return new Promise((resolve, reject) => {

    const reader = new FileReader();

    reader.onload = () => {

      const result = String(reader.result || "");

      const base64 = result.split(",")[1];

      if (!base64) {

        reject(
          new Error("Gagal mengubah gambar menjadi Base64.")
        );

        return;

      }

      resolve(base64);

    };

    reader.onerror = () => {

      reject(
        new Error("Gagal membaca file gambar.")
      );

    };

    reader.readAsDataURL(blob);

  });

}


/* =========================================================
   06. VALIDATE REPORT
========================================================= */

function hrExcelValidateReport(report) {

  if (!HR_STATE.isAuthenticated) {

    throw new Error(
      "Sesi login tidak valid."
    );

  }

  if (!report || typeof report !== "object") {

    throw new Error(
      "Data laporan tidak tersedia."
    );

  }

  if (
    !Array.isArray(report.headers) ||
    !Array.isArray(report.data)
  ) {

    throw new Error(
      "Struktur laporan tidak valid."
    );

  }

  if (!report.data.length) {

    throw new Error(
      "Tidak ada data peserta untuk diekspor."
    );

  }

  const expectedColumns = report.includeDetails
    ? HR_EXCEL_CONFIG.SUMMARY_COLUMNS +
      HR_EXCEL_CONFIG.ANSWER_COLUMNS
    : HR_EXCEL_CONFIG.SUMMARY_COLUMNS;

  if (report.headers.length !== expectedColumns) {

    throw new Error(
      `Jumlah kolom tidak sesuai. ` +
      `Diharapkan ${expectedColumns}, ` +
      `diterima ${report.headers.length}.`
    );

  }

  if (
    report.includeDetails &&
    !hrCanPreviewDetails()
  ) {

    throw new Error(
      "Ekspor detail hanya diperbolehkan untuk HR Admin."
    );

  }

  if (
    report.role !== HR_STATE.role ||
    report.email !== HR_STATE.email
  ) {

    throw new Error(
      "Identitas laporan tidak sesuai dengan sesi aktif."
    );

  }

  for (const row of report.data) {

    if (
      !Array.isArray(row) ||
      row.length !== expectedColumns
    ) {

      throw new Error(
        "Terdapat baris data dengan jumlah kolom tidak sesuai."
      );

    }

  }

  return true;

}


/* =========================================================
   07. WORKBOOK INITIALIZATION
========================================================= */

function hrExcelCreateWorkbook(report) {

  const workbook = new ExcelJS.Workbook();

  workbook.creator =
    "HR Department - DPG";

  workbook.lastModifiedBy =
    report.email || "HR Department - DPG";

  workbook.subject =
    "Laporan Hasil Psikotes CFIT 3B";

  workbook.title =
    report.title;

  workbook.company =
    HR_EXCEL_CONFIG.COMPANY;

  workbook.created = new Date();

  workbook.modified = new Date();

  workbook.calcProperties.fullCalcOnLoad = false;

  return workbook;

}


/* =========================================================
   08. WORKSHEET INITIALIZATION
========================================================= */

function hrExcelCreateWorksheet(workbook, report) {

  const worksheetName = report.includeDetails
    ? HR_EXCEL_CONFIG.DETAIL_SHEET
    : HR_EXCEL_CONFIG.SUMMARY_SHEET;

  const worksheet = workbook.addWorksheet(
    worksheetName,
    {
      views: [
        {
          state: "frozen",
          ySplit: 6,
          showGridLines: false
        }
      ],

      pageSetup: {
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        paperSize: 9,
        margins: {
          left: 0.25,
          right: 0.25,
          top: 0.5,
          bottom: 0.5,
          header: 0.2,
          footer: 0.2
        }
      }

    }
  );

  return worksheet;

}


/* =========================================================
   09. REPORT TITLE
========================================================= */

function hrExcelWriteTitle(
  worksheet,
  report,
  logoId = null
) {

  const columnCount = report.headers.length;

  /*
   * Company heading.
   */

  worksheet.mergeCells(
    1,
    1,
    1,
    columnCount
  );

  const companyCell = worksheet.getCell("A1");

  companyCell.value =
    HR_EXCEL_CONFIG.COMPANY;

  companyCell.font = {
    bold: true,
    size: 16,
    color: {
      argb: HR_EXCEL_CONFIG.COLORS.WHITE
    }
  };

  companyCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: {
      argb: HR_EXCEL_CONFIG.COLORS.NAVY
    }
  };

  companyCell.alignment = {
    horizontal: "center",
    vertical: "middle"
  };

  worksheet.getRow(1).height = 42;

  /*
   * Report title.
   */

  worksheet.mergeCells(
    2,
    1,
    2,
    columnCount
  );

  const titleCell = worksheet.getCell("A2");

  titleCell.value = report.title;

  titleCell.font = {
    bold: true,
    size: 13,
    color: {
      argb: HR_EXCEL_CONFIG.COLORS.NAVY
    }
  };

  titleCell.alignment = {
    horizontal: "center",
    vertical: "middle"
  };

  worksheet.getRow(2).height = 28;

  /*
   * Report metadata.
   */

  worksheet.mergeCells(
    3,
    1,
    3,
    columnCount
  );

  worksheet.getCell("A3").value =
    "Tanggal laporan: " +
    hrFormatDateTime(report.generatedAt);

  worksheet.getCell("A3").font = {
    italic: true,
    size: 10,
    color: {
      argb: HR_EXCEL_CONFIG.COLORS.MUTED
    }
  };

  worksheet.getCell("A3").alignment = {
    horizontal: "center"
  };

  /*
   * Participant count.
   */

  worksheet.mergeCells(
    4,
    1,
    4,
    columnCount
  );

  worksheet.getCell("A4").value =
    "Jumlah peserta: " +
    report.data.length;

  worksheet.getCell("A4").font = {
    bold: true,
    size: 10,
    color: {
      argb: HR_EXCEL_CONFIG.COLORS.TEXT
    }
  };

  worksheet.getCell("A4").alignment = {
    horizontal: "center"
  };

  /*
   * Export role.
   */

  worksheet.mergeCells(
    5,
    1,
    5,
    columnCount
  );

  worksheet.getCell("A5").value =
    "Diekspor oleh: " +
    (report.email || "-") +
    " | " +
    hrGetRoleLabel(report.role);

  worksheet.getCell("A5").font = {
    size: 9,
    color: {
      argb: HR_EXCEL_CONFIG.COLORS.MUTED
    }
  };

  worksheet.getCell("A5").alignment = {
    horizontal: "center"
  };

  /*
   * Optional logo.
   */

  if (logoId !== null) {

    worksheet.addImage(logoId, {
      tl: {
        col: 0.15,
        row: 0.1
      },

      ext: {
        width: 48,
        height: 38
      }
    });

  }

  /*
   * Gold accent.
   */

  worksheet.getRow(1).eachCell(cell => {

    cell.border = {
      bottom: {
        style: "medium",
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.GOLD
        }
      }
    };

  });

}


/* =========================================================
   10. COLUMN WIDTHS
========================================================= */

function hrExcelSetColumnWidths(worksheet, headers) {

  headers.forEach((header, index) => {

    let width = 16;

    if (index === 0) {
      width = 22;
    } else if (index === 1) {
      width = 18;
    } else if (index === 2) {
      width = 28;
    } else if (index === 3) {
      width = 12;
    } else if (index === 4) {
      width = 14;
    } else if (index === 5) {
      width = 24;
    } else if (index === 6) {
      width = 15;
    } else {
      width = 12;
    }

    worksheet.getColumn(index + 1).width = width;

  });

}


/* =========================================================
   11. TABLE HEADER
========================================================= */

function hrExcelWriteTableHeader(worksheet, headers) {

  const headerRow = worksheet.getRow(6);

  headerRow.values = headers;

  headerRow.height = 34;

  headerRow.eachCell(cell => {

    cell.font = {
      bold: true,
      size: 10,
      color: {
        argb: HR_EXCEL_CONFIG.COLORS.WHITE
      }
    };

    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: HR_EXCEL_CONFIG.COLORS.BLUE
      }
    };

    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true
    };

    cell.border = {
      top: {
        style: "thin",
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.GOLD
        }
      },
      bottom: {
        style: "thin",
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.GOLD
        }
      },
      left: {
        style: "thin",
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.BORDER
        }
      },
      right: {
        style: "thin",
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.BORDER
        }
      }
    };

  });

}


/* =========================================================
   12. TABLE DATA
========================================================= */

function hrExcelWriteTableData(worksheet, report) {

  report.data.forEach((row, rowIndex) => {

    const values = row.map(
      hrExcelSafeValue
    );

    const excelRow = worksheet.addRow(values);

    excelRow.height = 22;

    excelRow.eachCell(cell => {

      cell.font = {
        size: 10,
        color: {
          argb: HR_EXCEL_CONFIG.COLORS.TEXT
        }
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb:
            rowIndex % 2 === 0
              ? HR_EXCEL_CONFIG.COLORS.WHITE
              : HR_EXCEL_CONFIG.COLORS.LIGHT
        }
      };

      cell.alignment = {
        vertical: "middle",
        horizontal: "left"
      };

      cell.border = {
        bottom: {
          style: "hair",
          color: {
            argb: HR_EXCEL_CONFIG.COLORS.BORDER
          }
        }
      };

    });

  });

}


/* =========================================================
   13. AUTOFILTER
========================================================= */

function hrExcelApplyAutoFilter(
  worksheet,
  columnCount,
  rowCount
) {

  worksheet.autoFilter = {

    from: {
      row: 6,
      column: 1
    },

    to: {
      row: 6 + rowCount,
      column: columnCount
    }

  };

}


/* =========================================================
   14. PAGE FOOTER
========================================================= */

function hrExcelSetFooter(worksheet, report) {

  worksheet.headerFooter.oddFooter =
    "&LPT Dharma Perkasa Gemilang" +
    "&CHR Dashboard V2" +
    "&RHalaman &P dari &N";

  worksheet.headerFooter.oddHeader =
    "&C" + report.title;

  worksheet.pageSetup.printTitlesRow = "1:6";

}


/* =========================================================
   15. BUILD WORKBOOK
========================================================= */

async function hrExcelBuildWorkbook(report) {

  hrExcelValidateReport(report);

  hrExcelCheckLibrary();

  const workbook =
    hrExcelCreateWorkbook(report);

  const worksheet =
    hrExcelCreateWorksheet(workbook, report);

  /*
   * Load and embed company logo.
   */

  const logoBase64 =
    await hrExcelLoadLogo();

  let logoId = null;

  if (logoBase64) {

    logoId = workbook.addImage({

      base64: logoBase64,

      extension: "png"

    });

  }

  /*
   * Build report.
   */

  hrExcelWriteTitle(
    worksheet,
    report,
    logoId
  );

  hrExcelSetColumnWidths(
    worksheet,
    report.headers
  );

  hrExcelWriteTableHeader(
    worksheet,
    report.headers
  );

  hrExcelWriteTableData(
    worksheet,
    report
  );

  hrExcelApplyAutoFilter(
    worksheet,
    report.headers.length,
    report.data.length
  );

  hrExcelSetFooter(
    worksheet,
    report
  );

  return workbook;

}


/* =========================================================
   16. GENERATE FILE NAME
========================================================= */

function hrExcelGenerateFileName(report) {

  const date = new Date();

  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getDate()
  ).padStart(2, "0");

  const type = report.includeDetails
    ? "Detail_Jawaban"
    : "Rekap_Hasil";

  return (
    `Laporan_CFIT3B_${type}_${year}${month}${day}.xlsx`
  );

}


/* =========================================================
   17. DOWNLOAD WORKBOOK
========================================================= */

async function hrExcelDownload(workbook, filename) {

  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob(
    [buffer],
    {
      type:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }
  );

  const url = URL.createObjectURL(blob);

  try {

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

  } finally {

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

  }

}


/* =========================================================
   18. MAIN EXPORT FUNCTION
========================================================= */

async function hrExportExcel(report) {

  if (HR_STATE.isLoading) {
    return;
  }

  hrShowLoading("Membuat laporan Excel...");

  try {

    /*
     * Validate access and data.
     */

    hrExcelValidateReport(report);

    /*
     * Create workbook.
     */

    const workbook =
      await hrExcelBuildWorkbook(report);

    /*
     * Download.
     */

    const filename =
      hrExcelGenerateFileName(report);

    await hrExcelDownload(
      workbook,
      filename
    );

    hrNotify(
      "Laporan Excel berhasil dibuat.",
      "success"
    );

  } catch (error) {

    hrHandleError(
      error,
      "Excel Export"
    );

  } finally {

    hrHideLoading();

  }

}


/* =========================================================
   19. MODULE CHECK
========================================================= */

function hrExcelModuleCheck() {

  const checks = [

    {
      name: "ExcelJS availability check",
      passed:
        typeof hrExcelCheckLibrary === "function"
    },

    {
      name: "Report validation",
      passed:
        typeof hrExcelValidateReport === "function"
    },

    {
      name: "WebP logo conversion",
      passed:
        typeof hrExcelLoadLogo === "function"
    },

    {
      name: "Workbook builder",
      passed:
        typeof hrExcelBuildWorkbook === "function"
    },

    {
      name: "File name generator",
      passed:
        typeof hrExcelGenerateFileName === "function"
    },

    {
      name: "Excel download",
      passed:
        typeof hrExportExcel === "function"
    }

  ];

  const passed = checks.filter(
    item => item.passed
  ).length;

  const report = {

    module: "hr-excel.js",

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
   END OF HR-EXCEL.JS
========================================================= */
