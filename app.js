
// SOC4 PDA Outbound - app.js
// รองรับ Sub Dropdown 10 รายการ

// ตั้งค่า Supabase
const SUPABASE_URL = "https://kftmttuddfsdzrqqqjhc.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_l2aHjebrm4GU-eIAF9eLUg_1eoWcHFF";

const configured = !SUPABASE_URL.includes("ใส่_") && !SUPABASE_ANON_KEY.includes("ใส่_");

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

// รายการ Sub
const SUB_OPTIONS = [
  "YSL", "R89", "WASA", "RG", "PPO",
  "WAS", "DSR", "SPT", "CYD", "SPR"
];

// แจ้งเตือน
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

  window.toastTimer = setTimeout(() => {
    t.classList.remove("show");
  }, 2600);
}

// เสียงแจ้งเตือน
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

// ป้องกัน HTML injection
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
  return $(id).value.trim();
}

// เริ่มต้นระบบ
async function init() {
  if (!configured) {
    $("loginMessage").textContent =
      "กรุณาตั้งค่า Supabase URL และ anon key ในไฟล์ app.js ก่อนใช้งาน";

    $("loginForm").querySelector("button").disabled = true;
    return;
  }

  db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );

  db.auth.onAuthStateChange((_e, session) => {
    if (session) {
      showApp(session.user);
    } else {
      showLogin();
    }
  });

  const { data: { session } } = await db.auth.getSession();

  if (session) {
    showApp(session.user);
  } else {
    showLogin();
  }
}

// หน้าเข้าสู่ระบบ
function showLogin() {
  $("loginView").classList.remove("hidden");
  $("appView").classList.add("hidden");
}

// นาฬิกา
function startClock() {
  const updateClock = () => {
    const el = $("currentDateTime");

    if (!el) return;

    el.textContent = new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      dateStyle: "medium",
      timeStyle: "medium",
      hour12: false
    }).format(new Date());
  };

  updateClock();

  clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 1000);
}

// แสดงหน้าหลัก
async function showApp(user) {
  startClock();

  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");

  $("userEmail").textContent = user.email || "";

  await loadAll();
}

// เข้าสู่ระบบ
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  $("loginMessage").textContent = "กำลังตรวจสอบข้อมูล...";

  const { error } = await db.auth.signInWithPassword({
    email: val("email"),
    password: val("password")
  });

  if (error) {
    $("loginMessage").textContent = error.message;
  } else {
    $("loginMessage").textContent =
      "เข้าสู่ระบบสำเร็จ กำลังโหลด...";
  }
});

// ออกจากระบบ
$("logoutBtn").onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    toast(error.message);
  }
};

// เปิดปิดเสียง
$("soundBtn").onclick = () => {
  soundOn = !soundOn;

  $("soundBtn").textContent = soundOn ? "🔔" : "🔕";

  toast(soundOn ? "เปิดเสียงแล้ว" : "ปิดเสียงแล้ว");
};

// โหลดข้อมูลจาก Supabase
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

    for (let i = 0; i < results.length; i++) {
      if (results[i].error) {
        throw new Error(
          tables[i] + ": " + results[i].error.message
        );
      }
    }

    [depts, staff, pdas, history] =
      results.map(r => r.data || []);

    renderAll();

  } catch (e) {
    console.error("LOAD ALL ERROR:", e);
    toast("โหลดข้อมูลไม่สำเร็จ: " + e.message);
  }
}

// แสดงข้อมูลทั้งหมด
function renderAll() {
  renderDepartments();
  renderStats();
  renderStatus();
  renderPdaTable();
  renderStaffTable();
  renderHistory();
}

// แสดงแผนก
function renderDepartments() {
  const s = $("deptSelect");
  const old = s.value;

  s.innerHTML = depts.map(d =>
    `<option value="${esc(d.id)}">${esc(d.name)}</option>`
  ).join("");

  const requested =
    new URLSearchParams(location.search).get("dept");

  const target = depts.find(d =>
    d.name.toLowerCase() === (requested || "").toLowerCase()
  );

  if (target) {
    s.value = target.id;
  } else if (old) {
    s.value = old;
  }
}

function selectedDept() {
  return $("deptSelect").value;
}

// สรุปจำนวน PDA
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

