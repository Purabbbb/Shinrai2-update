/**
 * One-time migration script: converts legacy SHINRAI civic MongoDB records
 * (CITIZEN/OFFICER roles, citizenId, legacy statuses) into the Manavratna University schema.
 *
 * Safe by default: runs as a DRY RUN unless `--apply` is passed.
 * Usage: node backend/dist/migrate-civic-to-university.js [--apply]
 */
import mongoose from 'mongoose';
import { config } from './config.js';
import { seedConfiguration } from './services/seed.js';

const apply = process.argv.includes('--apply');

async function run() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db!;
  const usersCol = db.collection('users');
  const complaintsCol = db.collection('complaints');

  const citizenCount = await usersCol.countDocuments({ role: 'CITIZEN' });
  const officerCount = await usersCol.countDocuments({ role: 'OFFICER' });
  const legacyComplaints = await complaintsCol.countDocuments({ citizenId: { $exists: true } });

  console.log(`Migration scan (${apply ? 'APPLY MODE' : 'DRY RUN'}):`);
  console.log(`- Users with role=CITIZEN -> STUDENT: ${citizenCount}`);
  console.log(`- Users with role=OFFICER -> STAFF: ${officerCount}`);
  console.log(`- Complaints with citizenId -> studentId: ${legacyComplaints}`);

  if (!apply) {
    console.log('Dry run complete. Re-run with --apply to execute updates.');
    return;
  }

  await seedConfiguration();

  if (citizenCount > 0) {
    await usersCol.updateMany({ role: 'CITIZEN' }, { $set: { role: 'STUDENT', emailVerified: true } });
  }
  if (officerCount > 0) {
    await usersCol.updateMany({ role: 'OFFICER' }, { $set: { role: 'STAFF', emailVerified: true } });
  }

  const statusMap: Record<string, string> = {
    AI_ANALYZED: 'FORWARDED',
    ASSIGNED: 'ACCEPTED',
    OFFICER_ACCEPTED: 'ACCEPTED',
    RESOLUTION_SUBMITTED: 'SOLVED',
    VERIFICATION_PENDING: 'SOLVED',
    RESOLVED: 'CLOSED',
  };

  for (const [oldStatus, newStatus] of Object.entries(statusMap)) {
    await complaintsCol.updateMany({ status: oldStatus }, { $set: { status: newStatus } });
  }

  await complaintsCol.updateMany(
    { citizenId: { $exists: true } },
    [
      {
        $set: {
          studentId: '$citizenId',
          reporterRole: 'STUDENT',
          'location.blockName': { $ifNull: ['$location.label', 'Campus'] },
        },
      },
      { $unset: 'citizenId' },
    ],
  );

  console.log('Migration applied successfully.');
}

run()
  .catch(err => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
