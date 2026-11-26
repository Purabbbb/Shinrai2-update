export type Role = 'STUDENT' | 'FACULTY' | 'MENTOR' | 'STAFF' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isDemo: boolean;
  emailVerified?: boolean;
  enrollmentNumber?: string | null;
  program?: string | null;
  year?: string | null;
  department?: string | null;
  hostelOrDayScholar?: 'HOSTEL' | 'DAY_SCHOLAR' | null;
  mentorId?: string | null;
  employeeId?: string | null;
  designation?: string | null;
  createdAt: string;
}

export interface Department {
  _id: string;
  name: string;
  code: string;
  categories: string[];
  contactEmail?: string;
  contactPhone?: string;
  officeLocation?: string;
  officeHours?: string;
}

export interface Summary {
  phase?: number;
  user?: User;
  officer?: { designation: string; isDepartmentHead?: boolean; departmentId: Department } | null;
  stats?: Record<string, number>;
  users?: User[];
  departments?: Department[];
  slaRules?: { priority: string; hours: number }[];
}

export interface DemoConfig {
  enabled: boolean;
  password?: string;
  accounts?: { role: Role; email: string }[];
}

export const rolePath = (role: Role) => `/${role.toLowerCase()}/dashboard`;

export const roleLabel = (role: Role) => {
  switch (role) {
    case 'STUDENT': return 'Student';
    case 'FACULTY': return 'Faculty';
    case 'MENTOR': return 'Mentor';
    case 'STAFF': return 'Department Staff';
    case 'ADMIN': return 'Administration';
  }
};

export const canAccessWorkspace = (user: User, role: Role) => {
  if (user.role === role) return true;
  if (user.role === 'MENTOR' && role === 'FACULTY') return true;
  return false;
};
