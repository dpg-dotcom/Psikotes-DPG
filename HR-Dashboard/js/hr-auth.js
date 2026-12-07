
/* =========================================================
   HR DASHBOARD V2
   GOOGLE AUTHENTICATION MODULE
   File: HR-Dashboard/js/hr-auth.js
========================================================= */

"use strict";


/* =========================================================
   01. AUTHENTICATION CONFIGURATION
========================================================= */

const HR_AUTH_CONFIG = Object.freeze({

  GOOGLE_SCRIPT_URL:
    "https://accounts.google.com/gsi/client",

  GIS_WAIT_TIMEOUT: 15000,

  AUTO_SELECT: false,

  CANCEL_ON_TAP_OUTSIDE: true

});


/* =========================================================
   02. AUTHENTICATION STATE
========================================================= */

let hrGoogleInitialized = false;
let hrGoogleInitializing = false;


/* =========================================================
   03. GOOGLE IDENTITY SERVICES INITIALIZATION
========================================================= */

function hrInitAuth() {

  if (hrGoogleInitialized || hrGoogleInitializing) {
    return;
  }

  hrGoogleInitializing = true;

  if (!HR_CONFIG.GOOGLE_CLIENT_ID) {

    hrGoogleInitializing = false;

    hrSetLoginStatus(
      "Konfigurasi Google Client ID belum diisi.",
      "error"
    );

    console.warn(
      "HR_AUTH: GOOGLE_CLIENT_ID belum dikonfigurasi."
    );

    return;
  }

  hrWaitForGoogleIdentity();

}


/**
 * Wait for Google Identity Services.
 * The GIS script is loaded asynchronously in hr.html.
 */

function hrWaitForGoogleIdentity() {

  const startedAt = Date.now();

  function checkGoogle() {

    if (
      window.google &&
      google.accounts &&
      google.accounts.id
    ) {

      hrInitializeGoogleIdentity();

      return;
    }

    if (
      Date.now() - startedAt >=
      HR_AUTH_CONFIG.GIS_WAIT_TIMEOUT
    ) {

      hrGoogleInitializing = false;

      hrSetLoginStatus(
        "Layanan login Google gagal dimuat. " +
        "Periksa koneksi internet dan coba muat ulang halaman.",
        "error"
      );

      return;
    }

    setTimeout(checkGoogle, 250);

  }

  checkGoogle();

}


/* =========================================================
   04. GOOGLE INITIALIZATION
========================================================= */

function hrInitializeGoogleIdentity() {

  if (hrGoogleInitialized) return;

  try {

    google.accounts.id.initialize({

      client_id: HR_CONFIG.GOOGLE_CLIENT_ID,

      callback: hrHandleGoogleCredential,

      auto_select: HR_AUTH_CONFIG.AUTO_SELECT,

      cancel_on_tap_outside:
        HR_AUTH_CONFIG.CANCEL_ON_TAP_OUTSIDE

    });

    hrRenderGoogleButton();

    hrGoogleInitialized = true;
    hrGoogleInitializing = false;

    hrSetLoginStatus(
      "Silakan login menggunakan akun Google HR.",
      "info"
    );

  } catch (error) {

    hrGoogleInitializing = false;

    hrSetLoginStatus(
      "Gagal menginisialisasi login Google.",
      "error"
    );

    hrHandleError(error, "Google Initialization");

  }

}


/* =========================================================
   05. GOOGLE LOGIN BUTTON
========================================================= */

function hrRenderGoogleButton() {

  const container = $("googleButton");

  if (!container) return;

  container.innerHTML = "";

  google.accounts.id.renderButton(
    container,
    {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "signin_with",
      shape: "rectangular",
      logo_alignment: "left",
      width: 280
    }
  );

}


/* =========================================================
   06. LOGIN STATUS
========================================================= */

function hrSetLoginStatus(message, type = "info") {

  const element = $("loginStatus");

  if (!element) return;

  element.textContent = String(message);

  element.dataset.type = type;

}


/* =========================================================
   07. GOOGLE CREDENTIAL CALLBACK
========================================================= */

