/* =====================================================
   SOC4 PDA OUTBOUND - APP.JS
   รองรับ Staff ID ที่ไม่มีในระบบ
   ประวัติ Staff ID ที่ไม่พบ = แผนก "ไม่มีข้อมูล"
   ===================================================== */

const SUPABASE_URL = "https://kftmttuddfsdzrqqqjhc.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_l2aHjebrm4GU-eIAF9eLUg_1eoWcHFF";

const $ = id => document.getElementById(id);

let db = null;
let mode = "checkout";
let queue = [];
let pdas = [];
let staff = [];
let depts = [];
let history = [];

let soundOn = true;
let scanner = null;
let editContext = null;
let clockTimer = null;

const SUB_OPTIONS = [
  "YSL", "R89", "WASA", "RG", "PPO",
  "WAS", "DSR", "SPT", "CYD", "SPR"
];

// =====================================================
// UTILITIES
// =====================================================

function toast(msg) {
  let t = $("toast");

  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    document.body.appendChild(t);
  }

  t.textContent = msg;
  t.classList.add("show");

  clearTimeout(window.toastTimer);

  window.toastTimer = setTimeout(
    () => t.classList.remove("show"),
    2600
  );
}

function beep() {
  if (!soundOn) return;

  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    const o = c.createOscillator();
    const g = c.createGain();

    o.connect(g);
    g.connect(c.destination);

    o.frequency.value = 880;
    g.gain.value = .06;

    o.start();
    o.stop(c.currentTime + .12);
  } catch {}
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function val(id) {
  return $(id)?.value.trim() || "";
}

function normalizeId(id) {
  return String(id || "").trim().toUpperCase();
}

// =====================================================
// SUPABASE
// =====================================================

async function init() {
  const message = $("loginMessage");
  const form = $("loginForm");

  try {
    if (!window.supabase ||
        typeof window.supabase.createClient !== "function") {
      throw new Error("โหลด Supabase ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ");
    }

    db = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY
    );

    db.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        if (session) {
          void showApp(session.user);
        } else {
          showLogin();
        }
      }, 0);
    });

    if (message) {
      message.textContent = "พร้อมเข้าสู่ระบบ";
    }

  } catch (error) {
    console.error(error);

    if (message) {
      message.textContent = error.message;
    }

    if (form) {
      const button = form.querySelector("button");
      if (button) button.disabled = true;
    }
  }
}

void init();

function showLogin() {
  $("loginView").classList.remove("hidden");
  $("appView").classList.add("hidden");
}

async function showApp(user) {
  startClock();

  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");

  $("userEmail").textContent = user.email || "";

  await loadAll();
}

// =====================================================
// LOGIN
// =====================================================

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  const button =
    $("loginForm").querySelector('button[type="submit"]') ||
    $("loginForm").querySelector("button");

  if (button) button.disabled = true;

  if (!db) {
    $("loginMessage").textContent =
      "ระบบเชื่อมต่อ Supabase ยังไม่พร้อม";
    if (button) button.disabled = false;
    return;
  }

  $("loginMessage").textContent = "กำลังตรวจสอบข้อมูล...";

  try {
    const { error } = await db.auth.signInWithPassword({
      email: val("email"),
      password: val("password")
    });

    if (error) {
      $("loginMessage").textContent = error.message;
    } else {
      $("loginMessage").textContent = "เข้าสู่ระบบสำเร็จ";
    }

  } catch (error) {
    $("loginMessage").textContent = error.message;

  } finally {
    if (button) button.disabled = false;
  }
});

$("logoutBtn").onclick = async () => {
  const { error } = await db.auth.signOut();
  if (error) toast(error.message);
};

$("soundBtn").onclick = () => {
  soundOn = !soundOn;
  $("soundBtn").textContent = soundOn ? "🔔" : "🔕";
  toast(soundOn ? "เปิดเสียงแล้ว" : "ปิดเสียงแล้ว");
};

// =====================================================
// CLOCK
// =====================================================

function startClock() {
  const update = () => {
    const el = $("currentDateTime");

    if (el) {
      el.textContent = new Intl.DateTimeFormat("th-TH", {
        timeZone: "Asia/Bangkok",
        dateStyle: "medium",
        timeStyle: "medium",
        hour12: false
      }).format(new Date());
    }
  };

  update();
  clearInterval(clockTimer);

  clockTimer = setInterval(() => {
    update();
    if (pdas.length) renderStatus();
  }, 1000);
}

// =====================================================
// LOAD DATA
// =====================================================

