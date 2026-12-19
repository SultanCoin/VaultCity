import { useState } from 'react';
import { FileText, ShieldAlert, Plus } from 'lucide-react';
import {
  formatTimestamp,
  type BankSettings,
  type PoliceCase,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';
import { IMAGES } from '../lib/images.ts';
import { canAdjustCurrency } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';
import { SafeImage } from './SafeImage.tsx';

interface PoliceWorldProps {
  user: UserProfile;
  wallet: Wallet;
  isServerOwner: boolean;
  wallets: Wallet[];
  cases: PoliceCase[];
  settings: BankSettings;
  onRecordCase: (params: {
    targetUid: string;
    targetName: string;
    reportNumber: string;
    caseType: 'FINE' | 'REWARD' | 'HOLD';
    amountP: number;
    reason: string;
  }) => Promise<{ debtAdded: number }>;
}

export function PoliceWorld({ user, wallet, isServerOwner, wallets, cases, settings, onRecordCase }: PoliceWorldProps) {
  const isOfficer = canAdjustCurrency(user, 'P', isServerOwner);
  const [targetUid, setTargetUid] = useState('');
  const [reportNumber, setReportNumber] = useState(`PRC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`);
  const [caseType, setCaseType] = useState<'FINE' | 'REWARD' | 'HOLD'>('FINE');
  const [amountP, setAmountP] = useState('5');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const citizens = wallets.filter((w) => w.uid !== 'city_treasury');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const target = citizens.find((w) => w.uid === targetUid);
    if (!target) {
      setFeedback({ type: 'err', text: 'يرجى اختيار المواطن المعني بالمحضر.' });
      return;
    }
    setBusy(true);
    try {
      const res = await onRecordCase({
        targetUid: target.uid,
        targetName: target.displayName,
        reportNumber,
        caseType,
        amountP: caseType === 'HOLD' ? 0 : Number(amountP),
        reason,
      });
      setReason('');
      setReportNumber(`PRC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`);
      setFeedback({
        type: 'ok',
        text:
          res.debtAdded > 0
            ? `تم تسجيل المحضر وتحويل ${res.debtAdded} P إلى دين/مخالفة معلقة منعاً للرصيد السالب.`
            : 'تم تسجيل المحضر وختمه في السجل الرسمي بنجاح.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تسجيل المحضر.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Noir Precinct Hero */}
      <section className="relative rounded-3xl overflow-hidden border border-[#e05252]/30 min-h-[200px] p-6 sm:p-8 flex flex-col justify-end">
        <div className="absolute inset-0">
          <SafeImage src={IMAGES.police} alt="مغفر الشرطة" className="w-full h-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080a0f] via-[#080a0f]/75 to-[#080a0f]/40" />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#f87171]">مركز التحقيق والانضباط · عملة <span className="font-numeric">P</span></p>
            <h1 className="text-3xl font-extrabold text-white">مغفر الشرطة</h1>
            <p className="text-sm text-[#c5ccd8] max-w-xl">
              ملفات قضايا موثّقة بأرقام محاضر رسمية. السياسة الحالية:{' '}
              <span className="text-white font-semibold">
                {settings.negativePPolicy === 'BLOCK_TO_DEBT'
                  ? 'تحويل العجز إلى دين معلق'
                  : 'السماح بالرصيد السالب'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="police-dossier rounded-2xl px-4 py-3 text-right">
              <div className="text-[11px] text-[#9aa5b5]">رصيدك</div>
              <CurrencyValue amount={wallet.pBalance} currency="P" className="text-xl font-bold text-white" />
            </div>
            <div className="police-dossier rounded-2xl px-4 py-3 text-right">
              <div className="text-[11px] text-amber-300">ديون معلّقة</div>
              <CurrencyValue amount={wallet.debtP} currency="P" className="text-xl font-bold text-amber-300" />
            </div>
          </div>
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

      {/* Officer Console */}
      {isOfficer && (
        <form onSubmit={handleSubmit} className="police-dossier rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-white font-bold text-base">
            <Plus className="w-4 h-4 text-[#f87171]" />
            تسجيل محضر مخالفة أو مكافأة جديد
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-[#9aa5b5] mb-1">رقم المحضر</label>
              <input
                type="text"
                value={reportNumber}
                onChange={(e) => setReportNumber(e.target.value)}
                required
                dir="ltr"
                className="w-full h-11 rounded-xl bg-black/50 border border-white/15 px-3 text-xs font-numeric text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9aa5b5] mb-1">المواطن المعني</label>
              <select
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                required
                className="w-full h-11 rounded-xl bg-black/50 border border-white/15 px-3 text-sm text-white"
              >
                <option value="">اختر عضواً...</option>
                {citizens.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.displayName} ({c.pBalance} P)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9aa5b5] mb-1">الختم والإجراء</label>
              <select
                value={caseType}
                onChange={(e) => setCaseType(e.target.value as 'FINE' | 'REWARD' | 'HOLD')}
                className="w-full h-11 rounded-xl bg-black/50 border border-white/15 px-3 text-sm text-white"
              >
                <option value="FINE">مُغرّم (خصم P)</option>
                <option value="REWARD">مُكافأ (منح P)</option>
                <option value="HOLD">موقوف (توثيق فقط)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9aa5b5] mb-1">المبلغ (<span className="font-numeric">P</span>)</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={amountP}
                disabled={caseType === 'HOLD'}
                onChange={(e) => setAmountP(e.target.value)}
                dir="ltr"
                className="w-full h-11 rounded-xl bg-black/50 border border-white/15 px-3 text-sm font-numeric text-white disabled:opacity-40"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={3}
              maxLength={400}
              placeholder="السبب التفصيلي للقرار (إجباري)..."
              className="flex-1 h-11 rounded-xl bg-black/50 border border-white/15 px-3.5 text-sm text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-11 px-6 rounded-xl bg-[#dc2626] hover:bg-[#ef4444] text-white font-bold text-sm cursor-pointer whitespace-nowrap"
            >
              {busy ? 'جارٍ الختم...' : 'ختم وتسجيل المحضر'}
            </button>
          </div>
        </form>
      )}

      {/* Case Files */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#f87171]" />
            ملفات القضايا والمحاضر
          </h2>
          <span className="text-xs text-[#9aa5b5]">{cases.length} ملف</span>
        </div>

        {cases.length === 0 ? (
          <div className="police-dossier rounded-2xl p-10 text-center text-sm text-[#9aa5b5]">
            <ShieldAlert className="w-8 h-8 mx-auto mb-2 text-[#e05252]/60" />
            لا توجد محاضر أو قضايا مسجلة في نطاق صلاحياتك حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cases.map((c) => {
              const stampStyle =
                c.stamp === 'مُكافأ'
                  ? 'border-[#10e88a]/40 text-[#10e88a] bg-[#10e88a]/10'
                  : c.stamp === 'موقوف'
                    ? 'border-amber-400/40 text-amber-300 bg-amber-500/10'
                    : 'border-red-400/40 text-red-300 bg-red-500/10';
              return (
                <article key={c.id} className="police-dossier rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-numeric text-xs text-[#9aa5b5]">{c.reportNumber}</div>
                      <h3 className="text-base font-bold text-white mt-0.5">{c.targetName}</h3>
                    </div>
                    <span className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${stampStyle}`}>
                      {c.stamp}
                    </span>
                  </div>
                  <p className="text-xs text-[#c5ccd8] leading-relaxed">{c.reason}</p>
                  <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-xs text-[#9aa5b5]">
                    <span>
                      الضابط: {c.officerName} · {formatTimestamp(c.createdAt)}
                    </span>
                    <span className="flex items-center gap-2">
                      {c.toDebt && <span className="text-amber-300">دين معلق</span>}
                      <CurrencyValue
                        amount={c.caseType === 'REWARD' ? c.amountP : -c.amountP}
                        currency="P"
                        signed={c.amountP > 0}
                        className="font-bold text-white"
                      />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
