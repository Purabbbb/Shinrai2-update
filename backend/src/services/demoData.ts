import mongoose from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { Complaint, Counter } from '../models/complaint.js';
import { CampusBlock, IssueType } from '../models/campus.js';
import { Officer, User } from '../models/index.js';
import { config } from '../config.js';
import { universityConfig } from '../universityConfig.js';
import { seedDemoData } from './seed.js';
import { complaintNotices, deliverNotices } from './notifications.js';

const sampleIssues = [
  { typeName: 'ERP Portal / Password / Attendance / Marks', title: 'ERP portal login not working after password reset', desc: 'Tried resetting ERP password twice using university email but portal shows invalid session token.', block: 'ADM', status: 'PENDING_MENTOR', priority: 'MEDIUM' },
  { typeName: 'ID Card Lost / Damaged / Reissue', title: 'Lost student ID card near Central Library', desc: 'My university ID card slipped out of my bag near the library entrance. Requesting reissue.', block: 'LIB', status: 'FORWARDED', priority: 'MEDIUM' },
  { typeName: 'Fan / Light / AC / HVAC', title: 'Classroom AC not cooling in Room A-204', desc: 'The split AC in Academic Block A room 204 is blowing warm air since morning lectures.', block: 'BLK-A', status: 'IN_PROGRESS', priority: 'MEDIUM' },
  { typeName: 'Wi-Fi / Network', title: 'Campus Wi-Fi disconnecting every 10 minutes in Lab Wing', desc: 'Wi-Fi signal drops repeatedly on 2nd floor Engineering Lab Wing during lab sessions.', block: 'ENG-W', status: 'ESCALATED', priority: 'HIGH' },
  { typeName: 'Smart Board / Projector / AV', title: 'Smart board touch not responding in B-102', desc: 'Interactive panel turns on but touch input and HDMI audio are not working.', block: 'BLK-B', status: 'SOLVED', priority: 'HIGH', faculty: true },
  { typeName: 'Washroom / Housekeeping / Water', title: 'Drinking water cooler tap leaking on 1st floor', desc: 'The RO water cooler near the 1st floor corridor has a continuously dripping tap.', block: 'BLK-A', status: 'CLOSED', priority: 'LOW' },
  { typeName: 'Hostel / Mess / Warden', title: 'Hostel room ceiling fan making loud noise', desc: 'Ceiling fan in BH-1 Room 214 wobbles and makes loud grinding noise at medium speed.', block: 'BH-1', status: 'ACCEPTED', priority: 'MEDIUM' },
  { typeName: 'Fee Payment / Receipt / Scholarship', title: 'Semester fee payment debited but receipt not generated', desc: 'Paid semester tuition fee via UPI yesterday; bank debited amount but ERP shows pending.', block: 'ADM', status: 'ESCALATED', priority: 'HIGH' },
  { typeName: 'Exam Hall Ticket / Result / Marksheet', title: 'Hall ticket shows wrong elective subject code', desc: 'My mid-semester admit card lists CS-304 instead of CS-308.', block: 'ADM', status: 'FORWARDED', priority: 'HIGH' },
  { typeName: 'Computer Lab Equipment', title: 'Three systems in Lab 2 failing to boot', desc: 'PC-08, PC-11, and PC-12 show boot device not found error.', block: 'ENG-W', status: 'IN_PROGRESS', priority: 'MEDIUM', faculty: true },
  { typeName: 'Bonafide / Certificate / Transcript', title: 'Bonafide certificate needed for summer internship', desc: 'Need official bonafide letter addressed to internship coordinator by Friday.', block: 'ADM', status: 'SOLVED', priority: 'LOW' },
  { typeName: 'Switch / Socket / Electrical', title: 'Power sockets not working on podium in A-105', desc: 'Faculty podium power strip has no supply; laptop charger not working.', block: 'BLK-A', status: 'CLOSED', priority: 'MEDIUM', faculty: true },
  { typeName: 'Furniture / Door / Window / Civil', title: 'Broken window latch in Girls Hostel common room', desc: 'Window does not latch properly on 2nd floor common room.', block: 'GH-1', status: 'PENDING_MENTOR', priority: 'LOW' },
  { typeName: 'Email / Workspace / LMS Login', title: 'LMS course materials not visible after enrollment', desc: 'Enrolled in Data Mining elective but LMS dashboard shows no courses.', block: 'BLK-A', status: 'RETURNED_TO_REPORTER', priority: 'MEDIUM' },
  { typeName: 'Library / Canteen / Transport / Sports / Medical', title: 'Library book return not updated on portal', desc: 'Returned two reference books at counter 3 days ago, still showing issued.', block: 'LIB', status: 'CLOSED', priority: 'LOW' },
  { typeName: 'Safety / Security / Fire Hazard', title: 'Exposed junction box near Cafeteria rear stairs', desc: 'Electrical junction box cover is open near the wet stair landing.', block: 'CAFE', status: 'ESCALATED', priority: 'HIGH' },
  { typeName: 'ERP Portal / Password / Attendance / Marks', title: 'Attendance for Tuesday lab missing on ERP', desc: 'Attended full 2-hour DBMS lab session but ERP marks absent.', block: 'ENG-W', status: 'PENDING_MENTOR', priority: 'LOW' },
  { typeName: 'Wi-Fi / Network', title: 'Weak Wi-Fi coverage in Central Library reading hall', desc: '2nd floor quiet reading zone has 1 bar signal and frequent timeouts.', block: 'LIB', status: 'FORWARDED', priority: 'MEDIUM' },
  { typeName: 'Fan / Light / AC / HVAC', title: 'Two tube lights flickering in B-204', desc: 'Front row lights flicker continuously during afternoon classes.', block: 'BLK-B', status: 'ACCEPTED', priority: 'LOW' },
  { typeName: 'Hostel / Mess / Warden', title: 'Water pressure low in BH-1 3rd floor washrooms', desc: 'Morning water supply pressure is very low on the 3rd floor wing.', block: 'BH-1', status: 'REOPENED', priority: 'MEDIUM' },
  { typeName: 'ID Card Lost / Damaged / Reissue', title: 'Damaged magnetic strip on faculty ID card', desc: 'ID card no longer scans at library and lab access gates.', block: 'ADM', status: 'FORWARDED', priority: 'LOW', faculty: true },
  { typeName: 'Washroom / Housekeeping / Water', title: 'Housekeeping needed in Engineering Wing 2nd floor', desc: 'Dustbins overflowing outside Lab 4 after workshop.', block: 'ENG-W', status: 'SOLVED', priority: 'LOW' },
  { typeName: 'Other / General Query', title: 'Clarification on summer term registration dates', desc: 'Where can students view the summer term registration schedule?', block: 'ADM', status: 'CLOSED', priority: 'LOW' },
  { typeName: 'Smart Board / Projector / AV', title: 'Podium microphone battery/receiver issue in A-301', desc: 'Wireless collar mic cuts out intermittently during lectures.', block: 'BLK-A', status: 'IN_PROGRESS', priority: 'MEDIUM', faculty: true },
  { typeName: 'Academic Grievance / Counselling (Confidential)', title: 'Confidential academic counselling appointment request', desc: 'Requesting a confidential advising session regarding semester workload.', block: 'ADM', status: 'ESCALATED', priority: 'MEDIUM' },
];

