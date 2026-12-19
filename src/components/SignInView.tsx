import { useState } from 'react';
import { Shield, Scale, Coins, ArrowLeft } from 'lucide-react';
import { IMAGES } from '../types/bank.ts';
import { SafeImage } from './SafeImage.tsx';

interface SignInViewProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function SignInView({ onSignIn, error }: SignInViewProps) {
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060709] text-[#e8ecf2] relative overflow-hidden flex flex-col" dir="rtl">
      {/* Full-bleed background visual with measured scrim */}
      <div className="absolute inset-0">
        <SafeImage
          src={IMAGES.hero}
          alt="خزينة مصرف مدينة الأنمي"
          className="w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060709] via-[#060709]/80 to-[#060709]/55" />
      </div>

      {/* Clean minimal header */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-[#d4af37]/50">
            <SafeImage src={IMAGES.emblem} alt="CITY BANK" className="w-full h-full object-cover" />
          </div>
          <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            مصرف مدينة الأنمي
          </span>
        </div>
        <span className="font-numeric text-xs font-semibold text-[#d4af37] tracking-widest">CITY BANK</span>
      </header>

      {/* Main hero split */}
      <main className="relative z-10 flex-1 flex items-center">
        <div className="max-w-7xl w-full mx-auto px-6 py-12 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-semibold text-[#10e88a] tracking-wide">
              النظام المالي المركزي · عملات <span className="font-numeric">C.C / T / A / P</span>
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.15] text-white max-w-2xl">
              خزينة المدينة التي تجمع بين الصلاحيات الصارمة وعوالم المنافسة
            </h1>
            <p className="text-base sm:text-lg text-[#b9c3d0] max-w-xl leading-relaxed">
              منصة مصرفية متكاملة لإدارة نقابة الصيادين، مغفر الشرطة، وسيرك الترفيه الرقمي مع تسوية شهرية مؤتمتة وسجل عمليات غير قابل للتعديل.
            </p>

            {error && (
              <div className="rounded-xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200 max-w-md">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={handleClick}
                disabled={loading}
                className="inline-flex items-center justify-center gap-3 h-13 px-7 rounded-2xl bg-[#10e88a] hover:bg-[#34f29f] disabled:opacity-60 text-[#060709] font-display font-bold text-base transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-[#10e88a]/15"
              >
                <span>{loading ? 'جارٍ التحقق...' : 'تسجيل الدخول بحساب Google'}</span>
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xs text-[#9aa5b5]">
                يبدأ حسابك الجديد برصيد <span className="font-numeric text-white">0 C.C</span>
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            {[
              {
                icon: Coins,
                title: 'تسوية شهرية مؤمنة',
                desc: 'معادلات شفافة للتحويل إلى C.C مع وضع المعاينة والتراجع الآمن عند الحاجة.',
              },
              {
                icon: Shield,
                title: 'قمرات صلاحيات مفصولة',
                desc: 'قمرة خاصة بالمالك وأخرى لكل مسؤول قسم معزولة كلياً على مستوى قاعدة البيانات.',
              },
              {
                icon: Scale,
                title: 'سجل عمليات غير قابل للحذف',
                desc: 'توثيق كل حركة مالية بالمنفّذ والسبب ومفتاح منع التكرار مع نظام اعتراضات.',
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="metallic-surface rounded-2xl p-5 flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/30 flex items-center justify-center text-[#e8c766] shrink-0">
                  <feature.icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{feature.title}</h3>
                  <p className="text-xs text-[#9aa5b5] mt-1 leading-relaxed">{feature.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/10 py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748b]">
          <span>مصرف مدينة الأنمي · <span className="font-numeric">CITY BANK</span></span>
          <span>بيانات محمية بصلاحيات مشفّرة</span>
        </div>
      </footer>
    </div>
  );
}
