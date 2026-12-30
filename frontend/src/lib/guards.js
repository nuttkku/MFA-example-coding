import { get } from 'svelte/store';
import { authStore } from './stores/auth.js';

export function authGuard() {
  return get(authStore).status === 'authenticated';
}

// The backend refuses everything except changing the password while a temporary
// one is in place (403 password_change_required); this keeps the UI in step.
export function passwordCurrentGuard() {
  return !get(authStore).user?.mustChangePassword;
}

export function adminGuard() {
  const { status, user } = get(authStore);
  return status === 'authenticated' && user?.role === 'admin';
}

export function userManagementReadGuard() {
  const { status, user } = get(authStore);
  return status === 'authenticated' && ['admin', 'manager'].includes(user?.role);
}
