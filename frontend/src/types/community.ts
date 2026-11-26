import type { Role } from './index';

export interface CommunityAuthor {
  id: string;
  name: string;
  role: Role;
}

export interface PublicReport {
  id: string;
  complaintId: string;
  title: string;
  description: string;
  author: CommunityAuthor;
  category: string;
  group?: string;
  status: string;
  priority: string | null;
  location: { blockName?: string; label: string };
  hashtags: string[];
  isDemo: boolean;
  createdAt: string;
  resolvedAt: string | null;
  assignment: { name: string; assignedAt: string } | null;
  media: { id: string; kind: 'image' | 'video'; url: string; mimeType: string }[];
  likes: number;
  liked: boolean;
  comments: number;
  following: boolean;
  timeline: { label: string; at: string }[];
}

export interface PublicComment {
  id: string;
  body: string;
  createdAt: string;
  depth: number;
  parentId: string | null;
  parent: { name: string; body: string } | null;
  author: CommunityAuthor;
  likes: number;
  liked: boolean;
  complaintId: string;
  reportTitle: string;
}

export interface PublicFeed {
  reports: PublicReport[];
  total: number;
  page: number;
  pages: number;
}

export interface Discussion {
  comments: PublicComment[];
  total: number;
  page: number;
  pages: number;
}

export interface PublicProfile extends CommunityAuthor {
  bio: string;
  joinedAt: string;
  stats: { reports: number; comments: number; resolved: number };
}
