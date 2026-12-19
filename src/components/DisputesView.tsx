import { useState } from 'react';
import { Scale } from 'lucide-react';
import {
  DISPUTE_STATUS_LABELS,
  formatTimestamp,
  type Dispute,
  type DisputeStatus,
  type UserProfile,
} from '../types/bank.ts';
import { canResolveDispute } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';

interface DisputesViewProps {
  user: UserProfile;
  isServerOwner: boolean;
  disputes: Dispute[];
  onResolveDispute: (dispute: Dispute, status: DisputeStatus, note: string) => Promise<void>;
}

export function DisputesView({ user, isServerOwner, disputes, onResolveDispute }: DisputesViewProps) {
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">الاعتراضات والشكاوى المالية</h1>
        <p className="text-xs text-[#9aa5b5] mt-1">
          يتم تجميد مشاركة الحساب في التسوية الشهرية مؤقتاً أثناء وجود نزاع مفتوح حتى يتم البت فيه.
        </p>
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

      {disputes.length === 0 ? (
        <div className="obsidian-panel rounded-2xl p-12 text-center text-sm text-[#9aa5b5]">
          <Scale className="w-8 h-8 mx-auto mb-2 text-[#d4af37]/60" />
          لا توجد اعتراضات مسجلة حالياً.
        </div>
      ) : (
        <div className="space-y-4">
          {disputes.map((d) => {
            const canHandle =
              (d.status === 'open' || d.status === 'under_review') &&
              canResolveDispute(user, d.department, isServerOwner);
            const statusColor =
              d.status === 'resolved'
                ? 'text-[#10e88a]'
                : d.status === 'rejected'
                  ? 'text-red-400'
                  : 'text-amber-300';

            return (
              <article key={d.id} className="obsidian-panel rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#9aa5b5]">
                      {d.department} · {formatTimestamp(d.createdAt)} ·{' '}
                      <span className={`font-semibold ${statusColor}`}>{DISPUTE_STATUS_LABELS[d.status]}</span>
                    </div>
                    <h3 className="text-base font-bold text-white mt-0.5">{d.displayName}</h3>
                  </div>
                  <CurrencyValue amount={d.amount} currency={d.currency} signed className="text-sm font-bold text-white" />
                </div>

                <p className="text-sm text-[#d6dde8] leading-relaxed">{d.reason}</p>

                {d.resolutionNote && (
                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 text-xs text-[#b9c3d0]">
                    قرار المراجعة ({d.resolvedByName || 'الإدارة'}): {d.resolutionNote}
                  </div>
                )}

                {canHandle && (
                  <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={noteMap[d.id] || ''}
                      onChange={(e) => setNoteMap((m) => ({ ...m, [d.id]: e.target.value }))}
                      placeholder="اكتب ملاحظة القرار..."
                      className="flex-1 h-10 rounded-xl bg-[#060709] border border-white/15 px-3 text-xs text-white"
                    />
                    <button
                      onClick={async () => {
                        setBusyId(d.id);
                        try {
                          await onResolveDispute(d, 'resolved', noteMap[d.id] || 'تمت مراجعة الحركة ومعالجة الاعتراض.');
                          setFeedback({ type: 'ok', text: 'تم إغلاق الاعتراض بحالة (تم الحل).' });
                        } catch (err) {
                          setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر التحديث.' });
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      disabled={busyId === d.id}
                      className="h-10 px-4 rounded-xl bg-[#10e88a] text-[#060709] font-bold text-xs cursor-pointer"
                    >
                      اعتماد الحل
                    </button>
                    <button
                      onClick={async () => {
                        setBusyId(d.id);
                        try {
                          await onResolveDispute(d, 'rejected', noteMap[d.id] || 'تم فحص السجل والحركة صحيحة.');
                          setFeedback({ type: 'ok', text: 'تم رفض الاعتراض مع حفظ الملاحظة.' });
                        } catch (err) {
                          setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر التحديث.' });
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      disabled={busyId === d.id}
                      className="h-10 px-4 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 font-semibold text-xs cursor-pointer"
                    >
                      رفض
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
