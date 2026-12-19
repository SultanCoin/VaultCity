import type {
  Department,
  ExchangeRate,
  SettlementItem,
  SettlementPolicy,
  SettlementRun,
  Wallet,
} from '../types/bank.ts';
import { TREASURY_UID } from '../types/bank.ts';

export interface SettlementPreviewResult {
  monthKey: string;
  policy: SettlementPolicy;
  rates: Record<Department, number>;
  mins: Record<Department, number>;
  items: Omit<SettlementItem, 'createdAt'>[];
  totalCcMinted: number;
  totalUsersSettled: number;
  totalFrozenSkipped: number;
  totalDisputedSkipped: number;
  totalBurnedT: number;
  totalBurnedA: number;
  totalBurnedP: number;
  summaryText: string;
}

export function convertCurrencyToCc(
  balance: number,
  rateToCc: number,
  minEligibleBalance: number,
): { eligible: boolean; mintedCc: number; usedBalance: number; remainder: number } {
  const safeBalance = Math.max(0, Number.isFinite(balance) ? balance : 0);
  const safeRate = Math.max(0, Number.isFinite(rateToCc) ? rateToCc : 0);
  const safeMin = Math.max(0, Number.isFinite(minEligibleBalance) ? minEligibleBalance : 0);

  if (safeBalance < safeMin || safeRate <= 0) {
    return { eligible: false, mintedCc: 0, usedBalance: 0, remainder: safeBalance };
  }

  const mintedCc = Math.floor(safeBalance * safeRate);
  if (mintedCc <= 0) {
    return { eligible: false, mintedCc: 0, usedBalance: 0, remainder: safeBalance };
  }

  // Amount of sub-currency strictly consumed to produce mintedCc whole units
  const usedExact = mintedCc / safeRate;
  const remainder = Math.max(0, Number((safeBalance - usedExact).toFixed(4)));

  return { eligible: true, mintedCc, usedBalance: usedExact, remainder };
}

