# SOC4 PDA Outbound

โปรเจกต์เริ่มต้นสำหรับสร้างระบบเบิก-คืน PDA ใหม่ โดยใช้หน้าตาโทนฟ้าและฟังก์ชันหลักแบบระบบเดิม

## สิ่งที่มีในชุดนี้
- Login ด้วย Supabase Auth
- เลือกแผนก
- เบิก / คืน PDA ด้วย Staff ID และ PDA ID
- เพิ่ม PDA หลายเครื่องเป็นชุดก่อนยืนยัน
- ตรวจสอบแผนกพนักงานและสถานะเครื่อง
- สถานะ PDA: อยู่ในตู้ / ถูกเบิก / ซ่อมบำรุง
- เพิ่ม แก้ไข ลบข้อมูล PDA และพนักงาน
- ประวัติการเบิกคืนและส่งออก CSV ซึ่งเปิดด้วย Excel ได้
- สแกน QR/Barcode ผ่านกล้อง (ต้องใช้ HTTPS และอนุญาตกล้อง)

## ข้อกำหนด
ต้องมีบัญชี Supabase และโปรเจกต์ฐานข้อมูลหนึ่งชุด รวมถึงที่โฮสต์เว็บ เช่น Render Static Site

## ตั้งค่าฐานข้อมูล
1. สร้างโปรเจกต์ที่ https://supabase.com/
2. เปิด SQL Editor แล้วรันไฟล์ `schema.sql`
3. ไปที่ Authentication > Users แล้วสร้างผู้ใช้สำหรับผู้ดูแล/พนักงานที่ได้รับอนุญาต
4. คัดลอก Project URL และ anon/public key จาก Project Settings > API

## ตั้งค่าเว็บ
เปิด `app.js` แล้วแทนที่:
- `ใส่_SUPABASE_PROJECT_URL` ด้วย Project URL
- `ใส่_SUPABASE_ANON_KEY` ด้วย anon/public key

ห้ามนำ `service_role` key มาใส่ในเว็บเด็ดขาด

## ทดลองบนเครื่อง
ใช้ Live Server หรือ local web server เปิด `index.html` (ไม่แนะนำเปิดไฟล์ด้วย file:// สำหรับกล้อง)

## Deploy บน Render
1. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub repository
2. Render > New > Static Site แล้วเลือก repository
3. Build Command เว้นว่าง
4. Publish Directory ใส่ `.` 
5. Deploy แล้วเปิด URL ที่ Render ให้

## เพิ่มข้อมูลเริ่มต้น
หลัง Login แล้ว สามารถเพิ่มพนักงานและ PDA จากเมนูได้
เพิ่มแผนกอื่นได้จาก Supabase Table Editor ในตาราง `departments`
แผนก OBD A และ OBD MS ถูกสร้างไว้แล้วจาก schema.sql

ลิงก์เปิดหน้า OBD MS โดยตรงหลัง Deploy: `https://YOUR-RENDER-SERVICE.onrender.com/?dept=OBD%20MS`

## ข้อควรทราบก่อนใช้งานจริง
- ชุดนี้เป็น starter implementation ไม่ใช่ระบบที่เชื่อมต่อกับบัญชี/ฐานข้อมูลของคุณแล้ว
- ต้องตั้งค่า Supabase URL/key และสร้างผู้ใช้ก่อน
- ควรทดสอบด้วย PDA ตัวอย่างก่อนใช้งานจริง
- นโยบาย RLS ใน schema เป็นแบบผู้ใช้ที่ Login แล้วเข้าถึงข้อมูลทั้งหมดได้ เหมาะสำหรับทดสอบภายในเท่านั้น ควรเพิ่ม role และจำกัดสิทธิ์ผู้ดูแลก่อนเปิดใช้งานจริง
- การบันทึกธุรกรรมหลายเครื่องเป็นการทำทีละเครื่อง หากต้องการความเป็น atomic transaction และป้องกัน race condition อย่างสมบูรณ์ ควรย้ายขั้นตอน checkout/checkin ไปเป็น PostgreSQL RPC transaction พร้อมล็อกแถว
- หากต้องการแก้ไข/ลบข้อมูลที่มีประวัติอ้างอิง ควรใช้การปิดใช้งานแทนการลบถาวรในระบบใช้งานจริง
