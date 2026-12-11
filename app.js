
// =====================================================
// SOC4 PDA OUTBOUND MANAGEMENT
// Complete app.js
// Support: PDA Name / SN / Unknown Ops Staff ID
// =====================================================

// SUPABASE CONFIGURATION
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
let busy = false;

const SUB_OPTIONS = [
  "YSL", "R89", "WASA", "RG", "PPO",
  "WAS", "DSR", "SPT", "CYD", "SPR"
];

// =====================================================
// COMMON FUNCTIONS
// =====================================================

function toast(message) {
  let t = $("toast");

  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    document.body.appendChild(t);
  }

  t.textContent = message;
  t.classList.add("show");

  clearTimeout(window.toastTimer);

  window.toastTimer = setTimeout(() => {
    t.classList.remove("show");
  }, 3000);
}

function beep() {
  if (!soundOn) return;

  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();

    oscillator.connect(gain);
    gain.connect(audio.destination);

    oscillator.frequency.value = 880;
    gain.gain.value = 0.06;

    oscillator.start();
    oscillator.stop(audio.currentTime + 0.12);
  } catch (e) {
    console.warn("Audio unavailable:", e);
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function val(id) {
  return $(id)?.value?.trim() || "";
}

function normalize(value) {
  return String(value ?? "").trim().toUpperCase();
}

function formatThaiDateTime(value, kind = "date") {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  if (kind === "date") {
    return new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      day: "numeric",
      month: "numeric",
      year: "numeric"
    }).format(date);
  }

  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date) + " น.";
}

function formatUsageDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "-";

  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remain = seconds % 60;

  return (days ? days + " วัน " : "") +
    (hours ? hours + " ชม. " : "") +
    (minutes ? minutes + " นาที " : "") +
    remain + " วินาที";
}

function selectedDept() {
  return $("deptSelect")?.value || "";
}

function getStaff(staffId) {
  return staff.find(s =>
    normalize(s.staff_id) === normalize(staffId)
  ) || null;
}

function getDepartmentName(departmentId) {
  const department = depts.find(d =>
    String(d.id) === String(departmentId)
  );

  return department?.name || "ไม่มีในระบบ";
}

// =====================================================
// SUPABASE INITIALIZATION
// =====================================================

async function init() {
  const message = $("loginMessage");
  const form = $("loginForm");

  try {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      throw new Error("กรุณาตรวจสอบ Supabase URL และ Key");
    }

    if (
      !window.supabase ||
      typeof window.supabase.createClient !== "function"
    ) {
      throw new Error("โหลด Supabase ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ");
    }

    db = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY
    );

    if (!db || !db.auth) {
      throw new Error("ไม่สามารถเชื่อมต่อ Supabase ได้");
    }

    db.auth.onAuthStateChange((event, session) => {
      setTimeout(() => {
        if (session) {
          showApp(session.user);
        } else {
          showLogin();
        }
      }, 0);
    });

    if (message) {
      message.textContent = "พร้อมเข้าสู่ระบบ";
    }

  } catch (error) {
    console.error("INITIALIZATION ERROR:", error);

    if (message) {
      message.textContent = error.message;
    }

    if (form) {
      const button = form.querySelector('button[type="submit"]');

      if (button) button.disabled = true;
    }
  }
}

void init();

// =====================================================
// LOGIN / LOGOUT
// =====================================================

function showLogin() {
  $("loginView")?.classList.remove("hidden");
  $("appView")?.classList.add("hidden");
}

async function showApp(user) {
  $("loginView")?.classList.add("hidden");
  $("appView")?.classList.remove("hidden");

  if ($("userEmail")) {
    $("userEmail").textContent = user.email || "";
  }

  startClock();

  await loadAll();
}

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("loginForm").querySelector('button[type="submit"]');

  if (button) button.disabled = true;

  const message = $("loginMessage");

  try {
    if (!db) {
      throw new Error("ระบบ Supabase ยังไม่พร้อม");
    }

    message.textContent = "กำลังตรวจสอบข้อมูล...";

    const { error } = await db.auth.signInWithPassword({
      email: val("email"),
      password: val("password")
    });

    if (error) throw error;

    message.textContent = "เข้าสู่ระบบสำเร็จ";

  } catch (error) {
    console.error("LOGIN ERROR:", error);

    message.textContent = error.message || "เข้าสู่ระบบไม่สำเร็จ";

  } finally {
    if (button) button.disabled = false;
  }
});

