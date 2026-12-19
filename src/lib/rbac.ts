import type { Department, UserProfile } from '../types/bank.ts';

export function isServerVerifiedOwner(
  serverIsOwner: boolean,
  user: UserProfile | null | undefined,
): boolean {
  return Boolean(serverIsOwner && user && !user.frozen);
}

export function isDeptAdminUser(
  user: UserProfile | null | undefined,
  dept?: Department,
): boolean {
  if (!user || user.frozen || user.role !== 'admin') return false;
  if (!dept) return user.adminDept === 'T' || user.adminDept === 'A' || user.adminDept === 'P';
  return user.adminDept === dept;
}

export function canAccessOwnerCockpit(
  serverIsOwner: boolean,
  user: UserProfile | null | undefined,
): boolean {
  // Strictly requires server-verified OWNER_EMAIL confirmation (never client role or localStorage)
  return isServerVerifiedOwner(serverIsOwner, user);
}

export function canAccessAdminCockpit(
  serverIsOwner: boolean,
  user: UserProfile | null | undefined,
): boolean {
  // Strictly separated from Owner cockpit: only approved dept admins who are not the owner
  if (serverIsOwner) return false;
  return Boolean(user && !user.frozen && user.role === 'admin' && user.adminDept !== 'NONE');
}

export function canAdjustCurrency(
  user: UserProfile | null | undefined,
  currency: 'C.C' | Department,
  serverIsOwner = false,
): boolean {
  if (!user || user.frozen) return false;
  if (serverIsOwner) return true;
  if (currency === 'C.C') return false; // Dept admins can NEVER modify C.C directly
  return user.role === 'admin' && user.adminDept === currency;
}

export function canResolveDispute(
  user: UserProfile | null | undefined,
  department: 'BANK' | Department,
  serverIsOwner = false,
): boolean {
  if (!user || user.frozen) return false;
  if (serverIsOwner) return true;
  if (department === 'BANK') return false;
  return user.role === 'admin' && user.adminDept === department;
}

export function canTransferCc(user: UserProfile | null | undefined): boolean {
  return Boolean(user && !user.frozen);
}

export function getAccountBadgeLabel(
  user: UserProfile | null | undefined,
  serverIsOwner = false,
): string {
  if (!user) return 'زائر';
  if (user.frozen) return 'مجمد';
  if (serverIsOwner) return 'مالك';
  if (user.role === 'admin' && user.adminDept !== 'NONE') return `مسؤول معتمد (${user.adminDept})`;
  if (user.adminRequestStatus === 'pending') return 'مسؤول قيد المراجعة';
  return 'مواطن';
}
