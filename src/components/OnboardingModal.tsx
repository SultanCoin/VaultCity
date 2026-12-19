import { useRef, useState } from 'react';
import { Check, ImagePlus } from 'lucide-react';
import { PRESET_AVATARS, type UserProfile } from '../types/bank.ts';
import { readGalleryImageAsAvatar } from '../lib/imageUpload.ts';
import { SafeImage } from './SafeImage.tsx';

interface OnboardingModalProps {
  user: UserProfile;
  onComplete: (name: string, avatarUrl: string) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function OnboardingModal({ user, onComplete, onSkip }: OnboardingModalProps) {
  const [name, setName] = useState(user.displayName);
  const [avatarUrl, setAvatarUrl] = useState<string>(user.avatarUrl || PRESET_AVATARS[0].url);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCustomGallery = avatarUrl.startsWith('data:image/');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setBusy(true);
    try {
      const dataUrl = await readGalleryImageAsAvatar(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر تحميل الصورة من المعرض.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setBusy(true);
    try {
      await onComplete(name.trim() || user.displayName, avatarUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر حفظ الملف الشخصي.');
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setBusy(true);
    try {
      await onSkip();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4" dir="rtl">
      <div className="metallic-gold-surface rounded-3xl max-w-md w-full p-6 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-[#d4af37]/50 mx-auto bg-[#0e1116]">
            <SafeImage src={avatarUrl} alt="أفاتار الحساب" className="w-full h-full object-cover" />
          </div>
          <h2 className="text-xl font-bold text-white">إعداد ملفك الشخصي</h2>
          <p className="text-xs text-[#9aa5b5]">
            خطوة اختيارية يمكنك تخطيها وتعديلها لاحقاً من قائمة الحساب في أي وقت.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#b9c3d0] mb-1.5">الاسم أو اللقب</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
              placeholder="مثال: أكيرا السماوي"
              className="w-full h-11 rounded-xl bg-[#080a0d] border border-white/15 px-3.5 text-sm text-white focus:border-[#d4af37] focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-[#b9c3d0]">اختر صورة رمزية أو ارفع من المعرض</label>
            <div className="grid grid-cols-4 gap-2.5">
              {PRESET_AVATARS.map((preset) => {
                const selected = avatarUrl === preset.url;
                return (
                  <button
                    type="button"
                    key={preset.id}
                    onClick={() => {
                      setAvatarUrl(preset.url);
                      setUploadError(null);
                    }}
                    title={preset.label}
                    className={`relative aspect-square rounded-xl overflow-hidden border transition-all cursor-pointer bg-[#141921] ${
                      selected
                        ? 'border-[#10e88a] ring-2 ring-[#10e88a]/40'
                        : 'border-white/15 hover:border-[#d4af37]/60'
                    }`}
                  >
                    <SafeImage src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                    {selected && (
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center text-[#10e88a]">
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
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#080a0d] hover:bg-white/5 border border-dashed border-[#d4af37]/45 text-xs font-semibold text-[#e8c766] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
              {isCustomGallery ? 'تغيير الصورة من معرض الجهاز' : 'اختيار صورة من معرض الجهاز'}
            </button>

            {uploadError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                {uploadError}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 h-11 rounded-xl bg-[#d4af37] hover:bg-[#e8c766] disabled:opacity-50 text-[#060709] font-bold text-sm transition-colors cursor-pointer"
            >
              {busy ? 'جارٍ الحفظ...' : 'حفظ ودخول المصرف'}
            </button>
            <button
              type="button"
              onClick={handleSkip}
              disabled={busy}
              className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-[#b9c3d0] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              تخطي الآن
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
