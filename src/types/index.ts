export type UserRole = "student" | "lecturer" | "course_rep" | "admin";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string;
  matricNumber?: string;
}

