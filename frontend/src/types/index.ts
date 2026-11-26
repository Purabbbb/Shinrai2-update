export type Role = 'CITIZEN' | 'OFFICER' | 'ADMIN';
export interface User { id: string; name: string; email: string; role: Role; isDemo: boolean; createdAt: string }
export interface Department { _id: string; name: string; code: string; categories: string[] }
export interface Summary {
  phase: number;
  user?: User;
  officer?: { designation: string; departmentId: Department } | null;
  stats?: { citizens: number; officers: number; admins: number; departments: number };
  users?: User[];
  departments?: Department[];
  slaRules?: { priority: string; hours: number }[];
}
export interface DemoConfig { enabled: boolean; password?: string; accounts?: { role: Role; email: string }[] }
export const rolePath = (role: Role) => `/${role.toLowerCase()}/dashboard`;
export const roleLabel = (role: Role) => role.charAt(0) + role.slice(1).toLowerCase();
// Workspace navigation mirrors the server's explicit personal-report permissions.
export const canAccessWorkspace = (user: User, role: Role) => user.role === role || user.role === 'OFFICER' && role === 'CITIZEN';