async function hrHandleGoogleCredential(response) {

  if (
    !response ||
    typeof response.credential !== "string" ||
    !response.credential
  ) {

    hrSetLoginStatus(
      "Google tidak memberikan ID Token yang valid.",
      "error"
    );

    return;
  }

  const idToken = response.credential;

  hrSetLoginStatus(
    "Memverifikasi akun dengan server...",
    "info"
  );

  hrShowLoading("Memverifikasi akun HR...");

  try {

    /*
     * Backend verifies:
     * - Google token
     * - OAuth audience
     * - Email verification
     * - Email allowlist
     * - Assigned role
     */

    const result = await hrApiRequest(
      HR_CONFIG.ACTIONS.AUTH,
      {
        idToken
      }
    );

    if (!result || result.ok !== true) {

      throw new Error(
        result?.msg ||
        "Akun tidak diizinkan mengakses dashboard."
      );

    }

    if (
      !Object.values(HR_CONFIG.ROLES)
        .includes(result.role)
    ) {

      throw new Error(
        "Role akun tidak dikenali oleh aplikasi."
      );

    }

    /*
     * Store verified identity in memory.
     * Do not store the ID token in localStorage.
     */

    HR_STATE.idToken = idToken;

    HR_STATE.email = result.email || "";
    HR_STATE.nama = result.nama || result.email || "";

    HR_STATE.role = result.role;

    HR_STATE.permissions =
      Array.isArray(result.permissions)
        ? result.permissions
        : [];

    HR_STATE.isAuthenticated = true;

    /*
     * Confirm dashboard.read permission.
     */

    if (!hrHasPermission("dashboard.read")) {

      hrResetState();

      throw new Error(
        "Akun tidak memiliki izin membuka dashboard."
      );

    }

    hrShowDashboard();

    hrNotify(
      "Login berhasil. Selamat datang, " +
      HR_STATE.nama + ".",
      "success"
    );

   
    /*
     * Reset loading state from authentication
     * before loading dashboard data.
     */

    HR_STATE.isLoading = false;

    /*
     * Automatically load dashboard data.
     */

    if (typeof hrLoadDashboardData === "function") {

      await hrLoadDashboardData();
      window.dispatchEvent(new Event("hr:data-loaded"));

    } else {

      console.warn(
        "HR Dashboard data module belum tersedia."
      );

    }


  } catch (error) {

    hrResetState();

    hrShowLogin();

    hrSetLoginStatus(
      error.message ||
      "Login gagal. Silakan coba kembali.",
      "error"
    );

    console.error("HR Authentication Error:", error);

  } finally {

    hrHideLoading();

  }

}


/* =========================================================
   08. SHOW DASHBOARD
========================================================= */

function hrShowDashboard() {

  const loginSection = $("loginSection");
  const dashboardSection = $("dashboardSection");

  if (loginSection) {
    loginSection.hidden = true;
  }

  if (dashboardSection) {
    dashboardSection.hidden = false;
  }

  hrUpdateAccountInformation();

  hrApplyRoleVisibility();

}


/* =========================================================
   09. ACCOUNT INFORMATION
========================================================= */

function hrUpdateAccountInformation() {

  const email = $("accountEmail");
  const role = $("accountRole");

  if (email) {

    email.textContent =
      HR_STATE.email || "-";

  }

  if (role) {

    role.textContent =
      hrGetRoleLabel(HR_STATE.role);

  }

}


/* =========================================================
   10. ROLE-BASED VISIBILITY
========================================================= */

function hrApplyRoleVisibility() {

  const admin = hrIsAdmin();

  const canReadDetails =
    hrCanReadDetails();

  const adminSection = $("adminSection");

  const adminReportActions =
    $("adminReportActions");

  const detailHeader = $("detailHeader");

  const detailButton =
    $("btnPreviewDetail");

  /*
   * Admin-only controls.
   */

  if (adminSection) {
    adminSection.hidden = !admin;
  }

  if (adminReportActions) {
    adminReportActions.hidden = !canReadDetails;
  }

  if (detailHeader) {
    detailHeader.hidden = !canReadDetails;
  }

  if (detailButton) {
    detailButton.hidden = !canReadDetails;
  }

  /*
   * Plant Head receives summary only.
   */

  if (
    HR_STATE.role ===
    HR_CONFIG.ROLES.PLANT_HEAD
  ) {

    const table = $("participantTable");

    if (table) {
      table.hidden = true;
    }

  } else {

    const table = $("participantTable");

    if (table) {
      table.hidden = false;
    }

  }

}


/* =========================================================
   11. SHOW LOGIN
========================================================= */

function hrShowLogin() {

  const loginSection = $("loginSection");
  const dashboardSection = $("dashboardSection");

  if (loginSection) {
    loginSection.hidden = false;
  }

  if (dashboardSection) {
    dashboardSection.hidden = true;
  }

}



/* =========================================================
   12. LOGOUT — CUSTOM CENTER MODAL
========================================================= */

