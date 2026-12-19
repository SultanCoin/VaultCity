import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Landmark,
  Swords,
  ShieldAlert,
  Ticket,
  ScrollText,
  Crown,
  ShieldCheck,
} from 'lucide-react';
import { auth, authFetch, logOutUser, signInWithGoogle, testConnection } from './lib/firebase.ts';
import {
  acceptHunterQuest,
  adjustDepartmentBalance,
  awardCircusPrize,
  bootstrapUserAccount,
  clearWalletDisputeFlag,
  createCircusEvent,
  createHunterQuest,
  ensureSystemDefaults,
  executeMonthlySettlement,
  fetchAdminRequests,
  fetchAuditLogs,
  fetchDisputes,
  fetchLedgerEntries,
  fetchRatesAndSettings,
  fetchSettlementRuns,
  fetchUsersDirectory,
  fetchWallets,
  fetchWorldData,
  fileDispute,
  purchaseCircusTicket,
  recordPoliceCase,
  resolveDispute,
  reviewAdminRequest,
  reviewHunterQuest,
  revokeAdminRole,
  rollbackSettlementRun,
  saveExchangeRatesAndSettings,
  submitAdminRequest,
  submitQuestProof,
  toggleUserFreeze,
  transferCcBetweenUsers,
  updateOwnProfile,
} from './lib/bankService.ts';
import { checkRateLimit } from './lib/rateLimit.ts';
import { playFxSound } from './lib/fxAudio.ts';
import { canAccessAdminCockpit, canAccessOwnerCockpit } from './lib/rbac.ts';
import type {
  AdminRequest,
  AuditLog,
  BankSettings,
  CircusEvent,
  CircusTicket,
  Department,
  Dispute,
  ExchangeRate,
  HunterQuest,
  LedgerEntry,
  PoliceCase,
  SettlementRun,
  UserProfile,
  Wallet,
} from './types/bank.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SignInView } from './components/SignInView.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { TopBar, type AppView } from './components/TopBar.tsx';
import { AccountModal } from './components/AccountModal.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GuildWorld } from './components/GuildWorld.tsx';
import { PoliceWorld } from './components/PoliceWorld.tsx';
import { CircusWorld } from './components/CircusWorld.tsx';
import { LedgerView } from './components/LedgerView.tsx';
import { DisputesView } from './components/DisputesView.tsx';
import { AdminCockpit } from './components/AdminCockpit.tsx';
import { OwnerCockpit } from './components/OwnerCockpit.tsx';

function CityBankApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isServerOwner, setIsServerOwner] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('dashboard');

  const [fxEnabled, setFxEnabled] = useState(() => localStorage.getItem('cb_fx') !== 'off');
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('cb_snd') === 'on');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [settings, setSettings] = useState<BankSettings>({
    transferTaxPercent: 2,
    negativePPolicy: 'BLOCK_TO_DEBT',
    seeded: false,
    updatedBy: 'system',
  });
  const [adminRequests, setAdminRequests] = useState<AdminRequest[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settlementRuns, setSettlementRuns] = useState<SettlementRun[]>([]);
  const [quests, setQuests] = useState<HunterQuest[]>([]);
  const [cases, setCases] = useState<PoliceCase[]>([]);
  const [events, setEvents] = useState<CircusEvent[]>([]);
  const [tickets, setTickets] = useState<CircusTicket[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const toggleFx = () => {
    setFxEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('cb_fx', next ? 'on' : 'off');
      return next;
    });
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('cb_snd', next ? 'on' : 'off');
      return next;
    });
  };

  const refreshAllData = useCallback(async (profile: UserProfile, serverOwnerFlag: boolean) => {
    setLoadingData(true);
    try {
      const [dir, wals, rs, reqs, ldg, dsp, aud, runs, world] = await Promise.all([
        fetchUsersDirectory(),
        fetchWallets(),
        fetchRatesAndSettings(),
        fetchAdminRequests(profile, serverOwnerFlag),
        fetchLedgerEntries(profile, serverOwnerFlag),
        fetchDisputes(profile, serverOwnerFlag),
        fetchAuditLogs(serverOwnerFlag),
        fetchSettlementRuns(),
        fetchWorldData(profile, serverOwnerFlag),
      ]);
      setUsers(dir);
      setWallets(wals);
      setRates(rs.rates);
      setSettings(rs.settings);
      setAdminRequests(reqs);
      setLedger(ldg);
      setDisputes(dsp);
      setAuditLogs(aud);
      setSettlementRuns(runs);
      setQuests(world.quests);
      setCases(world.cases);
      setEvents(world.events);
      setTickets(world.tickets);

      const meProfile = dir.find((u) => u.uid === profile.uid);
      if (meProfile) setUser(meProfile);
      const meWallet = wals.find((w) => w.uid === profile.uid);
      if (meWallet) setWallet(meWallet);
    } catch (err) {
      console.error('Failed loading CITY BANK data:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setAuthError(null);
      if (!fbUser) {
        setUser(null);
        setIsServerOwner(false);
        setWallet(null);
        setActiveView('dashboard');
        setAuthReady(true);
        return;
      }
      try {
        // 1. Always bootstrap new account strictly as citizen
        const res = await bootstrapUserAccount(fbUser);

        // 2. Ask the backend (OWNER_EMAIL secret) whether this verified ID token is the owner (fail-closed)
        let serverOwner = false;
        try {
          const sessionRes = await authFetch('/api/auth/session');
          if (sessionRes.ok) {
            const sessionData = (await sessionRes.json()) as { isOwner?: boolean };
            serverOwner = Boolean(sessionData.isOwner);
          }
        } catch {
          serverOwner = false;
        }

        setIsServerOwner(serverOwner);
        setUser(res.profile);
        setWallet(res.wallet);
        setShowOnboarding(res.isFirstLogin || !res.profile.profileCompleted);

        if (serverOwner) {
          await ensureSystemDefaults(fbUser.uid);
        }
        await refreshAllData(res.profile, serverOwner);
      } catch (err) {
        console.error('Account bootstrap error:', err);
        setIsServerOwner(false);
        setAuthError('تعذر تهيئة حسابك في قاعدة البيانات. يرجى المحاولة مجدداً.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [refreshAllData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      playFxSound('confirm', soundEnabled);
    } catch (err) {
      setAuthError(err instanceof Error ? 'فشل تسجيل الدخول بحساب Google. تأكد من السماح بالنوافذ المنبثقة.' : 'فشل تسجيل الدخول.');
      playFxSound('error', soundEnabled);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#060709] text-[#e8ecf2] flex flex-col items-center justify-center gap-4" dir="rtl">
        <div className="w-10 h-10 rounded-full border-2 border-[#d4af37]/30 border-t-[#10e88a] animate-spin" />
        <p className="text-sm text-[#9aa5b5]">جارٍ الاتصال بمصرف مدينة الأنمي...</p>
      </div>
    );
  }

  if (!user || !wallet) {
    return <SignInView onSignIn={handleSignIn} error={authError} />;
  }

  const mobileTabs: Array<{ id: AppView; label: string; icon: typeof Landmark }> = [
    { id: 'dashboard', label: 'المركزية', icon: Landmark },
    { id: 'guild', label: 'النقابة', icon: Swords },
    { id: 'police', label: 'الشرطة', icon: ShieldAlert },
    { id: 'circus', label: 'السيرك', icon: Ticket },
    { id: 'ledger', label: 'السجل', icon: ScrollText },
  ];
  if (canAccessOwnerCockpit(isServerOwner, user)) {
    mobileTabs[4] = { id: 'owner', label: 'المالك', icon: Crown };
  } else if (canAccessAdminCockpit(isServerOwner, user)) {
    mobileTabs[4] = { id: 'admin', label: 'المسؤول', icon: ShieldCheck };
  }

  return (
    <div className={`min-h-screen bg-[#060709] text-[#e8ecf2] flex flex-col ${fxEnabled ? 'fx-enabled' : ''}`} dir="rtl">
      <TopBar
        user={user}
        wallet={wallet}
        isServerOwner={isServerOwner}
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenAccount={() => setShowAccount(true)}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-12">
        {loadingData && wallets.length === 0 ? (
          <div className="space-y-4">
            <div className="h-52 rounded-3xl bg-white/[0.03] animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="h-48 rounded-2xl bg-white/[0.03] animate-pulse" />
              <div className="h-48 rounded-2xl bg-white/[0.03] animate-pulse" />
              <div className="h-48 rounded-2xl bg-white/[0.03] animate-pulse" />
            </div>
          </div>
        ) : activeView === 'dashboard' ? (
          <DashboardView
            user={user}
            wallet={wallet}
            wallets={wallets}
            rates={rates}
            settings={settings}
            ledger={ledger}
            onNavigate={setActiveView}
            onTransfer={async (recipientUid, amount, reason) => {
              const rl = checkRateLimit(`trf:${user.uid}`, 5, 60_000);
              if (!rl.allowed) {
                throw new Error('لقد تجاوزت حد التحويلات السريعة. انتظر لحظات وحاول مجدداً.');
              }
              await transferCcBetweenUsers({
                sender: user,
                recipientUid,
                amount,
                reason,
                taxPercent: settings.transferTaxPercent,
              });
              playFxSound('coin', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : activeView === 'guild' ? (
          <GuildWorld
            user={user}
            wallet={wallet}
            isServerOwner={isServerOwner}
            quests={quests}
            onCreateQuest={async (data) => {
              await createHunterQuest(user, data);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onAcceptQuest={async (quest) => {
              await acceptHunterQuest(user, quest);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onSubmitProof={async (quest, proof) => {
              await submitQuestProof(user, quest, proof);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onReviewQuest={async (quest, approve) => {
              await reviewHunterQuest(user, quest, approve, isServerOwner);
              playFxSound(approve ? 'coin' : 'error', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : activeView === 'police' ? (
          <PoliceWorld
            user={user}
            wallet={wallet}
            isServerOwner={isServerOwner}
            wallets={wallets}
            cases={cases}
            settings={settings}
            onRecordCase={async (params) => {
              const res = await recordPoliceCase({
                actor: user,
                ...params,
                negativePPolicy: settings.negativePPolicy,
                isOwner: isServerOwner,
              });
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
              return res;
            }}
          />
        ) : activeView === 'circus' ? (
          <CircusWorld
            user={user}
            wallet={wallet}
            isServerOwner={isServerOwner}
            wallets={wallets}
            events={events}
            tickets={tickets}
            onCreateEvent={async (data) => {
              await createCircusEvent(user, data);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onBuyTicket={async (ev) => {
              const rl = checkRateLimit(`tkt:${user.uid}`, 5, 60_000);
              if (!rl.allowed) throw new Error('يرجى الانتظار قليلاً قبل حجز تذكرة أخرى.');
              await purchaseCircusTicket(user, ev, isServerOwner);
              playFxSound('coin', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onAwardPrize={async (ev, winner, amountA, reason) => {
              await awardCircusPrize(user, ev, winner, amountA, reason, isServerOwner);
              playFxSound('coin', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : activeView === 'ledger' ? (
          <LedgerView
            user={user}
            entries={ledger}
            onFileDispute={async (entry, reason) => {
              const rl = checkRateLimit(`dsp:${user.uid}`, 3, 60_000);
              if (!rl.allowed) throw new Error('تم إرسال عدة اعتراضات بسرعة. حاول بعد دقيقة.');
              await fileDispute(user, entry, reason);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : activeView === 'disputes' ? (
          <DisputesView
            user={user}
            isServerOwner={isServerOwner}
            disputes={disputes}
            onResolveDispute={async (dispute, status, note) => {
              await resolveDispute(user, dispute, status, note, isServerOwner);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : activeView === 'admin' ? (
          <AdminCockpit
            user={user}
            isServerOwner={isServerOwner}
            wallets={wallets}
            ledger={ledger}
            disputes={disputes}
            settings={settings}
            onAdjust={async (params) => {
              const res = await adjustDepartmentBalance({
                actor: user,
                ...params,
                negativePPolicy: settings.negativePPolicy,
                isOwner: isServerOwner,
              });
              playFxSound('coin', soundEnabled);
              await refreshAllData(user, isServerOwner);
              return res;
            }}
            onResolveDispute={async (dispute, status, note) => {
              await resolveDispute(user, dispute, status, note, isServerOwner);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        ) : (
          <OwnerCockpit
            user={user}
            isServerOwner={isServerOwner}
            users={users}
            wallets={wallets}
            adminRequests={adminRequests}
            rates={rates}
            settings={settings}
            settlementRuns={settlementRuns}
            auditLogs={auditLogs}
            onReviewRequest={async (req, decision, dept, note) => {
              await reviewAdminRequest(user, req, decision, dept, note);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onRevokeAdmin={async (target, reason) => {
              await revokeAdminRole(user, target, reason);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onToggleFreeze={async (target, freeze, reason) => {
              await toggleUserFreeze(user, target, freeze, reason);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onClearDispute={async (uid, name) => {
              await clearWalletDisputeFlag(user, uid, name);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onSaveRates={async (newRates, newSettings) => {
              await saveExchangeRatesAndSettings(user, newRates, newSettings);
              playFxSound('confirm', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onExecuteSettlement={async (monthKey, policy) => {
              await executeMonthlySettlement(user, monthKey, policy, wallets, rates);
              playFxSound('coin', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
            onRollbackSettlement={async (run, reason) => {
              await rollbackSettlementRun(user, run, reason);
              playFxSound('stamp', soundEnabled);
              await refreshAllData(user, isServerOwner);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Navigation (Compact thumb-zone height) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#060709]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center"
        aria-label="التنقل السفلي"
      >
        {mobileTabs.map((item) => {
          const active = activeView === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[#10e88a]' : 'text-[#9aa5b5]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {showOnboarding && (
        <OnboardingModal
          user={user}
          onComplete={async (name, avatarUrl) => {
            await updateOwnProfile(user.uid, name, avatarUrl, true);
            setUser((u) => (u ? { ...u, displayName: name, avatarUrl, profileCompleted: true } : u));
            setShowOnboarding(false);
            playFxSound('confirm', soundEnabled);
          }}
          onSkip={async () => {
            await updateOwnProfile(user.uid, user.displayName, user.avatarUrl, true);
            setUser((u) => (u ? { ...u, profileCompleted: true } : u));
            setShowOnboarding(false);
          }}
        />
      )}

      {showAccount && (
        <AccountModal
          user={user}
          isServerOwner={isServerOwner}
          fxEnabled={fxEnabled}
          soundEnabled={soundEnabled}
          onToggleFx={toggleFx}
          onToggleSound={toggleSound}
          onSaveProfile={async (name, avatarUrl) => {
            await updateOwnProfile(user.uid, name, avatarUrl, true);
            await refreshAllData(user, isServerOwner);
            playFxSound('confirm', soundEnabled);
          }}
          onSubmitAdminRequest={async (dept: Department, motivation: string) => {
            const rl = checkRateLimit(`admreq:${user.uid}`, 2, 60_000);
            if (!rl.allowed) throw new Error('تم إرسال طلب مسبقاً. انتظر قليلاً.');
            await submitAdminRequest(user, dept, motivation);
            await refreshAllData(user, isServerOwner);
            playFxSound('stamp', soundEnabled);
          }}
          onLogout={async () => {
            setShowAccount(false);
            setIsServerOwner(false);
            await logOutUser();
          }}
          onClose={() => setShowAccount(false)}
          onOpenDisputes={() => setActiveView('disputes')}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CityBankApp />
    </ErrorBoundary>
  );
}
