import { apiRequest } from './client';
import {
  AuthLoginResponse,
  AuthRegisterResponse,
  LoginPayload,
  RegisterPayload,
} from '../types/auth.types';

export function registerUser(payload: RegisterPayload): Promise<AuthRegisterResponse> {
  return apiRequest<AuthRegisterResponse>('/auth/register', {
    method: 'POST',
    body: payload,
  });
}

export function loginUser(payload: LoginPayload): Promise<AuthLoginResponse> {
  return apiRequest<AuthLoginResponse>('/auth/login', {
    method: 'POST',
    body: payload,
  });
}
