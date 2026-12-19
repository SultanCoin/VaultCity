import { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  Users,
  Sliders,
  CalendarCheck,
  History,
  Lock,
  Unlock,
  RotateCcw,
  Download,
  Copy,
  Check,
  ShieldOff,
  Eye,
  Play,
} from 'lucide-react';
import {
  DEPARTMENT_META,
  POLICY_LABELS,
  TREASURY_UID,
  formatTimestamp,
  type AdminRequest,
  type AuditLog,
  type BankSettings,
  type Department,
  type ExchangeRate,
  type NegativePPolicy,
  type SettlementPolicy,
  type SettlementRun,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';
import { canAccessOwnerCockpit } from '../lib/rbac.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  computeMonthlySettlement,
  downloadTextFile,
  exportSettlementCsv,
} from '../lib/settlementEngine.ts';
import { CurrencyValue } from './CurrencyValue.tsx';

interface OwnerCockpitProps {
  user: UserProfile;
  isServerOwner: boolean;
  users: UserProfile[];
  wallets: Wallet[];
  adminRequests: AdminRequest[];
  rates: ExchangeRate[];
  settings: BankSettings;
  settlementRuns: SettlementRun[];
  auditLogs: AuditLog[];
  onReviewRequest: (req: AdminRequest, decision: 'approved' | 'rejected', dept: Department, note: string) => Promise<void>;
  onRevokeAdmin: (target: UserProfile, reason: string) => Promise<void>;
  onToggleFreeze: (target: UserProfile, freeze: boolean, reason: string) => Promise<void>;
  onClearDispute: (uid: string, name: string) => Promise<void>;
  onSaveRates: (
    rates: Array<{ dept: Department; rateToCc: number; minEligibleBalance: number }>,
    settings: { transferTaxPercent: number; negativePPolicy: NegativePPolicy },
  ) => Promise<void>;
  onExecuteSettlement: (monthKey: string, policy: SettlementPolicy) => Promise<void>;
  onRollbackSettlement: (run: SettlementRun, reason: string) => Promise<void>;
}

type OwnerTab = 'settlement' | 'requests' | 'accounts' | 'rates' | 'audit';

