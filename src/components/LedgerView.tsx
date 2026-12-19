import { useMemo, useState } from 'react';
import { Search, Download, Scale, ChevronRight, ChevronLeft } from 'lucide-react';
import {
  TX_TYPE_LABELS,
  formatTimestamp,
  toIsoString,
  type Currency,
  type LedgerDepartment,
  type LedgerEntry,
  type UserProfile,
} from '../types/bank.ts';
import { downloadTextFile } from '../lib/settlementEngine.ts';
import { CurrencyValue } from './CurrencyValue.tsx';

interface LedgerViewProps {
  user: UserProfile;
  entries: LedgerEntry[];
  onFileDispute: (entry: LedgerEntry, reason: string) => Promise<void>;
}

const PAGE_SIZE = 12;

export function LedgerView({ user, entries, onFileDispute }: LedgerViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'ALL' | LedgerDepartment>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | Currency>('ALL');
  const [page, setPage] = useState(1);
  const [disputeTarget, setDisputeTarget] = useState<LedgerEntry | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (currencyFilter !== 'ALL' && e.currency !== currencyFilter) return false;
      if (!q) return true;
      return (
        e.targetName.toLowerCase().includes(q) ||
        e.actorName.toLowerCase().includes(q) ||
        e.reason.toLowerCase().includes(q) ||
        e.referenceNo.toLowerCase().includes(q) ||
        e.idempotencyKey.toLowerCase().includes(q)
      );
    });
  }, [entries, search, deptFilter, currencyFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportCsv = () => {
    const headers = ['id', 'createdAt', 'actorName', 'targetName', 'department', 'currency', 'amount', 'balanceAfter', 'txType', 'reason', 'referenceNo', 'idempotencyKey'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((e) =>
      [e.id, toIsoString(e.createdAt), e.actorName, e.targetName, e.department, e.currency, e.amount, e.balanceAfter, e.txType, e.reason, e.referenceNo, e.idempotencyKey]
        .map(esc)
        .join(','),
    );
    downloadTextFile('city-bank-ledger.csv', [headers.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
  };

  const exportJson = () => {
    const data = filtered.map((e) => ({ ...e, createdAt: toIsoString(e.createdAt) }));
    downloadTextFile('city-bank-ledger.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
  };

  const submitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    if (disputeReason.trim().length < 5) {
      setFeedback({ type: 'err', text: 'يرجى كتابة سبب الاعتراض (5 أحرف على الأقل).' });
      return;
    }
    setBusy(true);
    try {
      await onFileDispute(disputeTarget, disputeReason.trim());
      setDisputeTarget(null);
      setDisputeReason('');
      setFeedback({ type: 'ok', text: 'تم رفع الاعتراض وإرساله للمراجعة بنجاح.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر رفع الاعتراض.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">السجل المالي غير القابل للتعديل</h1>
          <p className="text-xs text-[#9aa5b5] mt-1">
            {filtered.length} عملية موثّقة بمفتاح منع التكرار · لا يمكن تعديل أو حذف أي صف بعد تسجيله
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            className="h-10 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            تصدير CSV
          </button>
          <button
            onClick={exportJson}
            className="h-10 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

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

      {/* Search & Filters */}
      <div className="obsidian-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#64748b] absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالاسم، السبب، رقم المحضر، أو مفتاح التكرار..."
            className="w-full h-10 rounded-xl bg-[#060709] border border-white/15 pr-10 pl-3 text-xs text-white focus:border-[#10e88a] focus:outline-none"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => {
            setDeptFilter(e.target.value as 'ALL' | LedgerDepartment);
            setPage(1);
          }}
          className="h-10 rounded-xl bg-[#060709] border border-white/15 px-3 text-xs text-white"
        >
          <option value="ALL">كل الأقسام</option>
          <option value="BANK">المصرف المركزي</option>
          <option value="T">نقابة الصيادين (T)</option>
          <option value="P">مغفر الشرطة (P)</option>
          <option value="A">سيرك الترفيه (A)</option>
        </select>
        <select
          value={currencyFilter}
          onChange={(e) => {
            setCurrencyFilter(e.target.value as 'ALL' | Currency);
            setPage(1);
          }}
          className="h-10 rounded-xl bg-[#060709] border border-white/15 px-3 text-xs text-white"
        >
          <option value="ALL">كل العملات</option>
          <option value="C.C">C.C</option>
          <option value="T">T</option>
          <option value="A">A</option>
          <option value="P">P</option>
        </select>
      </div>

      {/* Table */}
      <div className="obsidian-panel rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#9aa5b5] bg-white/[0.02]">
                <th className="py-3 px-4 font-semibold whitespace-nowrap">العملية</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">المنفّذ / المستهدف</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">المبلغ</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">الرصيد بعد</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">السبب والمرجع</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">التاريخ</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">اعتراض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#9aa5b5]">
                    لا توجد عمليات مطابقة للبحث الحالي.
                  </td>
                </tr>
              ) : (
                paged.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-white">{TX_TYPE_LABELS[entry.txType]}</div>
                      <div className="text-[11px] text-[#64748b] font-numeric">{entry.department}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-white">{entry.targetName}</div>
                      <div className="text-[11px] text-[#9aa5b5]">بواسطة: {entry.actorName}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <CurrencyValue
                        amount={entry.amount}
                        currency={entry.currency}
                        signed
                        className={`font-bold ${entry.amount >= 0 ? 'text-[#10e88a]' : 'text-red-400'}`}
                      />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[#e8ecf2]">
                      <CurrencyValue amount={entry.balanceAfter} currency={entry.currency} />
                    </td>
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="text-[#d6dde8] truncate" title={entry.reason}>{entry.reason}</div>
                      {entry.referenceNo && (
                        <div className="text-[11px] text-[#64748b] font-numeric truncate">{entry.referenceNo}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-[#9aa5b5]">
                      {formatTimestamp(entry.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {!user.frozen && entry.targetUid === user.uid ? (
                        <button
                          onClick={() => {
                            setDisputeTarget(entry);
                            setDisputeReason('');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#e8c766] hover:text-white cursor-pointer"
                        >
                          <Scale className="w-3.5 h-3.5" />
                          اعتراض
                        </button>
                      ) : (
                        <span className="text-[#64748b]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between text-xs text-[#9aa5b5]">
            <span>
              صفحة <span className="font-numeric text-white">{safePage}</span> من <span className="font-numeric text-white">{totalPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-white flex items-center gap-1 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
                السابق
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-white flex items-center gap-1 cursor-pointer"
              >
                التالي
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dispute Modal */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <form onSubmit={submitDispute} className="metallic-surface rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">تقديم اعتراض مالي</h3>
            <p className="text-xs text-[#9aa5b5]">
              الحركة: {TX_TYPE_LABELS[disputeTarget.txType]} ·{' '}
              <CurrencyValue amount={disputeTarget.amount} currency={disputeTarget.currency} signed />
            </p>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              rows={3}
              required
              minLength={5}
              maxLength={500}
              placeholder="اشرح سبب اعتراضك مع أي تفاصيل داعمة..."
              className="w-full rounded-xl bg-[#080a0d] border border-white/15 p-3 text-sm text-white focus:border-[#d4af37] focus:outline-none"
            />
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                className="h-10 px-4 rounded-xl bg-white/5 text-[#9aa5b5] text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 px-5 rounded-xl bg-[#d4af37] text-[#060709] text-xs font-bold cursor-pointer"
              >
                {busy ? 'جارٍ الرفع...' : 'إرسال الاعتراض'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
