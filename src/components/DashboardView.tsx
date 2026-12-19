import { useState } from 'react';
import {
  Send,
  Swords,
  ShieldAlert,
  Ticket,
  ArrowUpLeft,
  Landmark,
  AlertCircle,
  Lock,
} from 'lucide-react';
import {
  DEPARTMENT_META,
  TREASURY_UID,
  TX_TYPE_LABELS,
  formatTimestamp,
  type BankSettings,
  type ExchangeRate,
  type LedgerEntry,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';
import { IMAGES } from '../lib/images.ts';
import { CurrencyValue } from './CurrencyValue.tsx';
import { SafeImage } from './SafeImage.tsx';
import type { AppView } from './TopBar.tsx';

interface DashboardViewProps {
  user: UserProfile;
  wallet: Wallet;
  wallets: Wallet[];
  rates: ExchangeRate[];
  settings: BankSettings;
  ledger: LedgerEntry[];
  onNavigate: (view: AppView) => void;
  onTransfer: (recipientUid: string, amount: number, reason: string) => Promise<void>;
}

export function DashboardView({
  user,
  wallet,
  wallets,
  rates,
  settings,
  ledger,
  onNavigate,
  onTransfer,
}: DashboardViewProps) {
  const [recipientUid, setRecipientUid] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const treasury = wallets.find((w) => w.uid === TREASURY_UID);
  const transferableUsers = wallets.filter(
    (w) => w.uid !== user.uid && w.uid !== TREASURY_UID && !w.frozen,
  );
  const rateMap = {
    T: rates.find((r) => r.dept === 'T')?.rateToCc ?? 2.5,
    A: rates.find((r) => r.dept === 'A')?.rateToCc ?? 1.5,
    P: rates.find((r) => r.dept === 'P')?.rateToCc ?? 1,
  };

  const amountVal = Number(amountStr) || 0;
  const taxFee = treasury ? Number(((amountVal * settings.transferTaxPercent) / 100).toFixed(2)) : 0;
  const totalDebit = Number((amountVal + taxFee).toFixed(2));

  const projectedCc =
    Math.floor(Math.max(0, wallet.tBalance) * rateMap.T) +
    Math.floor(Math.max(0, wallet.aBalance) * rateMap.A) +
    Math.floor(Math.max(0, wallet.pBalance) * rateMap.P);

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!recipientUid) {
      setFeedback({ type: 'err', text: 'يرجى اختيار المستلم أولاً.' });
      return;
    }
    if (amountVal <= 0) {
      setFeedback({ type: 'err', text: 'يرجى إدخال مبلغ صحيح أكبر من صفر.' });
      return;
    }
    setBusy(true);
    try {
      await onTransfer(recipientUid, amountVal, reason.trim() || 'تحويل بين الأعضاء');
      setAmountStr('');
      setReason('');
      setFeedback({ type: 'ok', text: `تم تحويل ${amountVal} C.C بنجاح.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إتمام التحويل.' });
    } finally {
      setBusy(false);
    }
  };

  const worldCards: Array<{
    view: AppView;
    dept: 'T' | 'P' | 'A';
    image: string;
    icon: typeof Swords;
    balance: number;
    panelClass: string;
  }> = [
    {
      view: 'guild',
      dept: 'T',
      image: IMAGES.guild,
      icon: Swords,
      balance: wallet.tBalance,
      panelClass: 'border-[#d99b43]/30 hover:border-[#d99b43]/65',
    },
    {
      view: 'police',
      dept: 'P',
      image: IMAGES.police,
      icon: ShieldAlert,
      balance: wallet.pBalance,
      panelClass: 'border-[#e05252]/30 hover:border-[#e05252]/65',
    },
    {
      view: 'circus',
      dept: 'A',
      image: IMAGES.circus,
      icon: Ticket,
      balance: wallet.aBalance,
      panelClass: 'border-[#10e88a]/30 hover:border-[#10e88a]/65',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Frozen / Disputed account notices */}
      {user.frozen && (
        <div className="rounded-2xl bg-red-500/12 border border-red-500/35 p-4 flex items-center gap-3 text-red-200 text-sm">
          <Lock className="w-5 h-5 shrink-0 text-red-400" />
          <span>حسابك مجمد حالياً بقرار إداري. جميع التحويلات والطلبات موقوفة لحين مراجعة المالك.</span>
        </div>
      )}
      {wallet.debtP > 0 && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-center justify-between gap-3 text-amber-200 text-sm">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 text-amber-400" />
            <span>عليك مخالفة / دين معلق في مغفر الشرطة بقيمة:</span>
          </div>
          <CurrencyValue amount={wallet.debtP} currency="P" className="font-bold text-amber-300" />
        </div>
      )}

      {/* Hero Vault Banner + 4-currency KPI strip */}
      <section className="relative rounded-3xl overflow-hidden border border-[#d4af37]/25 min-h-[220px] flex flex-col justify-end p-6 sm:p-8 fx-shimmer">
        <div className="absolute inset-0">
          <SafeImage src={IMAGES.hero} alt="خزينة مصرف مدينة الأنمي" className="w-full h-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060709] via-[#060709]/75 to-[#060709]/35" />
        </div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#b9c3d0]">
              مرحباً، <span className="text-white font-semibold">{user.displayName}</span> · الخزينة الرئيسية للمدينة
            </p>
            <div className="flex items-baseline gap-3">
              <CurrencyValue
                amount={wallet.ccBalance}
                currency="C.C"
                className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight"
              />
            </div>
            <p className="text-xs text-[#9aa5b5]">
              تقدير التسوية القادمة من رصيدك الحالي:{' '}
              <CurrencyValue amount={projectedCc} currency="C.C" signed className="font-semibold text-[#10e88a]" />
            </p>
          </div>

          <div className="flex items-center gap-3 bg-[#080a0d]/85 border border-white/10 rounded-2xl px-4 py-3 shrink-0">
            <Landmark className="w-5 h-5 text-[#d4af37]" />
            <div>
              <div className="text-[11px] text-[#9aa5b5]">خزينة المدينة (الضرائب)</div>
              <CurrencyValue
                amount={treasury?.ccBalance ?? 0}
                currency="C.C"
                className="text-sm font-bold text-[#e8c766]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Three Worlds Navigation Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">الأقسام والعوالم الثلاثة</h2>
          <span className="text-xs text-[#9aa5b5]">اختر قسماً لاستعراض المهام أو الأرصدة</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {worldCards.map((card) => {
            const meta = DEPARTMENT_META[card.dept];
            const Icon = card.icon;
            return (
              <button
                key={card.dept}
                onClick={() => onNavigate(card.view)}
                className={`group relative rounded-2xl overflow-hidden border ${card.panelClass} text-right min-h-[210px] flex flex-col justify-between p-5 transition-all cursor-pointer fx-glow-emerald`}
              >
                <div className="absolute inset-0">
                  <SafeImage src={card.image} alt={meta.name} className="w-full h-full object-cover opacity-35 group-hover:opacity-45 group-hover:scale-[1.03] transition-all duration-300" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060709] via-[#060709]/80 to-[#060709]/40" />
                </div>

                <div className="relative z-10 flex items-center justify-between">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center bg-black/50 border border-white/15"
                    style={{ color: meta.accent }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <ArrowUpLeft className="w-4 h-4 text-[#9aa5b5] group-hover:text-white transition-colors" />
                </div>

                <div className="relative z-10 space-y-2 mt-8">
                  <div className="text-xs text-[#b9c3d0]">
                    سعر التحويل <span className="font-numeric text-white">×{rateMap[card.dept]}</span>
                  </div>
                  <h3 className="text-lg font-bold text-white">{meta.name}</h3>
                  <p className="text-xs text-[#9aa5b5] line-clamp-1">{meta.desc}</p>
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                    <span className="text-[11px] text-[#9aa5b5]">رصيدك في القسم</span>
                    <CurrencyValue amount={card.balance} currency={card.dept} className="text-base font-bold text-white" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: P2P Transfer + Recent Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* P2P C.C Transfer */}
        <section className="lg:col-span-5 metallic-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">تحويل <span className="font-numeric text-[#10e88a]">C.C</span> بين الأعضاء</h2>
            <span className="text-xs text-[#9aa5b5]">
              ضريبة الخزينة <span className="font-numeric text-[#e8c766]">{settings.transferTaxPercent}%</span>
            </span>
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-[#10e88a]/10 border-[#10e88a]/30 text-[#10e88a]'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleTransferSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">المستلم</label>
              <select
                value={recipientUid}
                onChange={(e) => setRecipientUid(e.target.value)}
                required
                className="w-full h-11 rounded-xl bg-[#080a0d] border border-white/15 px-3 text-sm text-white focus:border-[#10e88a] focus:outline-none"
              >
                <option value="">اختر مواطناً للتحويل إليه...</option>
                {transferableUsers.map((w) => (
                  <option key={w.uid} value={w.uid}>
                    {w.displayName} ({w.uid.slice(0, 6)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">المبلغ (<span className="font-numeric">C.C</span>)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                required
                dir="ltr"
                placeholder="0.00"
                className="w-full h-11 rounded-xl bg-[#080a0d] border border-white/15 px-3.5 text-sm font-numeric text-white focus:border-[#10e88a] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">السبب (اختياري)</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={200}
                placeholder="مقابل خدمة أو صفقة داخل المدينة"
                className="w-full h-11 rounded-xl bg-[#080a0d] border border-white/15 px-3.5 text-sm text-white focus:border-[#10e88a] focus:outline-none"
              />
            </div>

            {amountVal > 0 && (
              <div className="rounded-xl bg-[#080a0d] border border-white/10 p-3 space-y-1 text-xs">
                <div className="flex justify-between text-[#9aa5b5]">
                  <span>المبلغ الصافي للمستلم</span>
                  <CurrencyValue amount={amountVal} currency="C.C" className="text-white" />
                </div>
                <div className="flex justify-between text-[#9aa5b5]">
                  <span>ضريبة خزينة المدينة</span>
                  <CurrencyValue amount={taxFee} currency="C.C" className="text-[#e8c766]" />
                </div>
                <div className="flex justify-between font-bold text-white pt-1 border-t border-white/10">
                  <span>إجمالي الخصم من رصيدك</span>
                  <CurrencyValue amount={totalDebit} currency="C.C" className="text-[#10e88a]" />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || user.frozen}
              className="w-full h-11 rounded-xl bg-[#10e88a] hover:bg-[#34f29f] disabled:opacity-50 text-[#060709] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {busy ? 'جارٍ التنفيذ...' : 'تنفيذ التحويل'}
            </button>
          </form>
        </section>

        {/* Recent Ledger Preview */}
        <section className="lg:col-span-7 obsidian-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">أحدث الحركات في السجل</h2>
            <button
              onClick={() => onNavigate('ledger')}
              className="text-xs font-semibold text-[#10e88a] hover:text-[#34f29f] cursor-pointer"
            >
              عرض السجل الكامل
            </button>
          </div>

          {ledger.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#9aa5b5]">
              لا توجد حركات مالية مسجلة حتى الآن. ستظهر هنا كل عملية منح أو خصم أو تحويل فور تنفيذها.
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {ledger.slice(0, 6).map((entry) => (
                <div key={entry.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {TX_TYPE_LABELS[entry.txType]} · {entry.targetName}
                    </div>
                    <div className="text-xs text-[#9aa5b5] truncate mt-0.5">
                      {entry.reason} · {formatTimestamp(entry.createdAt)}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <CurrencyValue
                      amount={entry.amount}
                      currency={entry.currency}
                      signed
                      className={`text-sm font-bold ${entry.amount >= 0 ? 'text-[#10e88a]' : 'text-red-400'}`}
                    />
                    <div className="text-[11px] text-[#64748b] mt-0.5">
                      الرصيد بعد: <CurrencyValue amount={entry.balanceAfter} currency={entry.currency} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