export function OwnerCockpit({
  user,
  isServerOwner,
  users,
  wallets,
  adminRequests,
  rates,
  settings,
  settlementRuns,
  auditLogs,
  onReviewRequest,
  onRevokeAdmin,
  onToggleFreeze,
  onClearDispute,
  onSaveRates,
  onExecuteSettlement,
  onRollbackSettlement,
}: OwnerCockpitProps) {
  const [verifyState, setVerifyState] = useState<'checking' | 'authorized' | 'forbidden'>(
    isServerOwner ? 'checking' : 'forbidden',
  );
  const [tab, setTab] = useState<OwnerTab>('settlement');
  const [monthKey, setMonthKey] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [policy, setPolicy] = useState<SettlementPolicy>('RESET_ALL');
  const [showDryRun, setShowDryRun] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rollbackReason, setRollbackReason] = useState('');
  const [deptOverride, setDeptOverride] = useState<Record<string, Department>>({});
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({});

  // Rates editor state
  const [rateT, setRateT] = useState(String(rates.find((r) => r.dept === 'T')?.rateToCc ?? 2.5));
  const [minT, setMinT] = useState(String(rates.find((r) => r.dept === 'T')?.minEligibleBalance ?? 1));
  const [rateA, setRateA] = useState(String(rates.find((r) => r.dept === 'A')?.rateToCc ?? 1.5));
  const [minA, setMinA] = useState(String(rates.find((r) => r.dept === 'A')?.minEligibleBalance ?? 2));
  const [rateP, setRateP] = useState(String(rates.find((r) => r.dept === 'P')?.rateToCc ?? 1));
  const [minP, setMinP] = useState(String(rates.find((r) => r.dept === 'P')?.minEligibleBalance ?? 1));
  const [taxPct, setTaxPct] = useState(String(settings.transferTaxPercent));
  const [negPolicy, setNegPolicy] = useState<NegativePPolicy>(settings.negativePPolicy);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const dryRunPreview = useMemo(
    () => computeMonthlySettlement(monthKey, wallets, rates, policy),
    [monthKey, wallets, rates, policy],
  );

  useEffect(() => {
    let cancelled = false;
    setVerifyState('checking');
    authFetch('/api/owner/verify')
      .then((res) => {
        if (cancelled) return;
        setVerifyState(res.status === 200 ? 'authorized' : 'forbidden');
      })
      .catch(() => {
        if (cancelled) return;
        setVerifyState('forbidden');
      });
    return () => {
      cancelled = true;
    };
  }, [user.uid, isServerOwner]);

  if (!canAccessOwnerCockpit(isServerOwner, user) || verifyState === 'forbidden') {
    return (
      <div className="obsidian-panel rounded-2xl p-10 text-center space-y-2 border border-red-500/30">
        <div className="font-numeric text-3xl font-extrabold text-red-400">403</div>
        <h2 className="text-lg font-bold text-white">ممنوع الوصول — قمرة المالك محمية</h2>
        <p className="text-xs text-red-300">
          تم رفض الطلب من الخادم. هذه القمرة متاحة حصرياً للبريد المسجل في متغير البيئة السري على الخادم فقط.
        </p>
      </div>
    );
  }

  if (verifyState === 'checking') {
    return (
      <div className="obsidian-panel rounded-2xl p-10 text-center text-sm text-[#9aa5b5]">
        جارٍ التحقق من صلاحية المالك عبر الخادم...
      </div>
    );
  }

  const pendingRequests = adminRequests.filter((r) => r.status === 'pending');
  const alreadySettledThisMonth = settlementRuns.some((r) => r.monthKey === monthKey);

  const handleCopySummary = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback({ type: 'err', text: 'تعذر النسخ التلقائي.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Owner Banner */}
      <section className="metallic-gold-surface rounded-3xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#e8c766]">
            <Crown className="w-4 h-4" />
            قمرة المالك العليا · وصول موثّق عبر الخادم
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">مركز قيادة مصرف مدينة الأنمي</h1>
          <p className="text-xs text-[#d6cba8]">
            {pendingRequests.length} طلب مسؤول بانتظار القرار · {users.length} حساب مسجل · {settlementRuns.length} تسوية مؤرشفة
          </p>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.type === 'ok'
              ? 'bg-[#10e88a]/10 border-[#10e88a]/30 text-[#10e88a]'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Owner Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'settlement' as const, label: 'التسوية الشهرية', icon: CalendarCheck },
          { id: 'requests' as const, label: `طلبات المسؤولين (${pendingRequests.length})`, icon: Users },
          { id: 'accounts' as const, label: 'الحسابات والتجميد', icon: Lock },
          { id: 'rates' as const, label: 'أسعار الصرف', icon: Sliders },
          { id: 'audit' as const, label: 'سجل التدقيق', icon: History },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-[#d4af37] text-[#060709]'
                : 'bg-white/5 text-[#b9c3d0] hover:bg-white/10'
            }`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Monthly Settlement */}
      {tab === 'settlement' && (
        <div className="space-y-6">
          <div className="obsidian-panel rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">محرك التسوية الشهرية الآمن</h2>
                <p className="text-xs text-[#9aa5b5] mt-0.5">
                  المعادلة: <span className="font-numeric text-[#10e88a]">cc_minted = floor(sub_balance * rate_to_cc)</span> · معاملة واحدة ذرّية تمنع تكرار الشهر
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#9aa5b5]">الشهر:</label>
                <input
                  type="month"
                  value={monthKey}
                  onChange={(e) => setMonthKey(e.target.value)}
                  dir="ltr"
                  className="h-10 rounded-xl bg-[#060709] border border-white/15 px-3 text-xs font-numeric text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['RESET_ALL', 'CARRY_REMAINDER', 'BURN_UNCONVERTED'] as SettlementPolicy[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPolicy(p)}
                  className={`p-4 rounded-xl border text-right transition-all cursor-pointer ${
                    policy === p
                      ? 'bg-[#d4af37]/12 border-[#d4af37] text-white'
                      : 'bg-[#080a0d] border-white/10 text-[#9aa5b5] hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-bold text-[#e8c766]">{POLICY_LABELS[p].title}</div>
                  <p className="text-[11px] text-[#b9c3d0] mt-1.5 leading-relaxed">{POLICY_LABELS[p].desc}</p>
                </button>
              ))}
            </div>

            {/* Dry Run KPI Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10">
              <div className="bg-[#080a0d] rounded-xl p-3.5 border border-white/10">
                <div className="text-[11px] text-[#9aa5b5]">إجمالي C.C المتوقعة</div>
                <CurrencyValue amount={dryRunPreview.totalCcMinted} currency="C.C" className="text-lg font-bold text-[#10e88a] mt-1" />
              </div>
              <div className="bg-[#080a0d] rounded-xl p-3.5 border border-white/10">
                <div className="text-[11px] text-[#9aa5b5]">حسابات مؤهلة</div>
                <div className="font-numeric text-lg font-bold text-white mt-1">{dryRunPreview.totalUsersSettled}</div>
              </div>
              <div className="bg-[#080a0d] rounded-xl p-3.5 border border-white/10">
                <div className="text-[11px] text-[#9aa5b5]">مجمدة مستثناة</div>
                <div className="font-numeric text-lg font-bold text-amber-300 mt-1">{dryRunPreview.totalFrozenSkipped}</div>
              </div>
              <div className="bg-[#080a0d] rounded-xl p-3.5 border border-white/10">
                <div className="text-[11px] text-[#9aa5b5]">متنازع عليها مستثناة</div>
                <div className="font-numeric text-lg font-bold text-red-400 mt-1">{dryRunPreview.totalDisputedSkipped}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setShowDryRun((v) => !v)}
                className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                {showDryRun ? 'إخفاء تفاصيل المعاينة' : 'معاينة (Dry Run)'}
              </button>

              <button
                onClick={() => handleCopySummary(dryRunPreview.summaryText, 'preview')}
                className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
              >
                {copiedId === 'preview' ? <Check className="w-4 h-4 text-[#10e88a]" /> : <Copy className="w-4 h-4" />}
                نسخ ملخص ديسكورد / فيسبوك
              </button>

              <button
                onClick={() =>
                  downloadTextFile(
                    `settlement-preview-${monthKey}.csv`,
                    exportSettlementCsv(dryRunPreview, dryRunPreview.items),
                    'text/csv;charset=utf-8',
                  )
                }
                className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                CSV
              </button>

              <button
                onClick={() =>
                  downloadTextFile(
                    `settlement-preview-${monthKey}.json`,
                    JSON.stringify(dryRunPreview, null, 2),
                    'application/json;charset=utf-8',
                  )
                }
                className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                JSON
              </button>

              <button
                disabled={busy || alreadySettledThisMonth}
                onClick={async () => {
                  setBusy(true);
                  setFeedback(null);
                  try {
                    await onExecuteSettlement(monthKey, policy);
                    setFeedback({ type: 'ok', text: `تم تنفيذ تسوية شهر ${monthKey} بنجاح داخل معاملة واحدة.` });
                  } catch (err) {
                    setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'فشل تنفيذ التسوية.' });
                  } finally {
                    setBusy(false);
                  }
                }}
                className="h-11 px-6 rounded-xl bg-[#10e88a] hover:bg-[#34f29f] disabled:opacity-45 text-[#060709] font-bold text-xs flex items-center gap-2 cursor-pointer mr-auto"
              >
                <Play className="w-4 h-4" />
                {alreadySettledThisMonth ? `تمت تسوية ${monthKey} مسبقاً` : `تنفيذ تسوية ${monthKey}`}
              </button>
            </div>

            {showDryRun && (
              <div className="overflow-x-auto border border-white/10 rounded-xl">
                <table className="w-full text-right text-xs">
                  <thead className="bg-white/[0.03] text-[#9aa5b5] border-b border-white/10">
                    <tr>
                      <th className="py-2.5 px-3">العضو</th>
                      <th className="py-2.5 px-3">الحالة</th>
                      <th className="py-2.5 px-3">قبل (T / A / P)</th>
                      <th className="py-2.5 px-3">المصروف C.C</th>
                      <th className="py-2.5 px-3">بعد (T / A / P)</th>
                      <th className="py-2.5 px-3">المحروق</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {dryRunPreview.items.map((item) => (
                      <tr key={item.uid} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3 font-semibold text-white whitespace-nowrap">{item.displayName}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {item.status === 'settled' ? (
                            <span className="text-[#10e88a]">مؤهل</span>
                          ) : item.status === 'skipped_frozen' ? (
                            <span className="text-amber-300">مستثنى (مجمد)</span>
                          ) : item.status === 'skipped_disputed' ? (
                            <span className="text-red-400">مستثنى (نزاع)</span>
                          ) : (
                            <span className="text-[#9aa5b5]">أقل من الحد</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-numeric text-[#c5ccd8] whitespace-nowrap">
                          {item.beforeT} / {item.beforeA} / {item.beforeP}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <CurrencyValue amount={item.totalCcMinted} currency="C.C" signed className="font-bold text-[#10e88a]" />
                        </td>
                        <td className="py-2.5 px-3 font-numeric text-white whitespace-nowrap">
                          {item.afterT} / {item.afterA} / {item.afterP}
                        </td>
                        <td className="py-2.5 px-3 font-numeric text-[#9aa5b5] whitespace-nowrap">
                          {item.burnedT} / {item.burnedA} / {item.burnedP}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Past Settlement Runs + Rollback */}
          <div className="obsidian-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-white">أرشيف التسويات السابقة وإمكانية التراجع</h3>
            {settlementRuns.length === 0 ? (
              <p className="text-xs text-[#9aa5b5] py-4">لم يتم تنفيذ أي تسوية شهرية بعد.</p>
            ) : (
              <div className="space-y-3">
                {settlementRuns.map((run) => (
                  <div key={run.id} className="rounded-xl bg-[#080a0d] border border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-numeric text-sm font-bold text-white">
                          {run.monthKey} · {run.policy}
                        </div>
                        <div className="text-xs text-[#9aa5b5] mt-0.5">
                          بواسطة: {run.executedByName} · {formatTimestamp(run.createdAt)} · الحالة:{' '}
                          <span className={run.status === 'completed' ? 'text-[#10e88a]' : 'text-red-400'}>
                            {run.status === 'completed' ? 'مكتملة' : 'تم التراجع عنها'}
                          </span>
                        </div>
                      </div>
                      <CurrencyValue amount={run.totalCcMinted} currency="C.C" className="text-lg font-bold text-[#e8c766]" />
                    </div>

                    {run.status === 'rolled_back' && run.rollbackReason && (
                      <p className="text-xs text-red-300">سبب التراجع: {run.rollbackReason}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/8">
                      <button
                        onClick={() => handleCopySummary(run.summaryText, run.id)}
                        className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === run.id ? <Check className="w-3.5 h-3.5 text-[#10e88a]" /> : <Copy className="w-3.5 h-3.5" />}
                        نسخ الملخص
                      </button>

                      {run.status === 'completed' && (
                        <>
                          <input
                            type="text"
                            value={rollbackReason}
                            onChange={(e) => setRollbackReason(e.target.value)}
                            placeholder="سبب التراجع (عند الحاجة)..."
                            className="flex-1 min-w-[160px] h-9 rounded-lg bg-black/60 border border-white/15 px-3 text-xs text-white"
                          />
                          <button
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setFeedback(null);
                              try {
                                await onRollbackSettlement(run, rollbackReason || 'خطأ تشغيلي');
                                setRollbackReason('');
                                setFeedback({ type: 'ok', text: `تم التراجع عن تسوية ${run.monthKey} وإعادة الأرصدة كما كانت.` });
                              } catch (err) {
                                setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر التراجع.' });
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="h-9 px-3.5 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            تراجع / عكس
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Admin Requests */}
      {tab === 'requests' && (
        <div className="obsidian-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-bold text-white">طلبات الانضمام كمسؤول</h2>
          {adminRequests.length === 0 ? (
            <p className="text-xs text-[#9aa5b5] py-8 text-center">لا توجد طلبات مسجلة حالياً.</p>
          ) : (
            <div className="space-y-3">
              {adminRequests.map((req) => {
                const chosenDept = deptOverride[req.id] || req.department;
                return (
                  <div key={req.id} className="rounded-xl bg-[#080a0d] border border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">{req.displayName}</div>
                        <div className="text-xs text-[#9aa5b5]">
                          القسم المطلوب: {DEPARTMENT_META[req.department].name} · {formatTimestamp(req.createdAt)}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          req.status === 'approved'
                            ? 'text-[#10e88a]'
                            : req.status === 'rejected'
                              ? 'text-red-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {req.status === 'approved' ? 'مقبول' : req.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}
                      </span>
                    </div>
                    <p className="text-xs text-[#d6dde8] leading-relaxed">{req.motivation}</p>

                    {req.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/8">
                        <select
                          value={chosenDept}
                          onChange={(e) => setDeptOverride((m) => ({ ...m, [req.id]: e.target.value as Department }))}
                          className="h-10 rounded-xl bg-black/60 border border-white/15 px-3 text-xs text-white"
                        >
                          <option value="T">قسم النقابة (T)</option>
                          <option value="A">قسم السيرك (A)</option>
                          <option value="P">قسم الشرطة (P)</option>
                        </select>
                        <input
                          type="text"
                          value={reviewNote[req.id] || ''}
                          onChange={(e) => setReviewNote((m) => ({ ...m, [req.id]: e.target.value }))}
                          placeholder="ملاحظة القرار..."
                          className="flex-1 h-10 rounded-xl bg-black/60 border border-white/15 px-3 text-xs text-white"
                        />
                        <button
                          onClick={async () => {
                            await onReviewRequest(req, 'approved', chosenDept, reviewNote[req.id] || 'تم الاعتماد.');
                            setFeedback({ type: 'ok', text: `تم اعتماد ${req.displayName} مسؤولاً عن قسم ${chosenDept}.` });
                          }}
                          className="h-10 px-4 rounded-xl bg-[#10e88a] text-[#060709] font-bold text-xs cursor-pointer"
                        >
                          قبول
                        </button>
                        <button
                          onClick={async () => {
                            await onReviewRequest(req, 'rejected', chosenDept, reviewNote[req.id] || 'لم تتم الموافقة حالياً.');
                            setFeedback({ type: 'ok', text: `تم رفض طلب ${req.displayName}.` });
                          }}
                          className="h-10 px-4 rounded-xl bg-red-500/20 text-red-300 font-semibold text-xs cursor-pointer"
                        >
                          رفض
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Accounts & Freeze */}
      {tab === 'accounts' && (
        <div className="obsidian-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-white/[0.03] text-[#9aa5b5] border-b border-white/10">
                <tr>
                  <th className="py-3 px-4">الحساب</th>
                  <th className="py-3 px-4">الرتبة</th>
                  <th className="py-3 px-4">الأرصدة</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {users.map((u) => {
                  const w = wallets.find((x) => x.uid === u.uid);
                  if (u.uid === TREASURY_UID) return null;
                  return (
                    <tr key={u.uid} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{u.displayName}</div>
                        <div className="font-numeric text-[11px] text-[#64748b]">{u.uid.slice(0, 12)}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#b9c3d0]">
                        {u.uid === user.uid && isServerOwner
                          ? 'مالك'
                          : u.role === 'admin' && u.adminDept !== 'NONE'
                            ? `مسؤول (${u.adminDept})`
                            : 'مواطن'}
                      </td>
                      <td className="py-3 px-4 font-numeric text-white whitespace-nowrap">
                        {w ? `${w.ccBalance} C.C · ${w.tBalance} T · ${w.aBalance} A · ${w.pBalance} P` : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.frozen ? (
                          <span className="text-red-400 font-semibold">مجمد</span>
                        ) : w?.disputed ? (
                          <span className="text-amber-300 font-semibold">نزاع مفتوح</span>
                        ) : (
                          <span className="text-[#10e88a]">نشط</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {!(u.uid === user.uid && isServerOwner) && (
                          <div className="flex items-center gap-2">
                            {u.role === 'admin' && (
                              <button
                                onClick={async () => {
                                  await onRevokeAdmin(u, 'سحب صلاحية من قمرة المالك');
                                  setFeedback({ type: 'ok', text: `تم سحب صلاحية المسؤول من ${u.displayName}.` });
                                }}
                                className="h-8 px-2.5 rounded-lg bg-amber-500/15 text-amber-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldOff className="w-3.5 h-3.5" />
                                سحب الصلاحية
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                await onToggleFreeze(u, !u.frozen, u.frozen ? 'فك تجميد الحساب' : 'تجميد إداري');
                                setFeedback({
                                  type: 'ok',
                                  text: u.frozen ? `تم فك تجميد ${u.displayName}.` : `تم تجميد ${u.displayName}.`,
                                });
                              }}
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                                u.frozen
                                  ? 'bg-[#10e88a]/15 text-[#10e88a]'
                                  : 'bg-red-500/15 text-red-300'
                              }`}
                            >
                              {u.frozen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                              {u.frozen ? 'فك التجميد' : 'تجميد'}
                            </button>
                            {w?.disputed && (
                              <button
                                onClick={async () => {
                                  await onClearDispute(u.uid, u.displayName);
                                  setFeedback({ type: 'ok', text: `تم رفع علامة النزاع عن ${u.displayName}.` });
                                }}
                                className="h-8 px-2.5 rounded-lg bg-white/10 text-white text-[11px] cursor-pointer"
                              >
                                رفع النزاع
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Exchange Rates & Settings */}
      {tab === 'rates' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setFeedback(null);
            try {
              await onSaveRates(
                [
                  { dept: 'T', rateToCc: Number(rateT), minEligibleBalance: Number(minT) },
                  { dept: 'A', rateToCc: Number(rateA), minEligibleBalance: Number(minA) },
                  { dept: 'P', rateToCc: Number(rateP), minEligibleBalance: Number(minP) },
                ],
                { transferTaxPercent: Number(taxPct), negativePPolicy: negPolicy },
              );
              setFeedback({ type: 'ok', text: 'تم تحديث أسعار الصرف وإعدادات المصرف بنجاح.' });
            } catch (err) {
              setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الحفظ.' });
            } finally {
              setBusy(false);
            }
          }}
          className="obsidian-panel rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <h2 className="text-lg font-bold text-white">أسعار الصرف والحدود الدنيا للتسوية</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { code: 'T', label: 'نقابة الصيادين', r: rateT, setR: setRateT, m: minT, setM: setMinT },
              { code: 'A', label: 'سيرك الترفيه', r: rateA, setR: setRateA, m: minA, setM: setMinA },
              { code: 'P', label: 'مغفر الشرطة', r: rateP, setR: setRateP, m: minP, setM: setMinP },
            ].map((row) => (
              <div key={row.code} className="rounded-xl bg-[#080a0d] border border-white/10 p-4 space-y-3">
                <div className="font-bold text-white text-sm">
                  {row.label} (<span className="font-numeric text-[#d4af37]">{row.code}</span>)
                </div>
                <div>
                  <label className="block text-[11px] text-[#9aa5b5] mb-1">نسبة التحويل إلى C.C</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    value={row.r}
                    onChange={(e) => row.setR(e.target.value)}
                    dir="ltr"
                    className="w-full h-10 rounded-lg bg-black/60 border border-white/15 px-3 text-sm font-numeric text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#9aa5b5] mb-1">الحد الأدنى المؤهل</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={row.m}
                    onChange={(e) => row.setM(e.target.value)}
                    dir="ltr"
                    className="w-full h-10 rounded-lg bg-black/60 border border-white/15 px-3 text-sm font-numeric text-white"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10">
            <div>
              <label className="block text-xs text-[#b9c3d0] mb-1.5">ضريبة التحويل بين الأعضاء (%) تذهب لخزينة المدينة</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="25"
                value={taxPct}
                onChange={(e) => setTaxPct(e.target.value)}
                dir="ltr"
                className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3.5 text-sm font-numeric text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#b9c3d0] mb-1.5">سياسة الرصيد السالب في قسم الشرطة (P)</label>
              <select
                value={negPolicy}
                onChange={(e) => setNegPolicy(e.target.value as NegativePPolicy)}
                className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3 text-sm text-white"
              >
                <option value="BLOCK_TO_DEBT">منع السالب وتحويل العجز إلى دين معلق</option>
                <option value="ALLOW_NEGATIVE">السماح بالرصيد السالب مباشرة</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="h-11 px-6 rounded-xl bg-[#d4af37] hover:bg-[#e8c766] text-[#060709] font-bold text-sm cursor-pointer"
          >
            {busy ? 'جارٍ الحفظ...' : 'حفظ الأسعار والإعدادات'}
          </button>
        </form>
      )}

      {/* TAB 5: Immutable Audit Log */}
      {tab === 'audit' && (
        <div className="obsidian-panel rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-base font-bold text-white">سجل التدقيق الكامل غير القابل للحذف</h2>
            <span className="text-xs text-[#9aa5b5]">{auditLogs.length} سجل</span>
          </div>
          <div className="divide-y divide-white/8">
            {auditLogs.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#9aa5b5]">لا توجد سجلات تدقيق بعد.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      <span className="font-numeric text-[#e8c766]">{log.action}</span> · {log.actorName} ({log.actorRole})
                    </div>
                    <div className="text-xs text-[#c5ccd8] mt-0.5">{log.details}</div>
                  </div>
                  <div className="text-[11px] text-[#64748b] whitespace-nowrap shrink-0">
                    {log.department} · {formatTimestamp(log.createdAt)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
