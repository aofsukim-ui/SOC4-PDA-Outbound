// ค้นหา PDA ได้ทั้งจาก PDA ชื่อ หรือ Serial Number (SN)
function findPdaByCode(code) {
  const key = String(code || "").trim().toUpperCase();

  if (!key) {
    return { pda: null, ambiguous: false };
  }

  const matches = pdas.filter(p =>
    String(p.pda_id || "").trim().toUpperCase() === key ||
    String(p.serial_number || "").trim().toUpperCase() === key
  );

  // ตรวจสอบรหัสซ้ำ
  if (matches.length > 1) {
    return { pda: null, ambiguous: true };
  }

  return {
    pda: matches[0] || null,
    ambiguous: false
  };
}


// แสดงรายการ PDA ที่สแกน
function renderQueue() {
  $("queueCount").textContent = queue.length + " เครื่อง";
  $("queueList").classList.toggle("empty", !queue.length);

  $("queueList").innerHTML = queue.length
    ? queue.map((id, i) => {
        const p = pdas.find(x =>
          String(x.pda_id).toLowerCase() === String(id).toLowerCase()
        );

        return `
          <div class="queue-item">
            <span>
              ${i + 1}.
              <b>${esc(p?.pda_id || id)}</b>
              <small>SN: ${esc(p?.serial_number || "-")}</small>
            </span>

            <button class="small-btn outline danger"
              onclick="removeQueue(${i})">
              เอาออก
            </button>
          </div>
        `;
      }).join("")
    : "ยังไม่มีรายการ";
}


// ลบ PDA ออกจากรายการ
window.removeQueue = i => {
  queue.splice(i, 1);
  renderQueue();
};


// เพิ่ม PDA ด้วยชื่อหรือ SN
$("addPdaBtn").onclick = () => {

  const scannedCode = val("pdaId").trim();

  if (!scannedCode) {
    return toast("กรุณาสแกน PDA ชื่อ หรือ SN");
  }

  // ค้นหาจากทะเบียน PDA
  const result = findPdaByCode(scannedCode);

  if (result.ambiguous) {
    return toast("พบรหัสซ้ำ กรุณาตรวจสอบทะเบียน PDA");
  }

  if (!result.pda) {
    return toast("ไม่พบ PDA ชื่อ หรือ SN: " + scannedCode);
  }

  const p = result.pda;

  // ตรวจสอบแผนก
  if (p.department_id !== selectedDept()) {

    const deptName = depts.find(
      d => d.id === p.department_id
    )?.name || "แผนกอื่น";

    return toast(
      "PDA " + p.pda_id +
      " อยู่ในแผนก " + deptName
    );
  }

  // ใช้ PDA ชื่อเป็นรหัสหลัก
  const id = p.pda_id;

  // ป้องกันรายการซ้ำ
  if (queue.some(item =>
    String(item).toLowerCase() === String(id).toLowerCase()
  )) {
    return toast("มี PDA " + id + " ในรายการแล้ว");
  }

  queue.push(id);

  $("pdaId").value = "";

  renderQueue();

  toast(
    "พบ PDA: " + p.pda_id +
    " | SN: " + (p.serial_number || "ไม่ระบุ")
  );

  beep();
};


// กด Enter เพื่อเพิ่ม PDA
$("pdaId").addEventListener("keydown", e => {

  if (e.key === "Enter") {
    e.preventDefault();
    $("addPdaBtn").click();
  }

});
