import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMonthlySettlement, convertCurrencyToCc } from '../settlementEngine.ts';
import {
  canAccessAdminCockpit,
  canAccessOwnerCockpit,
  canAdjustCurrency,
  canResolveDispute,
  getAccountBadgeLabel,
  isServerVerifiedOwner,
} from '../rbac.ts';
import { checkRateLimit, resetRateLimitsForTest } from '../rateLimit.ts';
import { TREASURY_UID, type ExchangeRate, type UserProfile, type Wallet } from '../../types/bank.ts';

const sampleRates: ExchangeRate[] = [
  { dept: 'T', rateToCc: 2.5, minEligibleBalance: 2, updatedBy: 'owner' },
  { dept: 'A', rateToCc: 1.5, minEligibleBalance: 3, updatedBy: 'owner' },
  { dept: 'P', rateToCc: 1.25, minEligibleBalance: 1, updatedBy: 'owner' },
];

const sampleWallets: Wallet[] = [
  { uid: TREASURY_UID, displayName: 'خزينة المدينة', ccBalance: 500, tBalance: 99, aBalance: 99, pBalance: 99, debtP: 0, frozen: false, disputed: false },
  { uid: 'u1', displayName: 'أكيرا', ccBalance: 100, tBalance: 5, aBalance: 5, pBalance: 3, debtP: 0, frozen: false, disputed: false },
  { uid: 'u2', displayName: 'كاي', ccBalance: 50, tBalance: 10, aBalance: 10, pBalance: 10, debtP: 0, frozen: true, disputed: false },
  { uid: 'u3', displayName: 'يونا', ccBalance: 60, tBalance: 10, aBalance: 10, pBalance: 10, debtP: 0, frozen: false, disputed: true },
  { uid: 'u4', displayName: 'مواطن جديد', ccBalance: 0, tBalance: 1, aBalance: 2, pBalance: 0, debtP: 0, frozen: false, disputed: false },
];

test('convertCurrencyToCc applies floor(balance * rate) and computes exact remainder', () => {
  const res = convertCurrencyToCc(5, 1.5, 2);
  assert.equal(res.eligible, true);
  assert.equal(res.mintedCc, 7); // floor(7.5)
  assert.ok(Math.abs(res.remainder - (5 - 7 / 1.5)) < 0.001);
});

test('convertCurrencyToCc respects minimum eligible balance threshold', () => {
  const res = convertCurrencyToCc(1, 2.5, 2);
  assert.equal(res.eligible, false);
  assert.equal(res.mintedCc, 0);
  assert.equal(res.remainder, 1);
});

test('RESET_ALL settles active wallets, skips treasury/frozen/disputed, and zeroes sub-balances', () => {
  const result = computeMonthlySettlement('2026-12', sampleWallets, sampleRates, 'RESET_ALL');
  assert.equal(result.totalFrozenSkipped, 1);
  assert.equal(result.totalDisputedSkipped, 1);
  assert.equal(result.items.find((i) => i.uid === TREASURY_UID), undefined);

  const u1 = result.items.find((i) => i.uid === 'u1')!;
  // T: floor(5*2.5)=12, A: floor(5*1.5)=7, P: floor(3*1.25)=3 => 22
  assert.equal(u1.mintedFromT, 12);
  assert.equal(u1.mintedFromA, 7);
  assert.equal(u1.mintedFromP, 3);
  assert.equal(u1.totalCcMinted, 22);
  assert.equal(u1.afterCc, 122);
  assert.equal(u1.afterT, 0);
  assert.equal(u1.afterA, 0);
  assert.equal(u1.afterP, 0);

  const u2 = result.items.find((i) => i.uid === 'u2')!;
  assert.equal(u2.status, 'skipped_frozen');
  assert.equal(u2.totalCcMinted, 0);
  assert.equal(u2.afterT, 10);

  const u3 = result.items.find((i) => i.uid === 'u3')!;
  assert.equal(u3.status, 'skipped_disputed');
  assert.equal(u3.totalCcMinted, 0);
});

test('CARRY_REMAINDER preserves unconverted sub-currency remainders and below-minimum balances', () => {
  const result = computeMonthlySettlement('2026-12', sampleWallets, sampleRates, 'CARRY_REMAINDER');
  const u1 = result.items.find((i) => i.uid === 'u1')!;
  assert.equal(u1.totalCcMinted, 22);
  assert.ok(u1.afterT > 0);
  assert.ok(u1.afterA > 0);
  assert.ok(u1.afterP > 0);

  const u4 = result.items.find((i) => i.uid === 'u4')!;
  assert.equal(u4.afterT, 1);
  assert.equal(u4.afterA, 2);
});