// แสดงสถานะ PDA
function renderStatus() {
  const dept = depts.find(
    d => d.id === selectedDept()
  );

  const q = val("inventorySearch").toLowerCase();

  const all = pdas.filter(
    p => p.department_id === selectedDept()
  );

  const list = all.filter(p =>
    (p.pda_id + " " + (p.serial_number || ""))
      .toLowerCase()
      .includes(q)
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

  const statusHeading = $("statusHeading");

  if (statusHeading) {
    statusHeading.textContent =
      `สถานะ PDA ในตู้นี้ (${dept?.name || "-"})`;
  }

  $("statusSummary").innerHTML = `
    <span>📦 ทั้งหมด ${all.length} เครื่อง</span>
    <span class="sum-green">🟢 ว่าง ${available} เครื่อง</span>
    <span class="sum-red">🔴 เบิกไป ${checkedOut} เครื่อง</span>
    <span class="sum-orange">🟠 ซ่อม ${repair} เครื่อง</span>
  `;

  $("statusGrid").innerHTML = list.map(p => {
    const cls = p.status === "checked_out"
      ? "out"
      : p.status === "repair" ? "repair" : "available";

    const label = p.status === "checked_out"
      ? "ถูกเบิก"
      : p.status === "repair" ? "ซ่อมบำรุง" : "ว่างในตู้";

    const lastCheckout = history
      .filter(h =>
        h.pda_id === p.pda_id &&
        h.department_id === p.department_id &&
        h.action === "checkout"
      )
      .sort((a, b) =>
        new Date(b.created_at) - new Date(a.created_at)
      )[0];

    const checkoutDate = lastCheckout
      ? new Date(lastCheckout.created_at)
      : null;

    const dateText = checkoutDate
      ? checkoutDate.toLocaleDateString("th-TH")
      : "-";

    const timeText = checkoutDate
      ? checkoutDate.toLocaleTimeString("th-TH", {
          hour: "2-digit",
          minute: "2-digit"
        }) + " น."
      : "-";

    return `
      <div class="status-card ${cls}">
        <div class="status-card-main">
          <div class="status-name">
            <span class="status-dot">●</span>
            <b>${esc(p.pda_id)}</b>
          </div>

          <small>SN: ${esc(p.serial_number || "-")} (PDA)</small>
          <small>วันที่เบิกล่าสุด: ${dateText}</small>
          <small>เวลาเบิกล่าสุด: ${timeText}</small>

          ${p.current_staff_id
            ? `<small>ผู้ถือครอง: ${esc(p.current_staff_id)}</small>`
            : ""}
        </div>

        <span class="status-badge">${label}</span>
      </div>
    `;
  }).join("") || '<p class="hint">ไม่พบข้อมูล PDA ในแผนกนี้</p>';
}

// แปลงสถานะ
function statusText(s) {
  return s === "available"
    ? "อยู่ในตู้"
    : s === "checked_out"
      ? "ถูกเบิก"
      : "ซ่อมบำรุง";
}

// ตาราง PDA
function renderPdaTable() {
  const q = val("pdaSearch").toLowerCase();

  $("pdaTable").innerHTML = pdas
    .filter(p => p.pda_id.toLowerCase().includes(q))
    .map(p => {
      const d = depts.find(
        x => x.id === p.department_id
      );

      return `
        <tr>
          <td><b>${esc(p.pda_id)}</b></td>
          <td>${esc(d?.name || "-")}</td>

          <td>
            <span class="status-label ${
              p.status === "available"
                ? "available"
                : p.status === "checked_out"
                  ? "out"
                  : "repair"
            }">
              ${statusText(p.status)}
            </span>
          </td>

          <td>${esc(p.current_staff_id || "-")}</td>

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

// ตารางพนักงาน
// เพิ่ม Sub และค้นหา Staff ID / ชื่อ / Sub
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

        <td>${esc(
          depts.find(d => d.id === s.department_id)?.name || "-"
        )}</td>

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
    `).join("");
}

// ประวัติ
function renderHistory() {
  const q = val("historySearch").toLowerCase();

  $("historyTable").innerHTML = history
    .filter(h =>
      (h.pda_id + " " + h.staff_id)
        .toLowerCase()
        .includes(q)
    )
    .map(h => `
      <tr>
        <td>${new Date(h.created_at).toLocaleString("th-TH")}</td>

        <td>
          ${h.action === "checkout" ? "เบิกออก" : "คืนเข้าตู้"}
        </td>

        <td>${esc(h.pda_id)}</td>
        <td>${esc(h.staff_id)}</td>

        <td>${esc(
          depts.find(d => d.id === h.department_id)?.name || "-"
        )}</td>

        <td>${esc(h.actor_email || "-")}</td>
      </tr>
    `).join("");
}

// ค้นหาและเปลี่ยนแผนก
$("deptSelect").onchange = () => {
  renderStats();
  renderStatus();
};

$("inventorySearch").oninput = renderStatus;
$("pdaSearch").oninput = renderPdaTable;
$("staffSearch").oninput = renderStaffTable;
$("historySearch").oninput = renderHistory;

// เลือกโหมดเบิกและคืน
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
    m === "checkout" ? "ยืนยันเบิกออก" : "ยืนยันคืนเข้าตู้";

  renderQueue();
}

$("checkoutMode").onclick = () => setMode("checkout");
$("checkinMode").onclick = () => setMode("checkin");

// รายการ PDA ที่รอทำรายการ
function renderQueue() {
  $("queueCount").textContent = queue.length + " เครื่อง";

  $("queueList").classList.toggle("empty", !queue.length);

  $("queueList").innerHTML = queue.length
    ? queue.map((id, i) => `
        <div class="queue-item">
          <span>${i + 1}. ${esc(id)}</span>
          <button class="small-btn outline danger"
            onclick="removeQueue(${i})">
            เอาออก
          </button>
        </div>
      `).join("")
    : "ยังไม่มีรายการ";
}

window.removeQueue = i => {
  queue.splice(i, 1);
  renderQueue();
};

// เพิ่ม PDA เข้ารายการ
$("addPdaBtn").onclick = () => {
  const id = val("pdaId").toUpperCase();

  if (!id) return toast("กรุณาสแกน PDA ID");

  if (queue.includes(id)) {
    return toast("มี PDA นี้ในรายการแล้ว");
  }

  queue.push(id);
  $("pdaId").value = "";

  renderQueue();
  beep();
};

$("pdaId").addEventListener("keydown", e => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("addPdaBtn").click();
  }
});

