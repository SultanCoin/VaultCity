import { useState } from 'react';
import { ScrollText, Stamp, Plus, CheckCircle2, XCircle, Send } from 'lucide-react';
import { type HunterQuest, type UserProfile, type Wallet } from '../types/bank.ts';
import { IMAGES } from '../lib/images.ts';
import { canAdjustCurrency } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';
import { SafeImage } from './SafeImage.tsx';

interface GuildWorldProps {
  user: UserProfile;
  wallet: Wallet;
  isServerOwner: boolean;
  quests: HunterQuest[];
  onCreateQuest: (data: { title: string; description: string; rank: 'S' | 'A' | 'B' | 'C'; rewardT: number; sealLabel: string }) => Promise<void>;
  onAcceptQuest: (quest: HunterQuest) => Promise<void>;
  onSubmitProof: (quest: HunterQuest, proof: string) => Promise<void>;
  onReviewQuest: (quest: HunterQuest, approve: boolean) => Promise<void>;
}

const RANK_LABELS: Record<HunterQuest['rank'], string> = {
  S: 'رتبة S · أسطورية',
  A: 'رتبة A · نخبة',
  B: 'رتبة B · متقدمة',
  C: 'رتبة C · قياسية',
};

const STATUS_AR: Record<HunterQuest['status'], string> = {
  open: 'متاحة للقبول',
  accepted: 'قيد التنفيذ',
  submitted: 'بانتظار مراجعة النقابة',
  completed: 'مختومة ومصروفة',
  rejected: 'مرفوضة',
};

