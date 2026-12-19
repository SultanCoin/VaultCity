import { useRef, useState } from 'react';
import { X, LogOut, Volume2, VolumeX, Sparkles, ShieldPlus, Check, UserCog, ImagePlus } from 'lucide-react';
import { DEPARTMENT_META, PRESET_AVATARS, type Department, type UserProfile } from '../types/bank.ts';
import { getAccountBadgeLabel } from '../lib/rbac.ts';
import { readGalleryImageAsAvatar } from '../lib/imageUpload.ts';
import { SafeImage } from './SafeImage.tsx';

interface AccountModalProps {
  user: UserProfile;
  isServerOwner: boolean;
  fxEnabled: boolean;
  soundEnabled: boolean;
  onToggleFx: () => void;
  onToggleSound: () => void;
  onSaveProfile: (name: string, avatarUrl: string) => Promise<void>;
  onSubmitAdminRequest: (dept: Department, motivation: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onClose: () => void;
  onOpenDisputes: () => void;
}

export function AccountModal({
  user,
  isServerOwner,
  fxEnabled,
  soundEnabled,
  onToggleFx,
  onToggleSound,
  onSaveProfile,
  onSubmitAdminRequest,
  onLogout,
  onClose,
  onOpenDisputes,
}: AccountModalProps) {
  const [tab, setTab] = useState<'profile' | 'admin_req' | 'prefs'>('profile');
  const [name, setName] = useState(user.displayName);
  const [avatarUrl, setAvatarUrl] = useState<string>(user.avatarUrl || PRESET_AVATARS[0].url);
  const [dept, setDept] = useState<Department>('T');
  const [motivation, setMotivation] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCustomGallery = avatarUrl.startsWith('data:image/');

  const canApplyAdmin =
    !isServerOwner &&
    user.role !== 'admin' &&
    !user.frozen &&
    user.adminRequestStatus !== 'pending';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setSaving(true);
    try {
      const dataUrl = await readGalleryImageAsAvatar(file);
      setAvatarUrl(dataUrl);
      setFeedback({ type: 'ok', text: 'تم تجهيز الصورة من المعرض. اضغط "حفظ التغييرات" لاعتمادها.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تحميل الصورة من المعرض.' });
    } finally {
      setSaving(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveProfile(name, avatarUrl);
      setFeedback({ type: 'ok', text: 'تم حفظ بيانات الملف الشخصي بنجاح.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ الملف الشخصي.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (motivation.trim().length < 5) {
      setFeedback({ type: 'err', text: 'يرجى كتابة سبب واضح (5 أحرف على الأقل).' });
      return;
    }
    setSaving(true);
    try {
      await onSubmitAdminRequest(dept, motivation);
      setMotivation('');
      setFeedback({ type: 'ok', text: 'تم إرسال طلبك وهو الآن قيد مراجعة المالك.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إرسال الطلب.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" dir="rtl">
      <div className="metallic-surface w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-[#d4af37]/40 shrink-0 bg-[#0e1116]">
              <SafeImage src={avatarUrl} alt={user.displayName} className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">{user.displayName}</h3>
              <p className="text-xs text-[#9aa5b5] truncate">
                {getAccountBadgeLabel(user, isServerOwner)} · <span className="font-numeric">{user.uid.slice(0, 8)}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#9aa5b5] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2 border-b border-white/10">
          {[
            { id: 'profile' as const, label: 'الملف الشخصي', icon: UserCog },
            { id: 'admin_req' as const, label: 'طلب مسؤول', icon: ShieldPlus },
            { id: 'prefs' as const, label: 'الإعدادات', icon: Sparkles },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setFeedback(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#d4af37] text-[#e8c766]'
                  : 'border-transparent text-[#9aa5b5] hover:text-white'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-xs font-medium border ${
                feedback.type === 'ok'
                  ? 'bg-[#10e88a]/10 border-[#10e88a]/30 text-[#10e88a]'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleProfileSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">الاسم أو اللقب</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={64}
                  required
                  className="w-full h-11 rounded-xl bg-[#080a0d] border border-white/15 px-3.5 text-sm text-white focus:border-[#d4af37] focus:outline-none"
                  placeholder="أدخل لقبك في مدينة الأنمي"
                />
              </div>

              <div className="space-y-3">
                <p className="text-xs font-medium text-[#b9c3d0]">اختر أفاتار جاهزاً أو ارفع صورة من المعرض</p>
                <div className="grid grid-cols-4 gap-2.5">
                  {PRESET_AVATARS.map((p) => {
                    const selected = avatarUrl === p.url;
                    return (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => {
                          setAvatarUrl(p.url);
                          setFeedback(null);
                        }}
                        className={`relative aspect-square rounded-xl overflow-hidden border transition-all cursor-pointer bg-[#141921] ${
                          selected ? 'border-[#10e88a] ring-2 ring-[#10e88a]/40' : 'border-white/15 hover:border-[#d4af37]/50'
                        }`}
                        title={p.label}
                      >
                        <SafeImage src={p.url} alt={p.label} className="w-full h-full object-cover" />
                        {selected && (
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-[#10e88a]">
                            <Check className="w-4 h-4" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                  className="w-full h-11 rounded-xl bg-[#080a0d] hover:bg-white/5 border border-dashed border-[#d4af37]/45 text-xs font-semibold text-[#e8c766] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4" />
                  {isCustomGallery ? 'تغيير الصورة من معرض الجهاز' : 'اختيار صورة من معرض الجهاز'}
                </button>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl bg-[#d4af37] hover:bg-[#e8c766] disabled:opacity-50 text-[#060709] font-bold text-sm transition-colors cursor-pointer"
              >
                {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}
              </button>
            </form>
          )}

          {tab === 'admin_req' && (
            <div className="space-y-4">
              {isServerOwner ? (
                <p className="text-sm text-[#e8c766]">أنت مالك المصرف بالفعل وتمتلك جميع الصلاحيات العليا.</p>
              ) : user.role === 'admin' && user.adminDept !== 'NONE' ? (
                <p className="text-sm text-[#10e88a]">
                  حسابك معتمد حالياً كمسؤول عن قسم {DEPARTMENT_META[user.adminDept as Department]?.name || user.adminDept}.
                </p>
              ) : user.adminRequestStatus === 'pending' ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 text-sm text-amber-200 leading-relaxed">
                  طلبك للانضمام كمسؤول قيد المراجعة حالياً من قِبل المالك. يبقى حسابك بصلاحيات المواطن حتى تتم الموافقة.
                </div>
              ) : canApplyAdmin ? (
                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <p className="text-xs text-[#9aa5b5] leading-relaxed">
                    يمكنك التقدم بطلب لتولي إدارة النقاط داخل قسم واحد فقط. يراجع المالك طلبك ويحدد القسم المسموح.
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['T', 'P', 'A'] as Department[]).map((d) => (
                      <button
                        type="button"
                        key={d}
                        onClick={() => setDept(d)}
                        className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                          dept === d
                            ? 'bg-white/10 border-[#10e88a] text-white'
                            : 'bg-[#080a0d] border-white/10 text-[#9aa5b5] hover:border-white/25'
                        }`}
                      >
                        <div className="font-numeric text-sm font-bold">{d}</div>
                        <div className="text-[11px] mt-0.5 truncate">{DEPARTMENT_META[d].shortName}</div>
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">سبب الترشح وخبرتك</label>
                    <textarea
                      value={motivation}
                      onChange={(e) => setMotivation(e.target.value)}
                      rows={3}
                      maxLength={500}
                      required
                      className="w-full rounded-xl bg-[#080a0d] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#10e88a] focus:outline-none resize-none"
                      placeholder="اذكر كيف ستنظم نقاط القسم بدقة وعدالة..."
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full h-11 rounded-xl bg-[#10e88a] hover:bg-[#34f29f] disabled:opacity-50 text-[#060709] font-bold text-sm transition-colors cursor-pointer"
                  >
                    {saving ? 'جارٍ الإرسال...' : 'إرسال طلب الانضمام كمسؤول'}
                  </button>
                </form>
              ) : (
                <p className="text-sm text-red-300">لا يمكن تقديم طلب حالياً لأن الحساب مجمد.</p>
              )}
            </div>
          )}

          {tab === 'prefs' && (
            <div className="space-y-3">
              <button
                onClick={onToggleFx}
                className="w-full flex items-center justify-between p-4 rounded-xl bg-[#080a0d] border border-white/10 hover:border-white/20 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 text-right">
                  <Sparkles className={`w-5 h-5 ${fxEnabled ? 'text-[#d4af37]' : 'text-[#64748b]'}`} />
                  <div>
                    <div className="text-sm font-semibold text-white">المؤثرات البصرية</div>
                    <div className="text-xs text-[#9aa5b5]">لمعان المعادن وهالات البطاقات</div>
                  </div>
                </div>
                <span className={`text-xs font-semibold ${fxEnabled ? 'text-[#10e88a]' : 'text-[#9aa5b5]'}`}>
                  {fxEnabled ? 'مفعّلة' : 'موقفة'}
                </span>
              </button>

              <button
                onClick={onToggleSound}
                className="w-full flex items-center justify-between p-4 rounded-xl bg-[#080a0d] border border-white/10 hover:border-white/20 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 text-right">
                  {soundEnabled ? (
                    <Volume2 className="w-5 h-5 text-[#10e88a]" />
                  ) : (
                    <VolumeX className="w-5 h-5 text-[#64748b]" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-white">المؤثرات الصوتية الخفيفة</div>
                    <div className="text-xs text-[#9aa5b5]">أصوات العملات والأختام عند العمليات</div>
                  </div>
                </div>
                <span className={`text-xs font-semibold ${soundEnabled ? 'text-[#10e88a]' : 'text-[#9aa5b5]'}`}>
                  {soundEnabled ? 'مفعّلة' : 'موقفة'}
                </span>
              </button>

              <button
                onClick={() => {
                  onClose();
                  onOpenDisputes();
                }}
                className="w-full text-right p-4 rounded-xl bg-[#080a0d] border border-white/10 hover:border-[#d4af37]/40 transition-colors text-sm font-semibold text-[#e8ecf2] cursor-pointer"
              >
                الانتقال إلى سجل الاعتراضات والشكاوى
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between bg-[#080a0d]/80">
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-2 text-xs font-semibold text-red-400 hover:text-red-300 min-h-[40px] px-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
          <button
            onClick={onClose}
            className="text-xs font-semibold text-[#9aa5b5] hover:text-white min-h-[40px] px-3 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
