import { PrismaClient, RoleCode, Gender, BedStatus, AppointmentStatus, TokenStatus, TokenPriority } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PERMISSIONS, ROLE_PERMISSION_DEFAULTS, RoleName } from '@niramaya/shared';

// Load apps/api/.env if DATABASE_URL isn't already provided in process.env
if (!process.env.DATABASE_URL) {
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
}

const prisma = new PrismaClient();

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

async function main() {
  console.log('🌱 Seeding Niramaya Care Hospital OS (SYNTHETIC DEMO DATA)...');

  const demoPassword = process.env.DEMO_SEED_PASSWORD || 'Demo@12345';
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  // 1. Permissions
  const permEntries = Object.values(PERMISSIONS);
  const permMap = new Map<string, string>();
  for (const key of permEntries) {
    const p = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key, description: `Permission: ${key}` },
    });
    permMap.set(key, p.id);
  }

  // 2. Roles & RolePermissions
  const roleMap = new Map<RoleCode, string>();
  for (const roleCode of Object.values(RoleCode)) {
    const role = await prisma.role.upsert({
      where: { code: roleCode },
      update: {},
      create: {
        code: roleCode,
        name: roleCode.replace(/_/g, ' '),
        description: `Hospital role: ${roleCode}`,
      },
    });
    roleMap.set(roleCode, role.id);

    const defaults = ROLE_PERMISSION_DEFAULTS[roleCode as RoleName] || [];
    for (const key of defaults) {
      const permissionId = permMap.get(key);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  // 3. Departments
  const deptDefs = [
    { code: 'MED', name: 'General Medicine', nameHi: 'सामान्य चिकित्सा', floor: 'Ground Floor', consultationFee: 50000 },
    { code: 'CAR', name: 'Cardiology', nameHi: 'हृदय रोग विभाग', floor: '1st Floor', consultationFee: 80000 },
    { code: 'PED', name: 'Pediatrics', nameHi: 'बाल रोग विभाग', floor: '1st Floor', consultationFee: 60000 },
    { code: 'ORT', name: 'Orthopedics', nameHi: 'हड्डी एवं जोड़ विभाग', floor: '2nd Floor', consultationFee: 70000 },
    { code: 'GYN', name: 'Gynecology & Obstetrics', nameHi: 'स्त्री एवं प्रसूति रोग', floor: '2nd Floor', consultationFee: 70000 },
    { code: 'EMR', name: 'Emergency & Trauma', nameHi: 'आपातकालीन विभाग', floor: 'Ground Floor', consultationFee: 90000 },
    { code: 'RAD', name: 'Radiology & Imaging', nameHi: 'रेडियोलॉजी एवं इमेजिंग', floor: 'Basement B1', consultationFee: 0 },
    { code: 'LAB', name: 'Pathology & Lab', nameHi: 'पैथोलॉजी एवं लैब', floor: 'Ground Floor', consultationFee: 0 },
  ];
  const deptMap = new Map<string, string>();
  for (const d of deptDefs) {
    const dept = await prisma.department.upsert({
      where: { code: d.code },
      update: { name: d.name, nameHi: d.nameHi, consultationFee: d.consultationFee },
      create: d,
    });
    deptMap.set(d.code, dept.id);
  }

  // 4. Shifts
  const shiftDefs = [
    { name: 'Morning Shift', startTime: '08:00', endTime: '16:00', graceMins: 15 },
    { name: 'Evening Shift', startTime: '14:00', endTime: '22:00', graceMins: 15 },
    { name: 'Night Shift', startTime: '22:00', endTime: '06:00', graceMins: 15 },
  ];
  const shiftMap = new Map<string, string>();
  for (const s of shiftDefs) {
    const shift = await prisma.shift.upsert({
      where: { name: s.name },
      update: {},
      create: s,
    });
    shiftMap.set(s.name, shift.id);
  }

  // 5. Staff Users & Employees
  const staffSeeds = [
    { email: 'owner@niramaya.demo', phone: '9800000001', fullName: 'Dr. Rajeshwar Kulkarni', role: RoleCode.CHIEF_DOCTOR_OWNER, code: 'EMP-001', dept: 'CAR', desig: 'Chief Doctor & Owner', qual: 'MBBS, MD, DM (Cardiology)', salary: 25000000 },
    { email: 'doctor@niramaya.demo', phone: '9800000002', fullName: 'Dr. Ananya Verma', role: RoleCode.DOCTOR, code: 'EMP-002', dept: 'MED', desig: 'Senior Consultant Physician', qual: 'MBBS, MD (Internal Medicine)', salary: 16000000 },
    { email: 'peds@niramaya.demo', phone: '9800000003', fullName: 'Dr. Vikramaditya Nair', role: RoleCode.DOCTOR, code: 'EMP-003', dept: 'PED', desig: 'Consultant Pediatrician', qual: 'MBBS, DCH, DNB (Pediatrics)', salary: 14500000 },
    { email: 'ortho@niramaya.demo', phone: '9800000004', fullName: 'Dr. Meera Deshmukh', role: RoleCode.DOCTOR, code: 'EMP-004', dept: 'ORT', desig: 'Orthopedic Surgeon', qual: 'MBBS, MS (Ortho)', salary: 17500000 },
    { email: 'reception@niramaya.demo', phone: '9800000005', fullName: 'Priya Sharma', role: RoleCode.RECEPTIONIST, code: 'EMP-005', dept: 'MED', desig: 'Front Desk Executive', qual: 'B.Com, Hospital Admin', salary: 3200000 },
    { email: 'nurse@niramaya.demo', phone: '9800000006', fullName: 'Kavita Yadav', role: RoleCode.NURSE, code: 'EMP-006', dept: 'CAR', desig: 'Charge Nurse (ICU)', qual: 'B.Sc Nursing', salary: 4800000 },
    { email: 'pharmacy@niramaya.demo', phone: '9800000007', fullName: 'Rohan Joshi', role: RoleCode.PHARMACIST, code: 'EMP-007', dept: 'MED', desig: 'Chief Pharmacist', qual: 'B.Pharm', salary: 4500000 },
    { email: 'lab@niramaya.demo', phone: '9800000008', fullName: 'Sunil Patel', role: RoleCode.LAB_TECHNICIAN, code: 'EMP-008', dept: 'LAB', desig: 'Senior Lab Technician', qual: 'DMLT, B.Sc MLT', salary: 4200000 },
    { email: 'radiology@niramaya.demo', phone: '9800000009', fullName: 'Dr. Neha Kapoor', role: RoleCode.RADIOLOGIST, code: 'EMP-009', dept: 'RAD', desig: 'Consultant Radiologist', qual: 'MBBS, MD (Radiology)', salary: 16500000 },
    { email: 'accountant@niramaya.demo', phone: '9800000010', fullName: 'Arvind Gupta', role: RoleCode.ACCOUNTANT, code: 'EMP-010', dept: 'MED', desig: 'Senior Accountant', qual: 'M.Com, CA Inter', salary: 6500000 },
    { email: 'hr@niramaya.demo', phone: '9800000011', fullName: 'Shruti Tiwari', role: RoleCode.HR_MANAGER, code: 'EMP-011', dept: 'MED', desig: 'HR Manager', qual: 'MBA (HR)', salary: 7000000 },
    { email: 'inventory@niramaya.demo', phone: '9800000012', fullName: 'Manoj Mishra', role: RoleCode.INVENTORY_MANAGER, code: 'EMP-012', dept: 'MED', desig: 'Inventory & Store Officer', qual: 'BBA, Supply Chain', salary: 4800000 },
  ];

  const empMap = new Map<string, string>();
  for (const s of staffSeeds) {
    const user = await prisma.user.upsert({
      where: { phone: s.phone },
      update: { email: s.email, fullName: s.fullName, roleId: roleMap.get(s.role)! },
      create: {
        email: s.email,
        phone: s.phone,
        passwordHash,
        fullName: s.fullName,
        roleId: roleMap.get(s.role)!,
      },
    });
    const emp = await prisma.employee.upsert({
      where: { employeeCode: s.code },
      update: { userId: user.id, designation: s.desig },
      create: {
        employeeCode: s.code,
        userId: user.id,
        departmentId: deptMap.get(s.dept)!,
        shiftId: shiftMap.get('Morning Shift')!,
        designation: s.desig,
        qualification: s.qual,
        baseSalaryMinor: s.salary,
      },
    });
    empMap.set(s.code, emp.id);
  }

  // 6. Doctors
  const docSeeds = [
    { empCode: 'EMP-001', dept: 'CAR', spec: 'Interventional Cardiology', specHi: 'इंटरवेंशनल कार्डियोलॉजी', reg: 'MCI-MH-40121', exp: 18, fee: 80000, room: 'OPD-101', bio: 'Chief Cardiologist & Hospital Director specializing in preventive cardiology, heart failure, and echocardiography.', bioHi: 'मुख्य हृदय रोग विशेषज्ञ एवं अस्पताल निदेशक।' },
    { empCode: 'EMP-002', dept: 'MED', spec: 'Internal Medicine & Diabetology', specHi: 'आंतरिक चिकित्सा एवं मधुमेह', reg: 'MCI-MH-44219', exp: 12, fee: 50000, room: 'OPD-102', bio: 'Focused on chronic disease management, hypertension, diabetes care, and acute fever clinics.', bioHi: 'मधुमेह, उच्च रक्तचाप एवं सामान्य चिकित्सा विशेषज्ञ।' },
    { empCode: 'EMP-003', dept: 'PED', spec: 'Pediatrics & Immunization', specHi: 'बाल रोग एवं टीकाकरण', reg: 'MCI-MH-49880', exp: 10, fee: 60000, room: 'OPD-105', bio: 'Gentle, family-centered care for newborns, children, and adolescents.', bioHi: 'नवजात शिशु एवं बाल रोग विशेषज्ञ।' },
    { empCode: 'EMP-004', dept: 'ORT', spec: 'Joint Replacement & Sports Injury', specHi: 'जोड़ प्रत्यारोपण एवं खेल चोट', reg: 'MCI-MH-47311', exp: 14, fee: 70000, room: 'OPD-201', bio: 'Minimally invasive arthroscopy, trauma reconstruction, and spine care.', bioHi: 'आर्थोपेडिक सर्जन एवं खेल चोट विशेषज्ञ।' },
  ];

  const doctorIds: string[] = [];
  for (const d of docSeeds) {
    const doc = await prisma.doctor.upsert({
      where: { registrationNumber: d.reg },
      update: { isAvailable: true, onBreak: false },
      create: {
        employeeId: empMap.get(d.empCode)!,
        departmentId: deptMap.get(d.dept)!,
        specialization: d.spec,
        specializationHi: d.specHi,
        registrationNumber: d.reg,
        experienceYears: d.exp,
        consultationFee: d.fee,
        roomNumber: d.room,
        bio: d.bio,
        bioHi: d.bioHi,
      },
    });
    doctorIds.push(doc.id);
    for (let day = 1; day <= 6; day++) {
      await prisma.doctorSchedule.upsert({
        where: { doctorId_dayOfWeek_startTime: { doctorId: doc.id, dayOfWeek: day, startTime: '09:00' } },
        update: {},
        create: { doctorId: doc.id, dayOfWeek: day, startTime: '09:00', endTime: '14:00', slotMins: 15 },
      });
    }
  }

  // 7. Prescription Templates for Chief Doctor
  const existingTemplates = await prisma.prescriptionTemplate.count();
  if (existingTemplates === 0) {
    await prisma.prescriptionTemplate.createMany({
      data: [
        {
          doctorId: doctorIds[0],
          name: 'Hypertension Starter Plan',
          specialty: 'Cardiology',
          diagnosis: 'Essential Hypertension (Primary)',
          advice: 'Low-sodium diet (<5g/day), daily BP log morning & evening, 30 min brisk walk.',
          items: [
            { medicineName: 'Telmisartan 40mg', dosage: '1 Tablet', frequency: 'OD (Morning)', duration: '30 days', route: 'Oral', instructions: 'After breakfast', quantity: 30 },
            { medicineName: 'Rosuvastatin 10mg', dosage: '1 Tablet', frequency: 'HS (Night)', duration: '30 days', route: 'Oral', instructions: 'After dinner', quantity: 30 },
          ],
        },
        {
          doctorId: doctorIds[1],
          name: 'Viral Fever Supportive Care',
          specialty: 'General Medicine',
          diagnosis: 'Acute Febrile Illness (Viral)',
          advice: 'Adequate hydration, rest, monitor temperature every 6 hrs. Return if high fever > 3 days.',
          items: [
            { medicineName: 'Paracetamol 650mg', dosage: '1 Tablet', frequency: 'SOS / TDS', duration: '5 days', route: 'Oral', instructions: 'After food for fever > 100°F', quantity: 15 },
            { medicineName: 'Pantoprazole 40mg', dosage: '1 Tablet', frequency: 'OD (Empty Stomach)', duration: '5 days', route: 'Oral', instructions: '30 min before breakfast', quantity: 5 },
          ],
        },
      ],
    });
  }

  // 8. Wards & Beds
  const wardDefs = [
    { code: 'GEN-A', name: 'General Ward A', wardType: 'GENERAL', floor: '2nd Floor', dept: 'MED', rate: 150000, beds: ['G-101', 'G-102', 'G-103', 'G-104', 'G-105'] },
    { code: 'PVT-B', name: 'Private Rooms B', wardType: 'PRIVATE', floor: '3rd Floor', dept: 'CAR', rate: 450000, beds: ['P-301', 'P-302', 'P-303', 'P-304'] },
    { code: 'ICU-1', name: 'Cardiac & Medical ICU', wardType: 'ICU', floor: '1st Floor', dept: 'CAR', rate: 950000, beds: ['ICU-01', 'ICU-02', 'ICU-03', 'ICU-04'] },
    { code: 'EMR-1', name: 'Emergency Triage Bay', wardType: 'EMERGENCY', floor: 'Ground Floor', dept: 'EMR', rate: 250000, beds: ['ER-01', 'ER-02', 'ER-03'] },
  ];
  const bedMap = new Map<string, string>();
  for (const w of wardDefs) {
    const ward = await prisma.ward.upsert({
      where: { code: w.code },
      update: {},
      create: { code: w.code, name: w.name, wardType: w.wardType, floor: w.floor, departmentId: deptMap.get(w.dept)!, dailyRateMinor: w.rate },
    });
    for (const bc of w.beds) {
      const bed = await prisma.bed.upsert({
        where: { bedCode: bc },
        update: {},
        create: { wardId: ward.id, bedCode: bc, status: BedStatus.AVAILABLE },
      });
      bedMap.set(bc, bed.id);
    }
  }

  // 9. Synthetic Patients
  const ptUser = await prisma.user.upsert({
    where: { phone: '9900000001' },
    update: {},
    create: {
      email: 'patient@niramaya.demo',
      phone: '9900000001',
      passwordHash,
      fullName: 'Aarav Singhania (Demo)',
      roleId: roleMap.get(RoleCode.PATIENT)!,
    },
  });

  const patientSeeds = [
    { mrn: 'NCH-2026-000101', fullName: 'Aarav Singhania (Demo)', phone: '9900000001', userId: ptUser.id, gender: Gender.MALE, bg: 'O+', allergies: ['Penicillin'], cond: ['Hypertension'], dob: '1985-04-14' },
    { mrn: 'NCH-2026-000102', fullName: 'Sunita Devi (Demo)', phone: '9900000002', userId: null, gender: Gender.FEMALE, bg: 'B+', allergies: [], cond: ['Type 2 Diabetes'], dob: '1968-11-02' },
    { mrn: 'NCH-2026-000103', fullName: 'Kabir Mehta (Demo)', phone: '9900000003', userId: null, gender: Gender.MALE, bg: 'A+', allergies: ['Sulfa drugs'], cond: [], dob: '2018-06-21' },
    { mrn: 'NCH-2026-000104', fullName: 'Rekha Nair (Demo)', phone: '9900000004', userId: null, gender: Gender.FEMALE, bg: 'AB+', allergies: [], cond: ['Asthma'], dob: '1992-09-10' },
    { mrn: 'NCH-2026-000105', fullName: 'Devendra Chauhan (Demo)', phone: '9900000005', userId: null, gender: Gender.MALE, bg: 'O-', allergies: [], cond: ['Coronary Artery Disease'], dob: '1959-01-28' },
  ];

  const patientIds: string[] = [];
  for (const p of patientSeeds) {
    const pt = await prisma.patient.upsert({
      where: { mrn: p.mrn },
      update: {},
      create: {
        mrn: p.mrn,
        qrRefToken: `QR-${crypto.randomBytes(12).toString('hex')}`,
        userId: p.userId,
        fullName: p.fullName,
        phone: p.phone,
        gender: p.gender,
        bloodGroup: p.bg,
        allergies: p.allergies,
        chronicConditions: p.cond,
        dateOfBirth: new Date(p.dob),
        isSyntheticDemo: true,
        emergencyContactName: 'Demo Emergency Contact',
        emergencyContactPhone: '9900009999',
      },
    });
    patientIds.push(pt.id);
    await prisma.patientConsent.upsert({
      where: { patientId_scope: { patientId: pt.id, scope: 'PORTAL_RELEASE' } },
      update: {},
      create: { patientId: pt.id, scope: 'PORTAL_RELEASE', granted: true },
    });
  }

  // 10. Today's Appointments & Live Queue Tokens
  const today = todayDateStr();
  const apptSeeds = [
    { ref: 'BK-2026-101', ptIdx: 0, docIdx: 0, dept: 'CAR', slot: '09:30', status: AppointmentStatus.IN_CONSULTATION, seq: 1, code: 'CAR-001', tStatus: TokenStatus.IN_CONSULTATION, pri: TokenPriority.NORMAL, fee: 80000, complaint: 'Routine BP check & mild chest tightness' },
    { ref: 'BK-2026-102', ptIdx: 1, docIdx: 0, dept: 'CAR', slot: '09:45', status: AppointmentStatus.CHECKED_IN, seq: 2, code: 'CAR-002', tStatus: TokenStatus.WAITING, pri: TokenPriority.NORMAL, fee: 80000, complaint: 'Follow-up ECG review' },
    { ref: 'BK-2026-103', ptIdx: 4, docIdx: 0, dept: 'CAR', slot: '10:00', status: AppointmentStatus.CHECKED_IN, seq: 3, code: 'CAR-003', tStatus: TokenStatus.WAITING, pri: TokenPriority.EMERGENCY, fee: 80000, complaint: 'Breathlessness on exertion' },
    { ref: 'BK-2026-104', ptIdx: 2, docIdx: 2, dept: 'PED', slot: '10:15', status: AppointmentStatus.CHECKED_IN, seq: 1, code: 'PED-001', tStatus: TokenStatus.WAITING, pri: TokenPriority.NORMAL, fee: 60000, complaint: 'Scheduled immunization & checkup' },
    { ref: 'BK-2026-105', ptIdx: 3, docIdx: 1, dept: 'MED', slot: '10:30', status: AppointmentStatus.BOOKED, seq: 0, code: '', tStatus: TokenStatus.WAITING, pri: TokenPriority.NORMAL, fee: 50000, complaint: 'Seasonal cough & wheezing' },
  ];

  for (const a of apptSeeds) {
    const appt = await prisma.appointment.upsert({
      where: { bookingRef: a.ref },
      update: {},
      create: {
        bookingRef: a.ref,
        patientId: patientIds[a.ptIdx],
        doctorId: doctorIds[a.docIdx],
        departmentId: deptMap.get(a.dept)!,
        scheduledDate: today,
        slotTime: a.slot,
        status: a.status,
        feeMinor: a.fee,
        chiefComplaint: a.complaint,
        checkedInAt: a.seq > 0 ? new Date() : null,
      },
    });
    if (a.seq > 0) {
      await prisma.queueToken.upsert({
        where: { appointmentId: appt.id },
        update: {},
        create: {
          appointmentId: appt.id,
          doctorId: doctorIds[a.docIdx],
          queueDate: today,
          sequenceNumber: a.seq,
          tokenCode: a.code,
          priority: a.pri,
          status: a.tStatus,
          estimatedWaitMinutes: a.tStatus === TokenStatus.WAITING ? a.seq * 12 : 0,
        },
      });
    }
  }

  // 11. Active Admission in ICU-01 & Bed statuses
  const icuBed = bedMap.get('ICU-01')!;
  const existingAdm = await prisma.admission.findUnique({ where: { admissionNumber: 'ADM-2026-001' } });
  if (!existingAdm) {
    await prisma.bed.update({ where: { id: icuBed }, data: { status: BedStatus.OCCUPIED } });
    await prisma.bed.update({ where: { id: bedMap.get('G-102')! }, data: { status: BedStatus.CLEANING } });
    await prisma.admission.create({
      data: {
        admissionNumber: 'ADM-2026-001',
        patientId: patientIds[4],
        doctorId: doctorIds[0],
        bedId: icuBed,
        reason: 'Acute coronary observation & cardiac monitoring (Synthetic Demo)',
      },
    });
  }

  // 12. Medicines & Batches
  const medDefs = [
    { sku: 'MED-TEL40', name: 'Telmisartan 40mg', generic: 'Telmisartan', form: 'Tablet', strength: '40mg', price: 850, reorder: 50, qty: 240, batch: 'TL26-A1', expDays: 420 },
    { sku: 'MED-ROS10', name: 'Rosuvastatin 10mg', generic: 'Rosuvastatin', form: 'Tablet', strength: '10mg', price: 1120, reorder: 40, qty: 180, batch: 'RS26-B4', expDays: 380 },
    { sku: 'MED-PCM650', name: 'Paracetamol 650mg', generic: 'Acetaminophen', form: 'Tablet', strength: '650mg', price: 220, reorder: 100, qty: 35, batch: 'PC26-LOW', expDays: 200 }, // Low stock alert demo
    { sku: 'MED-PAN40', name: 'Pantoprazole 40mg', generic: 'Pantoprazole', form: 'Tablet', strength: '40mg', price: 650, reorder: 40, qty: 65, batch: 'PN26-EXP', expDays: 25 }, // Near expiry alert demo
    { sku: 'MED-AMX500', name: 'Amoxicillin 500mg', generic: 'Amoxicillin', form: 'Capsule', strength: '500mg', price: 980, reorder: 30, qty: 150, batch: 'AX26-C2', expDays: 310 },
  ];
  for (const m of medDefs) {
    const med = await prisma.medicine.upsert({
      where: { sku: m.sku },
      update: {},
      create: { sku: m.sku, name: m.name, genericName: m.generic, form: m.form, strength: m.strength, unitPriceMinor: m.price, reorderLevel: m.reorder },
    });
    const exp = new Date(Date.now() + m.expDays * 86400000);
    await prisma.medicineBatch.upsert({
      where: { medicineId_batchNumber: { medicineId: med.id, batchNumber: m.batch } },
      update: {},
      create: { medicineId: med.id, batchNumber: m.batch, expiryDate: exp, quantityOnHand: m.qty, purchaseMinor: Math.round(m.price * 0.7), mrpMinor: m.price },
    });
  }

  // 13. Lab Test Catalog
  const labDefs = [
    { code: 'CBC', name: 'Complete Blood Count (CBC)', category: 'Hematology', priceMinor: 45000, sampleType: 'EDTA Whole Blood', turnaroundHrs: 4 },
    { code: 'LIPID', name: 'Lipid Profile Panel', category: 'Biochemistry', priceMinor: 85000, sampleType: 'Serum', turnaroundHrs: 6 },
    { code: 'HBA1C', name: 'HbA1c (Glycated Hemoglobin)', category: 'Diabetes', priceMinor: 65000, sampleType: 'EDTA Whole Blood', turnaroundHrs: 6 },
    { code: 'TROP-I', name: 'Troponin-I (Quantitative)', category: 'Cardiac', priceMinor: 140000, sampleType: 'Serum', turnaroundHrs: 2 },
    { code: 'KFT', name: 'Kidney Function Test (KFT)', category: 'Biochemistry', priceMinor: 75000, sampleType: 'Serum', turnaroundHrs: 6 },
    { code: 'LFT', name: 'Liver Function Test (LFT)', category: 'Biochemistry', priceMinor: 75000, sampleType: 'Serum', turnaroundHrs: 6 },
  ];
  for (const t of labDefs) {
    await prisma.labTestCatalog.upsert({ where: { code: t.code }, update: {}, create: t });
  }

  // 14. Public Content: Health Packages, Testimonials, FAQs
  const pkgDefs = [
    { slug: 'executive-heart-check', name: 'Executive Heart Checkup', nameHi: 'एग्जीक्यूटिव हार्ट चेकअप', description: 'Comprehensive cardiac screening with ECG, 2D Echo, Lipid Profile, HbA1c, and Cardiologist consult.', testsCount: 18, priceMinor: 399900, isPopular: true },
    { slug: 'full-body-wellness', name: 'Full Body Wellness Panel', nameHi: 'फुल बॉडी वेलनेस पैकेज', description: 'CBC, KFT, LFT, Thyroid, Vitamin D/B12, Sugar Fasting & Physician consultation.', testsCount: 42, priceMinor: 249900, isPopular: true },
    { slug: 'diabetes-care-plus', name: 'Diabetes Care Plus', nameHi: 'डायबिटीज केयर प्लस', description: 'HbA1c, Fasting/PP Glucose, Microalbumin, Lipid Profile & Diet guidance.', testsCount: 12, priceMinor: 149900, isPopular: false },
    { slug: 'senior-citizen-shield', name: 'Senior Citizen Care Shield', nameHi: 'वरिष्ठ नागरिक स्वास्थ्य कवच', description: 'Heart, bone, kidney, vision screening with priority OPD consultation.', testsCount: 34, priceMinor: 299900, isPopular: false },
  ];
  for (const p of pkgDefs) {
    await prisma.healthPackage.upsert({ where: { slug: p.slug }, update: {}, create: p });
  }

  if ((await prisma.testimonial.count()) === 0) {
    await prisma.testimonial.createMany({
      data: [
        { authorName: 'Sandeep Agarwal', department: 'Cardiology', quote: 'I tracked my live token from home and walked in 10 minutes before my consultation. Zero waiting-room confusion.', quoteHi: 'मैंने घर से ही अपना लाइव टोकन देखा और सही समय पर डॉक्टर से मिला।', rating: 5, approved: true },
        { authorName: 'Anjali Kulkarni', department: 'Pediatrics', quote: 'Clean premises, compassionate nurses, and all my child’s prescriptions and vaccine records are always on my phone.', quoteHi: 'स्वच्छ परिसर, विनम्र नर्सिंग स्टाफ और सभी प्रिस्क्रिप्शन फोन पर उपलब्ध।', rating: 5, approved: true },
        { authorName: 'Mohit Srivastava', department: 'Orthopedics', quote: 'Transparent billing and quick digital lab reports made recovery so much easier for our entire family.', quoteHi: 'पारदर्शी बिलिंग और त्वरित डिजिटल रिपोर्ट से बहुत सुविधा हुई।', rating: 5, approved: true },
      ],
    });
  }

  if ((await prisma.faq.count()) === 0) {
    await prisma.faq.createMany({
      data: [
        { question: 'How does live token tracking work?', questionHi: 'लाइव टोकन ट्रैकिंग कैसे काम करती है?', answer: 'After booking and checking in at reception, you receive a unique token code (e.g., CAR-002). Track live progress on our Live Token page without calling reception.', answerHi: 'रिसेप्शन पर चेक-इन के बाद आपको एक टोकन नंबर मिलता है। आप लाइव टोकन पेज पर बिना कॉल किए अपनी बारी देख सकते हैं।', sortOrder: 1 },
        { question: 'Can I book an appointment in Hindi?', questionHi: 'क्या मैं हिंदी में अपॉइंटमेंट बुक कर सकता हूँ?', answer: 'Yes. Switch the language toggle in the top bar anytime between English and Hindi.', answerHi: 'हाँ। ऊपर दिए गए भाषा बटन से कभी भी हिंदी और अंग्रेजी में बदल सकते हैं।', sortOrder: 2 },
        { question: 'Are waiting times guaranteed?', questionHi: 'क्या प्रतीक्षा समय निश्चित होता है?', answer: 'No. Displayed waiting times are dynamic estimates based on average consultation speed and emergency priority cases.', answerHi: 'नहीं। दिखाया गया समय अनुमानित है और आपातकालीन मामलों के अनुसार बदल सकता है।', sortOrder: 3 },
        { question: 'How is my medical privacy protected on public screens?', questionHi: 'सार्वजनिक स्क्रीन पर मेरी गोपनीयता कैसे सुरक्षित रहती है?', answer: 'Waiting-room TV screens display token numbers only — never patient names, phone numbers, or diagnoses.', answerHi: 'वेटिंग-रूम टीवी पर केवल टोकन नंबर दिखते हैं, नाम या बीमारी की जानकारी कभी नहीं।', sortOrder: 4 },
      ],
    });
  }

  // 15. Equipment, Blood Bank, Suppliers, Tasks
  const equipDefs = [
    { assetCode: 'EQ-ECHO-01', name: '2D Echocardiography System', category: 'Cardiology', location: 'Room 104', status: 'OPERATIONAL', nextServiceDue: new Date(Date.now() + 45 * 86400000) },
    { assetCode: 'EQ-VENT-03', name: 'ICU Ventilator Unit #3', category: 'Critical Care', location: 'ICU-1', status: 'MAINTENANCE', nextServiceDue: new Date(Date.now() - 2 * 86400000) },
    { assetCode: 'EQ-XRAY-01', name: 'Digital Radiography DR-500', category: 'Radiology', location: 'Basement B1', status: 'OPERATIONAL', nextServiceDue: new Date(Date.now() + 90 * 86400000) },
  ];
  for (const e of equipDefs) {
    await prisma.equipment.upsert({ where: { assetCode: e.assetCode }, update: {}, create: e });
  }

  if ((await prisma.bloodUnit.count()) === 0) {
    await prisma.bloodUnit.createMany({
      data: [
        { unitCode: 'BLD-2026-01', bloodGroup: 'O+', component: 'PRBC', status: 'AVAILABLE', expiryDate: new Date(Date.now() + 28 * 86400000) },
        { unitCode: 'BLD-2026-02', bloodGroup: 'A+', component: 'PRBC', status: 'AVAILABLE', expiryDate: new Date(Date.now() + 21 * 86400000) },
        { unitCode: 'BLD-2026-03', bloodGroup: 'B+', component: 'PLATELETS', status: 'AVAILABLE', expiryDate: new Date(Date.now() + 4 * 86400000) },
        { unitCode: 'BLD-2026-04', bloodGroup: 'O-', component: 'WHOLE', status: 'AVAILABLE', expiryDate: new Date(Date.now() + 18 * 86400000) },
      ],
    });
  }

  await prisma.supplier.upsert({
    where: { name: 'MedCore Pharma Distributors' },
    update: {},
    create: { name: 'MedCore Pharma Distributors', contactPerson: 'Rakesh Jain', phone: '9820001122', email: 'orders@medcore.demo', gstNumber: '27AABCM1234F1Z5' },
  });

  if ((await prisma.staffTask.count()) === 0) {
    await prisma.staffTask.createMany({
      data: [
        { title: 'Verify ICU Ventilator #3 calibration log', departmentId: deptMap.get('EMR')!, assigneeId: empMap.get('EMP-012')!, createdById: empMap.get('EMP-001')!, priority: 'HIGH', status: 'PENDING', dueAt: new Date(Date.now() + 3600000 * 4) },
        { title: 'Restock Paracetamol 650mg from MedCore', departmentId: deptMap.get('MED')!, assigneeId: empMap.get('EMP-007')!, createdById: empMap.get('EMP-012')!, priority: 'HIGH', status: 'IN_PROGRESS', dueAt: new Date(Date.now() + 3600000 * 6) },
        { title: 'Evening ICU-01 vitals handover summary', departmentId: deptMap.get('CAR')!, assigneeId: empMap.get('EMP-006')!, createdById: empMap.get('EMP-001')!, isClinical: true, priority: 'CRITICAL', status: 'PENDING', dueAt: new Date(Date.now() + 3600000 * 2) },
      ],
    });
  }

  // 16. Sample Invoice & Payment (Synthetic Demo)
  const existingInv = await prisma.invoice.findUnique({ where: { invoiceNumber: 'INV-2026-0001' } });
  if (!existingInv) {
    const inv = await prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-2026-0001',
        patientId: patientIds[0],
        subtotalMinor: 165000,
        discountMinor: 0,
        taxMinor: 0,
        totalMinor: 165000,
        paidMinor: 165000,
        status: 'PAID',
        items: {
          create: [
            { departmentTag: 'OPD', description: 'Cardiology Consultation (Dr. Rajeshwar Kulkarni)', quantity: 1, unitPriceMinor: 80000, totalMinor: 80000 },
            { departmentTag: 'LAB', description: 'Lipid Profile Panel', quantity: 1, unitPriceMinor: 85000, totalMinor: 85000 },
          ],
        },
      },
    });
    await prisma.payment.create({
      data: {
        paymentNumber: 'PAY-2026-0001',
        invoiceId: inv.id,
        amountMinor: 165000,
        method: 'UPI',
        status: 'SUCCEEDED',
        idempotencyKey: 'seed-pay-inv-0001',
        gatewayRef: 'UPI-DEMO-984312',
      },
    });
  }

  console.log('✅ Synthetic demo seed complete!');
  console.log('ℹ️  Demo login password (env DEMO_SEED_PASSWORD or default):', demoPassword);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
