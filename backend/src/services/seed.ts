import { config } from '../config.js';
import { CampusBlock, IssueType } from '../models/campus.js';
import { Department, Officer, SlaRule, User } from '../models/index.js';
import { universityConfig } from '../universityConfig.js';
import { hashPassword, verifyPassword } from './password.js';

const departments = [
  { code: 'FACILITIES', name: 'Campus Facilities & Maintenance', contactEmail: 'facilities@manavrachna.edu.in', officeLocation: 'Ground Floor, Utility Block', officeHours: 'Mon-Sat 8:30 AM - 6:00 PM' },
  { code: 'IT_AV', name: 'IT & Audio-Visual Support', contactEmail: 'ithelp@manavrachna.edu.in', officeLocation: 'Room 104, Academic Block A', officeHours: 'Mon-Sat 8:30 AM - 6:30 PM' },
  { code: 'ERP_ACADEMIC', name: 'ERP & Academic Systems Cell', contactEmail: 'erp@manavrachna.edu.in', officeLocation: 'Room 202, Admin Block', officeHours: 'Mon-Fri 9:00 AM - 5:30 PM' },
  { code: 'REGISTRAR', name: 'Registrar / Admin Office', contactEmail: 'registrar@manavrachna.edu.in', officeLocation: '1st Floor, Admin Block', officeHours: 'Mon-Fri 9:30 AM - 5:00 PM' },
  { code: 'HOUSEKEEPING', name: 'Housekeeping & Water Services', contactEmail: 'housekeeping@manavrachna.edu.in', officeLocation: 'Utility Annex', officeHours: 'Daily 7:00 AM - 7:00 PM' },
  { code: 'HOSTEL', name: 'Hostel Administration', contactEmail: 'hostel@manavrachna.edu.in', officeLocation: 'Warden Office, Hostel Complex', officeHours: 'Daily 8:00 AM - 9:00 PM' },
  { code: 'CAMPUS_SERVICES', name: 'Library, Transport & Campus Services', contactEmail: 'services@manavrachna.edu.in', officeLocation: 'Central Library Ground Floor', officeHours: 'Mon-Sat 8:30 AM - 6:00 PM' },
  { code: 'SECURITY', name: 'Campus Security & Safety Office', contactEmail: 'security@manavrachna.edu.in', officeLocation: 'Main Gate Security Cabin', officeHours: '24x7' },
  { code: 'WELFARE', name: 'Academic & Student Welfare Cell', contactEmail: 'welfare@manavrachna.edu.in', officeLocation: 'Room 112, Student Center', officeHours: 'Mon-Fri 9:30 AM - 5:00 PM' },
  { code: 'GENERAL', name: 'University General Helpdesk', contactEmail: universityConfig.supportEmail, officeLocation: 'Main Reception, Admin Block', officeHours: 'Mon-Sat 9:00 AM - 5:30 PM' },
];

