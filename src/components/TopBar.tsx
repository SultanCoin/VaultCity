import { ChevronDown, ShieldCheck, Crown, User as UserIcon } from 'lucide-react';
import { type UserProfile, type Wallet } from '../types/bank.ts';
import { IMAGES } from '../lib/images.ts';
import { getAccountBadgeLabel } from '../lib/rbac.ts';
import { CurrencyValue } from './CurrencyValue.tsx';
import { SafeImage } from './SafeImage.tsx';

export type AppView =
  | 'dashboard'
  | 'guild'
  | 'police'
  | 'circus'
  | 'ledger'
  | 'disputes'
  | 'admin'
  | 'owner';

interface TopBarProps {
  user: UserProfile;
  wallet: Wallet;
  isServerOwner: boolean;
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAccount: () => void;
}

export function TopBar({ user, wallet, isServerOwner, activeView, onNavigate, onOpenAccount }: TopBarProps) {
  const badgeLabel = getAccountBadgeLabel(user, isServerOwner);

  const roleColor =
    user.frozen
      ? 'text-red-400'
      : isServerOwner
        ? 'text-[#e8c766]'
        : user.role === 'admin' && user.adminDept !== 'NONE'
          ? 'text-[#10e88a]'
          : user.adminRequestStatus === 'pending'
            ? 'text-amber-300'
            : 'text-[#9aa5b5]';

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'dashboard', label: 'المركزية' },
    { id: 'guild', label: 'النقابة' },
    { id: 'police', label: 'الشرطة' },
    { id: 'circus', label: 'السيرك' },
    { id: 'ledger', label: 'السجل' },
  ];

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-white/10 bg-[#060709]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Right side in RTL: C.C Balance + Account Rank */}
        <button
          onClick={() => onNavigate('dashboard')}
          className="flex flex-col items-start min-w-0 shrink-0 text-right cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10e88a] rounded-lg px-1"
          aria-label="رصيد العملة الأساسية"
        >
          <div className="flex items-center gap-2">
            <CurrencyValue
              amount={wallet.ccBalance}
              currency="C.C"
              className="text-base sm:text-lg font-bold text-white tracking-tight"
            />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] leading-none mt-0.5">
            {isServerOwner ? (
              <Crown className="w-3 h-3 text-[#e8c766]" />
            ) : user.role === 'admin' && user.adminDept !== 'NONE' ? (
              <ShieldCheck className="w-3 h-3 text-[#10e88a]" />
            ) : (
              <UserIcon className="w-3 h-3 text-[#9aa5b5]" />
            )}
            <span className={`font-medium whitespace-nowrap ${roleColor}`}>{badgeLabel}</span>
          </div>
        </button>

        {/* Center: Clean single-line desktop navigation */}
        <nav className="hidden lg:flex items-center gap-6" aria-label="التنقل الرئيسي">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#10e88a] border-[#10e88a]'
                    : 'text-[#9aa5b5] border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {!isServerOwner && user.role === 'admin' && user.adminDept !== 'NONE' && (
            <button
              onClick={() => onNavigate('admin')}
              className={`text-sm font-semibold whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                activeView === 'admin'
                  ? 'text-[#10e88a] border-[#10e88a]'
                  : 'text-[#10e88a]/80 border-transparent hover:text-[#10e88a]'
              }`}
            >
              قمرة المسؤول
            </button>
          )}
          {isServerOwner && (
            <button
              onClick={() => onNavigate('owner')}
              className={`text-sm font-semibold whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                activeView === 'owner'
                  ? 'text-[#e8c766] border-[#e8c766]'
                  : 'text-[#d4af37]/85 border-transparent hover:text-[#e8c766]'
              }`}
            >
              قمرة المالك
            </button>
          )}
        </nav>

        {/* Left side in RTL: Bank Logo / User Avatar trigger */}
        <button
          onClick={onOpenAccount}
          className="flex items-center gap-2.5 min-h-[44px] pl-1 pr-2.5 rounded-xl hover:bg-white/5 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
          aria-label="إعدادات الحساب والملف الشخصي"
        >
          <span className="hidden sm:block text-sm font-semibold text-[#e8ecf2] max-w-[130px] truncate">
            {user.displayName}
          </span>
          <ChevronDown className="w-4 h-4 text-[#9aa5b5] hidden sm:block" />
          <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#d4af37]/40 bg-[#0e1116] shrink-0">
            <SafeImage
              src={user.avatarUrl || IMAGES.emblem}
              alt={user.displayName}
              className="w-full h-full object-cover"
            />
          </div>
        </button>
      </div>
    </header>
  );
}