async function loadAll() {
  try {
    const tables = [
      "departments",
      "staff",
      "pdas",
      "transactions"
    ];

    const results = await Promise.all(
      tables.map(table =>
        db.from(table).select("*")
      )
    );

    results.forEach((r, i) => {
      if (r.error) {
        throw new Error(
          tables[i] + ": " + r.error.message
        );
      }
    });

    [depts, staff, pdas, history] =
      results.map(r => r.data || []);

    renderAll();

  } catch (error) {
    console.error(error);
    toast("โหลดข้อมูลไม่สำเร็จ: " + error.message);
  }
}

function renderAll() {
  renderDepartments();
  renderStats();
  renderStatus();
  renderPdaTable();
  renderStaffTable();
  renderHistory();
  renderOverallSummary();
}

function renderDepartments() {
  const s = $("deptSelect");
  const old = s.value;

  s.innerHTML = depts.map(d => `
    <option value="${esc(d.id)}">
      ${esc(d.name)}
    </option>
  `).join("");

  const requested =
    new URLSearchParams(location.search).get("dept");

  const target = depts.find(d =>
    d.name.toLowerCase() ===
    (requested || "").toLowerCase()
  );

  if (target) s.value = target.id;
  else if (old) s.value = old;
}

function selectedDept() {
  return $("deptSelect").value;
}

// =====================================================
// STAFF LOOKUP
// =====================================================

// ค้นหาพนักงาน หากไม่พบจะคืนค่า null
function findStaff(staffId) {
  const key = normalizeId(staffId);

  if (!key) return null;

  return staff.find(s =>
    normalizeId(s.staff_id) === key
  ) || null;
}

// แสดงชื่อแผนกในประวัติ
// ถ้าไม่มี Staff ID ในระบบ แสดง "ไม่มีข้อมูล"
function getHistoryDepartment(h) {
  const person = findStaff(h.staff_id);

  if (!person) {
    return "ไม่มีข้อมูล";
  }

  const department = depts.find(
    d => d.id === person.department_id
  );

  return department?.name || "ไม่มีข้อมูล";
}

// =====================================================
// OVERALL SUMMARY
// =====================================================

function renderOverallSummary() {
  const total = pdas.length;

  const available = pdas.filter(
    p => p.status === "available"
  ).length;

  const checkedOut = pdas.filter(
    p => p.status === "checked_out"
  ).length;

  const repair = pdas.filter(
    p => p.status === "repair"
  ).length;

  const uniqueStaff = new Map();

  staff.forEach(s => {
    const id = normalizeId(s.staff_id);
    if (id && !uniqueStaff.has(id)) {
      uniqueStaff.set(id, s);
    }
  });

  const setText = (id, value) => {
    const el = $(id);
    if (el) el.textContent = value;
  };

  setText("overallPdaTotal", total);
  setText("overallStaffTotal", uniqueStaff.size);
  setText("overallCheckedOut", checkedOut);
  setText("overallRepair", repair);

  let sumAll = 0;
  let sumAvailable = 0;
  let sumOut = 0;
  let sumRepair = 0;

  const deptRows = depts.map(d => {
    const list = pdas.filter(
      p => p.department_id === d.id
    );

    const a = list.filter(
      p => p.status === "available"
    ).length;

    const o = list.filter(
      p => p.status === "checked_out"
    ).length;

    const r = list.filter(
      p => p.status === "repair"
    ).length;

    sumAll += list.length;
    sumAvailable += a;
    sumOut += o;
    sumRepair += r;

    return `
      <tr>
        <td>${esc(d.name)}</td>
        <td>${list.length}</td>
        <td>${a}</td>
        <td>${o}</td>
        <td>${r}</td>
      </tr>
    `;
  });

  const deptBody = $("overallDeptPdaTable");

  if (deptBody) {
    deptBody.innerHTML =
      deptRows.join("") ||
      '<tr><td colspan="5">ยังไม่มีข้อมูลแผนก</td></tr>';
  }

  setText("sumPdaAll", sumAll);
  setText("sumPdaAvailable", sumAvailable);
  setText("sumPdaOut", sumOut);
  setText("sumPdaRepair", sumRepair);

  const bySub = new Map();

  uniqueStaff.forEach(s => {
    const sub = String(s.sub || "").trim() || "ไม่ระบุ Sub";

    if (!bySub.has(sub)) {
      bySub.set(sub, new Set());
    }

    bySub.get(sub).add(normalizeId(s.staff_id));
  });

  const subRows = [...bySub.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "th"))
    .map(([sub, ids]) => `
      <tr>
        <td>${esc(sub)}</td>
        <td>${ids.size}</td>
      </tr>
    `);

  const subBody = $("overallSubStaffTable");

  if (subBody) {
    subBody.innerHTML =
      subRows.join("") ||
      '<tr><td colspan="2">ยังไม่มีข้อมูลพนักงาน</td></tr>';
  }

  setText("sumStaffAll", uniqueStaff.size);
}