function hrLogout() {

  // Prevent multiple dialogs.
  if (document.getElementById("hrLogoutModal")) return;

  // Inject modal styles once.
  if (!document.getElementById("hrLogoutModalStyle")) {

    const style = document.createElement("style");
    style.id = "hrLogoutModalStyle";

    style.textContent = `
      #hrLogoutModal {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(3, 8, 18, .78);
        backdrop-filter: blur(5px);
        animation: hrLogoutFade .2s ease;
      }

      #hrLogoutModal .hr-logout-card {
        width: 100%;
        max-width: 410px;
        padding: 30px;
        border: 1px solid rgba(212,168,67,.35);
        border-radius: 18px;
        background: #172338;
        color: #f8fafc;
        text-align: center;
        box-shadow: 0 25px 70px rgba(0,0,0,.45);
        animation: hrLogoutPop .25s ease;
      }

      #hrLogoutModal .hr-logout-icon {
        width: 58px;
        height: 58px;
        margin: 0 auto 18px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: rgba(212,168,67,.13);
        color: #d4a843;
        font-size: 26px;
      }

      #hrLogoutModal h3 {
        margin: 0 0 10px;
        font-size: 21px;
        color: #ffffff;
      }

      #hrLogoutModal p {
        margin: 0 0 25px;
        color: #a9b8cc;
        font-size: 14px;
        line-height: 1.6;
      }

      #hrLogoutModal .hr-logout-actions {
        display: flex;
        justify-content: center;
        gap: 12px;
      }

      #hrLogoutModal button {
        min-width: 125px;
        padding: 12px 18px;
        border: 0;
        border-radius: 9px;
        cursor: pointer;
        font-size: 14px;
        font-weight: 600;
        transition: .2s ease;
      }

      #hrLogoutModal .hr-logout-cancel {
        background: #293b55;
        color: #ffffff;
      }

      #hrLogoutModal .hr-logout-confirm {
        background: #b85c50;
        color: #ffffff;
      }

      #hrLogoutModal button:hover {
        filter: brightness(1.12);
        transform: translateY(-1px);
      }

      #hrLogoutModal button:focus-visible {
        outline: 3px solid #d4a843;
        outline-offset: 3px;
      }

      @keyframes hrLogoutFade {
        from { opacity: 0; }
        to { opacity: 1; }
      }

      @keyframes hrLogoutPop {
        from {
          opacity: 0;
          transform: translateY(12px) scale(.97);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      @media (max-width: 480px) {
        #hrLogoutModal .hr-logout-card {
          padding: 24px 18px;
        }

        #hrLogoutModal .hr-logout-actions {
          flex-direction: column-reverse;
        }

        #hrLogoutModal button {
          width: 100%;
        }
      }
    `;

    document.head.appendChild(style);
  }

  // Create modal.
  const modal = document.createElement("div");
  modal.id = "hrLogoutModal";
  modal.setAttribute("role", "presentation");

  const card = document.createElement("div");
  card.className = "hr-logout-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "hrLogoutTitle");

  const icon = document.createElement("div");
  icon.className = "hr-logout-icon";
  icon.textContent = "↪";

  const title = document.createElement("h3");
  title.id = "hrLogoutTitle";
  title.textContent = "Konfirmasi Keluar";

  const message = document.createElement("p");
  message.textContent =
    "Apakah kamu yakin ingin keluar dari HR Dashboard?";

  const actions = document.createElement("div");
  actions.className = "hr-logout-actions";

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "hr-logout-cancel";
  cancelButton.textContent = "Batal";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.className = "hr-logout-confirm";
  confirmButton.textContent = "Ya, Keluar";

  actions.append(cancelButton, confirmButton);
  card.append(icon, title, message, actions);
  modal.appendChild(card);
  document.body.appendChild(modal);

  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  function closeModal() {
    modal.remove();
    document.body.style.overflow = previousOverflow;
    document.removeEventListener("keydown", handleKeydown);
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      closeModal();
    }

    if (event.key === "Tab") {
      event.preventDefault();

      const target =
        document.activeElement === cancelButton
          ? confirmButton
          : cancelButton;

      target.focus();
    }
  }

  cancelButton.addEventListener("click", closeModal);

  modal.addEventListener("click", event => {
    if (event.target === modal) {
      closeModal();
    }
  });

  document.addEventListener("keydown", handleKeydown);

  confirmButton.addEventListener("click", () => {

    confirmButton.disabled = true;
    confirmButton.textContent = "Memproses...";

    closeModal();

    // Clear application state.
    hrResetState();

    // Reset Google automatic account selection.
    if (
      window.google &&
      google.accounts &&
      google.accounts.id
    ) {
      google.accounts.id.disableAutoSelect();
    }

    // Return to login screen.
    hrShowLogin();

    hrSetLoginStatus(
      "Kamu telah keluar dari HR Dashboard.",
      "info"
    );

    hrNotify(
      "Logout berhasil.",
      "success"
    );

    // Clear search and filter inputs.
    const search = $("searchInput");
    const category = $("filterKategori");
    const date = $("filterTanggal");

    if (search) search.value = "";
    if (category) category.value = "";
    if (date) date.value = "";

  });

  // Focus the safe action initially.
  cancelButton.focus();

}
/* =========================================================
   13. AUTHENTICATION EVENT LISTENERS
========================================================= */

function hrBindAuthEvents() {

  const logoutButton = $("btnLogout");

  if (logoutButton) {

    logoutButton.addEventListener(
      "click",
      hrLogout
    );

  }

}


/* =========================================================
   14. AUTHENTICATION MODULE TEST
========================================================= */

function hrAuthModuleCheck() {

  const checks = [

    {
      name: "Google initialization tersedia",
      passed:
        typeof hrInitAuth === "function"
    },

    {
      name: "Credential callback tersedia",
      passed:
        typeof hrHandleGoogleCredential === "function"
    },

    {
      name: "Role visibility tersedia",
      passed:
        typeof hrApplyRoleVisibility === "function"
    },

    {
      name: "Logout tersedia",
      passed:
        typeof hrLogout === "function"
    },

    {
      name: "API request tersedia",
      passed:
        typeof hrApiRequest === "function"
    }

  ];

  const passed = checks.filter(
    item => item.passed
  ).length;

  const report = {
    module: "hr-auth.js",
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
   END OF HR-AUTH.JS
========================================================= */
