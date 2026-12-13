export type UserRole = 'USER' | 'ADMIN';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthLoginResponse {
  token: string;
  user: PublicUser;
}

export interface AuthRegisterResponse {
  user: PublicUser;
}
