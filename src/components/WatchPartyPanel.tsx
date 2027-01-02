import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  Copy,
  Check,
  Send,
  Crown,
  LogOut,
  Share2,
  AlertTriangle,
  Clock,
  RefreshCw,
  CheckCircle2,
  MessageSquare,
  Power,
} from 'lucide-react';
import {
  buildWatchPartyShareUrl,
  formatTimestampMMSS,
  isWatchPartySyncSignal,
  parseTimestampMMSS,
  sendWatchPartyMessage,
  WatchPartyMessage,
  WatchPartyParticipant,
  WatchPartyRoom,
  WatchPartyServerEngine,
} from '../utils/watchParty.ts';

interface WatchPartyPanelProps {
  room: WatchPartyRoom;
  participants: WatchPartyParticipant[];
  messages: WatchPartyMessage[];
  currentUserId: string | null;
  activeEngine: WatchPartyServerEngine;
  localCurrentTime: number;
  currentEpisodeId: string;
  waitingParticipantNames?: string[];
  isLocalOffline?: boolean;
  onBroadcastManualTime: (seconds: number, label: string) => Promise<void>;
  onOpenSameEpisode: () => void;
  onLeaveRoom: () => void;
  onEndRoom: () => void;
}

export const WatchPartyPanel: React.FC<WatchPartyPanelProps> = ({
  room,
  participants,
  messages,
  currentUserId,
  activeEngine,
  localCurrentTime,
  currentEpisodeId,
  waitingParticipantNames = [],
  isLocalOffline = false,
  onBroadcastManualTime,
  onOpenSameEpisode,
  onLeaveRoom,
  onEndRoom,
}) => {
  const isHost = Boolean(currentUserId && room.hostUid === currentUserId);
  const isIframeEngine = activeEngine === 'nexstream' || activeEngine === 'embed';
  const isSameEpisode = room.episodeId === currentEpisodeId;

  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedTime, setCopiedTime] = useState<boolean>(false);
  const [manualInput, setManualInput] = useState<string>('');
  const [showManualForm, setShowManualForm] = useState<boolean>(false);
  const [syncSending, setSyncSending] = useState<boolean>(false);
  const [chatText, setChatText] = useState<string>('');
  const [chatSending, setChatSending] = useState<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const visibleMessages = messages.filter((m) => !isWatchPartySyncSignal(m.text));

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [visibleMessages.length]);

  const copyText = async (value: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
      window.setTimeout(() => setter(false), 2000);
    } catch {
      // Fallback ignored cleanly inside restricted sandboxes
    }
  };

  const handleSendManualSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseTimestampMMSS(manualInput);
    const seconds = parsed !== null ? parsed : Math.max(0, localCurrentTime);
    const label = formatTimestampMMSS(seconds);
    setSyncSending(true);
    try {
      await onBroadcastManualTime(seconds, label);
      setManualInput(label);
      setShowManualForm(false);
    } finally {
      setSyncSending(false);
    }
  };

  const handleQuickBroadcastLocal = async () => {
    const label = formatTimestampMMSS(localCurrentTime);
    setSyncSending(true);
    try {
      await onBroadcastManualTime(localCurrentTime, label);
      setManualInput(label);
    } finally {
      setSyncSending(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || chatSending) return;
    setChatSending(true);
    setChatText('');
    try {
      await sendWatchPartyMessage(room.roomCode, trimmed, 'chat');
    } finally {
      setChatSending(false);
    }
  };

  return (
    <div
      className="w-full glass-indigo-panel border-x-0 border-b-0 p-3 sm:p-5 space-y-4 text-white"
      dir="rtl"
    >
      {/* Room Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/20">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 border border-white/30 text-white text-xs font-black">
            <Users className="w-4 h-4 text-sky-100" />
            <span>Watch Party</span>
          </div>

          <button
            type="button"
            onClick={() => copyText(room.roomCode, setCopiedCode)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl glass-pill glass-pill-hover text-xs font-mono font-black tracking-[0.2em] text-white cursor-pointer transition-colors"
            title="اضغط لنسخ كود الغرفة"
            dir="ltr"
          >
            <span>{room.roomCode}</span>
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-sky-100" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-white/75" />
            )}
          </button>

          <button
            type="button"
            onClick={() => copyText(buildWatchPartyShareUrl(room.roomCode), setCopiedLink)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-pill glass-pill-hover text-[11px] font-bold text-white cursor-pointer transition-colors"
            title="نسخ رابط الدعوة المباشر"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-sky-100" />
                <span className="text-sky-100">تم نسخ الرابط</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-sky-200" />
                <span>مشاركة الرابط</span>
              </>
            )}
          </button>

          {isHost ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 border border-white/30 text-[10px] font-bold text-white">
              <Crown className="w-3 h-3 text-sky-100" />
              <span>أنت المضيف (تتحكم بالحلقة للجميع)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 border border-white/25 text-[10px] font-bold text-sky-50">
              <span>المضيف: {room.hostName}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isHost && (
            <button
              type="button"
              onClick={onEndRoom}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-pill glass-pill-hover text-[11px] font-bold text-white cursor-pointer transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              <span>إنهاء الغرفة</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLeaveRoom}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-pill glass-pill-hover text-[11px] font-bold text-white cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>مغادرة</span>
          </button>
        </div>
      </div>

      {/* Waiting / Reconnecting Sync Banner */}
      {(isLocalOffline || waitingParticipantNames.length > 0) && (
        <div className="rounded-2xl bg-amber-500/20 border border-amber-300/40 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-50">
          <RefreshCw className="w-4 h-4 text-amber-200 animate-spin shrink-0" />
          <span>
            {isLocalOffline
              ? 'انقطع الاتصال بالإنترنت — تم إيقاف العرض مؤقتاً حتى تعود المزامنة.'
              : `تم إيقاف العرض مؤقتاً في انتظار مزامنة: ${waitingParticipantNames.join('، ')}`}
          </span>
        </div>
      )}

      {/* Sync Mode Status Card */}
      {isIframeEngine ? (
        <div className="rounded-2xl glass-azure-panel p-3.5 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-sky-100 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs leading-relaxed">
              <div className="font-black text-white">
                تنبيه مهم: المتصفح يمنع التحكم التلقائي داخل مشغّل {activeEngine === 'nexstream' ? 'NexStream' : 'Google Drive Preview'} (iframe)
              </div>
              <p className="text-sky-50/90">
                بسبب قيود أمان المتصفح مع إطارات الفيديو الخارجية، لا يمكن تشغيل أو إيقاف أو تقديم الفيديو تلقائياً.
                استخدم أزرار المزامنة اليدوية بالأسفل، أو بدّل إلى سيرفر <strong className="text-white">Google Drive المباشر</strong> لتفعيل المزامنة التلقائية.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Manual Time Sync Button */}
            <button
              type="button"
              onClick={() => {
                if (isHost) {
                  setShowManualForm((prev) => !prev);
                  setManualInput(room.manualTimestampText || formatTimestampMMSS(localCurrentTime));
                } else {
                  copyText(room.manualTimestampText || '00:00', setCopiedTime);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {isHost
                  ? 'مزامنة الوقت يدوياً'
                  : copiedTime
                  ? `تم نسخ الوقت (${room.manualTimestampText || '00:00'})`
                  : `مزامنة الوقت يدوياً (${room.manualTimestampText || '00:00'})`}
              </span>
            </button>

            {/* Open Same Episode Button */}
            <button
              type="button"
              onClick={onOpenSameEpisode}
              className={`px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors ${
                isSameEpisode
                  ? 'glass-pill glass-pill-hover text-white'
                  : 'bg-white hover:bg-sky-50 text-[#1b3268] border-white shadow'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isSameEpisode ? 'إعادة فتح نفس الحلقة' : 'فتح نفس الحلقة'}</span>
            </button>

            {room.manualTimestampText && (
              <span className="text-[11px] font-mono text-white glass-pill px-2.5 py-1.5 rounded-xl">
                الوقت المتفق عليه: <strong dir="ltr">{room.manualTimestampText}</strong>
              </span>
            )}
          </div>

          {isHost && showManualForm && (
            <form
              onSubmit={handleSendManualSync}
              className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/20"
            >
              <input
                type="text"
                dir="ltr"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value.slice(0, 12))}
                placeholder="12:30"
                className="w-28 px-3 py-1.5 rounded-xl glass-pill text-xs font-mono text-white text-center focus:outline-none focus:border-white"
              />
              <button
                type="submit"
                disabled={syncSending}
                className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-sky-50 text-[#1b3268] font-black text-xs cursor-pointer shadow-sm"
              >
                {syncSending ? 'جاري الإرسال...' : 'إرسال الوقت للمشاهدين'}
              </button>
              <span className="text-[11px] text-sky-50/85">
                أدخل الدقيقة:الثانية (مثل 08:45) ليقفز الجميع إليها معاً.
              </span>
            </form>
          )}
        </div>
      ) : (
        <div className="rounded-2xl glass-azure-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-white">
            <CheckCircle2 className="w-4 h-4 text-sky-100 shrink-0" />
            <span>
              <strong>مزامنة تلقائية مفعّلة (Google Drive):</strong>{' '}
              {isHost
                ? 'تشغيلك وإيقافك وتقديمك للحلقة ينعكس فوراً لدى جميع المشاركين.'
                : 'يتم ضبط تشغيل/إيقاف/وقت الحلقة تلقائياً حسب المضيف.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isHost && (
              <button
                type="button"
                onClick={handleQuickBroadcastLocal}
                disabled={syncSending}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-50 text-[#1b3268] font-bold text-[11px] flex items-center gap-1 cursor-pointer shadow-sm"
              >
                <Clock className="w-3 h-3" />
                <span>بث توقيتي الآن ({formatTimestampMMSS(localCurrentTime)})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSameEpisode}
              className="px-2.5 py-1 rounded-lg glass-pill glass-pill-hover text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>فتح نفس الحلقة</span>
            </button>
          </div>
        </div>
      )}

      {/* Room Details + Participants + Live Chat Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Participants Column */}
        <div className="rounded-2xl bg-white/10 border border-white/20 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-white pb-2 border-b border-white/15">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-100" />
              <span>المشاركون ({participants.length})</span>
            </span>
            <span className="text-[10px] font-mono text-sky-100/80 whitespace-nowrap shrink-0">
              م{room.seasonNumber} · ح{room.episodeNumber}
            </span>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
            {participants.length === 0 ? (
              <div className="text-[11px] text-sky-100/75 py-4 text-center">جاري تحديث القائمة...</div>
            ) : (
              participants.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/12 border border-white/15 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                    <span className="font-bold text-white truncate">{p.displayName}</span>
                    {p.userId === currentUserId && (
                      <span className="text-[10px] text-sky-100/75 shrink-0">(أنت)</span>
                    )}
                  </div>
                  {p.isHost && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-100 font-bold shrink-0">
                      <Crown className="w-3 h-3" />
                      <span>مضيف</span>
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live Chat Column */}
        <div className="lg:col-span-2 rounded-2xl bg-white/10 border border-white/20 p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-white pb-2 border-b border-white/15">
            <span className="flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-sky-100" />
              <span>دردشة الغرفة المباشرة</span>
            </span>
            <span className="text-[10px] text-sky-100/80 truncate max-w-[200px]">
              {room.seriesTitle} — {room.episodeTitle}
            </span>
          </div>

          <div className="flex-1 min-h-[140px] max-h-48 overflow-y-auto space-y-1.5 px-1">
            {visibleMessages.length === 0 ? (
              <div className="text-[11px] text-sky-100/75 py-6 text-center">
                لا توجد رسائل بعد. ابدأ الدردشة مع أصدقائك أثناء المشاهدة!
              </div>
            ) : (
              visibleMessages.map((m) =>
                m.kind === 'system' ? (
                  <div
                    key={m.messageId}
                    className="text-center text-[10px] text-white bg-white/15 border border-white/25 rounded-xl px-2.5 py-1"
                  >
                    {m.text}
                  </div>
                ) : (
                  <div
                    key={m.messageId}
                    className={`flex flex-col text-xs rounded-xl px-3 py-1.5 border max-w-[90%] ${
                      m.senderUid === currentUserId
                        ? 'bg-white/25 border-white/45 mr-auto'
                        : 'bg-white/12 border-white/20 ml-auto'
                    }`}
                  >
                    <span className="text-[10px] font-bold text-sky-100 mb-0.5">
                      {m.senderName}
                    </span>
                    <span className="text-white leading-snug break-words">{m.text}</span>
                  </div>
                )
              )
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value.slice(0, 400))}
              placeholder="اكتب رسالة للمشاهدين..."
              maxLength={400}
              className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-white/12 border border-white/25 focus:border-white text-xs text-white placeholder:text-sky-100/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatText.trim() || chatSending}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-sky-50 disabled:bg-white/20 disabled:text-white/50 text-[#1b3268] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>إرسال</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
