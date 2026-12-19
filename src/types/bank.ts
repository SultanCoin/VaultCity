export type Currency = 'C.C' | 'T' | 'A' | 'P';
export type Department = 'T' | 'A' | 'P';
export type LedgerDepartment = 'BANK' | 'T' | 'A' | 'P';
export type UserRole = 'citizen' | 'admin' | 'owner';
export type AdminDeptField = 'T' | 'A' | 'P' | 'NONE';
export type AdminRequestStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'revoked';
export type SettlementPolicy = 'RESET_ALL' | 'CARRY_REMAINDER' | 'BURN_UNCONVERTED';
export type NegativePPolicy = 'BLOCK_TO_DEBT' | 'ALLOW_NEGATIVE';
export type TxType =
  | 'REWARD'
  | 'FINE'
  | 'TRANSFER'
  | 'FEE'
  | 'SALARY'
  | 'SETTLEMENT'
  | 'ROLLBACK'
  | 'ADMIN_ADJUST'
  | 'ROLE_CHANGE'
  | 'DEBT'
  | 'PRIZE';

export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'rejected';

export interface UserProfile {
  uid: string;
  displayName: string;
  avatarUrl: string;
  role: UserRole;
  adminDept: AdminDeptField;
  adminRequestStatus: AdminRequestStatus;
  frozen: boolean;
  profileCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Wallet {
  uid: string;
  displayName: string;
  ccBalance: number;
  tBalance: number;
  aBalance: number;
  pBalance: number;
  debtP: number;
  frozen: boolean;
  disputed: boolean;
  updatedAt?: unknown;
}

export interface AdminRequest {
  id: string;
  uid: string;
  displayName: string;
  department: Department;
  motivation: string;
  status: 'pending' | 'approved' | 'rejected' | 'revoked';
  reviewedBy: string;
  reviewNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExchangeRate {
  dept: Department;
  rateToCc: number;
  minEligibleBalance: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface BankSettings {
  transferTaxPercent: number;
  negativePPolicy: NegativePPolicy;
  seeded: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface SettlementRun {
  id: string;
  monthKey: string;
  policy: SettlementPolicy;
  status: 'completed' | 'rolled_back';
  rateT: number;
  rateA: number;
  rateP: number;
  minT: number;
  minA: number;
  minP: number;
  totalCcMinted: number;
  totalUsersSettled: number;
  totalFrozenSkipped: number;
  totalDisputedSkipped: number;
  totalBurnedT: number;
  totalBurnedA: number;
  totalBurnedP: number;
  executedBy: string;
  executedByName: string;
  summaryText: string;
  rollbackReason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SettlementItem {
  id: string;
  runId: string;
  uid: string;
  displayName: string;
  beforeT: number;
  beforeA: number;
  beforeP: number;
  beforeCc: number;
  mintedFromT: number;
  mintedFromA: number;
  mintedFromP: number;
  totalCcMinted: number;
  afterT: number;
  afterA: number;
  afterP: number;
  afterCc: number;
  burnedT: number;
  burnedA: number;
  burnedP: number;
  status: 'settled' | 'skipped_frozen' | 'skipped_disputed' | 'below_minimum';
  createdAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  idempotencyKey: string;
  actorUid: string;
  actorName: string;
  actorRole: 'citizen' | 'admin' | 'owner' | 'system';
  targetUid: string;
  targetName: string;
  department: LedgerDepartment;
  currency: Currency;
  amount: number;
  balanceAfter: number;
  txType: TxType;
  reason: string;
  referenceNo: string;
  createdAt?: unknown;
}

export interface Dispute {
  id: string;
  ledgerEntryId: string;
  uid: string;
  displayName: string;
  department: LedgerDepartment;
  currency: Currency;
  amount: number;
  reason: string;
  status: DisputeStatus;
  resolutionNote: string;
  resolvedBy: string;
  resolvedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: 'citizen' | 'admin' | 'owner';
  action: string;
  targetUid: string;
  targetLabel: string;
  department: LedgerDepartment;
  details: string;
  createdAt?: unknown;
}

export interface HunterQuest {
  id: string;
  title: string;
  description: string;
  rank: 'S' | 'A' | 'B' | 'C';
  rewardT: number;
  status: 'open' | 'accepted' | 'submitted' | 'completed' | 'rejected';
  sealLabel: string;
  createdBy: string;
  acceptedByUid: string;
  acceptedByName: string;
  proofNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PoliceCase {
  id: string;
  reportNumber: string;
  targetUid: string;
  targetName: string;
  caseType: 'FINE' | 'REWARD' | 'HOLD';
  stamp: 'موقوف' | 'مُغرّم' | 'مُكافأ';
  amountP: number;
  toDebt: boolean;
  reason: string;
  officerUid: string;
  officerName: string;
  createdAt?: unknown;
}

export interface CircusEvent {
  id: string;
  title: string;
  description: string;
  scheduleText: string;
  category: 'بطولة' | 'عرض مباشر' | 'تحدي أسبوعي';
  prizePoolA: number;
  ticketPriceA: number;
  participantsCount: number;
  status: 'upcoming' | 'live' | 'completed';
  winnerLabel: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CircusTicket {
  id: string;
  eventId: string;
  eventTitle: string;
  uid: string;
  displayName: string;
  priceA: number;
  createdAt?: unknown;
}

export const TREASURY_UID = 'city_treasury';

export const DEPARTMENT_META: Record<
  Department,
  { name: string; shortName: string; currency: Currency; accent: string; desc: string }
> = {
  T: {
    name: 'نقابة الصيادين',
    shortName: 'النقابة',
    currency: 'T',
    accent: '#d99b43',
    desc: 'لوح مهام وعقود الصيد والأختام الشمعية',
  },
  P: {
    name: 'مغفر الشرطة',
    shortName: 'الشرطة',
    currency: 'P',
    accent: '#e05252',
    desc: 'ملفات القضايا والمحاضر والانضباط',
  },
  A: {
    name: 'سيرك الترفيه الرقمي',
    shortName: 'السيرك',
    currency: 'A',
    accent: '#10e88a',
    desc: 'العروض والتذاكر والمسابقات ولوحة المتصدرين',
  },
};

export const TX_TYPE_LABELS: Record<TxType, string> = {
  REWARD: 'مكافأة',
  FINE: 'غرامة',
  TRANSFER: 'تحويل',
  FEE: 'ضريبة تحويل',
  SALARY: 'راتب',
  SETTLEMENT: 'تسوية شهرية',
  ROLLBACK: 'تراجع تسوية',
  ADMIN_ADJUST: 'تعديل إداري',
  ROLE_CHANGE: 'تغيير رتبة',
  DEBT: 'دين معلق',
  PRIZE: 'جائزة',
};

export const POLICY_LABELS: Record<SettlementPolicy, { title: string; desc: string }> = {
  RESET_ALL: {
    title: 'RESET_ALL · تصفير الكل',
    desc: 'تحويل الرصيد المؤهل وتصفير عملات T / A / P لبداية شهر جديد نظيف.',
  },
  CARRY_REMAINDER: {
    title: 'CARRY_REMAINDER · ترحيل الباقي',
    desc: 'تحويل الأجزاء الصحيحة فقط والاحتفاظ بالباقي غير القابل للتحويل للشهر القادم.',
  },
  BURN_UNCONVERTED: {
    title: 'BURN_UNCONVERTED · حرق غير المحول',
    desc: 'حرق الرصيد غير المؤهل أو الفائض غير المحوّل وتسجيله في ملخص التسوية.',
  },
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  open: 'مفتوح',
  under_review: 'قيد المراجعة',
  resolved: 'تم الحل',
  rejected: 'مرفوض',
};

export const IMAGES = {
  hero: '/src/assets/images/city_bank_hero_1797681688417.jpg',
  guild: '/src/assets/images/hunter_guild_bg_1797681689295.jpg',
  police: '/src/assets/images/police_station_bg_1797681689637.jpg',
  circus: '/src/assets/images/digital_circus_bg_1797681689814.jpg',
  emblem: '/src/assets/images/city_bank_emblem_1797681690508.jpg',
} as const;

export const PRESET_AVATARS = [
  { id: 'nanami', label: 'نانامي كينتو', url: '/assets/aistudio/__Nanami_Kento___95c18586.jfif' },
  { id: 'sukuna', label: 'ريومين سوكونا', url: '/assets/aistudio/__Ryomen_Sukuna___d664fda0.jfif' },
  { id: 'jane', label: 'جين دو', url: '/assets/aistudio/__Jane_Doe___e6683e32.jfif' },
  {
    id: 'zzz_pink',
    label: 'شخصية تشيبي',
    url: '/assets/aistudio/Zenless_Zone_Zero_Chibi_Collection___Cute_ZZZ_Character_Art_1_0b3f46ed.jfif',
  },
] as const;

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'الآن';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? ts : d.toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
  }
  return 'الآن';
}

export function toIsoString(ts: unknown): string {
  if (!ts) return new Date().toISOString();
  if (typeof ts === 'string') return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}
