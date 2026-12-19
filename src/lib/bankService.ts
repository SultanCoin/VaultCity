import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { computeMonthlySettlement, type SettlementPreviewResult } from './settlementEngine.ts';
import {
  TREASURY_UID,
  type AdminRequest,
  type AuditLog,
  type BankSettings,
  type CircusEvent,
  type CircusTicket,
  type Currency,
  type Department,
  type Dispute,
  type DisputeStatus,
  type ExchangeRate,
  type HunterQuest,
  type LedgerDepartment,
  type LedgerEntry,
  type NegativePPolicy,
  type PoliceCase,
  type SettlementItem,
  type SettlementPolicy,
  type SettlementRun,
  type TxType,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeAvatarUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('/src/assets/') ||
    url.startsWith('/assets/aistudio/')
  ) {
    return url.slice(0, 2048);
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length <= 180_000) {
    return url;
  }
  return '';
}

function safeName(name: string | null | undefined, fallback = 'مواطن مدينة الأنمي'): string {
  const cleaned = (name || '').trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function bootstrapUserAccount(fbUser: FirebaseUser): Promise<{
  profile: UserProfile;
  wallet: Wallet;
  isFirstLogin: boolean;
}> {
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  const walletRef = doc(db, 'wallets', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');

  try {
    const [uSnap, wSnap] = await Promise.all([getDoc(userRef), getDoc(walletRef)]);
    let isFirstLogin = false;
    let profile: UserProfile;
    let wallet: Wallet;

    if (!uSnap.exists()) {
      isFirstLogin = true;
      const defaultName = safeName(fbUser.displayName, `مواطن_${uid.slice(0, 5)}`);
      // Every new Google sign-in strictly starts as 'citizen' only.
      const newProfile: UserProfile = {
        uid,
        displayName: defaultName,
        avatarUrl: sanitizeAvatarUrl(fbUser.photoURL),
        role: 'citizen',
        adminDept: 'NONE',
        adminRequestStatus: 'none',
        frozen: false,
        profileCompleted: false,
      };
      await setDoc(userRef, {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(privateRef, {
        uid,
        email: (fbUser.email || 'unknown@citybank.local').slice(0, 254),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profile = newProfile;
    } else {
      profile = uSnap.data() as UserProfile;
      // Ensure private info exists
      const pSnap = await getDoc(privateRef);
      if (!pSnap.exists()) {
        await setDoc(privateRef, {
          uid,
          email: (fbUser.email || 'unknown@citybank.local').slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!wSnap.exists()) {
      const newWallet: Wallet = {
        uid,
        displayName: profile.displayName,
        ccBalance: 0,
        tBalance: 0,
        aBalance: 0,
        pBalance: 0,
        debtP: 0,
        frozen: profile.frozen,
        disputed: false,
      };
      await setDoc(walletRef, {
        ...newWallet,
        updatedAt: serverTimestamp(),
      });
      wallet = newWallet;
    } else {
      wallet = wSnap.data() as Wallet;
    }

    return { profile, wallet, isFirstLogin };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function ensureSystemDefaults(ownerUid: string): Promise<void> {
  try {
    const treasuryRef = doc(db, 'wallets', TREASURY_UID);
    const settingsRef = doc(db, 'settings', 'bank');
    const [tSnap, sSnap] = await Promise.all([getDoc(treasuryRef), getDoc(settingsRef)]);

    const batch = writeBatch(db);
    let dirty = false;

    if (!tSnap.exists()) {
      dirty = true;
      batch.set(treasuryRef, {
        uid: TREASURY_UID,
        displayName: 'خزينة المدينة',
        ccBalance: 0,
        tBalance: 0,
        aBalance: 0,
        pBalance: 0,
        debtP: 0,
        frozen: false,
        disputed: false,
        updatedAt: serverTimestamp(),
      });
    }

    if (!sSnap.exists()) {
      dirty = true;
      batch.set(settingsRef, {
        transferTaxPercent: 2,
        negativePPolicy: 'BLOCK_TO_DEBT',
        seeded: false,
        updatedBy: ownerUid,
        updatedAt: serverTimestamp(),
      });
    }

    const defaults: Array<{ dept: Department; rateToCc: number; minEligibleBalance: number }> = [
      { dept: 'T', rateToCc: 2.5, minEligibleBalance: 1 },
      { dept: 'A', rateToCc: 1.5, minEligibleBalance: 2 },
      { dept: 'P', rateToCc: 1, minEligibleBalance: 1 },
    ];

    for (const d of defaults) {
      const rRef = doc(db, 'exchange_rates', d.dept);
      const rSnap = await getDoc(rRef);
      if (!rSnap.exists()) {
        dirty = true;
        batch.set(rRef, {
          dept: d.dept,
          rateToCc: d.rateToCc,
          minEligibleBalance: d.minEligibleBalance,
          updatedBy: ownerUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (dirty) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/bank');
  }
}

export async function updateOwnProfile(
  uid: string,
  displayName: string,
  avatarUrl: string,
  profileCompleted = true,
): Promise<void> {
  const cleanName = safeName(displayName);
  const cleanAvatar = sanitizeAvatarUrl(avatarUrl);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      profileCompleted,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'wallets', uid), {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function submitAdminRequest(
  user: UserProfile,
  department: Department,
  motivation: string,
): Promise<void> {
  const id = makeId('admreq');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'admin_requests', id), {
      id,
      uid: user.uid,
      displayName: safeName(user.displayName),
      department,
      motivation: motivation.trim().slice(0, 500),
      status: 'pending',
      reviewedBy: '',
      reviewNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      adminRequestStatus: 'pending',
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: user.uid,
      actorName: safeName(user.displayName),
      actorRole: user.role === 'admin' ? 'admin' : 'citizen',
      action: 'ADMIN_REQUEST_SUBMITTED',
      targetUid: user.uid,
      targetLabel: `طلب مسؤول قسم ${department}`,
      department,
      details: motivation.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'admin_requests');
  }
}

export async function reviewAdminRequest(
  owner: UserProfile,
  reqDoc: AdminRequest,
  decision: 'approved' | 'rejected',
  assignedDept: Department,
  reviewNote: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'admin_requests', reqDoc.id), {
      status: decision,
      department: assignedDept,
      reviewedBy: owner.uid,
      reviewNote: reviewNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', reqDoc.uid), {
      role: decision === 'approved' ? 'admin' : 'citizen',
      adminDept: decision === 'approved' ? assignedDept : 'NONE',
      adminRequestStatus: decision,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: owner.uid,
      actorName: safeName(owner.displayName),
      actorRole: 'owner',
      action: decision === 'approved' ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED',
      targetUid: reqDoc.uid,
      targetLabel: reqDoc.displayName,
      department: assignedDept,
      details: `${decision === 'approved' ? 'تعيين مسؤول قسم' : 'رفض طلب'} ${assignedDept} — ${reviewNote || 'بدون ملاحظة'}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admin_requests/${reqDoc.id}`);
  }
}

export async function revokeAdminRole(
  owner: UserProfile,
  targetUser: UserProfile,
  reason: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: 'citizen',
      adminDept: 'NONE',
      adminRequestStatus: 'revoked',
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: owner.uid,
      actorName: safeName(owner.displayName),
      actorRole: 'owner',
      action: 'ADMIN_REVOKED',
      targetUid: targetUser.uid,
      targetLabel: targetUser.displayName,
      department: targetUser.adminDept === 'NONE' ? 'BANK' : targetUser.adminDept,
      details: `سحب صلاحية المسؤول: ${reason.trim().slice(0, 300) || 'بقرار المالك'}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function toggleUserFreeze(
  owner: UserProfile,
  targetUser: UserProfile,
  freeze: boolean,
  reason: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      frozen: freeze,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'wallets', targetUser.uid), {
      frozen: freeze,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: owner.uid,
      actorName: safeName(owner.displayName),
      actorRole: 'owner',
      action: freeze ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
      targetUid: targetUser.uid,
      targetLabel: targetUser.displayName,
      department: 'BANK',
      details: reason.trim().slice(0, 300) || (freeze ? 'تجميد الحساب' : 'فك تجميد الحساب'),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function clearWalletDisputeFlag(owner: UserProfile, targetUid: string, targetName: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'wallets', targetUid), {
      disputed: false,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: owner.uid,
      actorName: safeName(owner.displayName),
      actorRole: 'owner',
      action: 'DISPUTE_FLAG_CLEARED',
      targetUid,
      targetLabel: targetName,
      department: 'BANK',
      details: 'تم رفع علامة النزاع عن المحفظة لتصبح مؤهلة للتسوية.',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wallets/${targetUid}`);
  }
}

export async function saveExchangeRatesAndSettings(
  owner: UserProfile,
  rates: Array<{ dept: Department; rateToCc: number; minEligibleBalance: number }>,
  settings: { transferTaxPercent: number; negativePPolicy: NegativePPolicy },
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const r of rates) {
      batch.set(doc(db, 'exchange_rates', r.dept), {
        dept: r.dept,
        rateToCc: Number(r.rateToCc),
        minEligibleBalance: Number(r.minEligibleBalance),
        updatedBy: owner.uid,
        updatedAt: serverTimestamp(),
      });
    }
    const existingSettings = await getDoc(doc(db, 'settings', 'bank'));
    const seeded = existingSettings.exists() ? Boolean(existingSettings.data().seeded) : false;
    batch.set(doc(db, 'settings', 'bank'), {
      transferTaxPercent: Number(settings.transferTaxPercent),
      negativePPolicy: settings.negativePPolicy,
      seeded,
      updatedBy: owner.uid,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: owner.uid,
      actorName: safeName(owner.displayName),
      actorRole: 'owner',
      action: 'RATES_SETTINGS_UPDATED',
      targetUid: 'bank',
      targetLabel: 'إعدادات المصرف',
      department: 'BANK',
      details: `تحديث أسعار الصرف وضريبة التحويل (${settings.transferTaxPercent}%)`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'exchange_rates');
  }
}

export async function adjustDepartmentBalance(params: {
  actor: UserProfile;
  targetUid: string;
  department: Department;
  delta: number;
  reason: string;
  txType: TxType;
  referenceNo?: string;
  negativePPolicy?: NegativePPolicy;
  isOwner?: boolean;
}): Promise<{ newBalance: number; debtAdded: number }> {
  const { actor, targetUid, department, delta, reason, txType, referenceNo = '', negativePPolicy = 'BLOCK_TO_DEBT', isOwner = false } = params;
  if (!reason.trim() || reason.trim().length < 2) {
    throw new Error('السبب إجباري لكل عملية منح أو خصم.');
  }
  const roundedDelta = Number(delta);
  if (!Number.isFinite(roundedDelta) || roundedDelta === 0) {
    throw new Error('المبلغ يجب أن يكون رقماً صحيحاً غير صفري.');
  }

  const walletRef = doc(db, 'wallets', targetUid);
  const entryId = makeId('ldg');
  const logId = makeId('aud');
  const idempotencyKey = `${department}:${targetUid}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;

  try {
    return await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('محفظة العضو غير موجودة.');
      }
      const w = wSnap.data() as Wallet;
      let newBalance = 0;
      let debtAdded = 0;
      const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };

      if (department === 'T') {
        newBalance = Number((w.tBalance + roundedDelta).toFixed(2));
        if (newBalance < 0) {
          throw new Error('لا يمكن خصم مبلغ يجعل رصيد T سالباً.');
        }
        updatePayload.tBalance = newBalance;
      } else if (department === 'A') {
        newBalance = Number((w.aBalance + roundedDelta).toFixed(2));
        if (newBalance < 0) {
          throw new Error('لا يمكن خصم مبلغ يجعل رصيد A سالباً.');
        }
        updatePayload.aBalance = newBalance;
      } else {
        // Police P logic with optional debt conversion
        const rawNext = Number((w.pBalance + roundedDelta).toFixed(2));
        if (rawNext < 0 && negativePPolicy === 'BLOCK_TO_DEBT') {
          debtAdded = Math.abs(rawNext);
          newBalance = 0;
          updatePayload.pBalance = 0;
          updatePayload.debtP = Number((w.debtP + debtAdded).toFixed(2));
        } else {
          newBalance = rawNext;
          updatePayload.pBalance = newBalance;
        }
      }

      tx.update(walletRef, updatePayload);
      tx.set(doc(db, 'ledger_entries', entryId), {
        id: entryId,
        idempotencyKey,
        actorUid: actor.uid,
        actorName: safeName(actor.displayName),
        actorRole: isOwner ? 'owner' : actor.role === 'admin' ? 'admin' : 'citizen',
        targetUid: w.uid,
        targetName: safeName(w.displayName),
        department,
        currency: department as Currency,
        amount: roundedDelta,
        balanceAfter: newBalance,
        txType: debtAdded > 0 ? 'DEBT' : txType,
        reason: reason.trim().slice(0, 300),
        referenceNo: referenceNo.trim().slice(0, 64),
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: safeName(actor.displayName),
        actorRole: isOwner ? 'owner' : actor.role === 'admin' ? 'admin' : 'citizen',
        action: roundedDelta > 0 ? 'DEPT_GRANT' : 'DEPT_DEDUCT',
        targetUid: w.uid,
        targetLabel: safeName(w.displayName),
        department,
        details: `${roundedDelta > 0 ? '+' : ''}${roundedDelta} ${department} — ${reason.trim().slice(0, 220)}${debtAdded > 0 ? ` (دين معلق +${debtAdded} P)` : ''}`,
        createdAt: serverTimestamp(),
      });

      return { newBalance, debtAdded };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `wallets/${targetUid}`);
  }
}

export async function transferCcBetweenUsers(params: {
  sender: UserProfile;
  recipientUid: string;
  amount: number;
  reason: string;
  taxPercent: number;
}): Promise<{ fee: number; netReceived: number; senderBalanceAfter: number }> {
  const { sender, recipientUid, amount, reason, taxPercent } = params;
  if (sender.frozen) throw new Error('حسابك مجمد حالياً ولا يمكن تنفيذ تحويلات.');
  if (sender.uid === recipientUid) throw new Error('لا يمكن التحويل إلى نفس حسابك.');
  const cleanAmount = Number(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('أدخل مبلغاً صحيحاً أكبر من صفر.');
  }
  const cleanReason = reason.trim() || 'تحويل بين الأعضاء';

  const senderRef = doc(db, 'wallets', sender.uid);
  const recipientRef = doc(db, 'wallets', recipientUid);
  const treasuryRef = doc(db, 'wallets', TREASURY_UID);
  const idempBase = `TRF_${sender.uid.slice(0, 6)}_${Date.now()}`;

  try {
    return await runTransaction(db, async (tx) => {
      const [sSnap, rSnap, tSnap] = await Promise.all([
        tx.get(senderRef),
        tx.get(recipientRef),
        tx.get(treasuryRef),
      ]);
      if (!sSnap.exists()) throw new Error('محفظتك غير موجودة.');
      if (!rSnap.exists()) throw new Error('محفظة المستلم غير موجودة.');

      const sw = sSnap.data() as Wallet;
      const rw = rSnap.data() as Wallet;
      if (sw.frozen) throw new Error('حسابك مجمد ولا يمكنه التحويل.');
      if (rw.frozen) throw new Error('حساب المستلم مجمد حالياً.');

      const safeTaxPct = Math.max(0, Math.min(25, taxPercent));
      const treasuryAvailable = tSnap.exists();
      const fee = treasuryAvailable ? Number(((cleanAmount * safeTaxPct) / 100).toFixed(2)) : 0;
      const totalDebit = Number((cleanAmount + fee).toFixed(2));
      const netReceived = cleanAmount;

      if (sw.ccBalance < totalDebit) {
        throw new Error(`الرصيد غير كافٍ. المطلوب ${totalDebit} C.C (شاملاً ضريبة ${fee} C.C).`);
      }

      const senderAfter = Number((sw.ccBalance - totalDebit).toFixed(2));
      const recipientAfter = Number((rw.ccBalance + netReceived).toFixed(2));

      tx.update(senderRef, { ccBalance: senderAfter, updatedAt: serverTimestamp() });
      tx.update(recipientRef, { ccBalance: recipientAfter, updatedAt: serverTimestamp() });

      const outEntryId = makeId('ldg');
      tx.set(doc(db, 'ledger_entries', outEntryId), {
        id: outEntryId,
        idempotencyKey: `${idempBase}:OUT`,
        actorUid: sender.uid,
        actorName: safeName(sender.displayName),
        actorRole: sender.role,
        targetUid: rw.uid,
        targetName: safeName(rw.displayName),
        department: 'BANK',
        currency: 'C.C',
        amount: -cleanAmount,
        balanceAfter: senderAfter,
        txType: 'TRANSFER',
        reason: cleanReason.slice(0, 300),
        referenceNo: idempBase,
        createdAt: serverTimestamp(),
      });

      if (treasuryAvailable && fee > 0) {
        const tw = tSnap.data() as Wallet;
        const treasuryAfter = Number((tw.ccBalance + fee).toFixed(2));
        tx.update(treasuryRef, { ccBalance: treasuryAfter, updatedAt: serverTimestamp() });
        const feeEntryId = makeId('ldg');
        tx.set(doc(db, 'ledger_entries', feeEntryId), {
          id: feeEntryId,
          idempotencyKey: `${idempBase}:FEE`,
          actorUid: sender.uid,
          actorName: safeName(sender.displayName),
          actorRole: sender.role,
          targetUid: TREASURY_UID,
          targetName: 'خزينة المدينة',
          department: 'BANK',
          currency: 'C.C',
          amount: fee,
          balanceAfter: treasuryAfter,
          txType: 'FEE',
          reason: `ضريبة تحويل (${safeTaxPct}%) عن عملية ${idempBase}`,
          referenceNo: idempBase,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('aud');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: sender.uid,
        actorName: safeName(sender.displayName),
        actorRole: sender.role,
        action: 'P2P_TRANSFER',
        targetUid: rw.uid,
        targetLabel: safeName(rw.displayName),
        department: 'BANK',
        details: `تحويل ${cleanAmount} C.C (ضريبة ${fee} C.C) — ${cleanReason.slice(0, 200)}`,
        createdAt: serverTimestamp(),
      });

      return { fee, netReceived, senderBalanceAfter: senderAfter };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'wallets/transfer');
  }
}

export async function fileDispute(user: UserProfile, entry: LedgerEntry, reason: string): Promise<void> {
  const id = makeId('dsp');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'disputes', id), {
      id,
      ledgerEntryId: entry.id,
      uid: user.uid,
      displayName: safeName(user.displayName),
      department: entry.department,
      currency: entry.currency,
      amount: entry.amount,
      reason: reason.trim().slice(0, 500),
      status: 'open',
      resolutionNote: '',
      resolvedBy: '',
      resolvedByName: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'wallets', user.uid), {
      disputed: true,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: user.uid,
      actorName: safeName(user.displayName),
      actorRole: user.role,
      action: 'DISPUTE_FILED',
      targetUid: entry.id,
      targetLabel: `اعتراض على حركة ${entry.currency}`,
      department: entry.department,
      details: reason.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'disputes');
  }
}

export async function resolveDispute(
  reviewer: UserProfile,
  dispute: Dispute,
  status: DisputeStatus,
  resolutionNote: string,
  isOwner = false,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'disputes', dispute.id), {
      status,
      resolutionNote: resolutionNote.trim().slice(0, 500),
      resolvedBy: reviewer.uid,
      resolvedByName: safeName(reviewer.displayName),
      updatedAt: serverTimestamp(),
    });
    if (isOwner && (status === 'resolved' || status === 'rejected')) {
      batch.update(doc(db, 'wallets', dispute.uid), {
        disputed: false,
        updatedAt: serverTimestamp(),
      });
    }
    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: reviewer.uid,
      actorName: safeName(reviewer.displayName),
      actorRole: isOwner ? 'owner' : reviewer.role === 'admin' ? 'admin' : 'citizen',
      action: 'DISPUTE_UPDATED',
      targetUid: dispute.uid,
      targetLabel: dispute.displayName,
      department: dispute.department,
      details: `الحالة: ${status} — ${resolutionNote.trim().slice(0, 260)}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `disputes/${dispute.id}`);
  }
}

// ------------------------------------------------------------------
// Monthly Settlement Atomic Execution & Rollback
// ------------------------------------------------------------------
export async function executeMonthlySettlement(
  owner: UserProfile,
  monthKey: string,
  policy: SettlementPolicy,
  wallets: Wallet[],
  rateDocs: ExchangeRate[],
): Promise<SettlementPreviewResult> {
  const runRef = doc(db, 'settlement_runs', monthKey);
  const preview = computeMonthlySettlement(monthKey, wallets, rateDocs, policy);

  try {
    await runTransaction(db, async (tx) => {
      const existingRun = await tx.get(runRef);
      if (existingRun.exists()) {
        throw new Error(`تمت تسوية شهر ${monthKey} مسبقاً ولا يمكن تكرارها.`);
      }

      // Re-read wallets atomically inside transaction
      const walletDocs = await Promise.all(
        preview.items.map((item) => tx.get(doc(db, 'wallets', item.uid))),
      );
      const freshWallets: Wallet[] = [];
      for (const snap of walletDocs) {
        if (snap.exists()) freshWallets.push(snap.data() as Wallet);
      }
      const finalCalc = computeMonthlySettlement(monthKey, freshWallets, rateDocs, policy);

      tx.set(runRef, {
        id: monthKey,
        monthKey,
        policy,
        status: 'completed',
        rateT: finalCalc.rates.T,
        rateA: finalCalc.rates.A,
        rateP: finalCalc.rates.P,
        minT: finalCalc.mins.T,
        minA: finalCalc.mins.A,
        minP: finalCalc.mins.P,
        totalCcMinted: finalCalc.totalCcMinted,
        totalUsersSettled: finalCalc.totalUsersSettled,
        totalFrozenSkipped: finalCalc.totalFrozenSkipped,
        totalDisputedSkipped: finalCalc.totalDisputedSkipped,
        totalBurnedT: finalCalc.totalBurnedT,
        totalBurnedA: finalCalc.totalBurnedA,
        totalBurnedP: finalCalc.totalBurnedP,
        executedBy: owner.uid,
        executedByName: safeName(owner.displayName),
        summaryText: finalCalc.summaryText.slice(0, 4000),
        rollbackReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const item of finalCalc.items) {
        tx.set(doc(db, 'settlement_items', item.id), {
          ...item,
          createdAt: serverTimestamp(),
        });

        if (item.status === 'settled') {
          tx.update(doc(db, 'wallets', item.uid), {
            ccBalance: item.afterCc,
            tBalance: item.afterT,
            aBalance: item.afterA,
            pBalance: item.afterP,
            updatedAt: serverTimestamp(),
          });

          if (item.totalCcMinted > 0) {
            const ldgId = makeId('ldg_set');
            tx.set(doc(db, 'ledger_entries', ldgId), {
              id: ldgId,
              idempotencyKey: `SETTLEMENT:${monthKey}:${item.uid}`,
              actorUid: owner.uid,
              actorName: safeName(owner.displayName),
              actorRole: 'owner',
              targetUid: item.uid,
              targetName: safeName(item.displayName),
              department: 'BANK',
              currency: 'C.C',
              amount: item.totalCcMinted,
              balanceAfter: item.afterCc,
              txType: 'SETTLEMENT',
              reason: `تسوية شهر ${monthKey} (${policy}): T=${item.mintedFromT} + A=${item.mintedFromA} + P=${item.mintedFromP}`,
              referenceNo: monthKey,
              createdAt: serverTimestamp(),
            });
          }
        }
      }

      const logId = makeId('aud');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: owner.uid,
        actorName: safeName(owner.displayName),
        actorRole: 'owner',
        action: 'SETTLEMENT_EXECUTED',
        targetUid: monthKey,
        targetLabel: `تسوية ${monthKey}`,
        department: 'BANK',
        details: `تنفيذ تسوية ${monthKey} بسياسة ${policy} — إجمالي المصروف: ${finalCalc.totalCcMinted} C.C`,
        createdAt: serverTimestamp(),
      });
    });

    return preview;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `settlement_runs/${monthKey}`);
  }
}

export async function rollbackSettlementRun(
  owner: UserProfile,
  run: SettlementRun,
  reason: string,
): Promise<void> {
  if (run.status === 'rolled_back') {
    throw new Error('تم التراجع عن هذه التسوية بالفعل.');
  }
  const cleanReason = reason.trim() || 'تراجع إداري عن التسوية';

  try {
    const itemsSnap = await getDocs(
      query(collection(db, 'settlement_items'), where('runId', '==', run.id), limit(100)),
    );
    const items = itemsSnap.docs.map((d) => d.data() as SettlementItem);

    await runTransaction(db, async (tx) => {
      const rRef = doc(db, 'settlement_runs', run.id);
      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) throw new Error('سجل التسوية غير موجود.');
      if ((rSnap.data() as SettlementRun).status !== 'completed') {
        throw new Error('لا يمكن التراجع عن تسوية غير مكتملة.');
      }

      tx.update(rRef, {
        status: 'rolled_back',
        rollbackReason: cleanReason.slice(0, 300),
        updatedAt: serverTimestamp(),
      });

      for (const item of items) {
        if (item.status === 'settled') {
          tx.update(doc(db, 'wallets', item.uid), {
            ccBalance: item.beforeCc,
            tBalance: item.beforeT,
            aBalance: item.beforeA,
            pBalance: item.beforeP,
            updatedAt: serverTimestamp(),
          });

          const ldgId = makeId('ldg_rb');
          tx.set(doc(db, 'ledger_entries', ldgId), {
            id: ldgId,
            idempotencyKey: `ROLLBACK:${run.id}:${item.uid}`,
            actorUid: owner.uid,
            actorName: safeName(owner.displayName),
            actorRole: 'owner',
            targetUid: item.uid,
            targetName: safeName(item.displayName),
            department: 'BANK',
            currency: 'C.C',
            amount: -item.totalCcMinted,
            balanceAfter: item.beforeCc,
            txType: 'ROLLBACK',
            reason: `التراجع عن تسوية ${run.monthKey}: ${cleanReason.slice(0, 220)}`,
            referenceNo: run.monthKey,
            createdAt: serverTimestamp(),
          });
        }
      }

      const logId = makeId('aud');
      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: owner.uid,
        actorName: safeName(owner.displayName),
        actorRole: 'owner',
        action: 'SETTLEMENT_ROLLED_BACK',
        targetUid: run.id,
        targetLabel: `تسوية ${run.monthKey}`,
        department: 'BANK',
        details: `تم عكس تسوية ${run.monthKey} — السبب: ${cleanReason.slice(0, 260)}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `settlement_runs/${run.id}`);
  }
}

// ------------------------------------------------------------------
// Department Worlds: Hunters Guild (T), Police (P), Circus (A)
// ------------------------------------------------------------------
export async function createHunterQuest(
  actor: UserProfile,
  data: { title: string; description: string; rank: 'S' | 'A' | 'B' | 'C'; rewardT: number; sealLabel: string },
): Promise<void> {
  const id = makeId('qst');
  try {
    await setDoc(doc(db, 'hunter_quests', id), {
      id,
      title: data.title.trim().slice(0, 120),
      description: data.description.trim().slice(0, 600),
      rank: data.rank,
      rewardT: Number(data.rewardT),
      status: 'open',
      sealLabel: (data.sealLabel || 'معتمد').slice(0, 40),
      createdBy: actor.uid,
      acceptedByUid: '',
      acceptedByName: '',
      proofNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'hunter_quests');
  }
}

export async function acceptHunterQuest(user: UserProfile, quest: HunterQuest): Promise<void> {
  try {
    await updateDoc(doc(db, 'hunter_quests', quest.id), {
      status: 'accepted',
      acceptedByUid: user.uid,
      acceptedByName: safeName(user.displayName),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `hunter_quests/${quest.id}`);
  }
}

export async function submitQuestProof(user: UserProfile, quest: HunterQuest, proofNote: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'hunter_quests', quest.id), {
      status: 'submitted',
      proofNote: proofNote.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `hunter_quests/${quest.id}`);
  }
}

export async function reviewHunterQuest(
  actor: UserProfile,
  quest: HunterQuest,
  approve: boolean,
  isOwner = false,
): Promise<void> {
  try {
    if (approve && quest.acceptedByUid) {
      await adjustDepartmentBalance({
        actor,
        targetUid: quest.acceptedByUid,
        department: 'T',
        delta: quest.rewardT,
        reason: `إتمام مهمة النقابة: ${quest.title}`,
        txType: 'REWARD',
        referenceNo: quest.id,
        isOwner,
      });
    }
    await updateDoc(doc(db, 'hunter_quests', quest.id), {
      status: approve ? 'completed' : 'rejected',
      sealLabel: approve ? 'مختوم ومصروف' : 'مرفوض',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `hunter_quests/${quest.id}`);
  }
}

export async function recordPoliceCase(params: {
  actor: UserProfile;
  targetUid: string;
  targetName: string;
  reportNumber: string;
  caseType: 'FINE' | 'REWARD' | 'HOLD';
  amountP: number;
  reason: string;
  negativePPolicy: NegativePPolicy;
  isOwner?: boolean;
}): Promise<{ debtAdded: number }> {
  const { actor, targetUid, targetName, reportNumber, caseType, amountP, reason, negativePPolicy, isOwner = false } = params;
  const cleanReport = reportNumber.trim().slice(0, 40);
  if (cleanReport.length < 3) throw new Error('رقم المحضر إجباري (3 أحرف على الأقل).');
  if (reason.trim().length < 3) throw new Error('السبب إجباري لتسجيل المحضر.');

  let debtAdded = 0;
  if (caseType !== 'HOLD' && amountP > 0) {
    const res = await adjustDepartmentBalance({
      actor,
      targetUid,
      department: 'P',
      delta: caseType === 'REWARD' ? Math.abs(amountP) : -Math.abs(amountP),
      reason: `محضر ${cleanReport}: ${reason.trim()}`,
      txType: caseType === 'REWARD' ? 'REWARD' : 'FINE',
      referenceNo: cleanReport,
      negativePPolicy,
      isOwner,
    });
    debtAdded = res.debtAdded;
  }

  const stamp: PoliceCase['stamp'] =
    caseType === 'REWARD' ? 'مُكافأ' : caseType === 'HOLD' ? 'موقوف' : 'مُغرّم';
  const caseId = makeId('pol');
  try {
    await setDoc(doc(db, 'police_cases', caseId), {
      id: caseId,
      reportNumber: cleanReport,
      targetUid,
      targetName: safeName(targetName),
      caseType,
      stamp,
      amountP: Math.max(0, Number(amountP)),
      toDebt: debtAdded > 0,
      reason: reason.trim().slice(0, 400),
      officerUid: actor.uid,
      officerName: safeName(actor.displayName),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'police_cases');
  }
  return { debtAdded };
}

export async function createCircusEvent(
  actor: UserProfile,
  data: {
    title: string;
    description: string;
    scheduleText: string;
    category: CircusEvent['category'];
    prizePoolA: number;
    ticketPriceA: number;
  },
): Promise<void> {
  const id = makeId('crc');
  try {
    await setDoc(doc(db, 'circus_events', id), {
      id,
      title: data.title.trim().slice(0, 120),
      description: data.description.trim().slice(0, 500),
      scheduleText: data.scheduleText.trim().slice(0, 80),
      category: data.category,
      prizePoolA: Math.max(0, Number(data.prizePoolA)),
      ticketPriceA: Math.max(0, Number(data.ticketPriceA)),
      participantsCount: 0,
      status: 'upcoming',
      winnerLabel: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'circus_events');
  }
}

export async function purchaseCircusTicket(
  user: UserProfile,
  event: CircusEvent,
  isOwner = false,
): Promise<void> {
  if (user.frozen) throw new Error('حسابك مجمد حالياً.');
  const ticketId = `tkt_${event.id}_${user.uid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 140);
  const wRef = doc(db, 'wallets', user.uid);
  const evRef = doc(db, 'circus_events', event.id);
  const tRef = doc(db, 'circus_tickets', ticketId);

  try {
    await runTransaction(db, async (tx) => {
      const [wSnap, evSnap, tSnap] = await Promise.all([tx.get(wRef), tx.get(evRef), tx.get(tRef)]);
      if (tSnap.exists()) throw new Error('لديك تذكرة محجوزة لهذه الفعالية بالفعل.');
      if (!wSnap.exists() || !evSnap.exists()) throw new Error('الفعالية أو المحفظة غير متوفرة.');
      const w = wSnap.data() as Wallet;
      const ev = evSnap.data() as CircusEvent;
      if (ev.ticketPriceA > 0 && w.aBalance < ev.ticketPriceA) {
        throw new Error(`رصيدك غير كافٍ. سعر التذكرة ${ev.ticketPriceA} A.`);
      }

      if (ev.ticketPriceA > 0) {
        const afterA = Number((w.aBalance - ev.ticketPriceA).toFixed(2));
        tx.update(wRef, { aBalance: afterA, updatedAt: serverTimestamp() });
        const ldgId = makeId('ldg');
        tx.set(doc(db, 'ledger_entries', ldgId), {
          id: ldgId,
          idempotencyKey: `TICKET:${event.id}:${user.uid}`,
          actorUid: user.uid,
          actorName: safeName(user.displayName),
          actorRole: isOwner ? 'owner' : 'citizen',
          targetUid: user.uid,
          targetName: safeName(user.displayName),
          department: 'A',
          currency: 'A',
          amount: -ev.ticketPriceA,
          balanceAfter: afterA,
          txType: 'FINE',
          reason: `حجز تذكرة فعالية السيرك: ${ev.title}`,
          referenceNo: event.id,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(evRef, {
        participantsCount: ev.participantsCount + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(tRef, {
        id: ticketId,
        eventId: ev.id,
        eventTitle: ev.title,
        uid: user.uid,
        displayName: safeName(user.displayName),
        priceA: ev.ticketPriceA,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `circus_tickets/${ticketId}`);
  }
}

export async function awardCircusPrize(
  actor: UserProfile,
  event: CircusEvent,
  winnerWallet: Wallet,
  amountA: number,
  reason: string,
  isOwner = false,
): Promise<void> {
  await adjustDepartmentBalance({
    actor,
    targetUid: winnerWallet.uid,
    department: 'A',
    delta: Math.abs(amountA),
    reason: `جائزة سيرك الترفيه (${event.title}): ${reason}`,
    txType: 'PRIZE',
    referenceNo: event.id,
    isOwner,
  });
  await updateDoc(doc(db, 'circus_events', event.id), {
    status: 'completed',
    winnerLabel: safeName(winnerWallet.displayName),
    updatedAt: serverTimestamp(),
  });
}

// ------------------------------------------------------------------
// Query Loaders (Bounded with limit for Quota Efficiency)
// ------------------------------------------------------------------
export async function fetchUsersDirectory(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('role', 'in', ['citizen', 'admin', 'owner']), limit(100)),
    );
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchWallets(): Promise<Wallet[]> {
  try {
    const snap = await getDocs(query(collection(db, 'wallets'), where('ccBalance', '>=', 0), limit(100)));
    return snap.docs.map((d) => d.data() as Wallet);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'wallets');
  }
}

export async function fetchRatesAndSettings(): Promise<{
  rates: ExchangeRate[];
  settings: BankSettings;
}> {
  try {
    const [rSnap, sSnap] = await Promise.all([
      getDocs(query(collection(db, 'exchange_rates'), where('dept', 'in', ['T', 'A', 'P']), limit(10))),
      getDoc(doc(db, 'settings', 'bank')),
    ]);
    const rates = rSnap.docs.map((d) => d.data() as ExchangeRate);
    const settings: BankSettings = sSnap.exists()
      ? (sSnap.data() as BankSettings)
      : { transferTaxPercent: 2, negativePPolicy: 'BLOCK_TO_DEBT', seeded: false, updatedBy: 'system' };
    return { rates, settings };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'exchange_rates');
  }
}

export async function fetchAdminRequests(user: UserProfile, isOwner = false): Promise<AdminRequest[]> {
  try {
    const q = isOwner
      ? query(collection(db, 'admin_requests'), limit(80))
      : query(collection(db, 'admin_requests'), where('uid', '==', user.uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_requests');
  }
}

export async function fetchLedgerEntries(user: UserProfile, isOwner = false): Promise<LedgerEntry[]> {
  try {
    if (isOwner) {
      const snap = await getDocs(
        query(collection(db, 'ledger_entries'), orderBy('createdAt', 'desc'), limit(120)),
      );
      return snap.docs.map((d) => d.data() as LedgerEntry);
    }
    const queries = [
      getDocs(query(collection(db, 'ledger_entries'), where('targetUid', '==', user.uid), limit(60))),
      getDocs(query(collection(db, 'ledger_entries'), where('actorUid', '==', user.uid), limit(60))),
    ];
    if (user.role === 'admin' && user.adminDept !== 'NONE') {
      queries.push(
        getDocs(query(collection(db, 'ledger_entries'), where('department', '==', user.adminDept), limit(80))),
      );
    }
    const results = await Promise.all(queries);
    const map = new Map<string, LedgerEntry>();
    for (const r of results) {
      for (const d of r.docs) {
        const entry = d.data() as LedgerEntry;
        map.set(entry.id, entry);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ledger_entries');
  }
}

export async function fetchDisputes(user: UserProfile, isOwner = false): Promise<Dispute[]> {
  try {
    let q;
    if (isOwner) {
      q = query(collection(db, 'disputes'), limit(80));
    } else if (user.role === 'admin' && user.adminDept !== 'NONE') {
      q = query(collection(db, 'disputes'), where('department', '==', user.adminDept), limit(60));
    } else {
      q = query(collection(db, 'disputes'), where('uid', '==', user.uid), limit(40));
    }
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Dispute);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'disputes');
  }
}

export async function fetchAuditLogs(isOwner = false): Promise<AuditLog[]> {
  if (!isOwner) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(120)),
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}

export async function fetchSettlementRuns(): Promise<SettlementRun[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'settlement_runs'), where('status', 'in', ['completed', 'rolled_back']), limit(36)),
    );
    return snap.docs.map((d) => d.data() as SettlementRun).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'settlement_runs');
  }
}

export async function fetchSettlementItems(
  runId: string,
  user: UserProfile,
  isOwner = false,
): Promise<SettlementItem[]> {
  try {
    const q = isOwner
      ? query(collection(db, 'settlement_items'), where('runId', '==', runId), limit(100))
      : query(
          collection(db, 'settlement_items'),
          where('runId', '==', runId),
          where('uid', '==', user.uid),
          limit(5),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SettlementItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'settlement_items');
  }
}

export async function fetchWorldData(
  user: UserProfile,
  isOwner = false,
): Promise<{
  quests: HunterQuest[];
  cases: PoliceCase[];
  events: CircusEvent[];
  tickets: CircusTicket[];
}> {
  try {
    const casesQuery =
      isOwner || (user.role === 'admin' && user.adminDept === 'P')
        ? query(collection(db, 'police_cases'), limit(60))
        : query(collection(db, 'police_cases'), where('targetUid', '==', user.uid), limit(40));

    const ticketsQuery =
      isOwner || (user.role === 'admin' && user.adminDept === 'A')
        ? query(collection(db, 'circus_tickets'), limit(80))
        : query(collection(db, 'circus_tickets'), where('uid', '==', user.uid), limit(40));

    const [qSnap, pSnap, eSnap, tSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'hunter_quests'),
          where('status', 'in', ['open', 'accepted', 'submitted', 'completed', 'rejected']),
          limit(40),
        ),
      ),
      getDocs(casesQuery),
      getDocs(
        query(
          collection(db, 'circus_events'),
          where('status', 'in', ['upcoming', 'live', 'completed']),
          limit(40),
        ),
      ),
      getDocs(ticketsQuery),
    ]);

    return {
      quests: qSnap.docs.map((d) => d.data() as HunterQuest),
      cases: pSnap.docs.map((d) => d.data() as PoliceCase),
      events: eSnap.docs.map((d) => d.data() as CircusEvent),
      tickets: tSnap.docs.map((d) => d.data() as CircusTicket),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'world_data');
  }
}