$("logoutBtn").onclick = async () => {
  try {
    const { error } = await db.auth.signOut();

    if (error) throw error;

  } catch (error) {
    toast(error.message);
  }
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

    if (pdas.length) {
      renderStatus();
    }
  }, 1000);
}

$("soundBtn").onclick = () => {
  soundOn = !soundOn;

  $("soundBtn").textContent = soundOn ? "🔔" : "🔕";

  toast(soundOn ? "เปิดเสียงแล้ว" : "ปิดเสียงแล้ว");
};

// =====================================================
// LOAD DATA
// =====================================================

async function loadAll() {
  if (!db) return;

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

    results.forEach((result, index) => {
      if (result.error) {
        throw new Error(
          tables[index] + ": " + result.error.message
        );
      }
    });

    depts = results[0].data || [];
    staff = results[1].data || [];
    pdas = results[2].data || [];
    history = results[3].data || [];

    renderAll();

  } catch (error) {
    console.error("LOAD ERROR:", error);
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

// =====================================================
// DEPARTMENT
// =====================================================

function renderDepartments() {
  const select = $("deptSelect");

  if (!select) return;

  const oldValue = select.value;

  select.innerHTML = depts.map(d => `
    <option value="${esc(d.id)}">
      ${esc(d.name)}
    </option>
  `).join("");

  const requested = new URLSearchParams(location.search).get("dept");

  const target = depts.find(d =>
    normalize(d.name) === normalize(requested)
  );

  if (target) {
    select.value = target.id;
  } else if (oldValue) {
    select.value = oldValue;
  }
}

$("deptSelect").onchange = () => {
  renderStats();
  renderStatus();
};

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
    const id = normalize(s.staff_id);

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

  const deptRows = depts.map(d => {
    const list = pdas.filter(
      p => String(p.department_id) === String(d.id)
    );

    const a = list.filter(p => p.status === "available").length;
    const o = list.filter(p => p.status === "checked_out").length;
    const r = list.filter(p => p.status === "repair").length;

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

  if ($("overallDeptPdaTable")) {
    $("overallDeptPdaTable").innerHTML =
      deptRows.join("") ||
      '<tr><td colspan="5">ยังไม่มีข้อมูลแผนก</td></tr>';
  }

  const bySub = new Map();

  uniqueStaff.forEach(s => {
    const sub = String(s.sub || "").trim() || "ไม่ระบุ Sub";

    if (!bySub.has(sub)) {
      bySub.set(sub, new Set());
    }

    bySub.get(sub).add(normalize(s.staff_id));
  });

  const subRows = [...bySub.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "th"))
    .map(([sub, ids]) => `
      <tr>
        <td>${esc(sub)}</td>
        <td>${ids.size}</td>
      </tr>
    `);

  if ($("overallSubStaffTable")) {
    $("overallSubStaffTable").innerHTML =
      subRows.join("") ||
      '<tr><td colspan="2">ยังไม่มีข้อมูลพนักงาน</td></tr>';
  }

  setText("sumPdaAll", total);
  setText("sumPdaAvailable", available);
  setText("sumPdaOut", checkedOut);
  setText("sumPdaRepair", repair);
  setText("sumStaffAll", uniqueStaff.size);
}

// =====================================================
// PDA STATISTICS
// =====================================================

function renderStats() {
  const list = pdas.filter(
    p => String(p.department_id) === String(selectedDept())
  );

  if ($("totalCount")) {
    $("totalCount").textContent = list.length;
    $("availableCount").textContent =
      list.filter(p => p.status === "available").length;

    $("outCount").textContent =
      list.filter(p => p.status === "checked_out").length;

    $("repairCount").textContent =
      list.filter(p => p.status === "repair").length;
  }
}

function statusText(status) {
  if (status === "available") return "อยู่ในตู้";
  if (status === "checked_out") return "ถูกเบิก";
  return "ซ่อมบำรุง";
}

// =====================================================
// PDA STATUS
// =====================================================

function renderStatus() {
  const dept = depts.find(
    d => String(d.id) === String(selectedDept())
  );

  const q = val("inventorySearch").toLowerCase();

  const all = pdas.filter(
    p => String(p.department_id) === String(selectedDept())
  );

  const list = all.filter(p =>
    (
      String(p.pda_id || "") + " " +
      String(p.serial_number || "")
    ).toLowerCase().includes(q)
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

  if ($("statusHeading")) {
    $("statusHeading").textContent =
      `สถานะ PDA ในตู้นี้ (${dept?.name || "-"})`;
  }

  if ($("statusSummary")) {
    $("statusSummary").innerHTML = `
      <span>📦 ทั้งหมด ${all.length} เครื่อง</span>
      <span class="sum-green">🟢 ว่าง ${available} เครื่อง</span>
      <span class="sum-red">🔴 เบิกไป ${checkedOut} เครื่อง</span>
      <span class="sum-orange">🟠 ซ่อม ${repair} เครื่อง</span>
    `;
  }

  if (!$("statusGrid")) return;

  $("statusGrid").innerHTML = list.map(p => {
    const cls =
      p.status === "checked_out" ? "out" :
      p.status === "repair" ? "repair" : "available";

    const label = statusText(p.status);

    // รวมประวัติของ PDA เครื่องนี้
    // รวมรายการของ Staff ที่ไม่มีในทะเบียนด้วย
    const logs = history
      .filter(h =>
        String(h.pda_id).toLowerCase() ===
        String(p.pda_id).toLowerCase() &&
        (
          String(h.department_id) === String(p.department_id) ||
          h.department_id == null
        )
      )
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
      ? new Date()
      : checkinAt;

    const usage = checkoutAt && usageEnd
      ? formatUsageDuration(usageEnd - checkoutAt)
      : "-";

    return `
      <div class="status-card ${cls}">
        <div class="status-card-main">

          <div class="status-name">
            <span class="status-dot">●</span>
            <b>${esc(p.pda_id)}</b>
          </div>

          <small>
            🔢 SN: ${esc(p.serial_number || "-")} (PDA)
          </small>

          <small>
            📅 วันที่เบิกล่าสุด:
            ${checkoutAt ? formatThaiDateTime(checkoutAt, "date") : "-"}
          </small>

          <small>
            ⏰ เวลาเบิกล่าสุด:
            ${checkoutAt ? formatThaiDateTime(checkoutAt, "time") : "-"}
          </small>

          <small>
            👤 Staff ID ผู้เบิก:
            ${lastCheckout ? esc(lastCheckout.staff_id) : "-"}
          </small>

          <small>
            📅 วันที่คืนล่าสุด:
            ${checkinAt ? formatThaiDateTime(checkinAt, "date") : (running ? "ยังไม่คืน" : "-")}
          </small>

          <small>
            ⏰ เวลาคืนล่าสุด:
            ${checkinAt ? formatThaiDateTime(checkinAt, "time") : (running ? "กำลังใช้งาน" : "-")}
          </small>

          <small>
            👤 Staff ID ผู้คืน:
            ${lastCheckin ? esc(lastCheckin.staff_id) : (running ? "ยังไม่คืน" : "-")}
          </small>

          <small class="usage-time">
            ⏱️ เวลาการใช้งาน:
            ${usage}${running ? " (เรียลไทม์)" : ""}
          </small>

        </div>

        <span class="status-badge">${label}</span>
      </div>
    `;
  }).join("") || '<p class="hint">ไม่พบข้อมูล PDA ในแผนกนี้</p>';
}

// =====================================================
// END OF PART 1
// =====================================================

// =====================================================
// PDA REGISTRY
// =====================================================

function renderPdaTable() {
  const q = val("pdaSearch").toLowerCase();

  if (!$("pdaTable")) return;

  $("pdaTable").innerHTML = pdas
    .filter(p =>
      (
        String(p.pda_id || "") + " " +
        String(p.serial_number || "") + " " +
        String(p.owner || "")
      ).toLowerCase().includes(q)
    )
    .map(p => {
      const dept = depts.find(
        d => String(d.id) === String(p.department_id)
      );

      return `
        <tr>
          <td><b>${esc(p.pda_id)}</b></td>

          <td class="sn-column">
            ${esc(p.serial_number || "-")}
          </td>

          <td>${esc(p.owner || "-")}</td>

          <td>${esc(dept?.name || "-")}</td>

          <td>
            <span class="status-label ${
              p.status === "available" ? "available" :
              p.status === "checked_out" ? "out" : "repair"
            }">
              ${statusText(p.status)}
            </span>
          </td>

          <td>
            <div class="table-actions">
              <button class="outline small-btn"
                onclick="editPda('${p.id}')">
                แก้ไข
              </button>

              <button class="outline small-btn danger"
                onclick="deletePda('${p.id}')">
                ลบ
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
}

// =====================================================
// STAFF REGISTRY
// =====================================================

function renderStaffTable() {
  const q = val("staffSearch").toLowerCase();

  if (!$("staffTable")) return;

  $("staffTable").innerHTML = staff
    .filter(s =>
      (
        String(s.staff_id || "") + " " +
        String(s.full_name || "") + " " +
        String(s.sub || "")
      ).toLowerCase().includes(q)
    )
    .map(s => {
      const dept = depts.find(
        d => String(d.id) === String(s.department_id)
      );

      return `
        <tr>
          <td>${esc(s.staff_id)}</td>
          <td>${esc(s.full_name)}</td>
          <td>${esc(s.sub || "-")}</td>
          <td>${esc(dept?.name || "-")}</td>

          <td>
            <div class="table-actions">
              <button class="outline small-btn"
                onclick="editStaff('${s.id}')">
                แก้ไข
              </button>

              <button class="outline small-btn danger"
                onclick="deleteStaff('${s.id}')">
                ลบ
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
}

// =====================================================
// HISTORY
// =====================================================

// Staff ID ที่ไม่มีในทะเบียน:
// แสดงแผนกเป็น "ไม่มีในระบบ"
// แต่ยังคงบันทึก department_id ของตู้ที่เลือกไว้
function getHistoryDepartment(h) {
  const person = getStaff(h.staff_id);

  if (!person) {
    return "ไม่มีในระบบ";
  }

  return getDepartmentName(h.department_id);
}

function renderHistory() {
  const q = val("historySearch").toLowerCase();

  if (!$("historyTable")) return;

  $("historyTable").innerHTML = history
    .filter(h =>
      (
        String(h.pda_id || "") + " " +
        String(h.staff_id || "")
      ).toLowerCase().includes(q)
    )
    .map(h => `
      <tr>
        <td>${new Date(h.created_at).toLocaleString("th-TH")}</td>

        <td>
          ${h.action === "checkout" ? "เบิกออก" : "คืนเข้าตู้"}
        </td>

        <td>${esc(h.pda_id)}</td>

        <td>${esc(h.staff_id)}</td>

        <td>${esc(getHistoryDepartment(h))}</td>

        <td>${esc(h.actor_email || "-")}</td>
      </tr>
    `).join("");
}

// =====================================================
// SEARCH EVENTS
// =====================================================

$("inventorySearch")?.addEventListener("input", renderStatus);
$("pdaSearch")?.addEventListener("input", renderPdaTable);
$("staffSearch")?.addEventListener("input", renderStaffTable);
$("historySearch")?.addEventListener("input", renderHistory);

// =====================================================
// TRANSACTION MODE
// =====================================================

function setMode(newMode) {
  mode = newMode;
  queue = [];

  $("checkoutMode").classList.toggle(
    "selected",
    mode === "checkout"
  );

  $("checkinMode").classList.toggle(
    "selected",
    mode === "checkin"
  );

  $("submitTxnBtn").textContent =
    mode === "checkout"
      ? "ยืนยันเบิกออก"
      : "ยืนยันคืนเข้าตู้";

  renderQueue();
}

$("checkoutMode").onclick = () => setMode("checkout");
$("checkinMode").onclick = () => setMode("checkin");

// =====================================================
// PDA SEARCH BY NAME OR SERIAL NUMBER
// =====================================================

function findPdaByCode(code) {
  const key = normalize(code);

  if (!key) {
    return {
      pda: null,
      ambiguous: false
    };
  }

  const matches = pdas.filter(p =>
    normalize(p.pda_id) === key ||
    normalize(p.serial_number) === key
  );

  if (matches.length > 1) {
    return {
      pda: null,
      ambiguous: true
    };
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
  $("queueCount").textContent = queue.length + " เครื่อง";

  $("queueList").classList.toggle(
    "empty",
    queue.length === 0
  );

  $("queueList").innerHTML = queue.length
    ? queue.map((id, index) => {
        const p = pdas.find(x =>
          normalize(x.pda_id) === normalize(id)
        );

        return `
          <div class="queue-item">

            <span>
              ${index + 1}.
              <b>${esc(p?.pda_id || id)}</b>

              <small>
                SN: ${esc(p?.serial_number || "-")}
              </small>
            </span>

            <button
              class="small-btn outline danger"
              onclick="removeQueue(${index})">
              เอาออก
            </button>

          </div>
        `;
      }).join("")
    : "ยังไม่มีรายการ";
}

window.removeQueue = index => {
  queue.splice(index, 1);
  renderQueue();
};

// =====================================================
// ADD PDA
// =====================================================

$("addPdaBtn").onclick = () => {
  const code = val("pdaId");

  if (!code) {
    return toast("กรุณาสแกน PDA ชื่อ หรือ SN");
  }

  const result = findPdaByCode(code);

  if (result.ambiguous) {
    return toast("พบรหัสซ้ำ กรุณาตรวจสอบ PDA ชื่อ / SN");
  }

  if (!result.pda) {
    return toast("ไม่พบ PDA ชื่อ หรือ SN: " + code);
  }

  const p = result.pda;

  if (
    String(p.department_id) !==
    String(selectedDept())
  ) {
    const deptName = getDepartmentName(p.department_id);

    return toast(
      "PDA " + p.pda_id +
      " อยู่ในแผนก " + deptName
    );
  }

  const id = p.pda_id;

  if (queue.some(item =>
    normalize(item) === normalize(id)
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

$("pdaId").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    $("addPdaBtn").click();
  }
});

$("clearQueueBtn").onclick = () => {
  queue = [];
  renderQueue();
};

// =====================================================
// CHECKOUT / CHECKIN
// =====================================================

// จุดสำคัญ:
// อนุญาตให้ Staff ID ที่ไม่มีในทะเบียนทำรายการได้
// สำหรับ Staff ID ที่มีในระบบ ยังคงตรวจสอบแผนกตามปกติ
//
// บันทึก department_id ของตู้ที่เลือกไว้เสมอ
// เพื่อรักษาความสัมพันธ์กับ PDA และประวัติเดิม
//
// ตอนแสดงประวัติ จะตรวจสอบ Staff ID อีกครั้ง
// ถ้าไม่พบพนักงาน จะแสดง "ไม่มีในระบบ"

$("submitTxnBtn").onclick = async () => {

  if (busy) return;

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

  if (!db) {
    return toast("ระบบ Supabase ยังไม่พร้อม");
  }

  // ตรวจสอบพนักงาน
  const person = getStaff(sid);

  // ถ้ามีพนักงานในทะเบียน ต้องอยู่แผนกเดียวกัน
  if (person && String(person.department_id) !== String(dept)) {
    return toast("พนักงานไม่ได้อยู่ในแผนกที่เลือก");
  }

  // ถ้าไม่พบ person จะอนุญาตให้ดำเนินการต่อ
  const unknownStaff = !person;

  // ตรวจสอบผู้ใช้งานระบบ
  let actor = "";

  try {
    const { data, error } = await db.auth.getUser();

    if (error) throw error;

    actor = data.user?.email || "";

  } catch (error) {
    return toast("ตรวจสอบผู้ใช้งานไม่สำเร็จ: " + error.message);
  }

  // ตรวจสอบ PDA ทุกเครื่องก่อนบันทึก
  const selectedPdas = [];

  for (const id of queue) {

    const p = pdas.find(x =>
      normalize(x.pda_id) === normalize(id) &&
      String(x.department_id) === String(dept)
    );

    if (!p) {
      return toast("ไม่พบ PDA " + id + " ในแผนกนี้");
    }

    if (mode === "checkout" && p.status !== "available") {
      return toast(
        id + " ไม่พร้อมเบิก (" +
        statusText(p.status) + ")"
      );
    }

    if (mode === "checkin") {

      const currentStaff = normalize(p.current_staff_id);

      if (
        p.status !== "checked_out" ||
        currentStaff !== normalize(sid)
      ) {
        return toast(
          id + " ไม่ได้ถูกเบิกโดย Staff ID " + sid
        );
      }
    }

    selectedPdas.push(p);
  }

  busy = true;

  const button = $("submitTxnBtn");

  button.disabled = true;

  try {

    for (const p of selectedPdas) {

      const next = mode === "checkout"
        ? {
            status: "checked_out",
            current_staff_id: sid,
            checked_out_at: new Date().toISOString()
          }
        : {
            status: "available",
            current_staff_id: null,
            checked_out_at: null
          };

      // อัปเดตสถานะ PDA
      const { data: updated, error: updateError } = await db
        .from("pdas")
        .update(next)
        .eq("id", p.id)
        .eq("status", p.status)
        .select("id");

      if (updateError) {
        throw updateError;
      }

      if (!updated || updated.length === 0) {
        throw new Error(
          "สถานะ PDA " + p.pda_id +
          " เปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่"
        );
      }

      // บันทึกประวัติ
      // ใช้ department_id ของตู้ ไม่ใช่ NULL
      // เพื่อไม่ให้กระทบความสัมพันธ์ข้อมูลเดิม
      const transaction = {
        action: mode,
        pda_id: p.pda_id,
        staff_id: sid,
        department_id: dept,
        actor_email: actor
      };

      const { error: logError } = await db
        .from("transactions")
        .insert(transaction);

      if (logError) {
        throw logError;
      }
    }

    queue = [];

    $("staffId").value = "";

    $("pdaId").value = "";

    renderQueue();

    await loadAll();

    beep();

    if (unknownStaff) {
      toast(
        "บันทึกสำเร็จ: " + sid +
        " (Staff ID ไม่มีในระบบ)"
      );
    } else {
      toast("บันทึกรายการสำเร็จ");
    }

  } catch (error) {

    console.error("TRANSACTION ERROR:", error);

    toast(
      "บันทึกไม่สำเร็จ: " + error.message
    );

    await loadAll();

  } finally {

    busy = false;

    button.disabled = false;
  }
};

// =====================================================
// END OF PART 2
// =====================================================

// =====================================================
// EDIT DIALOG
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
      ${String(d.id) === String(selected) ? "selected" : ""}>
      ${esc(d.name)}
    </option>
  `).join("");
}

function subOptions(selected = "") {
  return `
    <option value="">เลือก Sub</option>

    ${SUB_OPTIONS.map(sub => `
      <option
        value="${sub}"
        ${sub === selected ? "selected" : ""}>
        ${sub}
      </option>
    `).join("")}
  `;
}

// =====================================================
// ADD PDA
// =====================================================

$("newPdaBtn").onclick = () => {
  openDialog("เพิ่ม PDA", `
    <label>
      PDA ชื่อ
      <input
        name="pda_id"
        required
        placeholder="เช่น OB74">
    </label>

    <label>
      SN (Serial Number)
      <input
        name="serial_number"
        required
        placeholder="กรอก Serial Number">
    </label>

    <label>
      เจ้าของเครื่อง
      <input
        name="owner"
        placeholder="ระบุเจ้าของเครื่อง">
    </label>

    <label>
      แผนก
      <select name="department_id" required>
        ${deptOptions(selectedDept())}
      </select>
    </label>

    <label>
      สถานะ
      <select name="status">
        <option value="available">อยู่ในตู้</option>
        <option value="repair">ซ่อมบำรุง</option>
      </select>
    </label>
  `, {
    type: "pda"
  });
};

// =====================================================
// EDIT PDA
// =====================================================

window.editPda = id => {
  const p = pdas.find(x => String(x.id) === String(id));

  if (!p) {
    return toast("ไม่พบข้อมูล PDA");
  }

  openDialog("แก้ไข PDA", `
    <label>
      PDA ชื่อ
      <input
        name="pda_id"
        required
        value="${esc(p.pda_id)}">
    </label>

    <label>
      SN (Serial Number)
      <input
        name="serial_number"
        value="${esc(p.serial_number || "")}">
    </label>

    <label>
      เจ้าของเครื่อง
      <input
        name="owner"
        value="${esc(p.owner || "")}">
    </label>

    <label>
      แผนก
      <select name="department_id" required>
        ${deptOptions(p.department_id)}
      </select>
    </label>

    <label>
      สถานะ
      <select name="status">

        <option value="available"
          ${p.status === "available" ? "selected" : ""}>
          อยู่ในตู้
        </option>

        <option value="repair"
          ${p.status === "repair" ? "selected" : ""}>
          ซ่อมบำรุง
        </option>

        <option value="checked_out"
          ${p.status === "checked_out" ? "selected" : ""}>
          ถูกเบิก
        </option>

      </select>
    </label>
  `, {
    type: "pda",
    id
  });
};

// =====================================================
// DELETE PDA
// =====================================================

window.deletePda = async id => {
  if (!confirm("ยืนยันลบ PDA เครื่องนี้หรือไม่?")) {
    return;
  }

  try {
    const { error } = await db
      .from("pdas")
      .delete()
      .eq("id", id);

    if (error) throw error;

    await loadAll();

    toast("ลบข้อมูล PDA แล้ว");

  } catch (error) {
    toast("ลบไม่สำเร็จ: " + error.message);
  }
};

// =====================================================
// ADD STAFF
// =====================================================

$("newStaffBtn").onclick = () => {
  openDialog("เพิ่มพนักงาน", `
    <label>
      Staff ID
      <input
        name="staff_id"
        required
        placeholder="กรอกรหัสพนักงาน">
    </label>

    <label>
      ชื่อ-นามสกุล
      <input
        name="full_name"
        required
        placeholder="ชื่อพนักงาน">
    </label>

    <label>
      Sub
      <select name="sub">
        ${subOptions()}
      </select>
    </label>

    <label>
      แผนก
      <select name="department_id" required>
        ${deptOptions(selectedDept())}
      </select>
    </label>
  `, {
    type: "staff"
  });
};

// =====================================================
// EDIT STAFF
// =====================================================

window.editStaff = id => {
  const s = staff.find(x => String(x.id) === String(id));

  if (!s) {
    return toast("ไม่พบข้อมูลพนักงาน");
  }

  openDialog("แก้ไขพนักงาน", `
    <label>
      Staff ID
      <input
        name="staff_id"
        required
        value="${esc(s.staff_id)}">
    </label>

    <label>
      ชื่อ-นามสกุล
      <input
        name="full_name"
        required
        value="${esc(s.full_name)}">
    </label>

    <label>
      Sub
      <select name="sub">
        ${subOptions(s.sub || "")}
      </select>
    </label>

    <label>
      แผนก
      <select name="department_id" required>
        ${deptOptions(s.department_id)}
      </select>
    </label>
  `, {
    type: "staff",
    id
  });
};

// =====================================================
// DELETE STAFF
// =====================================================

window.deleteStaff = async id => {
  if (!confirm("ยืนยันลบพนักงานหรือไม่?")) {
    return;
  }

  try {
    const { error } = await db
      .from("staff")
      .delete()
      .eq("id", id);

    if (error) throw error;

    await loadAll();

    toast("ลบข้อมูลพนักงานแล้ว");

  } catch (error) {
    toast("ลบไม่สำเร็จ: " + error.message);
  }
};

// =====================================================
// SAVE DIALOG
// =====================================================

$("editForm").onsubmit = async event => {
  event.preventDefault();

  if (!editContext) {
    return toast("ไม่พบข้อมูลที่ต้องการบันทึก");
  }

  const saveButton = $("saveDialogBtn");

  saveButton.disabled = true;

  try {
    const data = Object.fromEntries(
      new FormData(event.target).entries()
    );

    const table =
      editContext.type === "pda"
        ? "pdas"
        : "staff";

    // ตรวจสอบข้อมูลซ้ำ
    if (editContext.type === "pda") {
      const duplicate = pdas.find(p =>
        String(p.id) !== String(editContext.id || "") &&
        (
          normalize(p.pda_id) === normalize(data.pda_id) ||
          (
            data.serial_number &&
            normalize(p.serial_number) === normalize(data.serial_number)
          )
        )
      );

      if (duplicate) {
        throw new Error("PDA ชื่อ หรือ SN นี้มีอยู่แล้ว");
      }
    }

    if (editContext.type === "staff") {
      const duplicate = staff.find(s =>
        String(s.id) !== String(editContext.id || "") &&
        normalize(s.staff_id) === normalize(data.staff_id)
      );

      if (duplicate) {
        throw new Error("Staff ID นี้มีอยู่แล้ว");
      }
    }

    let result;

    if (editContext.id) {
      result = await db
        .from(table)
        .update(data)
        .eq("id", editContext.id);
    } else {
      result = await db
        .from(table)
        .insert(data);
    }

    if (result.error) {
      throw result.error;
    }

    $("editDialog").close();

    await loadAll();

    toast("บันทึกข้อมูลสำเร็จ");

  } catch (error) {
    console.error("SAVE ERROR:", error);
    toast("บันทึกไม่สำเร็จ: " + error.message);

  } finally {
    saveButton.disabled = false;
  }
};

// =====================================================
// CAMERA SCANNER
// =====================================================

$("cameraBtn").onclick = async () => {

  if (scanner) {
    try {
      await scanner.stop();
      scanner.clear();
    } catch (error) {
      console.warn(error);
    }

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
      {
        facingMode: "environment"
      },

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

        try {
          await scanner.stop();
          scanner.clear();
        } catch (error) {
          console.warn(error);
        }

        scanner = null;

        $("reader").classList.add("hidden");

        $("cameraBtn").textContent = "▣ เปิดกล้องสแกน";

        $("addPdaBtn").click();
      }
    );

    $("cameraBtn").textContent = "ปิดกล้อง";

  } catch (error) {

    console.error("CAMERA ERROR:", error);

    toast(
      "เปิดกล้องไม่ได้ กรุณาอนุญาตการใช้กล้องและตรวจสอบ HTTPS"
    );

    scanner = null;
  }
};

// =====================================================
// EXPORT CSV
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

    ...history.map(h => [
      new Date(h.created_at).toLocaleString("th-TH"),

      h.action === "checkout"
        ? "เบิกออก"
        : "คืนเข้าตู้",

      h.pda_id,

      h.staff_id,

      // Staff ที่ไม่มีในทะเบียน แสดงไม่มีในระบบ
      getHistoryDepartment(h),

      h.actor_email || ""
    ])
  ];

  const csv = "\uFEFF" + rows.map(row =>
    row.map(value =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\r\n");

  const blob = new Blob(
    [csv],
    { type: "text/csv;charset=utf-8" }
  );

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");

  a.href = url;
  a.download = "SOC4_PDA_History.csv";

  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  toast("ส่งออกประวัติสำเร็จ");
};

// =====================================================
// NAVIGATION
// =====================================================

document.querySelectorAll(".nav").forEach(button => {

  button.onclick = () => {

    document.querySelectorAll(".nav").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    document.querySelectorAll(".page").forEach(page => {
      page.classList.add("hidden");
    });

    const target = $("page-" + button.dataset.page);

    if (target) {
      target.classList.remove("hidden");
    }

    if ($("pageTitle")) {
      $("pageTitle").textContent =
        button.textContent.trim();
    }
  };
});

// =====================================================
// INITIAL DISPLAY
// =====================================================

renderQueue();

// =====================================================
// END OF SOC4 PDA OUTBOUND app.js
// =====================================================