export function GuildWorld({
  user,
  wallet,
  isServerOwner,
  quests,
  onCreateQuest,
  onAcceptQuest,
  onSubmitProof,
  onReviewQuest,
}: GuildWorldProps) {
  const isGuildAdmin = canAdjustCurrency(user, 'T', isServerOwner);
  const [filter, setFilter] = useState<'all' | HunterQuest['status']>('all');
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [rank, setRank] = useState<HunterQuest['rank']>('B');
  const [rewardT, setRewardT] = useState('20');
  const [proofMap, setProofMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const visibleQuests = filter === 'all' ? quests : quests.filter((q) => q.status === filter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusyId('new');
    try {
      await onCreateQuest({
        title,
        description: desc,
        rank,
        rewardT: Number(rewardT),
        sealLabel: rank === 'S' ? 'عقد ملكي' : 'عقد نقابة',
      });
      setTitle('');
      setDesc('');
      setShowNew(false);
      setFeedback({ type: 'ok', text: 'تم تثبيت العقد الجديد على لوح المهام.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر نشر المهمة.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dark Fantasy Guild Hero */}
      <section className="relative rounded-3xl overflow-hidden border border-[#d99b43]/35 min-h-[200px] p-6 sm:p-8 flex flex-col justify-end">
        <div className="absolute inset-0">
          <SafeImage src={IMAGES.guild} alt="نقابة الصيادين" className="w-full h-full object-cover opacity-55" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0906] via-[#0d0906]/70 to-[#0d0906]/35" />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#e6b364]">عالم الفانتازيا القديمة · عملة <span className="font-numeric">T</span></p>
            <h1 className="text-3xl font-extrabold text-white">نقابة الصيادين</h1>
            <p className="text-sm text-[#d1c0a8] max-w-xl">
              اقبل عقود الصيد، أرسل إثبات الإنجاز، واحصل على الختم الشمعي لصرف مكافأتك من عملة <span className="font-numeric">T</span>.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="guild-parchment rounded-2xl px-4 py-3 text-right">
              <div className="text-[11px] text-[#c7b093]">رصيدك في النقابة</div>
              <CurrencyValue amount={wallet.tBalance} currency="T" className="text-xl font-bold text-[#f3cb84]" />
            </div>
            {isGuildAdmin && (
              <button
                onClick={() => setShowNew((v) => !v)}
                className="h-12 px-4 rounded-xl bg-[#b45309] hover:bg-[#d97706] text-white font-bold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                عقد جديد
              </button>
            )}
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

      {showNew && isGuildAdmin && (
        <form onSubmit={handleCreate} className="guild-parchment rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-[#f3cb84]">تعليق عقد مهمة جديد</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              placeholder="عنوان المهمة"
              className="sm:col-span-2 h-11 rounded-xl bg-black/50 border border-[#d99b43]/30 px-3.5 text-sm text-white focus:border-[#d99b43] focus:outline-none"
            />
            <select
              value={rank}
              onChange={(e) => setRank(e.target.value as HunterQuest['rank'])}
              className="h-11 rounded-xl bg-black/50 border border-[#d99b43]/30 px-3 text-sm text-white focus:outline-none"
            >
              <option value="S">رتبة S</option>
              <option value="A">رتبة A</option>
              <option value="B">رتبة B</option>
              <option value="C">رتبة C</option>
            </select>
          </div>
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            required
            minLength={5}
            maxLength={600}
            rows={2}
            placeholder="تفاصيل العقد وشروط إثبات الإنجاز..."
            className="w-full rounded-xl bg-black/50 border border-[#d99b43]/30 p-3.5 text-sm text-white focus:border-[#d99b43] focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs text-[#d1c0a8]">المكافأة (<span className="font-numeric">T</span>):</label>
              <input
                type="number"
                min="1"
                value={rewardT}
                onChange={(e) => setRewardT(e.target.value)}
                required
                dir="ltr"
                className="w-28 h-10 rounded-xl bg-black/50 border border-[#d99b43]/30 px-3 text-sm font-numeric text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'new'}
              className="h-10 px-5 rounded-xl bg-[#d99b43] hover:bg-[#eab35e] text-[#0d0906] font-bold text-xs cursor-pointer"
            >
              {busyId === 'new' ? 'جارٍ التثبيت...' : 'تثبيت على لوح المهام'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {([
          { id: 'all', label: 'جميع العقود' },
          { id: 'open', label: 'المتاحة' },
          { id: 'accepted', label: 'قيد التنفيذ' },
          { id: 'submitted', label: 'بانتظار الختم' },
          { id: 'completed', label: 'المكتملة' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-[#d99b43] text-[#0d0906]'
                : 'bg-white/5 text-[#c7b093] hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Quests Grid */}
      {visibleQuests.length === 0 ? (
        <div className="guild-parchment rounded-2xl p-10 text-center text-sm text-[#c7b093]">
          <ScrollText className="w-8 h-8 mx-auto mb-2 text-[#d99b43]/60" />
          لا توجد عقود مهام ضمن هذا التصنيف حالياً.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleQuests.map((quest) => {
            const isMine = quest.acceptedByUid === user.uid;
            return (
              <article key={quest.id} className="guild-parchment rounded-2xl p-5 flex flex-col justify-between gap-4 relative">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="text-xs text-[#d99b43]">
                      {RANK_LABELS[quest.rank]} · {STATUS_AR[quest.status]}
                    </div>
                    <h3 className="text-lg font-bold text-white">{quest.title}</h3>
                  </div>
                  {/* Wax seal */}
                  <div
                    className="wax-seal w-11 h-11 rounded-full shrink-0 flex items-center justify-center text-[#fde68a] shadow-md"
                    title={quest.sealLabel}
                  >
                    <Stamp className="w-5 h-5" />
                  </div>
                </div>

                <p className="text-sm text-[#d1c0a8] leading-relaxed">{quest.description}</p>

                <div className="pt-3 border-t border-[#d99b43]/20 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-[#c7b093]">قيمة العقد</div>
                    <CurrencyValue amount={quest.rewardT} currency="T" className="text-lg font-bold text-[#f3cb84]" />
                  </div>

                  {quest.acceptedByName && (
                    <div className="text-xs text-[#c7b093]">
                      الصياد: <span className="text-white font-semibold">{quest.acceptedByName}</span>
                    </div>
                  )}
                </div>

                {quest.proofNote && (
                  <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-xs text-[#e2d4be]">
                    إثبات الإنجاز: {quest.proofNote}
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {quest.status === 'open' && !user.frozen && (
                    <button
                      onClick={async () => {
                        setBusyId(quest.id);
                        try {
                          await onAcceptQuest(quest);
                          setFeedback({ type: 'ok', text: `تم قبول مهمة "${quest.title}".` });
                        } catch (err) {
                          setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر قبول المهمة.' });
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      disabled={busyId === quest.id}
                      className="h-10 px-4 rounded-xl bg-[#d99b43] hover:bg-[#eab35e] text-[#0d0906] font-bold text-xs cursor-pointer"
                    >
                      قبول المهمة
                    </button>
                  )}

                  {quest.status === 'accepted' && isMine && !user.frozen && (
                    <div className="w-full flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={proofMap[quest.id] || ''}
                        onChange={(e) => setProofMap((m) => ({ ...m, [quest.id]: e.target.value }))}
                        placeholder="أدخل رابط أو وصف إثبات الإنجاز..."
                        className="flex-1 h-10 rounded-xl bg-black/50 border border-[#d99b43]/30 px-3 text-xs text-white"
                      />
                      <button
                        onClick={async () => {
                          const proof = (proofMap[quest.id] || '').trim();
                          if (proof.length < 3) {
                            setFeedback({ type: 'err', text: 'يرجى كتابة إثبات الإنجاز أولاً.' });
                            return;
                          }
                          setBusyId(quest.id);
                          try {
                            await onSubmitProof(quest, proof);
                            setFeedback({ type: 'ok', text: 'تم إرسال الإثبات لمسؤول النقابة.' });
                          } catch (err) {
                            setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الإرسال.' });
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        disabled={busyId === quest.id}
                        className="h-10 px-4 rounded-xl bg-[#10e88a] text-[#060709] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        إرسال الإثبات
                      </button>
                    </div>
                  )}

                  {isGuildAdmin && quest.status === 'submitted' && (
                    <>
                      <button
                        onClick={async () => {
                          setBusyId(quest.id);
                          try {
                            await onReviewQuest(quest, true);
                            setFeedback({ type: 'ok', text: `تم اعتماد المهمة وصرف ${quest.rewardT} T.` });
                          } catch (err) {
                            setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الاعتماد.' });
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        disabled={busyId === quest.id}
                        className="h-10 px-4 rounded-xl bg-[#10e88a] text-[#060709] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        اعتماد وصرف <span className="font-numeric">{quest.rewardT} T</span>
                      </button>
                      <button
                        onClick={async () => {
                          setBusyId(quest.id);
                          try {
                            await onReviewQuest(quest, false);
                            setFeedback({ type: 'ok', text: 'تم رفض الإثبات.' });
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        disabled={busyId === quest.id}
                        className="h-10 px-4 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        رفض
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