const blocks = [
  { code: 'BLK-G', name: 'G Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BLK-H', name: 'H Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BLK-IJ', name: 'I and J Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BLK-K', name: 'K Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BLK-L', name: 'L Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BLK-MN', name: 'M and N Block', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  { code: 'BH-MESS', name: 'Boys Hostel and Mess', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', 'Mess Hall'] },
  { code: 'GH-MESS', name: 'Girls Hostel and Mess', floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', 'Mess Hall'] },
  { code: 'LIB', name: 'Central Library', floors: ['Ground Floor', '1st Floor', '2nd Floor'] },
  { code: 'ADM', name: 'Admin & Registrar Block', floors: ['Ground Floor', '1st Floor', '2nd Floor'] },
];

const LEGACY_BLOCK_CODES = ['BLK-A', 'BLK-B', 'ENG-W', 'BH-1', 'GH-1', 'CAFE'];

const issueTypeDefs = [
  // Classroom & Facilities
  {
    name: 'Switch / Socket / Electrical',
    group: 'Classroom & Facilities',
    dept: 'FACILITIES',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 12,
    locationRequired: true,
    quickFixChecklist: ['Check if the room MCB/main switch near the door is turned on.', 'Avoid touching exposed or sparking sockets; report immediately.'],
    extraFields: [{ key: 'roomNumber', label: 'Room / Lab Number', type: 'text', required: true, placeholder: 'e.g. A-204' }],
  },
  {
    name: 'Fan / Light / AC / HVAC',
    group: 'Classroom & Facilities',
    dept: 'FACILITIES',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 24,
    locationRequired: true,
    quickFixChecklist: ['Verify the wall regulator/AC isolator switch is ON.', 'For AC remote issues, check if the display shows an error code.'],
    extraFields: [{ key: 'roomNumber', label: 'Room / Lab Number', type: 'text', required: true, placeholder: 'e.g. B-105' }],
  },
  {
    name: 'Furniture / Door / Window / Civil',
    group: 'Classroom & Facilities',
    dept: 'FACILITIES',
    priority: 'LOW',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 48,
    locationRequired: true,
    quickFixChecklist: [],
    extraFields: [{ key: 'roomNumber', label: 'Room / Area', type: 'text', required: false, placeholder: 'e.g. A-301' }],
  },
  // IT & Audio-Visual
  {
    name: 'Smart Board / Projector / AV',
    group: 'IT & Audio-Visual',
    dept: 'IT_AV',
    priority: 'HIGH',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 4,
    locationRequired: true,
    quickFixChecklist: ['Check HDMI/USB-C cable connection to the podium.', 'Ensure the projector/panel power switch is ON and input source is selected.'],
    extraFields: [{ key: 'roomNumber', label: 'Classroom / Hall', type: 'text', required: true, placeholder: 'e.g. Auditorium / A-101' }],
  },
  {
    name: 'Wi-Fi / Network',
    group: 'IT & Audio-Visual',
    dept: 'IT_AV',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 12,
    locationRequired: true,
    quickFixChecklist: ['Forget the campus Wi-Fi network and reconnect using your university credentials.', 'Verify your device MAC address is registered on the captive portal.', 'Check if other devices in the same room have connectivity.'],
    extraFields: [{ key: 'deviceType', label: 'Device Type', type: 'select', required: false, options: ['Laptop', 'Phone', 'Lab Desktop', 'Other'] }],
  },
  {
    name: 'Computer Lab Equipment',
    group: 'IT & Audio-Visual',
    dept: 'IT_AV',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 24,
    locationRequired: true,
    quickFixChecklist: ['Check monitor power cable and CPU power button.'],
    extraFields: [{ key: 'systemNumber', label: 'Lab & System / Seat No.', type: 'text', required: false, placeholder: 'e.g. Lab 3, PC-14' }],
  },
  {
    name: 'Email / Workspace / LMS Login',
    group: 'IT & Audio-Visual',
    dept: 'IT_AV',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 12,
    locationRequired: false,
    quickFixChecklist: ['Try signing in via an incognito/private browser window.', 'Ensure you are using your full university email address.'],
    extraFields: [{ key: 'accountEmail', label: 'University Email / Username', type: 'text', required: true, placeholder: 'name@manavrachna.edu.in' }],
  },
  // ERP & Academic Systems
  {
    name: 'ERP Portal / Password / Attendance / Marks',
    group: 'ERP & Academic Systems',
    dept: 'ERP_ACADEMIC',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 24,
    locationRequired: false,
    quickFixChecklist: ['Use the "Forgot Password" link on the ERP login page with your university email.', 'Clear browser cache or try another browser.', 'Attendance updates may take up to 24 hours after class.'],
    extraFields: [{ key: 'erpUsername', label: 'ERP Username / Enrollment No.', type: 'text', required: true, placeholder: 'e.g. MRU2024001' }],
  },
  {
    name: 'Fee Payment / Receipt / Scholarship',
    group: 'ERP & Academic Systems',
    dept: 'ERP_ACADEMIC',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 24,
    locationRequired: false,
    quickFixChecklist: ['Wait 24 hours for bank settlement if the payment was made via UPI/NEFT.', 'Download the bank transaction reference before raising a ticket.'],
    extraFields: [{ key: 'transactionId', label: 'Transaction / Reference ID', type: 'text', required: false, placeholder: 'Optional UTR / Receipt No.' }],
  },
  {
    name: 'Exam Hall Ticket / Result / Marksheet',
    group: 'ERP & Academic Systems',
    dept: 'ERP_ACADEMIC',
    priority: 'HIGH',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 12,
    locationRequired: false,
    quickFixChecklist: ['Verify fee dues and attendance eligibility on the ERP dashboard first.'],
    extraFields: [{ key: 'semester', label: 'Semester / Exam Session', type: 'text', required: true, placeholder: 'e.g. Odd Sem 2026' }],
  },
  // Administrative Requests
  {
    name: 'ID Card Lost / Damaged / Reissue',
    group: 'Administrative Requests',
    dept: 'REGISTRAR',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 48,
    locationRequired: false,
    quickFixChecklist: ['Check the Lost & Found board first in case someone deposited your ID card at Security.', 'Attach a recent photo or fee receipt if requesting a duplicate ID card.'],
    extraFields: [
      { key: 'requestReason', label: 'Reason', type: 'select', required: true, options: ['Lost', 'Damaged', 'Not Received', 'Data Correction'] },
      { key: 'enrollmentOrEmpId', label: 'Enrollment / Employee ID', type: 'text', required: true, placeholder: 'e.g. MRU2024001' },
    ],
  },
  {
    name: 'Bonafide / Certificate / Transcript',
    group: 'Administrative Requests',
    dept: 'REGISTRAR',
    priority: 'LOW',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 72,
    locationRequired: false,
    quickFixChecklist: ['Standard bonafide requests are processed within 2-3 working days.'],
    extraFields: [{ key: 'purpose', label: 'Purpose / Document Needed', type: 'text', required: true, placeholder: 'e.g. Passport / Internship / Bank Loan' }],
  },
  // Washroom, Housekeeping & Water
  {
    name: 'Washroom / Housekeeping / Water',
    group: 'Washroom, Housekeeping & Water',
    dept: 'HOUSEKEEPING',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 8,
    locationRequired: true,
    quickFixChecklist: [],
    extraFields: [{ key: 'spotDetails', label: 'Floor / Washroom / Cooler Location', type: 'text', required: false, placeholder: 'e.g. 2nd Floor West Wing' }],
  },
  // Hostel
  {
    name: 'Hostel / Mess / Warden',
    group: 'Hostel',
    dept: 'HOSTEL',
    priority: 'MEDIUM',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 24,
    locationRequired: true,
    quickFixChecklist: ['For urgent night-time hostel emergencies, also inform the floor warden on duty.'],
    extraFields: [{ key: 'roomNumber', label: 'Hostel & Room Number', type: 'text', required: false, placeholder: 'e.g. BH-1, Room 214' }],
  },
  // Campus Services
  {
    name: 'Library / Canteen / Transport / Sports / Medical',
    group: 'Campus Services',
    dept: 'CAMPUS_SERVICES',
    priority: 'LOW',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 48,
    locationRequired: false,
    quickFixChecklist: [],
    extraFields: [],
  },
  // Safety & Security
  {
    name: 'Harassment / Ragging (Confidential)',
    group: 'Safety & Security',
    dept: 'SECURITY',
    priority: 'HIGH',
    routingMode: 'HEAD_REVIEW',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 2,
    locationRequired: false,
    isConfidential: true,
    quickFixChecklist: ['Your identity and report are kept strictly confidential and hidden from public feeds.'],
    extraFields: [],
  },
  {
    name: 'Safety / Security / Fire Hazard',
    group: 'Safety & Security',
    dept: 'SECURITY',
    priority: 'HIGH',
    routingMode: 'DIRECT',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 2,
    locationRequired: true,
    quickFixChecklist: ['In case of active fire or medical emergency, evacuate immediately and alert Security at the Main Gate.'],
    extraFields: [],
  },
  {
    name: 'Emergency / Crisis',
    group: 'Safety & Security',
    dept: 'SECURITY',
    priority: 'HIGH',
    routingMode: 'HEAD_REVIEW',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 1,
    locationRequired: false,
    isConfidential: true,
    quickFixChecklist: ['Contact Campus Security, Campus Medical, or National Emergency immediately.'],
    extraFields: [],
  },
  // Academic & Welfare
  {
    name: 'Academic Grievance / Counselling (Confidential)',
    group: 'Academic & Welfare',
    dept: 'WELFARE',
    priority: 'MEDIUM',
    routingMode: 'HEAD_REVIEW',
    facultyRoutingMode: 'HEAD_REVIEW',
    slaHours: 24,
    locationRequired: false,
    isConfidential: true,
    quickFixChecklist: ['Confidential submissions go directly to the Academic & Student Welfare Cell and Administration.'],
    extraFields: [],
  },
  // Fallback
  {
    name: 'Other / General Query',
    group: 'General',
    dept: 'GENERAL',
    priority: 'LOW',
    routingMode: 'MENTOR_REVIEW',
    facultyRoutingMode: 'DIRECT',
    slaHours: 48,
    locationRequired: false,
    quickFixChecklist: ['Try asking the Campus Assistant chatbot or searching the Help Center before submitting.'],
    extraFields: [],
  },
] as const;

export async function seedConfiguration() {
  await Promise.all([Department.init(), SlaRule.init(), CampusBlock.init(), IssueType.init()]);
  const deptMap = new Map<string, any>();
  for (const department of departments) {
    const now = new Date();
    const { contactEmail, ...deptRest } = department;
    const doc = await Department.findOneAndUpdate(
      { code: department.code },
      { $set: { contactEmail }, $setOnInsert: { ...deptRest, categories: [], active: true, createdAt: now, updatedAt: now } },
      { upsert: true, new: true, timestamps: false },
    );
    deptMap.set(department.code, doc);
  }

  await CampusBlock.updateMany({ code: { $in: LEGACY_BLOCK_CODES } }, { $set: { active: false } });
  for (const block of blocks) {
    const now = new Date();
    await CampusBlock.updateOne(
      { code: block.code },
      { $set: { name: block.name, floors: block.floors, active: true }, $setOnInsert: { code: block.code, createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false },
    );
  }

  for (const def of issueTypeDefs) {
    const dept = deptMap.get(def.dept) || deptMap.get('GENERAL');
    const slug = def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const now = new Date();
    await IssueType.updateOne(
      { slug },
      {
        $setOnInsert: {
          name: def.name,
          slug,
          group: def.group,
          defaultDepartmentId: dept._id,
          defaultPriority: def.priority,
          routingMode: def.routingMode,
          facultyRoutingMode: def.facultyRoutingMode,
          slaHours: def.slaHours,
          locationRequired: def.locationRequired,
          isConfidential: 'isConfidential' in def ? !!def.isConfidential : false,
          quickFixChecklist: [...def.quickFixChecklist],
          extraFields: [...def.extraFields],
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, timestamps: false },
    );
  }

  for (const rule of [{ priority: 'HIGH', hours: 4 }, { priority: 'MEDIUM', hours: 24 }, { priority: 'LOW', hours: 72 }]) {
    const now = new Date();
    await SlaRule.updateOne(
      { priority: rule.priority },
      { $setOnInsert: { ...rule, createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false },
    );
  }

  return [...deptMap.values()];
}

export async function seedDemoData() {
  if (!config.demoMode) throw new Error('Seeding demo accounts requires DEMO_MODE=true.');
  await Promise.all([User.init(), Officer.init()]);
  const deptDocs = await seedConfiguration();
  const domain = universityConfig.demoEmailDomain;

  const ensureUser = async (data: Record<string, unknown> & { email: string }) => {
    const existing = await User.findOne({ email: data.email }).select('+passwordHash');
    if (existing && !existing.isDemo) throw new Error(`Reserved demo email belongs to non-demo account: ${data.email}`);
    if (existing && !await verifyPassword(config.demoPassword, existing.passwordHash)) {
      throw new Error('DEMO_PASSWORD differs from existing seeded accounts.');
    }
    return existing || User.create({
      ...data,
      isDemo: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      passwordHash: await hashPassword(config.demoPassword),
    });
  };

  // Migrate legacy @manavratna.* user emails to @manavrachna.*
  const legacyUsers = await User.find({ email: /@manavratna\./i });
  for (const legacyUser of legacyUsers) {
    const nextEmail = legacyUser.email.replace(/@manavratna\./i, '@manavrachna.');
    const conflict = await User.findOne({ email: nextEmail });
    if (!conflict) {
      legacyUser.email = nextEmail;
      await legacyUser.save();
    }
  }

  // Mentors
  const mentor1 = await ensureUser({ name: 'Dr. Priya Nair', email: `mentor@${domain}`, role: 'MENTOR', employeeId: 'FAC-201', department: 'Computer Science', designation: 'Associate Professor & Mentor' });
  const mentor2 = await ensureUser({ name: 'Prof. Rajesh Kulkarni', email: `mentor2@${domain}`, role: 'MENTOR', employeeId: 'FAC-202', department: 'Electronics', designation: 'Assistant Professor & Mentor' });

  // Students mapped to mentors
  const studentSeeds = [
    { name: 'Aarav Sharma', email: `student@${domain}`, enrollmentNumber: 'MRU2024001', program: 'B.Tech CSE', year: '3rd Year', department: 'Computer Science', hostelOrDayScholar: 'HOSTEL', mentorId: mentor1._id },
    { name: 'Ananya Singh', email: `student2@${domain}`, enrollmentNumber: 'MRU2024002', program: 'B.Tech CSE', year: '2nd Year', department: 'Computer Science', hostelOrDayScholar: 'DAY_SCHOLAR', mentorId: mentor1._id },
    { name: 'Rohan Mehta', email: `student3@${domain}`, enrollmentNumber: 'MRU2024003', program: 'B.Tech ECE', year: '3rd Year', department: 'Electronics', hostelOrDayScholar: 'HOSTEL', mentorId: mentor2._id },
    { name: 'Ishita Verma', email: `student4@${domain}`, enrollmentNumber: 'MRU2024004', program: 'MBA', year: '1st Year', department: 'Management', hostelOrDayScholar: 'DAY_SCHOLAR', mentorId: mentor2._id },
    { name: 'Purab Bhatia', email: `purab@${domain}`, enrollmentNumber: '2K23CSUN01267', program: 'B.Tech CSE (AIML)', year: '3rd Year', department: 'Computer Science', hostelOrDayScholar: 'DAY_SCHOLAR', mentorId: mentor1._id },
  ];
  for (const s of studentSeeds) await ensureUser({ ...s, role: 'STUDENT' });

  // Faculty
  await ensureUser({ name: 'Dr. Kavita Rao', email: `faculty@${domain}`, role: 'FACULTY', employeeId: 'FAC-105', department: 'Computer Science', designation: 'Professor' });

  // Department Staff & Department Heads
  const staffDefs = [
    { name: 'Vikram Singh', email: `staff@${domain}`, deptCode: 'IT_AV', isDepartmentHead: false, designation: 'IT Support Engineer' },
    { name: 'Neha Yadav', email: `head@${domain}`, deptCode: 'ERP_ACADEMIC', isDepartmentHead: true, designation: 'Head - ERP & Academic Systems' },
    { name: 'Amit Kumar', email: `staff.facilities@${domain}`, deptCode: 'FACILITIES', isDepartmentHead: true, designation: 'Head - Facilities & Maintenance' },
    { name: 'Priya Sethi', email: `staff.registrar@${domain}`, deptCode: 'REGISTRAR', isDepartmentHead: true, designation: 'Deputy Registrar' },
    { name: 'Rahul Bansal', email: `staff.hostel@${domain}`, deptCode: 'HOSTEL', isDepartmentHead: true, designation: 'Chief Warden' },
  ];

  for (const s of staffDefs) {
    const user = await ensureUser({ name: s.name, email: s.email, role: 'STAFF', employeeId: `STF-${s.deptCode}`, department: s.deptCode, designation: s.designation });
    const dept = deptDocs.find(d => d.code === s.deptCode) || deptDocs[0]!;
    const now = new Date();
    await Officer.updateOne(
      { userId: user._id },
      { $setOnInsert: { userId: user._id, departmentId: dept._id, designation: s.designation, isDepartmentHead: s.isDepartmentHead, active: true, createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false },
    );
  }

  // Admin
  await ensureUser({ name: 'Aditi Kapoor', email: `admin@${domain}`, role: 'ADMIN', employeeId: 'ADM-001', designation: 'University Helpdesk Administrator' });

  return { students: 4, faculty: 1, mentors: 2, staff: staffDefs.length, admins: 1, departments: deptDocs.length };
}