// =====================================================
// DEPARTMENT STATS
// =====================================================

function renderStats() {
  const list = pdas.filter(
    p => p.department_id === selectedDept()
  );

  $("totalCount").textContent = list.length;

  $("availableCount").textContent =
    list.filter(p => p.status === "available").length;

  $("outCount").textContent =
    list.filter(p => p.status === "checked_out").length;

  $("repairCount").textContent =
    list.filter(p => p.status === "repair").length;
}

// =====================================================
// DATE / TIME
// =====================================================

function formatThaiDateTime(value, kind = "date") {
  if (!value) return "-";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) return "-";

  if (kind === "date") {
    return new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      day: "numeric",
      month: "numeric",
      year: "numeric"
    }).format(d);
  }

  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(d) + " น.";
}

// =====================================================
// USAGE DURATION
// =====================================================

function formatUsageDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "-";

  const s = Math.floor(ms / 1000);

  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;

  return (days ? days + " วัน " : "") +
    (hours ? hours + " ชม. " : "") +
    (mins ? mins + " นาที " : "") +
    secs + " วินาที";
}

// =====================================================
// PDA STATUS
// ว่างในตู้ = สีแดง
// ถูกเบิก = สีเขียว
// ซ่อม = สีส้ม
// =====================================================

function renderStatus() {
  const dept = depts.find(
    d => d.id === selectedDept()
  );

  const q = val("inventorySearch").toLowerCase();

  const all = pdas.filter(
    p => p.department_id === selectedDept()
  );

  const latestByPda = new Map();

  history.forEach(h => {
    const time = new Date(h.created_at).getTime();

    if (!Number.isFinite(time)) return;

    const oldTime = latestByPda.get(h.pda_id) || 0;

    if (time > oldTime) {
      latestByPda.set(h.pda_id, time);
    }
  });

  const list = all
    .filter(p =>
      (p.pda_id + " " + (p.serial_number || ""))
        .toLowerCase()
        .includes(q)
    )
    .sort((a, b) =>
      (latestByPda.get(b.pda_id) || 0) -
      (latestByPda.get(a.pda_id) || 0)
    );

  const available = all.filter(
    p => p.status === "available"
  ).length;

  const checkedOut = all.filter(
    p => p.status === "checked_out"
  ).length;

  const repair = all.filter(
    p => p.status === "repair"
  ).length;

  const heading = $("statusHeading");

  if (heading) {
    heading.textContent =
      `สถานะ PDA ในตู้นี้ (${dept?.name || "-"})`;
  }

  $("statusSummary").innerHTML = `
    <span>📦 ทั้งหมด ${all.length} เครื่อง</span>
    <span class="sum-red">🔴 ว่าง ${available} เครื่อง</span>
    <span class="sum-green">🟢 เบิกไป ${checkedOut} เครื่อง</span>
    <span class="sum-orange">🟠 ซ่อม ${repair} เครื่อง</span>
  `;

  const now = Date.now();

  $("statusGrid").innerHTML = list.map(p => {

    const colors = p.status === "checked_out"
      ? {
          bg: "#effcf3",
          border: "#198754",
          text: "#198754"
        }
      : p.status === "repair"
        ? {
            bg: "#fff8ed",
            border: "#e99a32",
            text: "#b76b0b"
          }
        : {
            bg: "#fff1f2",
            border: "#dc3545",
            text: "#dc3545"
          };

    const cls = p.status === "checked_out"
      ? "out"
      : p.status === "repair"
        ? "repair"
        : "available";

    const label = p.status === "checked_out"
      ? "ถูกเบิก"
      : p.status === "repair"
        ? "ซ่อมบำรุง"
        : "ว่างในตู้";

    const logs = history
      .filter(h => h.pda_id === p.pda_id)
      .sort((a, b) =>
        new Date(a.created_at) - new Date(b.created_at)
      );

    const lastCheckout = [...logs]
      .reverse()
      .find(h => h.action === "checkout");

    const checkoutAt = lastCheckout?.created_at
      ? new Date(lastCheckout.created_at)
      : null;

    const lastCheckin = checkoutAt
      ? logs.find(h =>
          h.action === "checkin" &&
          new Date(h.created_at) > checkoutAt
        )
      : null;

    const checkinAt = lastCheckin?.created_at
      ? new Date(lastCheckin.created_at)
      : null;

    const running =
      p.status === "checked_out" && checkoutAt;

    const usageEnd = running
      ? new Date(now)
      : checkinAt;

    const usage = checkoutAt && usageEnd
      ? formatUsageDuration(usageEnd - checkoutAt)
      : "-";

    return `
      <div
        class="status-card ${cls}"
        style="
          background-color:${colors.bg} !important;
          border-left:4px solid ${colors.border} !important;
        "
      >

        <div class="status-card-main">

          <div class="status-name">
            <span style="color:${colors.border}">●</span>
            <b>${esc(p.pda_id)}</b>
          </div>

          <small>
            🔢 SN: ${esc(p.serial_number || "-")} (PDA)
          </small>

          <small>
            📅 วันที่เบิกล่าสุด:
            ${checkoutAt
              ? formatThaiDateTime(checkoutAt, "date")
              : "-"}
          </small>

          <small>
            ⏰ เวลาเบิกล่าสุด:
            ${checkoutAt
              ? formatThaiDateTime(checkoutAt, "time")
              : "-"}
          </small>

          <small>
            👤 Staff ID ผู้เบิก:
            ${lastCheckout?.staff_id
              ? esc(lastCheckout.staff_id)
              : "-"}
          </small>

          <small>
            📅 วันที่คืนล่าสุด:
            ${checkinAt
              ? formatThaiDateTime(checkinAt, "date")
              : (running ? "ยังไม่คืน" : "-")}
          </small>

          <small>
            ⏰ เวลาคืนล่าสุด:
            ${checkinAt
              ? formatThaiDateTime(checkinAt, "time")
              : (running ? "กำลังใช้งาน" : "-")}
          </small>

          <small>
            👤 Staff ID ผู้คืน:
            ${lastCheckin?.staff_id
              ? esc(lastCheckin.staff_id)
              : (running ? "ยังไม่คืน" : "-")}
          </small>

          <small class="usage-time">
            ⏱️ เวลาการใช้งาน:
            ${usage}${running ? " (เรียลไทม์)" : ""}
          </small>

        </div>

        <span
          class="status-badge"
          style="
            display:inline-block !important;
            background-color:${colors.bg} !important;
            color:${colors.text} !important;
            padding:2px 6px;
            border-radius:4px;
            border:none !important;
          "
        >${label}</span>

      </div>
    `;
  }).join("") ||
    '<p class="hint">ไม่พบข้อมูล PDA ในแผนกนี้</p>';
}
function statusText(s) {
  return s === "available"
    ? "อยู่ในตู้"
    : s === "checked_out"
      ? "ถูกเบิก"
      : "ซ่อมบำรุง";
}

