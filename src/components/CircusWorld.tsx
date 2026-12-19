import { useState } from 'react';
import { Trophy, Ticket, Plus, Award } from 'lucide-react';
import {
  TREASURY_UID,
  type CircusEvent,
  type CircusTicket,
  type UserProfile,
  type Wallet,
} from '../types/bank.ts';
import { IMAGES } from '../lib/images.ts';
import { canAdjustCurrency } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';
import { SafeImage } from './SafeImage.tsx';

interface CircusWorldProps {
  user: UserProfile;
  wallet: Wallet;
  isServerOwner: boolean;
  wallets: Wallet[];
  events: CircusEvent[];
  tickets: CircusTicket[];
  onCreateEvent: (data: {
    title: string;
    description: string;
    scheduleText: string;
    category: CircusEvent['category'];
    prizePoolA: number;
    ticketPriceA: number;
  }) => Promise<void>;
  onBuyTicket: (event: CircusEvent) => Promise<void>;
  onAwardPrize: (event: CircusEvent, winner: Wallet, amountA: number, reason: string) => Promise<void>;
}

export function CircusWorld({
  user,
  wallet,
  isServerOwner,
  wallets,
  events,
  tickets,
  onCreateEvent,
  onBuyTicket,
  onAwardPrize,
}: CircusWorldProps) {
  const isCircusAdmin = canAdjustCurrency(user, 'A', isServerOwner);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduleText, setScheduleText] = useState('الجمعة · 21:00');
  const [category, setCategory] = useState<CircusEvent['category']>('بطولة');
  const [prizePoolA, setPrizePoolA] = useState('60');
  const [ticketPriceA, setTicketPriceA] = useState('5');
  const [awardMap, setAwardMap] = useState<Record<string, { uid: string; amount: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const citizens = wallets.filter((w) => w.uid !== TREASURY_UID);
  const leaderboard = [...citizens].sort((a, b) => b.aBalance - a.aBalance).slice(0, 8);
  const myTicketEventIds = new Set(tickets.filter((t) => t.uid === user.uid).map((t) => t.eventId));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusyId('new');
    try {
      await onCreateEvent({
        title,
        description,
        scheduleText,
        category,
        prizePoolA: Number(prizePoolA),
        ticketPriceA: Number(ticketPriceA),
      });
      setTitle('');
      setDescription('');
      setShowNew(false);
      setFeedback({ type: 'ok', text: 'تم إطلاق الفعالية الجديدة في ساحة السيرك.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إنشاء الفعالية.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Neon Stage Hero */}
      <section className="relative rounded-3xl overflow-hidden border border-[#10e88a]/30 min-h-[200px] p-6 sm:p-8 flex flex-col justify-end">
        <div className="absolute inset-0">
          <SafeImage src={IMAGES.circus} alt="سيرك الترفيه الرقمي" className="w-full h-full object-cover opacity-55" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060c0a] via-[#060c0a]/70 to-[#060c0a]/30" />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#10e88a]">الساحة الاستعراضية الرقمية · عملة <span className="font-numeric">A</span></p>
            <h1 className="text-3xl font-extrabold text-white">سيرك الترفيه الرقمي</h1>
            <p className="text-sm text-[#c5e0d5] max-w-xl">
              احجز تذاكر العروض والبطولات، تنافس على صدارة لوحة المتصدرين، واربح جوائز <span className="font-numeric">A</span>.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="circus-stage rounded-2xl px-4 py-3 text-right">
              <div className="text-[11px] text-[#9ec4b4]">رصيدك الترفيهي</div>
              <CurrencyValue amount={wallet.aBalance} currency="A" className="text-xl font-bold text-[#10e88a]" />
            </div>
            {isCircusAdmin && (
              <button
                onClick={() => setShowNew((v) => !v)}
                className="h-12 px-4 rounded-xl bg-[#10e88a] hover:bg-[#34f29f] text-[#060709] font-bold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                فعالية جديدة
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

      {showNew && isCircusAdmin && (
        <form onSubmit={handleCreate} className="circus-stage rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-[#10e88a]">إضافة عرض أو مسابقة جديدة</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              placeholder="اسم الفعالية"
              className="sm:col-span-2 h-11 rounded-xl bg-black/50 border border-[#10e88a]/30 px-3.5 text-sm text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CircusEvent['category'])}
              className="h-11 rounded-xl bg-black/50 border border-[#10e88a]/30 px-3 text-sm text-white"
            >
              <option value="بطولة">بطولة</option>
              <option value="عرض مباشر">عرض مباشر</option>
              <option value="تحدي أسبوعي">تحدي أسبوعي</option>
            </select>
          </div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minLength={5}
            maxLength={500}
            rows={2}
            placeholder="وصف الفعالية ونظام الجوائز..."
            className="w-full rounded-xl bg-black/50 border border-[#10e88a]/30 p-3.5 text-sm text-white"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={scheduleText}
              onChange={(e) => setScheduleText(e.target.value)}
              required
              placeholder="الموعد (مثال: الجمعة · 21:00)"
              className="h-10 rounded-xl bg-black/50 border border-[#10e88a]/30 px-3 text-xs text-white"
            />
            <input
              type="number"
              min="0"
              value={prizePoolA}
              onChange={(e) => setPrizePoolA(e.target.value)}
              dir="ltr"
              placeholder="مجموع الجوائز A"
              className="h-10 rounded-xl bg-black/50 border border-[#10e88a]/30 px-3 text-xs font-numeric text-white"
            />
            <input
              type="number"
              min="0"
              value={ticketPriceA}
              onChange={(e) => setTicketPriceA(e.target.value)}
              dir="ltr"
              placeholder="سعر التذكرة A"
              className="h-10 rounded-xl bg-black/50 border border-[#10e88a]/30 px-3 text-xs font-numeric text-white"
            />
          </div>
          <button
            type="submit"
            disabled={busyId === 'new'}
            className="h-10 px-5 rounded-xl bg-[#10e88a] text-[#060709] font-bold text-xs cursor-pointer"
          >
            {busyId === 'new' ? 'جارٍ النشر...' : 'نشر الفعالية'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Events & Tickets */}
        <section className="lg:col-span-8 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Ticket className="w-5 h-5 text-[#10e88a]" />
            بطاقات التذاكر والفعاليات
          </h2>
          {events.length === 0 ? (
            <div className="circus-stage rounded-2xl p-10 text-center text-sm text-[#9ec4b4]">
              لا توجد فعاليات مجدولة حالياً.
            </div>
          ) : (
            <div className="space-y-4">
              {events.map((ev) => {
                const hasTicket = myTicketEventIds.has(ev.id);
                const awardState = awardMap[ev.id] || { uid: '', amount: String(ev.prizePoolA) };
                return (
                  <article key={ev.id} className="circus-stage rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-xs text-[#10e88a]">
                          {ev.category} · {ev.scheduleText} · {ev.status === 'live' ? 'مباشر الآن' : ev.status === 'completed' ? 'مكتمل' : 'قادم'}
                        </div>
                        <h3 className="text-lg font-bold text-white">{ev.title}</h3>
                      </div>
                      <div className="text-left">
                        <div className="text-[11px] text-[#9ec4b4]">مجموع الجوائز</div>
                        <CurrencyValue amount={ev.prizePoolA} currency="A" className="text-lg font-bold text-[#e8c766]" />
                      </div>
                    </div>

                    <p className="text-xs text-[#c5e0d5] leading-relaxed">{ev.description}</p>

                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-[#9ec4b4]">
                        التذكرة: <CurrencyValue amount={ev.ticketPriceA} currency="A" className="text-white font-semibold" /> · المشاركون:{' '}
                        <span className="font-numeric text-white">{ev.participantsCount}</span>
                        {ev.winnerLabel && (
                          <span>
                            {' '}· الفائز: <strong className="text-[#e8c766]">{ev.winnerLabel}</strong>
                          </span>
                        )}
                      </div>

                      {ev.status !== 'completed' && !user.frozen && (
                        <button
                          onClick={async () => {
                            if (hasTicket) return;
                            setBusyId(ev.id);
                            setFeedback(null);
                            try {
                              await onBuyTicket(ev);
                              setFeedback({ type: 'ok', text: `تم حجز تذكرتك في "${ev.title}".` });
                            } catch (err) {
                              setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الحجز.' });
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          disabled={hasTicket || busyId === ev.id}
                          className={`h-10 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            hasTicket
                              ? 'bg-white/10 text-[#10e88a] cursor-default'
                              : 'bg-[#10e88a] hover:bg-[#34f29f] text-[#060709]'
                          }`}
                        >
                          {hasTicket ? 'تم الحجز' : 'حجز تذكرة'}
                        </button>
                      )}
                    </div>

                    {isCircusAdmin && ev.status !== 'completed' && (
                      <div className="pt-3 border-t border-[#10e88a]/20 flex flex-col sm:flex-row gap-2">
                        <select
                          value={awardState.uid}
                          onChange={(e) => setAwardMap((m) => ({ ...m, [ev.id]: { ...awardState, uid: e.target.value } }))}
                          className="flex-1 h-10 rounded-xl bg-black/50 border border-white/15 px-3 text-xs text-white"
                        >
                          <option value="">اختر الفائز لصرف الجائزة...</option>
                          {citizens.map((c) => (
                            <option key={c.uid} value={c.uid}>
                              {c.displayName}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={awardState.amount}
                          onChange={(e) => setAwardMap((m) => ({ ...m, [ev.id]: { ...awardState, amount: e.target.value } }))}
                          dir="ltr"
                          className="w-28 h-10 rounded-xl bg-black/50 border border-white/15 px-3 text-xs font-numeric text-white"
                        />
                        <button
                          onClick={async () => {
                            const winner = citizens.find((c) => c.uid === awardState.uid);
                            if (!winner) {
                              setFeedback({ type: 'err', text: 'اختر الفائز أولاً.' });
                              return;
                            }
                            setBusyId(`aw_${ev.id}`);
                            try {
                              await onAwardPrize(ev, winner, Number(awardState.amount), 'الفوز في المسابقة');
                              setFeedback({ type: 'ok', text: `تم توزيع ${awardState.amount} A للفائز ${winner.displayName}.` });
                            } catch (err) {
                              setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الصرف.' });
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          disabled={busyId === `aw_${ev.id}`}
                          className="h-10 px-4 rounded-xl bg-[#d4af37] text-[#060709] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Award className="w-4 h-4" />
                          توزيع الجائزة
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Leaderboard */}
        <section className="lg:col-span-4 metallic-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#e8c766]" />
              لوحة المتصدرين
            </h2>
            <span className="font-numeric text-xs text-[#10e88a]">A</span>
          </div>
          <div className="divide-y divide-white/8">
            {leaderboard.map((entry, index) => (
              <div key={entry.uid} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 text-center font-numeric text-xs font-bold ${
                      index === 0 ? 'text-[#e8c766]' : index === 1 ? 'text-[#cbd5e1]' : index === 2 ? 'text-[#d99b43]' : 'text-[#64748b]'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className="text-sm text-white truncate">{entry.displayName}</span>
                </div>
                <CurrencyValue amount={entry.aBalance} currency="A" className="text-sm font-bold text-[#10e88a]" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