let active: Promise<unknown> | null = null;
export async function seedShowcase() {
  if (active) return active;
  active = createShowcase();
  try { return await active; } finally { active = null; }
}

async function createShowcase() {
  if (!config.demoMode) throw new Error('Demo data is disabled outside DEMO_MODE.');
  await seedDemoData();
  await Promise.all([Complaint.init(), Counter.init()]);

  const [students, faculty, issueTypes, blocks, profiles, admin] = await Promise.all([
    User.find({ isDemo: true, role: 'STUDENT' }).sort({ email: 1 }),
    User.findOne({ isDemo: true, role: 'FACULTY' }),
    IssueType.find({ active: true }),
    CampusBlock.find({ active: true }),
    Officer.find({ active: true }).populate('userId', 'name'),
    User.findOne({ isDemo: true, role: 'ADMIN' }),
  ]);
  if (!admin || !students.length || !issueTypes.length) throw new Error('Seed base demo roles and issue types first.');

  let created = 0;
  for (let i = 0; i < sampleIssues.length; i++) {
    const demoKey = `campus-showcase:${i}`;
    if (await Complaint.exists({ demoKey })) continue;
    const item = sampleIssues[i]!;
    const reporter = item.faculty && faculty ? faculty : students[i % students.length]!;
    const issueType = issueTypes.find(t => t.name === item.typeName) || issueTypes[0]!;
    const block = blocks.find(b => b.code === item.block) || blocks[0]!;
    const profile = profiles.find(p => p.departmentId.equals(issueType.defaultDepartmentId));
    const staffUser = profile?.userId as unknown as { _id: mongoose.Types.ObjectId; name: string } | undefined;

    const counter = await Counter.findOneAndUpdate({ _id: 'complaints' }, { $inc: { value: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: false });
    const id = new mongoose.Types.ObjectId();
    const complaintId = `${universityConfig.issuePrefix}-${1000 + counter!.value}`;
    const createdAt = new Date(Date.now() - (i + 1) * 6 * 3600000);
    const slaDeadline = new Date(createdAt.getTime() + issueType.slaHours * 3600000);
    const isResolved = ['SOLVED', 'CLOSED'].includes(item.status);
    const isEscalated = ['ESCALATED', 'REOPENED'].includes(item.status);

    await Complaint.create({
      _id: id,
      demoKey,
      complaintId,
      studentId: reporter._id,
      reporterRole: reporter.role,
      mentorId: reporter.role === 'STUDENT' && !issueType.isConfidential ? reporter.mentorId : null,
      clientRequestId: randomUUID(),
      requestHash: createHash('sha256').update(demoKey).digest('hex'),
      title: item.title,
      description: `${item.desc} [Sample campus data]`,
      issueTypeId: issueType._id,
      category: issueType.name,
      reportedCategory: issueType.name,
      issueGroup: issueType.group,
      isConfidential: !!issueType.isConfidential,
      status: item.status,
      escalationLevel: isEscalated ? 1 : 0,
      urgencyLevel: item.priority,
      urgencyScore: item.priority === 'HIGH' ? 0.8 : item.priority === 'MEDIUM' ? 0.5 : 0.25,
      departmentId: issueType.defaultDepartmentId,
      departmentName: (await mongoose.model('Department').findById(issueType.defaultDepartmentId))?.name || 'General Helpdesk',
      officerId: ['ACCEPTED', 'IN_PROGRESS', 'SOLVED', 'CLOSED'].includes(item.status) && profile ? profile._id : null,
      officerName: ['ACCEPTED', 'IN_PROGRESS', 'SOLVED', 'CLOSED'].includes(item.status) && staffUser ? staffUser.name : null,
      assignedAt: ['ACCEPTED', 'IN_PROGRESS', 'SOLVED', 'CLOSED'].includes(item.status) ? new Date(createdAt.getTime() + 3600000) : null,
      location: {
        blockId: block._id,
        blockName: block.name,
        floor: block.floors[0] || 'Ground Floor',
        roomOrArea: '',
        landmark: '',
        label: block.name,
      },
      createdAt,
      slaDeadline,
      resolvedAt: isResolved ? new Date(createdAt.getTime() + 4 * 3600000) : null,
      closedAt: item.status === 'CLOSED' ? new Date(createdAt.getTime() + 5 * 3600000) : null,
      resolutionNotes: isResolved ? 'Sample resolution: verified and fixed by department staff.' : null,
      resolvedByName: isResolved ? (staffUser?.name || admin.name) : null,
      events: [{ type: 'SUBMITTED', message: 'Sample campus issue created.', actorId: reporter._id, actorRole: reporter.role, createdAt }],
      notificationOutbox: await complaintNotices({ _id: id, complaintId, studentId: reporter._id, officerId: profile?._id || null }, ['SUBMITTED']),
    });
    created++;
  }

  await deliverNotices(Complaint);
  return { created, total: await Complaint.countDocuments({ demoKey: { $regex: '^campus-showcase:' } }) };
}