// =====================================================
// PDA TABLE
// =====================================================

function renderPdaTable() {
  const q = val("pdaSearch").toLowerCase();

  $("pdaTable").innerHTML = pdas
    .filter(p =>
      (
        (p.pda_id || "") + " " +
        (p.serial_number || "") + " " +
        (p.owner || "")
      ).toLowerCase().includes(q)
    )
    .map(p => {
      const d = depts.find(x =>
        x.id === p.department_id
      );

      return `
        <tr>
          <td><b>${esc(p.pda_id)}</b></td>

          <td class="sn-column">
            ${esc(p.serial_number || "-")}
          </td>

          <td>${esc(p.owner || "-")}</td>
          <td>${esc(d?.name || "-")}</td>

          <td>
            <span class="status-label ${
              p.status === "available" ? "available" :
              p.status === "checked_out" ? "out" : "repair"
            }">${statusText(p.status)}</span>
          </td>

          <td>
            <div class="table-actions">
              <button class="outline small-btn"
                onclick="editPda('${p.id}')">แก้ไข</button>

              <button class="outline small-btn danger"
                onclick="deletePda('${p.id}')">ลบ</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
}

// =====================================================
// STAFF TABLE
// =====================================================

function renderStaffTable() {
  const q = val("staffSearch").toLowerCase();

  $("staffTable").innerHTML = staff
    .filter(s =>
      (
        (s.staff_id || "") + " " +
        (s.full_name || "") + " " +
        (s.sub || "")
      ).toLowerCase().includes(q)
    )
    .map(s => `
      <tr>
        <td>${esc(s.staff_id)}</td>
        <td>${esc(s.full_name)}</td>
        <td>${esc(s.sub || "-")}</td>

        <td>
          ${esc(
            depts.find(d => d.id === s.department_id)?.name || "-"
          )}
        </td>

        <td>
          <div class="table-actions">
            <button class="outline small-btn"
              onclick="editStaff('${s.id}')">แก้ไข</button>

            <button class="outline small-btn danger"
              onclick="deleteStaff('${s.id}')">ลบ</button>
          </div>
        </td>
      </tr>
    `)
    .join("");
}

// =====================================================
// HISTORY
// =====================================================

function renderHistory() {
  const q = val("historySearch").toLowerCase();

  const sortedHistory = [...history].sort(
    (a, b) =>
      new Date(b.created_at) - new Date(a.created_at)
  );

  $("historyTable").innerHTML = sortedHistory
    .filter(h =>
      (
        (h.pda_id || "") + " " +
        (h.staff_id || "")
      ).toLowerCase().includes(q)
    )
    .map(h => `
      <tr>
        <td>
          ${new Date(h.created_at).toLocaleString("th-TH")}
        </td>

        <td>
          ${h.action === "checkout" ? "เบิกออก" : "คืนเข้าตู้"}
        </td>

        <td>${esc(h.pda_id)}</td>
        <td>${esc(h.staff_id)}</td>

        <td>
          ${esc(getHistoryDepartment(h))}
        </td>

        <td>${esc(h.actor_email || "-")}</td>
      </tr>
    `)
    .join("");
}

// =====================================================
// SEARCH EVENTS
// =====================================================

$("deptSelect").onchange = () => {
  renderStats();
  renderStatus();
};

$("inventorySearch")?.addEventListener(
  "input", renderStatus
);

$("pdaSearch")?.addEventListener(
  "input", renderPdaTable
);

$("staffSearch")?.addEventListener(
  "input", renderStaffTable
);

$("historySearch")?.addEventListener(
  "input", renderHistory
);

// =====================================================
// CHECKOUT / CHECKIN MODE
// =====================================================

function setMode(m) {
  mode = m;
  queue = [];

  $("checkoutMode").classList.toggle(
    "selected", m === "checkout"
  );

  $("checkinMode").classList.toggle(
    "selected", m === "checkin"
  );

  $("submitTxnBtn").textContent =
    m === "checkout"
      ? "ยืนยันเบิกออก"
      : "ยืนยันคืนเข้าตู้";

  renderQueue();
}

$("checkoutMode").onclick = () =>
  setMode("checkout");

$("checkinMode").onclick = () =>
  setMode("checkin");

// =====================================================
// FIND PDA
// =====================================================

function findPdaByCode(code) {
  const key = String(code || "")
    .trim()
    .toUpperCase();

  if (!key) {
    return { pda: null, ambiguous: false };
  }

  const matches = pdas.filter(p =>
    String(p.pda_id || "").trim().toUpperCase() === key ||
    String(p.serial_number || "").trim().toUpperCase() === key
  );

  if (matches.length > 1) {
    return { pda: null, ambiguous: true };
  }

  return {
    pda: matches[0] || null,
    ambiguous: false
  };
}

// =====================================================
// QUEUE
// =====================================================

function renderQueue() {
  $("queueCount").textContent =
    queue.length + " เครื่อง";

  $("queueList").classList.toggle(
    "empty",
    !queue.length
  );

  $("queueList").innerHTML = queue.length
    ? queue.map((id, i) => {
        const p = pdas.find(x =>
          normalizeId(x.pda_id) === normalizeId(id)
        );

        return `
          <div class="queue-item">
            <span>
              ${i + 1}.
              <b>${esc(p?.pda_id || id)}</b>

              <small>
                SN: ${esc(p?.serial_number || "-")}
              </small>
            </span>

            <button
              class="small-btn outline danger"
              onclick="removeQueue(${i})"
            >เอาออก</button>
          </div>
        `;
      }).join("")
    : "ยังไม่มีรายการ";
}

window.removeQueue = i => {
  queue.splice(i, 1);
  renderQueue();
};

// =====================================================
// ADD PDA
// =====================================================

$("addPdaBtn").onclick = () => {
  const scannedCode = val("pdaId");

  if (!scannedCode) {
    return toast("กรุณาสแกน PDA ชื่อ หรือ SN");
  }

  const result = findPdaByCode(scannedCode);

  if (result.ambiguous) {
    return toast("พบรหัสซ้ำ กรุณาตรวจสอบ PDA ชื่อ / SN");
  }

  if (!result.pda) {
    return toast("ไม่พบ PDA ชื่อ หรือ SN: " + scannedCode);
  }

  const p = result.pda;

  if (p.department_id !== selectedDept()) {
    const deptName =
      depts.find(d => d.id === p.department_id)?.name ||
      "แผนกอื่น";

    return toast(
      "PDA " + p.pda_id +
      " อยู่ในแผนก " + deptName +
      " ไม่ใช่แผนกที่เลือก"
    );
  }

  const id = p.pda_id;

  if (queue.some(item =>
    normalizeId(item) === normalizeId(id)
  )) {
    return toast("มี PDA " + id + " ในรายการแล้ว");
  }

  queue.push(id);

  $("pdaId").value = "";

  renderQueue();

  toast(
    "พบ " + p.pda_id +
    " | SN: " + (p.serial_number || "ไม่ระบุ")
  );

  beep();
};

$("pdaId").addEventListener("keydown", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("addPdaBtn").click();
  }
});

$("clearQueueBtn").onclick = () => {
  queue = [];
  renderQueue();
};

// =====================================================
// MAIN CHECKOUT / CHECKIN
// =====================================================

$("submitTxnBtn").onclick = async () => {

  const sid = val("staffId");
  const dept = selectedDept();

  if (!dept) {
    return toast("กรุณาเลือกแผนก");
  }

  if (!sid) {
    return toast("กรุณาสแกน Staff ID");
  }

  if (!queue.length) {
    return toast("กรุณาเพิ่ม PDA อย่างน้อย 1 เครื่อง");
  }

  // ค้นหา Staff ID
  // หากไม่พบ person จะเป็น null
  // แต่ยังอนุญาตให้ทำรายการได้
  const person = findStaff(sid);

  // ตรวจสอบแผนกของ Ops เฉพาะตอนเบิกเท่านั้น
  // ตอนคืน อนุญาตให้ Ops คนอื่นคืนแทนได้
  if (
    mode === "checkout" &&
    person &&
    person.department_id !== dept
  ) {
    return toast("พนักงานไม่ได้อยู่ในแผนกที่เลือก");
  }

  // ใช้ Staff ID จากทะเบียนถ้าพบ
  // ถ้าไม่พบ ใช้ Staff ID ที่ผู้ใช้กรอก
  const transactionStaffId = person
    ? person.staff_id
    : sid.trim();

  const actor =
    (await db.auth.getUser()).data.user?.email || "";

  // ตรวจสอบ PDA ก่อนบันทึก
  for (const id of queue) {

    const p = pdas.find(x =>
      normalizeId(x.pda_id) === normalizeId(id) &&
      x.department_id === dept
    );

    if (!p) {
      return toast("ไม่พบ PDA " + id + " ในแผนกนี้");
    }

    // เบิก PDA ได้แม้มีผู้ถือครองเดิมอยู่
    // แต่ห้ามเบิกเครื่องที่กำลังซ่อม
    if (
      mode === "checkout" &&
      p.status === "repair"
    ) {
      return toast(
        id + " อยู่ระหว่างซ่อม ไม่สามารถเบิกได้"
      );
    }

    // คืนได้เมื่อ PDA อยู่ในสถานะถูกเบิก
    // ไม่ตรวจสอบ Staff ID ให้ Ops คนอื่นคืนแทนได้
    if (
      mode === "checkin" &&
      p.status !== "checked_out"
    ) {
      return toast(
        id + " ไม่ได้อยู่ในสถานะถูกเบิก จึงคืนไม่ได้"
      );
    }
  }

  try {

    for (const id of queue) {

      const p = pdas.find(x =>
        normalizeId(x.pda_id) === normalizeId(id) &&
        x.department_id === dept
      );

      const next = mode === "checkout"
        ? {
            status: "checked_out",
            current_staff_id: transactionStaffId,
            checked_out_at: new Date().toISOString()
          }
        : {
            status: "available",
            current_staff_id: null,
            checked_out_at: null
          };

      // อัปเดตสถานะ PDA
      const { data: updated, error } = await db
        .from("pdas")
        .update(next)
        .eq("id", p.id)
        .eq("status", p.status)
        .select("id");

      if (error) throw error;

      if (!updated || updated.length === 0) {
        throw new Error(
          "สถานะ PDA " + id +
          " เปลี่ยนแปลงแล้ว กรุณาโหลดข้อมูลใหม่"
        );
      }

      // บันทึกประวัติ
      // department_id เก็บแผนกของ PDA
      // เพื่อไม่ให้ประวัติเดิมหายจากระบบ
      // ส่วนหน้าจอจะแสดงแผนก "ไม่มีข้อมูล"
      // เมื่อ Staff ID ไม่พบในทะเบียน
      const { error: logErr } =
        await db.from("transactions").insert({
          action: mode,
          pda_id: p.pda_id,
          staff_id: transactionStaffId,
          department_id: dept,
          actor_email: actor
        });

      if (logErr) throw logErr;
    }

    toast(
      mode === "checkout"
        ? "เบิก PDA สำเร็จ"
        : "คืน PDA สำเร็จ"
    );

    queue = [];

    $("staffId").value = "";

    renderQueue();

    await loadAll();

    beep();

  } catch (error) {
    console.error("TRANSACTION ERROR:", error);

    toast(
      "บันทึกไม่สำเร็จ: " + error.message
    );
  }
};

// =====================================================
// DIALOG
// =====================================================

function openDialog(title, fields, context) {
  editContext = context;

  $("dialogTitle").textContent = title;
  $("dialogFields").innerHTML = fields;

  $("editDialog").showModal();
}

function deptOptions(selected = "") {
  return depts.map(d => `
    <option
      value="${esc(d.id)}"
      ${d.id === selected ? "selected" : ""}
    >${esc(d.name)}</option>
  `).join("");
}

function subOptions(selected = "") {
  return `
    <option value="">เลือก Sub</option>
    ${SUB_OPTIONS.map(sub => `
      <option
        value="${sub}"
        ${sub === selected ? "selected" : ""}
      >${sub}</option>
    `).join("")}
  `;
}
// =====================================================
// ADD PDA
// =====================================================

$("newPdaBtn").onclick = () =>
  openDialog("เพิ่ม PDA", `
    <label>PDA ชื่อ
      <input name="pda_id" required placeholder="เช่น RC04">
    </label>

    <label>SN (Serial Number)
      <input name="serial_number" required>
    </label>

    <label>เจ้าของเครื่อง
      <input name="owner">
    </label>

    <label>แผนก
      <select name="department_id" required>
        ${deptOptions(selectedDept())}
      </select>
    </label>

    <label>สถานะ
      <select name="status">
        <option value="available">อยู่ในตู้</option>
        <option value="repair">ซ่อมบำรุง</option>
      </select>
    </label>
  `, { type: "pda" });

// =====================================================
// EDIT PDA
// =====================================================

window.editPda = id => {
  const p = pdas.find(x => x.id === id);

  if (!p) return toast("ไม่พบข้อมูล PDA");

  openDialog("แก้ไข PDA", `
    <label>PDA ID
      <input name="pda_id" required
        value="${esc(p.pda_id)}">
    </label>

    <label>SN (Serial Number)
      <input name="serial_number"
        value="${esc(p.serial_number || "")}">
    </label>

    <label>เจ้าของเครื่อง
      <input name="owner"
        value="${esc(p.owner || "")}">
    </label>

    <label>แผนก
      <select name="department_id">
        ${deptOptions(p.department_id)}
      </select>
    </label>

    <label>สถานะ
      <select name="status">
        <option value="available"
          ${p.status === "available" ? "selected" : ""}
        >อยู่ในตู้</option>

        <option value="repair"
          ${p.status === "repair" ? "selected" : ""}
        >ซ่อมบำรุง</option>

        <option value="checked_out"
          ${p.status === "checked_out" ? "selected" : ""}
        >ถูกเบิก</option>
      </select>
    </label>
  `, { type: "pda", id });
};

window.deletePda = async id => {
  if (!confirm("ยืนยันลบ PDA?")) return;

  const { error } = await db
    .from("pdas")
    .delete()
    .eq("id", id);

  if (error) return toast(error.message);

  await loadAll();

  toast("ลบข้อมูลแล้ว");
};

// =====================================================
// ADD STAFF
// =====================================================

$("newStaffBtn").onclick = () =>
  openDialog("เพิ่มพนักงาน", `
    <label>Staff ID
      <input name="staff_id" required>
    </label>

    <label>ชื่อ-นามสกุล
      <input name="full_name" required>
    </label>

    <label>Sub
      <select name="sub">
        ${subOptions()}
      </select>
    </label>

    <label>แผนก
      <select name="department_id" required>
        ${deptOptions(selectedDept())}
      </select>
    </label>
  `, { type: "staff" });

// =====================================================
// EDIT STAFF
// =====================================================

window.editStaff = id => {
  const s = staff.find(x => x.id === id);

  if (!s) return toast("ไม่พบข้อมูลพนักงาน");

  openDialog("แก้ไขพนักงาน", `
    <label>Staff ID
      <input name="staff_id" required
        value="${esc(s.staff_id)}">
    </label>

    <label>ชื่อ-นามสกุล
      <input name="full_name" required
        value="${esc(s.full_name)}">
    </label>

    <label>Sub
      <select name="sub">
        ${subOptions(s.sub || "")}
      </select>
    </label>

    <label>แผนก
      <select name="department_id" required>
        ${deptOptions(s.department_id)}
      </select>
    </label>
  `, { type: "staff", id });
};

window.deleteStaff = async id => {
  if (!confirm("ยืนยันลบพนักงาน?")) return;

  const { error } = await db
    .from("staff")
    .delete()
    .eq("id", id);

  if (error) return toast(error.message);

  await loadAll();

  toast("ลบข้อมูลแล้ว");
};

// =====================================================
// SAVE DIALOG
// =====================================================

$("editForm").onsubmit = async e => {
  e.preventDefault();

  const data = Object.fromEntries(
    new FormData(e.target).entries()
  );

  const table =
    editContext.type === "pda"
      ? "pdas"
      : "staff";

  const result = editContext.id
    ? await db
        .from(table)
        .update(data)
        .eq("id", editContext.id)
    : await db
        .from(table)
        .insert(data);

  if (result.error) {
    toast(result.error.message);
    return;
  }

  $("editDialog").close();

  await loadAll();

  toast("บันทึกข้อมูลแล้ว");
};

// =====================================================
// CAMERA SCANNER
// =====================================================

$("cameraBtn").onclick = async () => {

  if (scanner) {
    await scanner.stop();
    scanner.clear();

    scanner = null;

    $("reader").classList.add("hidden");

    $("cameraBtn").textContent = "▣ เปิดกล้องสแกน";

    return;
  }

  if (!window.Html5Qrcode) {
    return toast("โหลดระบบกล้องไม่สำเร็จ");
  }

  $("reader").classList.remove("hidden");

  scanner = new Html5Qrcode("reader");

  try {
    await scanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: {
          width: 230,
          height: 130
        }
      },
      async text => {
        $("pdaId").value = text;

        beep();

        await scanner.stop();
        scanner.clear();

        scanner = null;

        $("reader").classList.add("hidden");

        $("cameraBtn").textContent = "▣ เปิดกล้องสแกน";

        $("addPdaBtn").click();
      }
    );

    $("cameraBtn").textContent = "ปิดกล้อง";

  } catch (error) {
    console.error(error);

    toast("เปิดกล้องไม่ได้: ตรวจสอบสิทธิ์กล้องและ HTTPS");

    scanner = null;
  }
};

// =====================================================
// EXPORT HISTORY CSV
// =====================================================

$("exportBtn").onclick = () => {

  const rows = [
    [
      "วันเวลา",
      "รายการ",
      "PDA ID",
      "Staff ID",
      "แผนก",
      "ผู้บันทึก"
    ],

    ...[...history]
      .sort((a, b) =>
        new Date(b.created_at) -
        new Date(a.created_at)
      )
      .map(h => [
        new Date(h.created_at).toLocaleString("th-TH"),
        h.action === "checkout" ? "เบิกออก" : "คืนเข้าตู้",
        h.pda_id,
        h.staff_id,
        getHistoryDepartment(h),
        h.actor_email || ""
      ])
  ];

  const csv = "\uFEFF" + rows.map(r =>
    r.map(x =>
      '"' + String(x ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\r\n");

  const a = document.createElement("a");

  a.href = URL.createObjectURL(
    new Blob([csv], {
      type: "text/csv;charset=utf-8"
    })
  );

  a.download = "SOC4_PDA_History.csv";

  a.click();

  URL.revokeObjectURL(a.href);
};

// =====================================================
// NAVIGATION
// =====================================================

document.querySelectorAll(".nav").forEach(b => {

  b.onclick = () => {

    document.querySelectorAll(".nav").forEach(x =>
      x.classList.remove("active")
    );

    b.classList.add("active");

    document.querySelectorAll(".page").forEach(p =>
      p.classList.add("hidden")
    );

    $("page-" + b.dataset.page).classList.remove("hidden");

    $("pageTitle").textContent = b.textContent;
  };
});
