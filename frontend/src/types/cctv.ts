export interface Incident {
  id: string; cameraId: string; location: { label: string; latitude: number; longitude: number }; recordedAt: string; duration: number;
  video: { name: string; size: number; url: string }; state: 'PENDING' | 'RUNNING' | 'COMPLETE' | 'FAILED'; error: string | null;
  result: { method: string; version: string; label: string; trainedModel: false; events: { time: number; score: number; motion: number; reason: string }[]; framesAnalyzed: number; duration: number; summary: string; limitations: string[] } | null;
  review: { decision: 'CONFIRMED' | 'DISMISSED'; notes: string; at: string; name: string } | null; alertAt: string | null; alertNotes: string | null; alertByName: string | null; version: number; createdAt: string;
}