// ล้างรายการ
$("clearQueueBtn").onclick = () => {
  queue = [];
  renderQueue();
};

// ยืนยันเบิกและคืน
$("submitTxnBtn").onclick = async () => {
  const sid = val("staffId");
  const dept = selectedDept();

  if (!dept) return toast("กรุณาเลือกแผนก");
  if (!sid) return toast("กรุณาสแกน Staff ID");
  if (!queue.length) return toast("กรุณาเพิ่ม PDA อย่างน้อย 1 เครื่อง");

  const person = staff.find(
    s => s.staff_id.toLowerCase() === sid.toLowerCase()
  );

  if (!person) {
    return toast("ไม่พบ Staff ID นี้ในทะเบียนพนักงาน");
  }

  if (person.department_id !== dept) {
    return toast("พนักงานไม่ได้อยู่ในแผนกที่เลือก");
  }

  const actor =
    (await db.auth.getUser()).data.user?.email || "";

  for (const id of queue) {
    const p = pdas.find(
      x =>
        x.pda_id.toLowerCase() === id.toLowerCase() &&
        x.department_id === dept
    );

    if (!p) {
      toast("ไม่พบ PDA " + id + " ในแผนกนี้");
      return;
    }

    if (mode === "checkout" && p.status !== "available") {
      toast(id + " ไม่พร้อมเบิก (" + statusText(p.status) + ")");
      return;
    }

    if (
      mode === "checkin" &&
      (p.status !== "checked_out" ||
       p.current_staff_id !== person.staff_id)
    ) {
      toast(id + " ไม่ได้ถูกเบิกโดยพนักงานคนนี้");
      return;
    }
  }

  try {
    for (const id of queue) {
      const p = pdas.find(
        x =>
          x.pda_id.toLowerCase() === id.toLowerCase() &&
          x.department_id === dept
      );

      const next = mode === "checkout"
        ? {
            status: "checked_out",
            current_staff_id: person.staff_id,
            checked_out_at: new Date().toISOString()
          }
        : {
            status: "available",
            current_staff_id: null,
            checked_out_at: null
          };

      const { error } = await db
        .from("pdas")
        .update(next)
        .eq("id", p.id)
        .eq("status", p.status);

      if (error) throw error;

      const { error: logErr } = await db
        .from("transactions")
        .insert({
          action: mode,
          pda_id: p.pda_id,
          staff_id: person.staff_id,
          department_id: dept,
          actor_email: actor
        });

      if (logErr) throw logErr;
    }

    toast("บันทึกรายการสำเร็จ");

    queue = [];
    $("staffId").value = "";

    renderQueue();
    await loadAll();
    beep();

  } catch (e) {
    toast(
      "บันทึกไม่สำเร็จ: " +
      e.message +
      " กรุณาตรวจสอบสถานะและประวัติ"
    );
  }
};

