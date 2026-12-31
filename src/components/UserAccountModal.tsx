import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { User } from 'firebase/auth';
import {
  X,
  LogIn,
  UserPlus,
  LogOut,
  Bookmark,
  Clock,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Lock,
  User as UserIcon,
  Trash2,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  isVerifiedAdminUser,
  sendAccountPasswordReset,
  signInWithEmailAccount,
  signInWithGoogleAdmin,
  signOutAdmin,
  signUpWithEmailAccount,
} from '../firebase.ts';
import { clearWatchHistory } from '../utils/watchHistory.ts';

interface UserAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  favoritesCount: number;
  watchHistoryCount: number;
  onOpenFavorites: () => void;
  adminModeEnabled: boolean;
  onToggleAdminMode: () => void;
  onOpenAdminPanel: () => void;
}

export const UserAccountModal: React.FC<UserAccountModalProps> = ({
  isOpen,
  onClose,
  user,
  favoritesCount,
  watchHistoryCount,
  onOpenFavorites,
  adminModeEnabled,
  onToggleAdminMode,
  onOpenAdminPanel,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage(null);
    setPassword('');
  }, [isOpen, authTab]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isVerifiedAdmin = isVerifiedAdminUser(user);

  const handleGoogleSignIn = async () => {
    setStatusMessage(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogleAdmin();
      setStatusMessage({
        type: 'success',
        text: 'تم تسجيل الدخول بنجاح!',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    if (!email.trim() || !password) {
      setStatusMessage({
        type: 'error',
        text: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
      });
      return;
    }

    if (authTab === 'signup' && password.length < 6) {
      setStatusMessage({
        type: 'error',
        text: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
      });
      return;
    }

    setSubmitting(true);
    try {
      if (authTab === 'login') {
        await signInWithEmailAccount(email, password);
        setStatusMessage({ type: 'success', text: 'مرحباً بعودتك! تم تسجيل الدخول.' });
      } else {
        await signUpWithEmailAccount(displayName, email, password);
        setStatusMessage({ type: 'success', text: 'تم إنشاء حسابك وحفظ جلستك بنجاح.' });
      }
      setPassword('');
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    setStatusMessage(null);
    if (!email.trim()) {
      setStatusMessage({
        type: 'error',
        text: 'أدخل بريدك الإلكتروني أولاً ثم اضغط على استعادة كلمة المرور.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await sendAccountPasswordReset(email);
      setStatusMessage({
        type: 'success',
        text: 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني إن كان مسجلاً.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: formatFirebaseAuthError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setStatusMessage(null);
    try {
      await signOutAdmin();
      onClose();
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'تعذّر تسجيل الخروج حالياً. حاول مرة أخرى.',
      });
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-sky-950/45 backdrop-blur-xl p-3 sm:p-5 overflow-y-auto"
      dir="rtl"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="حساب المستخدم"
    >
      <div
        className="w-full max-w-md rounded-[28px] glass-modal-panel p-5 sm:p-6 space-y-5 my-auto text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/20 pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-white/18 border border-white/30 flex items-center justify-center shrink-0">
              {user ? (
                <UserIcon className="w-5 h-5 text-white" />
              ) : (
                <LogIn className="w-5 h-5 text-white" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-white truncate">
                {user ? 'حسابي في AniVerse' : 'تسجيل الدخول / إنشاء حساب'}
              </h2>
              <p className="text-[11px] text-white/80 truncate">
                {user
                  ? 'جلستك وقوائمك محفوظة بسرعة على جهازك'
                  : 'سجّل الدخول لمزامنة حسابك والانضمام لغرف Watch Party'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full glass-pill glass-pill-hover text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            aria-label="إغلاق نافذة الحساب"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Feedback Banner */}
        {statusMessage && (
          <div
            className={`p-3 rounded-2xl border text-xs font-bold flex items-start gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-white/20 border-white/50 text-white'
                : 'bg-sky-950/60 border-white/40 text-sky-100'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-white" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-sky-200" />
            )}
            <span className="leading-relaxed">{statusMessage.text}</span>
          </div>
        )}

        {user ? (
          /* Signed-in Profile View */
          <div className="space-y-4">
            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-white/12 border border-white/25">
              <div className="w-12 h-12 rounded-full overflow-hidden bg-white/20 border border-white/45 flex items-center justify-center shrink-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'المستخدم'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <UserIcon className="w-6 h-6 text-white" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-white truncate">
                  {user.displayName || user.email?.split('@')[0] || 'عضو AniVerse'}
                </div>
                <div className="text-xs text-white/80 truncate" dir="ltr">
                  {user.email}
                </div>
              </div>
            </div>

            {/* Personal Cached Lists (Zero Firestore Reads) */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFavorites();
                }}
                className="p-3 rounded-2xl bg-white/12 hover:bg-white/22 border border-white/25 text-right cursor-pointer transition-colors space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Bookmark className="w-4 h-4 text-sky-100" />
                  <span className="text-sm font-black tabular-nums whitespace-nowrap shrink-0">
                    {favoritesCount}
                  </span>
                </div>
                <div className="text-xs font-bold text-white">أضيفتي (المفضلة)</div>
                <div className="text-[10px] text-white/75">محفوظة محلياً فوراً</div>
              </button>

              <div className="p-3 rounded-2xl bg-white/12 border border-white/25 text-right space-y-1">
                <div className="flex items-center justify-between">
                  <Clock className="w-4 h-4 text-sky-100" />
                  <span className="text-sm font-black tabular-nums whitespace-nowrap shrink-0">
                    {watchHistoryCount}
                  </span>
                </div>
                <div className="text-xs font-bold text-white">سجل المشاهدة</div>
                <button
                  type="button"
                  onClick={() => {
                    clearWatchHistory();
                    setStatusMessage({
                      type: 'success',
                      text: 'تم مسح سجل المشاهدة المحلي.',
                    });
                  }}
                  disabled={watchHistoryCount === 0}
                  className="text-[10px] text-sky-100/90 hover:text-white disabled:opacity-45 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>مسح السجل</span>
                </button>
              </div>
            </div>

            {/* Verified Admin Mode Activation (Completely Hidden from Regular Users) */}
            {isVerifiedAdmin && (
              <div className="p-3.5 rounded-2xl bg-sky-950/45 border border-white/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-white shrink-0" />
                    <span className="text-xs font-black text-white">
                      وضع المشرف (خاص بالمالك)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleAdminMode}
                    className={`px-3 py-1 rounded-full text-[11px] font-black cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                      adminModeEnabled
                        ? 'bg-white text-[#1b3268] border-white'
                        : 'bg-white/15 hover:bg-white/25 text-white border-white/30'
                    }`}
                  >
                    {adminModeEnabled ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>

                {adminModeEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminPanel();
                    }}
                    className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-sky-50 text-[#1b3268] text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors shadow"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>فتح لوحة المشرف</span>
                  </button>
                )}
              </div>
            )}

            {/* Sign Out */}
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl glass-pill glass-pill-hover text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        ) : (
          /* Signed-out Sign-In / Sign-Up View */
          <div className="space-y-4">
            {/* Primary 1-click Google Sign-In */}
            <button
              type="button"
              disabled={googleLoading || submitting}
              onClick={() => {
                void handleGoogleSignIn();
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white hover:bg-sky-50 disabled:opacity-65 text-[#1b3268] font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors"
            >
              {googleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري فتح نافذة Google...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>المتابعة بحساب Google</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-3 text-[11px] text-white/75">
              <div className="flex-1 h-px bg-white/20" />
              <span>أو بالبريد الإلكتروني</span>
              <div className="flex-1 h-px bg-white/20" />
            </div>

            {/* Auth Mode Tabs */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-white/10 border border-white/20">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`min-h-[38px] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                  authTab === 'login'
                    ? 'bg-white text-[#1b3268] shadow'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>تسجيل الدخول</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('signup')}
                className={`min-h-[38px] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                  authTab === 'signup'
                    ? 'bg-white text-[#1b3268] shadow'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>إنشاء حساب</span>
              </button>
            </div>

            {/* Email / Password Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {authTab === 'signup' && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-white/70 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="الاسم المعروض"
                    maxLength={60}
                    className="w-full px-3.5 pr-10 py-2.5 rounded-xl bg-white/14 border border-white/25 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/60 focus:outline-none"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-white/70 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  className="w-full px-3.5 pr-10 py-2.5 rounded-xl bg-white/14 border border-white/25 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/60 focus:outline-none text-left"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-white/70 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                  className="w-full px-3.5 pr-10 py-2.5 rounded-xl bg-white/14 border border-white/25 focus:border-white text-xs sm:text-sm text-white placeholder:text-white/60 focus:outline-none text-left"
                />
              </div>

              {authTab === 'login' && (
                <div className="text-left">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      void handleResetPassword();
                    }}
                    className="text-[11px] font-semibold text-sky-100 hover:text-white cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl glass-pill glass-pill-hover disabled:opacity-60 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التنفيذ...</span>
                  </>
                ) : (
                  <span>{authTab === 'login' ? 'دخول بالبريد الإلكتروني' : 'إنشاء الحساب'}</span>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
