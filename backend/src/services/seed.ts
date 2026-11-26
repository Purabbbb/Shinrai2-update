import { config } from '../config.js';
import { Department, Officer, SlaRule, User } from '../models/index.js';
import { hashPassword, verifyPassword } from './password.js';

const departments = [
  { code: 'ROADS', name: 'Roads & Infrastructure', categories: ['Pothole', 'Damaged Road'] },
  { code: 'SANITATION', name: 'Sanitation', categories: ['Garbage'] },
  { code: 'WATER', name: 'Water Department', categories: ['Water Leakage'] },
  { code: 'ELECTRICITY', name: 'Electricity', categories: ['Broken Streetlight'] },
  { code: 'PUBLIC_WORKS', name: 'Public Works', categories: ['Drainage'] },
  { code: 'TRAFFIC', name: 'Traffic', categories: ['Traffic Obstruction'] },
  { code: 'EMERGENCY', name: 'Emergency / Traffic', categories: ['Accident'] },
  { code: 'GENERAL', name: 'Civic Helpdesk', categories: ['Other'] },
];

/** Routing defaults are required with or without shared demo users. */
export async function seedConfiguration() {
  await Promise.all([Department.init(), SlaRule.init()]);
  const departmentDocs = [];
  for (const department of departments) {
    const now = new Date();
    departmentDocs.push(await Department.findOneAndUpdate({ code: department.code }, { $setOnInsert: { ...department, createdAt: now, updatedAt: now } }, { upsert: true, new: true, timestamps: false }));
  }
  for (const rule of [{ priority: 'HIGH', hours: 4 }, { priority: 'MEDIUM', hours: 24 }, { priority: 'LOW', hours: 72 }]) {
    const now = new Date();
    await SlaRule.updateOne({ priority: rule.priority }, { $setOnInsert: { ...rule, createdAt: now, updatedAt: now } }, { upsert: true, timestamps: false });
  }
  return departmentDocs;
}

export async function seedDemoData() {
  if (!config.demoMode) throw new Error('Seeding demo accounts requires DEMO_MODE=true.');
  await Promise.all([User.init(), Officer.init()]);
  const departmentDocs = await seedConfiguration();
  const citizens = ['Aarav Sharma', 'Ananya Singh', 'Rohan Mehta', 'Ishita Verma', 'Kabir Gupta', 'Meera Saini', 'Arjun Rao', 'Diya Kapoor', 'Vihaan Malik', 'Sana Khan'];
  const officers = ['Vikram Singh', 'Neha Yadav', 'Amit Kumar', 'Priya Sethi', 'Rahul Bansal'];
  const accounts = [
    ...citizens.map((name, i) => ({ name, email: i === 0 ? 'citizen@shinrai.demo' : `citizen${i + 1}@shinrai.demo`, role: 'CITIZEN' })),
    ...officers.map((name, i) => ({ name, email: i === 0 ? 'officer@shinrai.demo' : `officer${i + 1}@shinrai.demo`, role: 'OFFICER' })),
    { name: 'Aditi Kapoor', email: 'admin@shinrai.demo', role: 'ADMIN' },
  ];
  for (const account of accounts) {
    const existing = await User.findOne({ email: account.email }).select('+passwordHash');
    if (existing && !existing.isDemo) throw new Error(`Reserved demo email already belongs to a non-demo account: ${account.email}`);
    if (existing && !await verifyPassword(config.demoPassword, existing.passwordHash)) {
      throw new Error('DEMO_PASSWORD differs from the existing seeded accounts. Restore the original configured password; seeding does not overwrite passwords.');
    }
    const user = existing || await User.create({ ...account, isDemo: true, passwordHash: await hashPassword(config.demoPassword) });
    const index = officers.indexOf(account.name);
    if (account.role === 'OFFICER' && index >= 0) {
      const now = new Date();
      await Officer.updateOne({ userId: user._id }, { $setOnInsert: { userId: user._id, departmentId: departmentDocs[index]!._id, designation: 'Field Officer', createdAt: now, updatedAt: now } }, { upsert: true, timestamps: false });
    }
  }
  return { citizens: 10, officers: 5, admins: 1, departments: departments.length };
}
