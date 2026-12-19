import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './api.js';

export async function securityKeyLogin() {
  const optionsJSON = await api.post('/api/webauthn/login-options');
  return startAuthentication({ optionsJSON });
}
export async function registerSecurityKey(name) {
  const optionsJSON = await api.post('/api/webauthn/register-options');
  const response = await startRegistration({ optionsJSON });
  return api.post('/api/webauthn/register', { response, name });
}