export function computeMonthlySettlement(
  monthKey: string,
  wallets: Wallet[],
  rateDocs: ExchangeRate[],
  policy: SettlementPolicy,
): SettlementPreviewResult {
  const rates: Record<Department, number> = { T: 2, A: 1.5, P: 1 };
  const mins: Record<Department, number> = { T: 1, A: 1, P: 1 };

  for (const r of rateDocs) {
    rates[r.dept] = r.rateToCc;
    mins[r.dept] = r.minEligibleBalance;
  }

  let totalCcMinted = 0;
  let totalUsersSettled = 0;
  let totalFrozenSkipped = 0;
  let totalDisputedSkipped = 0;
  let totalBurnedT = 0;
  let totalBurnedA = 0;
  let totalBurnedP = 0;

  const items: Omit<SettlementItem, 'createdAt'>[] = [];

  for (const w of wallets) {
    if (w.uid === TREASURY_UID) continue;

    const beforeT = Math.max(0, w.tBalance);
    const beforeA = Math.max(0, w.aBalance);
    const beforeP = Math.max(0, w.pBalance); // Negative P is never converted into negative CC
    const beforeCc = Math.max(0, w.ccBalance);

    if (w.frozen) {
      totalFrozenSkipped += 1;
      items.push({
        id: `${monthKey}_${w.uid}`,
        runId: monthKey,
        uid: w.uid,
        displayName: w.displayName,
        beforeT,
        beforeA,
        beforeP,
        beforeCc,
        mintedFromT: 0,
        mintedFromA: 0,
        mintedFromP: 0,
        totalCcMinted: 0,
        afterT: beforeT,
        afterA: beforeA,
        afterP: w.pBalance,
        afterCc: beforeCc,
        burnedT: 0,
        burnedA: 0,
        burnedP: 0,
        status: 'skipped_frozen',
      });
      continue;
    }

    if (w.disputed) {
      totalDisputedSkipped += 1;
      items.push({
        id: `${monthKey}_${w.uid}`,
        runId: monthKey,
        uid: w.uid,
        displayName: w.displayName,
        beforeT,
        beforeA,
        beforeP,
        beforeCc,
        mintedFromT: 0,
        mintedFromA: 0,
        mintedFromP: 0,
        totalCcMinted: 0,
        afterT: beforeT,
        afterA: beforeA,
        afterP: w.pBalance,
        afterCc: beforeCc,
        burnedT: 0,
        burnedA: 0,
        burnedP: 0,
        status: 'skipped_disputed',
      });
      continue;
    }

    const resT = convertCurrencyToCc(beforeT, rates.T, mins.T);
    const resA = convertCurrencyToCc(beforeA, rates.A, mins.A);
    const resP = convertCurrencyToCc(beforeP, rates.P, mins.P);

    const mintedFromT = resT.mintedCc;
    const mintedFromA = resA.mintedCc;
    const mintedFromP = resP.mintedCc;
    const userMinted = mintedFromT + mintedFromA + mintedFromP;

    let afterT = beforeT;
    let afterA = beforeA;
    let afterP = w.pBalance;
    let burnedT = 0;
    let burnedA = 0;
    let burnedP = 0;

    if (policy === 'RESET_ALL') {
      afterT = 0;
      afterA = 0;
      afterP = w.pBalance < 0 ? w.pBalance : 0;
    } else if (policy === 'CARRY_REMAINDER') {
      afterT = resT.eligible ? resT.remainder : beforeT;
      afterA = resA.eligible ? resA.remainder : beforeA;
      afterP = w.pBalance < 0 ? w.pBalance : resP.eligible ? resP.remainder : beforeP;
    } else if (policy === 'BURN_UNCONVERTED') {
      burnedT = resT.eligible ? resT.remainder : beforeT;
      burnedA = resA.eligible ? resA.remainder : beforeA;
      burnedP = w.pBalance < 0 ? 0 : resP.eligible ? resP.remainder : beforeP;
      afterT = 0;
      afterA = 0;
      afterP = w.pBalance < 0 ? w.pBalance : 0;
    }

    const hasActivity = userMinted > 0 || burnedT > 0 || burnedA > 0 || burnedP > 0;
    const status: SettlementItem['status'] =
      userMinted > 0 ? 'settled' : hasActivity ? 'settled' : 'below_minimum';

    if (userMinted > 0) {
      totalUsersSettled += 1;
    }

    totalCcMinted += userMinted;
    totalBurnedT = Number((totalBurnedT + burnedT).toFixed(4));
    totalBurnedA = Number((totalBurnedA + burnedA).toFixed(4));
    totalBurnedP = Number((totalBurnedP + burnedP).toFixed(4));

    items.push({
      id: `${monthKey}_${w.uid}`,
      runId: monthKey,
      uid: w.uid,
      displayName: w.displayName,
      beforeT,
      beforeA,
      beforeP: w.pBalance,
      beforeCc,
      mintedFromT,
      mintedFromA,
      mintedFromP,
      totalCcMinted: userMinted,
      afterT,
      afterA,
      afterP,
      afterCc: beforeCc + userMinted,
      burnedT,
      burnedA,
      burnedP,
      status,
    });
  }

  const topEarners = [...items]
    .filter((i) => i.totalCcMinted > 0)
    .sort((a, b) => b.totalCcMinted - a.totalCcMinted)
    .slice(0, 5);

  const lines = [
    `🏛️ بيان التسوية الشهرية — مصرف مدينة الأنمي (CITY BANK)`,
    `📅 الشهر: ${monthKey}`,
    `⚙️ السياسة المطبقة: ${policy}`,
    `💱 أسعار الصرف المعتمدة:`,
    `• T → C.C: ×${rates.T} (الحد الأدنى: ${mins.T} T)`,
    `• A → C.C: ×${rates.A} (الحد الأدنى: ${mins.A} A)`,
    `• P → C.C: ×${rates.P} (الحد الأدنى: ${mins.P} P)`,
    `━━━━━━━━━━━━━━━━━━`,
    `💰 إجمالي C.C المصروفة: ${totalCcMinted} C.C`,
    `👥 عدد الحسابات المستفيدة: ${totalUsersSettled}`,
    `🧊 حسابات مجمدة مستثناة: ${totalFrozenSkipped}`,
    `⚖️ حسابات متنازع عليها مستثناة: ${totalDisputedSkipped}`,
  ];

  if (policy === 'BURN_UNCONVERTED') {
    lines.push(`🔥 المحروق غير المحوّل: ${totalBurnedT} T | ${totalBurnedA} A | ${totalBurnedP} P`);
  }

  if (topEarners.length > 0) {
    lines.push(`━━━━━━━━━━━━━━━━━━`);
    lines.push(`🏆 أبرز المستفيدين هذا الشهر:`);
    topEarners.forEach((e, idx) => {
      lines.push(`${idx + 1}. ${e.displayName}: +${e.totalCcMinted} C.C`);
    });
  }

  lines.push(`━━━━━━━━━━━━━━━━━━`);
  lines.push(`✅ تم التوثيق داخل السجل المالي غير القابل للتعديل.`);

  return {
    monthKey,
    policy,
    rates,
    mins,
    items,
    totalCcMinted,
    totalUsersSettled,
    totalFrozenSkipped,
    totalDisputedSkipped,
    totalBurnedT,
    totalBurnedA,
    totalBurnedP,
    summaryText: lines.join('\n'),
  };
}

export function exportSettlementCsv(run: SettlementRun | SettlementPreviewResult, items: Omit<SettlementItem, 'createdAt'>[]): string {
  const headers = [
    'uid',
    'displayName',
    'status',
    'beforeT',
    'beforeA',
    'beforeP',
    'beforeCc',
    'mintedFromT',
    'mintedFromA',
    'mintedFromP',
    'totalCcMinted',
    'afterT',
    'afterA',
    'afterP',
    'afterCc',
    'burnedT',
    'burnedA',
    'burnedP',
  ];
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = items.map((item) => headers.map((h) => escape((item as Record<string, unknown>)[h])).join(','));
  return [`# CITY BANK Settlement ${run.monthKey} (${run.policy})`, headers.join(','), ...rows].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob(['\uFEFF' + content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
