export type UserRole = 'admin' | 'employee';
export type EmployeeCategory = 'regular' | 'new_joiner' | 'overseas';

export interface AuthorizedUser {
  email: string;
  role: UserRole;
  employeeCategory?: EmployeeCategory;
  status?: string;
  addedAt?: string;
  updatedAt?: string;
  addedBy?: string;
  tncAcceptedAt?: string;
  passwordSetupCompleted?: boolean;
}

export interface AuthContextType {
  user: {
    uid: string;
    email: string | null;
  } | null;
  role: UserRole | null;
  employeeCategory: EmployeeCategory | null;
  isAuthorized: boolean | null;
  authLoading: boolean;
  authError: string | null;
  tncAcceptedAt: string | null;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signup: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshAuthorization: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}


