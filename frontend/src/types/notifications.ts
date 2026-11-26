export interface PersonalNotification {
  id: string; type: string; title: string; message: string; path: string; createdAt: string; readAt: string | null;
  resolutionSummary?: string;
  complaint?: {
    complaintId: string; title?: string; category?: string | null; locationLabel?: string;
    citizenName?: string; reportedAt?: string; status?: string; departmentName?: string | null;
    officerName?: string | null; resolvedByName?: string | null; resolvedAt?: string | null; resolutionMethod?: string | null;
  };
}
export interface NotificationData { notifications: PersonalNotification[]; unread: number; total: number; page: number; pages: number }
