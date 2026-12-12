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
  // หากไม่พบในระบบ ยังคงอนุญาตให้ทำรายการได้
  const person = findStaff(sid);

  // ตรวจสอบแผนกเฉพาะตอนเบิก
  // ตอนคืนไม่บังคับว่า Ops ต้องตรงกับแผนกเดิม
  if (
    mode === "checkout" &&
    person &&
    person.department_id !== dept
  ) {
    return toast("พนักงานไม่ได้อยู่ในแผนกที่เลือก");
  }

  // ใช้ Staff ID จากทะเบียนถ้าพบ
  // ถ้าไม่พบ ใช้ Staff ID ที่กรอก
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

    // เบิกได้ถ้าเครื่องไม่ได้อยู่ในสถานะซ่อม
    // อนุญาตให้เบิกเครื่องที่มีผู้ถือครองอยู่แล้วได้
    if (
      mode === "checkout" &&
      p.status === "repair"
    ) {
      return toast(
        id + " ไม่สามารถเบิกได้ เนื่องจากอยู่ระหว่างซ่อม"
      );
    }

    // คืนได้โดยไม่ต้องตรงกับ Staff ID ผู้เบิกเดิม
    if (
      mode === "checkin" &&
      p.status !== "checked_out"
    ) {
      return toast(
        id + " ไม่ได้อยู่ในสถานะถูกเบิก"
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

      // บันทึกประวัติ โดยเก็บ Staff ID ผู้ทำรายการจริง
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
