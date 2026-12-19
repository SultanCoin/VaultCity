import { useState } from 'react';
import { Calculator, ShieldCheck, Plus, Minus, Scale } from 'lucide-react';
import {
  DEPARTMENT_META,
  DISPUTE_STATUS_LABELS,
  TREASURY_UID,
  TX_TYPE_LABELS,
  formatTimestamp,
  type BankSettings,
  type Department,
  type Dispute,
  type DisputeStatus,
  type LedgerEntry,
  type TxType,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';
import { canAccessAdminCockpit } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';

interface AdminCockpitProps {
  user: UserProfile;
  isServerOwner: boolean;
  wallets: Wallet[];
  ledger: LedgerEntry[];
  disputes: Dispute[];
  settings: BankSettings;
  onAdjust: (params: {
    targetUid: string;
    department: Department;
    delta: number;
    reason: string;
    txType: TxType;
    referenceNo?: string;
  }) => Promise<{ newBalance: number; debtAdded: number }>;
  onResolveDispute: (dispute: Dispute, status: DisputeStatus, note: string) => Promise<void>;
}

export function AdminCockpit({
  user,
  isServerOwner,
  wallets,
  ledger,
  disputes,
  settings,
  onAdjust,
  onResolveDispute,
}: AdminCockpitProps) {
  const allowed = canAccessAdminCockpit(isServerOwner, user);
  const dept = user.adminDept as Department;

  const [targetUid, setTargetUid] = useState('');
  const [mode, setMode] = useState<'grant' | 'deduct'>('grant');
  const [amountStr, setAmountStr] = useState('');
  const [reason, setReason] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!allowed || !DEPARTMENT_META[dept]) {
    return (
      <div className="obsidian-panel rounded-2xl p-10 text-center text-sm text-red-300">
        غير مصرح لك بالوصول إلى قمرة المسؤولين. تتطلب هذه الصفحة اعتماد المالك لقسم محدد.
      </div>
    );
  }

  const meta = DEPARTMENT_META[dept];
  const citizens = wallets.filter((w) => w.uid !== TREASURY_UID);
  const deptLedger = ledger.filter((l) => l.department === dept);
  const deptDisputes = disputes.filter((d) => d.department === dept);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const target = citizens.find((c) => c.uid === targetUid);
    if (!target) {
      setFeedback({ type: 'err', text: 'يرجى اختيار العضو المستهدف.' });
      return;
    }
    const amt = Number(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'err', text: 'أدخل مبلغاً صحيحاً أكبر من صفر.' });
      return;
    }
    if (reason.trim().length < 2) {
      setFeedback({ type: 'err', text: 'كتابة السبب إجبارية لكل عملية منح أو خصم.' });
      return;
    }
    if (dept === 'P' && referenceNo.trim().length < 3) {
      setFeedback({ type: 'err', text: 'رقم المحضر إجباري في قسم الشرطة.' });
      return;
    }

    setBusy(true);
    try {
      const delta = mode === 'grant' ? amt : -amt;
      const res = await onAdjust({
        targetUid: target.uid,
        department: dept,
        delta,
        reason: reason.trim(),
        txType: mode === 'grant' ? 'REWARD' : 'FINE',
        referenceNo: referenceNo.trim(),
      });
      setAmountStr('');
      setReason('');
      setReferenceNo('');
      setFeedback({
        type: 'ok',
        text:
          res.debtAdded > 0
            ? `تم خصم المتاح وتحويل ${res.debtAdded} P إلى دين معلق. الرصيد الجديد: ${res.newBalance} P.`
            : `تم تنفيذ العملية بنجاح. رصيد ${target.displayName} الجديد: ${res.newBalance} ${dept}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تنفيذ العملية.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="metallic-surface rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#10e88a]">
            <ShieldCheck className="w-4 h-4" />
            قمرة المسؤول المعزولة · قسم {meta.name}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">
            حاسبة نقاط <span className="font-numeric" style={{ color: meta.accent }}>{dept}</span>
          </h1>
          <p className="text-xs text-[#9aa5b5]">
            صلاحياتك محصورة في عملة <span className="font-numeric text-white">{dept}</span> فقط. لا يمكنك تعديل <span className="font-numeric">C.C</span> أو رؤية قمرة المالك.
          </p>
        </div>
        <div className="text-xs text-[#9aa5b5] bg-[#080a0d] border border-white/10 rounded-xl px-4 py-3">
          عدد المواطنين النشطين:{' '}
          <span className="font-numeric text-white font-bold">{citizens.filter((c) => !c.frozen).length}</span>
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

      {/* Calculator Form */}
      <form onSubmit={handleApply} className="obsidian-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Calculator className="w-5 h-5" style={{ color: meta.accent }} />
            تنفيذ عملية منح أو خصم (<span className="font-numeric">{dept}</span>)
          </h2>
          {dept === 'P' && (
            <span className="text-[11px] text-[#9aa5b5]">
              سياسة السالب: {settings.negativePPolicy === 'BLOCK_TO_DEBT' ? 'تحويل لدين معلق' : 'مسموح'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('grant')}
            className={`h-11 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'grant'
                ? 'bg-[#10e88a]/15 border-[#10e88a] text-[#10e88a]'
                : 'bg-[#080a0d] border-white/10 text-[#9aa5b5]'
            }`}
          >
            <Plus className="w-4 h-4" />
            منح نقاط (+{dept})
          </button>
          <button
            type="button"
            onClick={() => setMode('deduct')}
            className={`h-11 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'deduct'
                ? 'bg-red-500/15 border-red-400 text-red-300'
                : 'bg-[#080a0d] border-white/10 text-[#9aa5b5]'
            }`}
          >
            <Minus className="w-4 h-4" />
            خصم نقاط (-{dept})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-[#9aa5b5] mb-1">المواطن</label>
            <select
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              required
              className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3 text-sm text-white"
            >
              <option value="">اختر مواطناً...</option>
              {citizens.map((c) => {
                const bal = dept === 'T' ? c.tBalance : dept === 'A' ? c.aBalance : c.pBalance;
                return (
                  <option key={c.uid} value={c.uid}>
                    {c.displayName} ({bal} {dept})
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#9aa5b5] mb-1">المبلغ (<span className="font-numeric">{dept}</span>)</label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
              dir="ltr"
              placeholder="0"
              className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3 text-sm font-numeric text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9aa5b5] mb-1">
              {dept === 'P' ? 'رقم المحضر (إجباري)' : 'رقم مرجعي (اختياري)'}
            </label>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              required={dept === 'P'}
              dir="ltr"
              placeholder={dept === 'P' ? 'PRC-2026-201' : 'REF-001'}
              className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3 text-xs font-numeric text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#9aa5b5] mb-1">السبب (إجباري للتوثيق في السجل)</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            minLength={2}
            maxLength={300}
            placeholder="اذكر سبب منح أو خصم النقاط بوضوح..."
            className="w-full h-11 rounded-xl bg-[#060709] border border-white/15 px-3.5 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="h-11 px-6 rounded-xl bg-[#10e88a] hover:bg-[#34f29f] disabled:opacity-50 text-[#060709] font-bold text-sm cursor-pointer"
        >
          {busy ? 'جارٍ التنفيذ...' : 'اعتماد العملية وتسجيلها'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Dept Ledger */}
        <section className="obsidian-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-white">سجل حركات قسم {meta.shortName}</h3>
          {deptLedger.length === 0 ? (
            <p className="text-xs text-[#9aa5b5] py-6 text-center">لا توجد عمليات مسجلة في هذا القسم بعد.</p>
          ) : (
            <div className="divide-y divide-white/8">
              {deptLedger.slice(0, 10).map((e) => (
                <div key={e.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {TX_TYPE_LABELS[e.txType]} · {e.targetName}
                    </div>
                    <div className="text-[11px] text-[#9aa5b5] truncate">
                      {e.reason} · {formatTimestamp(e.createdAt)}
                    </div>
                  </div>
                  <CurrencyValue
                    amount={e.amount}
                    currency={e.currency}
                    signed
                    className={`text-xs font-bold shrink-0 ${e.amount >= 0 ? 'text-[#10e88a]' : 'text-red-400'}`}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dept Disputes */}
        <section className="obsidian-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#e8c766]" />
            اعتراضات قسم {meta.shortName}
          </h3>
          {deptDisputes.length === 0 ? (
            <p className="text-xs text-[#9aa5b5] py-6 text-center">لا توجد اعتراضات مفتوحة في قسمك.</p>
          ) : (
            <div className="space-y-3">
              {deptDisputes.map((d) => (
                <div key={d.id} className="rounded-xl bg-[#080a0d] border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">{d.displayName}</span>
                    <span className="text-amber-300">{DISPUTE_STATUS_LABELS[d.status]}</span>
                  </div>
                  <p className="text-xs text-[#c5ccd8]">{d.reason}</p>
                  {(d.status === 'open' || d.status === 'under_review') && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={noteMap[d.id] || ''}
                        onChange={(e) => setNoteMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        placeholder="ملاحظة الحل..."
                        className="flex-1 h-9 rounded-lg bg-black/60 border border-white/15 px-2.5 text-xs text-white"
                      />
                      <button
                        onClick={() => onResolveDispute(d, 'resolved', noteMap[d.id] || 'تمت المراجعة والحل.')}
                        className="h-9 px-3 rounded-lg bg-[#10e88a] text-[#060709] text-xs font-bold cursor-pointer"
                      >
                        حل
                      </button>
                      <button
                        onClick={() => onResolveDispute(d, 'rejected', noteMap[d.id] || 'الحركة مطابقة للسجل.')}
                        className="h-9 px-3 rounded-lg bg-red-500/20 text-red-300 text-xs font-semibold cursor-pointer"
                      >
                        رفض
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
