export interface Employee {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'user';
  banned: boolean;
  mustChangePassword: boolean;
}
export interface EmployeeInput {
  username: string;
  name: string;
  role: 'admin' | 'user';
  password?: string;
}
