import type { Complaint, ComplaintStatus } from './complaints';
export interface SlaRule { priority: string; hours: number; version: number }
export interface AdminConfig {
  departments: { _id: string; name: string; categories: string[] }[];
  officers: { id: string; name: string; departmentId: string; departmentName: string; activeTasks: number }[];
  slaRules: SlaRule[];
}
export interface AdminDetail {
  complaint: Complaint; citizen: { name: string; email: string } | null;
  group: { id: string; complaintId: string; title: string; status: ComplaintStatus; createdAt: string }[]; groupTotal: number;
}
export interface Series { name: string; count: number }
export interface Analytics {
  generatedAt: string; scope: string; timezone: string; days: number;
  stats: { total: number; open: number; resolved: number; highPriority: number; awaitingVerification: number; breached: number; dueSoon: number; missingDeadline: number; averageResolutionHours: number | null; resolutionSample: number; slaEligible: number; slaMet: number; slaCompliance: number | null };
  categories: Series[]; departments: Series[]; priorities: Series[]; statuses: Series[];
  trend: { date: string; submitted: number; resolved: number }[];
}