test('BURN_UNCONVERTED burns unconverted remainders and below-minimum balances', () => {
  const result = computeMonthlySettlement('2026-12', sampleWallets, sampleRates, 'BURN_UNCONVERTED');
  const u4 = result.items.find((i) => i.uid === 'u4')!;
  assert.equal(u4.burnedT, 1);
  assert.equal(u4.burnedA, 2);
  assert.equal(u4.afterT, 0);
  assert.equal(u4.afterA, 0);
  assert.ok(result.totalBurnedT >= 1);
  assert.ok(result.totalBurnedA >= 2);
});

test('RBAC separates Owner cockpit, Dept Admin cockpits, and Citizen privileges', () => {
  const owner: UserProfile = {
    uid: 'ow',
    displayName: 'المالك',
    avatarUrl: '',
    role: 'owner',
    adminDept: 'NONE',
    adminRequestStatus: 'none',
    frozen: false,
    profileCompleted: true,
  };
  const adminT: UserProfile = {
    uid: 'adT',
    displayName: 'مسؤول النقابة',
    avatarUrl: '',
    role: 'admin',
    adminDept: 'T',
    adminRequestStatus: 'approved',
    frozen: false,
    profileCompleted: true,
  };
  const citizen: UserProfile = {
    uid: 'ct',
    displayName: 'مواطن',
    avatarUrl: '',
    role: 'citizen',
    adminDept: 'NONE',
    adminRequestStatus: 'pending',
    frozen: false,
    profileCompleted: true,
  };
  const frozenAdmin: UserProfile = { ...adminT, frozen: true };

  // Client role alone MUST NEVER unlock Owner Cockpit
  assert.equal(isServerVerifiedOwner(false, owner), false);
  assert.equal(canAccessOwnerCockpit(false, owner), false);
  assert.equal(canAccessOwnerCockpit(false, adminT), false);
  assert.equal(canAccessOwnerCockpit(false, citizen), false);

  // Only server-verified OWNER_EMAIL confirmation unlocks Owner Cockpit
  assert.equal(isServerVerifiedOwner(true, owner), true);
  assert.equal(canAccessOwnerCockpit(true, owner), true);
  assert.equal(canAccessOwnerCockpit(true, { ...owner, frozen: true }), false);

  // Admin & Owner cockpits remain strictly separated
  assert.equal(canAccessAdminCockpit(false, adminT), true);
  assert.equal(canAccessAdminCockpit(true, owner), false);
  assert.equal(canAccessAdminCockpit(true, adminT), false);
  assert.equal(canAccessAdminCockpit(false, citizen), false);
  assert.equal(canAccessAdminCockpit(false, frozenAdmin), false);

  assert.equal(canAdjustCurrency(adminT, 'T', false), true);
  assert.equal(canAdjustCurrency(adminT, 'A', false), false);
  assert.equal(canAdjustCurrency(adminT, 'P', false), false);
  assert.equal(canAdjustCurrency(adminT, 'C.C', false), false);
  assert.equal(canAdjustCurrency(owner, 'C.C', false), false);
  assert.equal(canAdjustCurrency(owner, 'C.C', true), true);

  assert.equal(canResolveDispute(adminT, 'T', false), true);
  assert.equal(canResolveDispute(adminT, 'BANK', false), false);
  assert.equal(canResolveDispute(owner, 'BANK', false), false);
  assert.equal(canResolveDispute(owner, 'BANK', true), true);

  assert.equal(getAccountBadgeLabel(owner, false), 'مواطن');
  assert.equal(getAccountBadgeLabel(owner, true), 'مالك');
});

test('Rate limiter blocks burst requests inside the sliding window', () => {
  resetRateLimitsForTest();
  assert.equal(checkRateLimit('transfer:u1', 2, 1000, 100).allowed, true);
  assert.equal(checkRateLimit('transfer:u1', 2, 1000, 200).allowed, true);
  assert.equal(checkRateLimit('transfer:u1', 2, 1000, 300).allowed, false);
  assert.equal(checkRateLimit('transfer:u1', 2, 1000, 1500).allowed, true);
});
