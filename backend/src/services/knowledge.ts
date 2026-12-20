import { config } from '../config.js';
import { IssueType } from '../models/campus.js';
import { Department, User } from '../models/index.js';
import { KnowledgeArticle, KnowledgeChunk, type KnowledgeArticleDocument } from '../models/knowledge.js';

export function chunkText(text: string, targetWords = 320, overlapWords = 50): string[] {
  const words = text.replace(/\r\n/g, '\n').trim().split(/\s+/).filter(Boolean);
  if (words.length <= targetWords) return words.length ? [words.join(' ')] : [];
  const chunks: string[] = [];
  let start = 0;
  while (start < words.length) {
    const end = Math.min(words.length, start + targetWords);
    chunks.push(words.slice(start, end).join(' '));
    if (end >= words.length) break;
    start = Math.max(start + 1, end - overlapWords);
  }
  return chunks;
}

async function fetchEmbeddings(texts: string[]): Promise<number[][] | null> {
  if (!texts.length) return [];
  try {
    const response = await fetch(`${config.aiServiceUrl}/rag/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { embeddings?: number[][] | null };
    return Array.isArray(data.embeddings) ? data.embeddings : null;
  } catch {
    return null;
  }
}

export async function reindexArticle(article: KnowledgeArticleDocument) {
  const sourceId = `article:${article._id.toString()}`;
  await KnowledgeChunk.deleteMany({ sourceId });
  if (article.status !== 'PUBLISHED') return 0;

  const parts = chunkText(`${article.title}\n\n${article.body}`);
  const embeddings = await fetchEmbeddings(parts);
  const sourceType = article.source === 'UPLOADED_DOCUMENT'
    ? 'DOCUMENT'
    : article.source === 'FROM_RESOLVED_ISSUE'
      ? 'FAQ'
      : 'ARTICLE';

  const docs = parts.map((body, idx) => ({
    articleId: article._id,
    sourceId,
    sourceType,
    title: article.title,
    body,
    tags: article.tags,
    audience: article.audience,
    issueGroup: article.issueGroup,
    embedding: embeddings?.[idx] || undefined,
    articleUpdatedAt: article.updatedAt || new Date(),
  }));
  if (docs.length) await KnowledgeChunk.insertMany(docs);
  return docs.length;
}

/** Re-indexes all published articles, issue-type checklists, and department directory for RAG. */
export async function reindexAllKnowledge() {
  await KnowledgeChunk.deleteMany({});
  const [articles, issueTypes, departments] = await Promise.all([
    KnowledgeArticle.find({ status: 'PUBLISHED' }),
    IssueType.find({ active: true }).populate('defaultDepartmentId', 'name'),
    Department.find({ active: true }),
  ]);

  let totalChunks = 0;
  for (const article of articles) {
    totalChunks += await reindexArticle(article);
  }

  // Index issue-type quick-fix checklists
  const checklistDocs = issueTypes
    .filter(t => t.quickFixChecklist.length > 0)
    .map(t => ({
      sourceId: `checklist:${t._id.toString()}`,
      sourceType: 'CHECKLIST' as const,
      title: `Quick-Fix Checklist: ${t.name}`,
      body: `Issue Type: ${t.name} (${t.group}). Quick-fix steps before raising a ticket: ${t.quickFixChecklist.join(' | ')}`,
      tags: [t.group, t.name, 'quick-fix'],
      audience: 'BOTH' as const,
      issueGroup: t.group,
      articleUpdatedAt: t.updatedAt || new Date(),
    }));

  // Index department contact directory & office hours
  const deptDocs = departments.map(d => ({
    sourceId: `department:${d._id.toString()}`,
    sourceType: 'DEPARTMENT' as const,
    title: `Department Directory: ${d.name} (${d.code})`,
    body: `Department: ${d.name}. Office location: ${d.officeLocation || 'Admin Block'}. Office hours: ${d.officeHours || 'Mon-Fri 9:00 AM - 5:00 PM'}. Contact email: ${d.contactEmail || 'See portal'}.`,
    tags: ['department', 'contact', 'office hours', d.name, d.code],
    audience: 'BOTH' as const,
    issueGroup: 'General',
    articleUpdatedAt: d.updatedAt || new Date(),
  }));

  const extra = [...checklistDocs, ...deptDocs];
  if (extra.length) {
    const embeddings = await fetchEmbeddings(extra.map(e => e.body));
    await KnowledgeChunk.insertMany(
      extra.map((doc, idx) => ({ ...doc, embedding: embeddings?.[idx] || undefined })),
    );
    totalChunks += extra.length;
  }

  return { articles: articles.length, totalChunks };
}

export function audienceFilter(role: string) {
  if (role === 'ADMIN' || role === 'STAFF') return {};
  if (role === 'STUDENT') return { audience: { $in: ['STUDENT', 'BOTH'] } };
  return { audience: { $in: ['FACULTY', 'BOTH'] } };
}

export async function suggestArticlesForIssue(queryText: string, role: string, issueTypeId?: string | null) {
  const words = queryText
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
    .slice(0, 8);

  const filter: Record<string, unknown> = { status: 'PUBLISHED', ...audienceFilter(role) };
  if (issueTypeId) {
    filter.$or = [
      { issueTypeId },
      ...(words.length ? [{ title: { $regex: words.join('|'), $options: 'i' } }, { tags: { $in: words } }] : []),
    ];
  } else if (words.length) {
    const pattern = words.join('|');
    filter.$or = [
      { title: { $regex: pattern, $options: 'i' } },
      { body: { $regex: pattern, $options: 'i' } },
      { tags: { $in: words } },
    ];
  } else {
    return [];
  }

  return KnowledgeArticle.find(filter)
    .select('title slug body tags issueGroup audience helpfulCount updatedAt isSample')
    .sort({ helpfulCount: -1, updatedAt: -1 })
    .limit(4)
    .lean();
}

const sampleArticles = [
  {
    title: 'How to Connect to Campus Wi-Fi & Register Your Device',
    group: 'IT & Audio-Visual',
    audience: 'BOTH',
    tags: ['wifi', 'network', 'internet', 'mac', 'login'],
    body: `[Sample University Guide]\n\n1. Select the official campus SSID (e.g., MRU-Campus) from your Wi-Fi settings.\n2. Sign in using your university email username and portal password.\n3. If Wi-Fi disconnects repeatedly:\n   - Forget the network and reconnect.\n   - Disable Private/Randomized MAC address for the campus SSID on Android/iOS.\n   - Ensure your device MAC address is registered in the captive portal.\n4. If the problem persists in a specific classroom or lab, raise an IT & Audio-Visual ticket with your Block and Room number.`,
  },
  {
    title: 'ERP Portal Login & Password Reset Guide',
    group: 'ERP & Academic Systems',
    audience: 'BOTH',
    tags: ['erp', 'login', 'password', 'reset', 'portal'],
    body: `[Sample University Guide]\n\n1. Open the University ERP Portal and click "Forgot Password".\n2. Enter your registered university email address and Enrollment / Employee ID.\n3. Check your university inbox (and Spam folder) for the OTP/reset link.\n4. Clear browser cookies or try an Incognito window if you see an "Invalid Session Token" error.\n5. If your account is locked after multiple attempts, raise an ERP & Academic Systems ticket with your ERP username.`,
  },
  {
    title: 'Lost or Damaged University ID Card — Reissue Procedure',
    group: 'Administrative Requests',
    audience: 'BOTH',
    tags: ['id card', 'lost', 'damaged', 'reissue', 'registrar'],
    body: `[Sample University Guide]\n\n1. First check the Lost & Found section on this portal — found ID cards are often deposited at the Main Gate Security Office.\n2. If not found within 48 hours, submit an "ID Card Lost / Damaged / Reissue" request under Administrative Requests.\n3. Attach a recent passport-size photo (and duplicate card fee receipt if applicable).\n4. Collect your replacement ID card from the Registrar / Admin Office (1st Floor, Admin Block) during office hours (Mon-Fri 9:30 AM - 5:00 PM).`,
  },
  {
    title: 'Fee Payment Pending or Receipt Not Generated on ERP',
    group: 'ERP & Academic Systems',
    audience: 'STUDENT',
    tags: ['fee', 'payment', 'receipt', 'upi', 'erp'],
    body: `[Sample University Guide]\n\n1. Online UPI/NEFT/card payments can take up to 24 hours for bank settlement.\n2. Do not make a duplicate payment immediately if your bank account was debited.\n3. Wait 24 hours and refresh the Fee Receipts tab on ERP.\n4. If the receipt still does not appear, raise a Fee Payment ticket with your UTR / Bank Transaction Reference ID.`,
  },
  {
    title: 'How to Apply for a Bonafide Certificate or Transcript',
    group: 'Administrative Requests',
    audience: 'STUDENT',
    tags: ['bonafide', 'certificate', 'transcript', 'registrar'],
    body: `[Sample University Guide]\n\n1. Submit a "Bonafide / Certificate / Transcript" request under Administrative Requests.\n2. Specify the exact purpose (e.g., Internship, Passport, Bank Loan, Visa).\n3. Standard processing time is 2–3 working days.\n4. You will receive an in-app notification when the signed document is ready for collection at the Registrar Office.`,
  },
  {
    title: 'Classroom Smart Board & Projector Quick-Fix Checklist',
    group: 'IT & Audio-Visual',
    audience: 'FACULTY',
    tags: ['smartboard', 'projector', 'hdmi', 'audio', 'av'],
    body: `[Sample University Guide]\n\n1. Verify the main wall power switch for the interactive panel/projector is ON.\n2. Check that the HDMI or USB-C cable is firmly seated in both the laptop and podium port.\n3. On the smart board remote/panel, select the matching Input Source (HDMI 1 / HDMI 2).\n4. For urgent classroom AV issues during an ongoing lecture, raise a "Smart Board / Projector / AV" ticket (4-hour high-priority SLA).`,
  },
  {
    title: 'Hostel Rules, Maintenance & Mess Feedback',
    group: 'Hostel',
    audience: 'STUDENT',
    tags: ['hostel', 'mess', 'warden', 'room', 'maintenance'],
    body: `[Sample University Guide]\n\n1. Room electrical, fan, plumbing, or furniture issues can be reported under Hostel / Mess / Warden with your Hostel Block and Room Number.\n2. Mess timings (sample): Breakfast 7:30–9:30 AM, Lunch 12:30–2:30 PM, Dinner 7:30–9:30 PM.\n3. For urgent night-time emergencies, contact the Floor Warden on duty directly.`,
  },
  {
    title: 'Exam Hall Ticket & Attendance Eligibility Rules',
    group: 'ERP & Academic Systems',
    audience: 'STUDENT',
    tags: ['exam', 'hall ticket', 'admit card', 'attendance'],
    body: `[Sample University Guide]\n\n1. Hall tickets are released on the ERP portal 5 days before examinations.\n2. Ensure all semester fee dues are cleared and minimum attendance requirements are met.\n3. If your admit card lists an incorrect subject code, raise an "Exam Hall Ticket / Result / Marksheet" ticket immediately.`,
  },
  {
    title: 'Central Library Hours, Borrowing Limits & Fines',
    group: 'Campus Services',
    audience: 'BOTH',
    tags: ['library', 'books', 'hours', 'fine'],
    body: `[Sample University Guide]\n\n1. Central Library is open Mon–Sat from 8:30 AM to 8:00 PM (extended hours during exams).\n2. Students may borrow up to 4 books for 14 days; faculty up to 10 books.\n3. If a returned book still shows as issued on your account, raise a Library issue with the book barcode/accession number.`,
  },
  {
    title: 'Confidential Support: Anti-Ragging, Harassment & Counselling',
    group: 'Safety & Security',
    audience: 'BOTH',
    tags: ['ragging', 'harassment', 'counselling', 'confidential', 'safety'],
    body: `[Sample University Guide]\n\nManav Rachna University maintains a zero-tolerance policy toward ragging and harassment.\n- Issues submitted under "Harassment / Ragging (Confidential)" or "Academic Grievance / Counselling (Confidential)" are hidden from all public feeds and bypass peer/mentor queues.\n- Only the designated Welfare/Security Head and University Administration can view these cases.\n- For immediate physical emergencies, contact the 24x7 Main Gate Security Office.`,
  },
];

export async function seedSampleKnowledgeArticles() {
  await Promise.all([KnowledgeArticle.init(), KnowledgeChunk.init()]);
  const admin = await User.findOne({ role: 'ADMIN' });
  if (!admin) return 0;

  let created = 0;
  for (const item of sampleArticles) {
    const slug = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const existing = await KnowledgeArticle.findOne({ slug });
    if (existing) continue;
    const article = await KnowledgeArticle.create({
      title: item.title,
      slug,
      body: item.body,
      tags: item.tags,
      issueGroup: item.group,
      audience: item.audience,
      status: 'PUBLISHED',
      source: 'ADMIN_AUTHORED',
      authorId: admin._id,
      authorName: admin.name,
      isSample: true,
    });
    await reindexArticle(article);
    created++;
  }
  await reindexAllKnowledge();
  return created;
}