// เปิดหน้าต่างเพิ่มและแก้ไข
function openDialog(title, fields, context) {
  editContext = context;

  $("dialogTitle").textContent = title;
  $("dialogFields").innerHTML = fields;

  $("editDialog").showModal();
}

function deptOptions(selected = "") {
  return depts.map(d =>
    `<option value="${esc(d.id)}" ${
      d.id === selected ? "selected" : ""
    }>${esc(d.name)}</option>`
  ).join("");
}

// Dropdown Sub
function subOptions(selected = "") {
  return `
    <option value="">เลือก Sub</option>
    ${SUB_OPTIONS.map(sub => `
      <option value="${sub}"
        ${sub === selected ? "selected" : ""}>
        ${sub}
      </option>
    `).join("")}
  `;
}

// เพิ่ม PDA
$("newPdaBtn").onclick = () => {
  openDialog(
    "เพิ่ม PDA",
    `
      <label>PDA ชื่อ
        <input name="pda_id" required placeholder="เช่น RC04">
      </label>

      <label>SN (Serial Number)
        <input name="serial_number" required placeholder="กรอก Serial Number">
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
    `,
    { type: "pda" }
  );
};

// แก้ไข PDA
window.editPda = id => {
  const p = pdas.find(x => x.id === id);

  if (!p) return toast("ไม่พบข้อมูล PDA");

  openDialog(
    "แก้ไข PDA",
    `
      <label>PDA ID
        <input name="pda_id" required value="${esc(p.pda_id)}">
      </label>

      <label>แผนก
        <select name="department_id">
          ${deptOptions(p.department_id)}
        </select>
      </label>

      <label>สถานะ
        <select name="status">
          <option value="available" ${p.status === "available" ? "selected" : ""}>อยู่ในตู้</option>
          <option value="repair" ${p.status === "repair" ? "selected" : ""}>ซ่อมบำรุง</option>
          <option value="checked_out" ${p.status === "checked_out" ? "selected" : ""}>ถูกเบิก</option>
        </select>
      </label>
    `,
    { type: "pda", id }
  );
};

// ลบ PDA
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

// เพิ่มพนักงาน
$("newStaffBtn").onclick = () => {
  openDialog(
    "เพิ่มพนักงาน",
    `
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
    `,
    { type: "staff" }
  );
};

// แก้ไขพนักงาน
window.editStaff = id => {
  const s = staff.find(x => x.id === id);

  if (!s) return toast("ไม่พบข้อมูลพนักงาน");

  openDialog(
    "แก้ไขพนักงาน",
    `
      <label>Staff ID
        <input name="staff_id" required value="${esc(s.staff_id)}">
      </label>

      <label>ชื่อ-นามสกุล
        <input name="full_name" required value="${esc(s.full_name)}">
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
    `,
    { type: "staff", id }
  );
};

// ลบพนักงาน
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

// บันทึกข้อมูล
$("editForm").onsubmit = async e => {
  e.preventDefault();

  const data = Object.fromEntries(
    new FormData(e.target).entries()
  );

  const table =
    editContext.type === "pda" ? "pdas" : "staff";

  const result = editContext.id
    ? await db.from(table).update(data).eq("id", editContext.id)
    : await db.from(table).insert(data);

  if (result.error) {
    toast(result.error.message);
    return;
  }

  $("editDialog").close();

  await loadAll();

  toast("บันทึกข้อมูลแล้ว");
};

// กล้องสแกน QR Code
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
        qrbox: { width: 230, height: 130 }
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

  } catch (e) {
    toast("เปิดกล้องไม่ได้: ตรวจสอบสิทธิ์กล้องและ HTTPS");
    scanner = null;
  }
};

// ส่งออกประวัติเป็น CSV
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
      h.action === "checkout" ? "เบิกออก" : "คืนเข้าตู้",
      h.pda_id,
      h.staff_id,
      depts.find(d => d.id === h.department_id)?.name || "",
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
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );

  a.download = "SOC4_PDA_History.csv";
  a.click();

  URL.revokeObjectURL(a.href);
};

// เมนูนำทาง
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

// เริ่มระบบ
init();
