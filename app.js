
function renderStatus() {
  const dept = depts.find(d => d.id === selectedDept());
  const q = val("inventorySearch").toLowerCase();

  const all = pdas.filter(
    p => p.department_id === selectedDept()
  );

  // เวลาทำรายการล่าสุดของ PDA
  const latestByPda = new Map();

  history
    .filter(h => h.department_id === selectedDept())
    .forEach(h => {
      const time = new Date(h.created_at).getTime();

      if (!Number.isFinite(time)) return;

      const oldTime = latestByPda.get(h.pda_id) || 0;

      if (time > oldTime) {
        latestByPda.set(h.pda_id, time);
      }
    });

  // เรียงรายการล่าสุดไว้ด้านบน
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

  // สีสรุปสถานะ
  $("statusSummary").innerHTML = `
    <span>📦 ทั้งหมด ${all.length} เครื่อง</span>
    <span class="sum-red">🔴 ว่าง ${available} เครื่อง</span>
    <span class="sum-green">🟢 เบิกไป ${checkedOut} เครื่อง</span>
    <span class="sum-orange">🟠 ซ่อม ${repair} เครื่อง</span>
  `;

  const now = Date.now();

  $("statusGrid").innerHTML = list.map(p => {

    // กำหนดสีสถานะ
    let colors;
    let cls;
    let label;

    if (p.status === "available") {
      // ว่างในตู้ = สีแดง
      colors = {
        bg: "#fff1f2",
        border: "#dc3545",
        text: "#dc3545"
      };

      cls = "available";
      label = "ว่างในตู้";

    } else if (p.status === "checked_out") {
      // ถูกเบิก = สีเขียว
      colors = {
        bg: "#effcf3",
        border: "#198754",
        text: "#198754"
      };

      cls = "out";
      label = "ถูกเบิก";

    } else {
      // ซ่อมบำรุง = สีส้ม
      colors = {
        bg: "#fff8ed",
        border: "#e99a32",
        text: "#b76b0b"
      };

      cls = "repair";
      label = "ซ่อมบำรุง";
    }

    // ประวัติ PDA เครื่องนี้
    const logs = history
      .filter(h =>
        h.pda_id === p.pda_id &&
        h.department_id === p.department_id
      )
      .sort((a, b) =>
        new Date(a.created_at) -
        new Date(b.created_at)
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
      : (running ? "กำลังจับเวลา" : "-");

    return `
      <div
        class="status-card ${cls}"
        style="
          background-color: ${colors.bg} !important;
          border-left: 4px solid ${colors.border} !important;
        "
      >

        <div class="status-card-main">

          <div class="status-name">
            <span
              class="status-dot"
              style="color:${colors.border} !important;"
            >●</span>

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

        <!-- ป้ายใช้สีพื้นหลังเดียวกับการ์ด -->
        <span
          class="status-badge"
          style="
            display: inline-block !important;
            background-color: ${colors.bg} !important;
            color: ${colors.text} !important;
            padding: 2px 6px;
            border-radius: 4px;
            margin-top: 3px;
            border: none !important;
          "
        >${label}</span>

      </div>
    `;
  }).join("") ||
    '<p class="hint">ไม่พบข้อมูล PDA ในแผนกนี้</p>';
}
