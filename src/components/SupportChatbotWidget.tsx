import {
  AlertCircle,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Language } from '../types/booking';
import {
  CHATBOT_DEFAULT_QUICK_REPLIES_BN,
  CHATBOT_DEFAULT_QUICK_REPLIES_EN,
} from '../utils/chatbotLogic';
import { ChatSpeedMode, ClientChatTurn } from '../utils/geminiChatHelpers';

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  isWelcome?: boolean;
  isStreaming?: boolean;
}

interface SupportChatbotWidgetProps {
  language: Language;
}

function getTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Safely renders lightweight **bold** emphasis using React elements (no innerHTML).
 */
function renderSafeChatText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function createWelcomeMessage(language: Language): ChatMessage {
  return {
    id: `welcome-${Date.now()}`,
    sender: 'bot',
    isWelcome: true,
    text:
      language === 'bn'
        ? 'নমস্কার! আমি সাগরিকা এক্সপ্রেস AI অ্যাসিস্ট্যান্ট। ১৫টি শহরের বাস রুট, ভাড়া, সিট বুকিং, PDF রসিদ, লাইভ GPS ট্র্যাকিং, লাগেজ ট্যাগ বা খাবার অর্ডার নিয়ে যেকোনো প্রশ্ন করুন!'
        : 'Namaskar! I am the Sagarika Express AI Travel Assistant. Ask me anything about our 15-city bus routes, fares, seat booking, PDF receipts, live GPS tracking, luggage tags, or onboard food!',
    time: getTimeLabel(),
  };
}

export function SupportChatbotWidget({ language }: SupportChatbotWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [speedMode, setSpeedMode] = useState<ChatSpeedMode>('fast');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(language),
  ]);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const quickReplies =
    language === 'bn'
      ? CHATBOT_DEFAULT_QUICK_REPLIES_BN
      : CHATBOT_DEFAULT_QUICK_REPLIES_EN;

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].isWelcome) {
        return [createWelcomeMessage(language)];
      }
      return prev;
    });
  }, [language]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, errorMessage]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleResetChat = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setErrorMessage(null);
    setLastFailedPrompt(null);
    setMessages([createWelcomeMessage(language)]);
  };

  const sendMessage = async (rawText: string, isRetry = false) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    setErrorMessage(null);
    setLastFailedPrompt(null);

    // Build clean multi-turn history excluding the static welcome greeting and any empty streaming stubs
    const priorHistory: ClientChatTurn[] = messages
      .filter((m) => !m.isWelcome && m.text.trim().length > 0 && !m.isStreaming)
      .map((m) => ({
        role: m.sender === 'user' ? 'user' : 'model',
        text: m.text,
      }));

    // If retrying the last user turn that failed, avoid duplicating the user bubble
    const historyToSend =
      isRetry &&
      priorHistory.length > 0 &&
      priorHistory[priorHistory.length - 1].role === 'user'
        ? priorHistory.slice(0, -1)
        : priorHistory;

    const userMsgId = `user-${Date.now()}`;
    const botMsgId = `bot-${Date.now() + 1}`;
    const nowTime = getTimeLabel();

    setMessages((prev) => {
      const base = isRetry ? prev.filter((m) => !m.isStreaming) : prev;
      const next: ChatMessage[] = [...base];
      if (!isRetry) {
        next.push({
          id: userMsgId,
          sender: 'user',
          text: trimmed,
          time: nowTime,
        });
      }
      next.push({
        id: botMsgId,
        sender: 'bot',
        text: '',
        time: nowTime,
        isStreaming: true,
      });
      return next;
    });

    if (!isRetry) {
      setInputValue('');
    }
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historyToSend,
          language,
          mode: speedMode,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: unknown;
        };
        const serverErr =
          typeof errPayload.error === 'string' && errPayload.error.trim()
            ? errPayload.error.trim()
            : `Chat service returned status ${response.status}. Please try again.`;
        throw new Error(serverErr);
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        throw new Error(
          'Backend API (/api/chat) is not active on this host. Deploy from GitHub to Netlify (so Netlify Functions run) and set GEMINI_API_KEY in Netlify Environment Variables.'
        );
      }
      if (!response.body || !contentType.includes('text/event-stream')) {
        const fallbackJson = (await response.json().catch(() => ({}))) as {
          reply?: unknown;
          error?: unknown;
        };
        if (typeof fallbackJson.error === 'string') {
          throw new Error(fallbackJson.error);
        }
        const replyText =
          typeof fallbackJson.reply === 'string' && fallbackJson.reply.trim()
            ? fallbackJson.reply.trim()
            : '';
        if (!replyText) {
          throw new Error('No reply received from assistant. Please try again.');
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? { ...m, text: replyText, isStreaming: false, time: getTimeLabel() }
              : m
          )
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          let parsed: { chunk?: unknown; done?: unknown; error?: unknown };
          try {
            parsed = JSON.parse(jsonStr) as {
              chunk?: unknown;
              done?: unknown;
              error?: unknown;
            };
          } catch {
            continue;
          }

          if (typeof parsed.error === 'string' && parsed.error.trim()) {
            streamError = parsed.error.trim();
            break;
          }

          if (typeof parsed.chunk === 'string' && parsed.chunk.length > 0) {
            accumulated += parsed.chunk;
            const snapshot = accumulated;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botMsgId ? { ...m, text: snapshot } : m
              )
            );
          }
        }

        if (streamError) break;
      }

      if (streamError) {
        throw new Error(streamError);
      }

      if (!accumulated.trim()) {
        throw new Error('Assistant returned an empty reply. Please try again.');
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? { ...m, text: accumulated.trim(), isStreaming: false, time: getTimeLabel() }
            : m
        )
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) => prev.filter((m) => m.id !== botMsgId));
        return;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach the AI assistant right now. Please try again.';
      setMessages((prev) =>
        prev.filter((m) => !(m.id === botMsgId && !m.text.trim()))
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === botMsgId ? { ...m, isStreaming: false } : m))
      );
      setErrorMessage(msg);
      setLastFailedPrompt(trimmed);
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(inputValue);
  };

  const hasConversation = messages.some((m) => !m.isWelcome);

  return (
    <div className="fixed bottom-5 right-5 z-40 no-print flex flex-col items-end">
      {isOpen && (
        <div
          role="dialog"
          aria-label="Sagarika Express AI travel assistant chat"
          data-testid="chatbot-panel"
          className="mb-3 w-[355px] sm:w-[395px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/10 border border-[#D4A039]/40 flex items-center justify-center shrink-0">
                <Sparkles className="w-4.5 h-4.5 text-[#E5B95C]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold leading-tight truncate">
                  {language === 'bn' ? 'সাগরিকা AI অ্যাসিস্ট্যান্ট' : 'Sagarika AI Assistant'}
                </h2>
                <p className="text-[11px] text-slate-300 flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">
                    {language === 'bn'
                      ? 'মাল্টি-টার্ন AI চ্যাট সাপোর্ট'
                      : 'Multi-Turn AI Travel Concierge'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {hasConversation && (
                <button
                  type="button"
                  onClick={handleResetChat}
                  title={language === 'bn' ? 'নতুন চ্যাট শুরু করুন' : 'Start new chat'}
                  aria-label="Start new chat"
                  data-testid="chatbot-reset-btn"
                  className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer text-slate-200 hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close support chat"
                data-testid="chatbot-close-btn"
                className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Response Mode Bar */}
          <div className="px-3.5 py-2 bg-[#F3F6FA] border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-600 font-medium">
              {language === 'bn' ? 'উত্তরের ধরন:' : 'Response mode:'}
            </span>
            <div
              role="group"
              aria-label="AI response speed mode"
              className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5"
            >
              <button
                type="button"
                onClick={() => setSpeedMode('standard')}
                data-testid="chatbot-mode-standard"
                aria-pressed={speedMode === 'standard'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  speedMode === 'standard'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{language === 'bn' ? 'স্মার্ট' : 'Smart'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpeedMode('fast')}
                data-testid="chatbot-mode-fast"
                aria-pressed={speedMode === 'fast'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  speedMode === 'fast'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Zap className="w-3 h-3" />
                <span>{language === 'bn' ? 'দ্রুত' : 'Fast'}</span>
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div
            data-testid="chatbot-messages"
            className="p-3.5 space-y-3 h-[330px] overflow-y-auto bg-[#F8FAFC]"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                data-testid={`chat-msg-${msg.sender}`}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                    msg.sender === 'user'
                      ? 'bg-[#0d4b5c] text-white rounded-br-xs'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-xs shadow-2xs'
                  }`}
                >
                  {msg.isStreaming && !msg.text ? (
                    <span
                      data-testid="chatbot-typing-indicator"
                      className="inline-flex items-center gap-1.5 text-slate-500 font-medium"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0d4b5c] animate-bounce" />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#0d4b5c] animate-bounce"
                        style={{ animationDelay: '120ms' }}
                      />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#0d4b5c] animate-bounce"
                        style={{ animationDelay: '240ms' }}
                      />
                      <span className="ml-1">
                        {language === 'bn' ? 'উত্তর তৈরি হচ্ছে...' : 'Thinking...'}
                      </span>
                    </span>
                  ) : (
                    renderSafeChatText(msg.text)
                  )}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1 font-mono">
                  {msg.time}
                </span>
              </div>
            ))}

            {errorMessage && (
              <div
                role="alert"
                data-testid="chatbot-error-banner"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex flex-col gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{errorMessage}</p>
                </div>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedPrompt, true)}
                    data-testid="chatbot-retry-btn"
                    className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-700 hover:bg-rose-800 text-white font-semibold transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{language === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
                  </button>
                )}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Starter Quick Prompts (shown cleanly when starting a conversation) */}
          {!hasConversation && (
            <div className="px-3.5 py-2.5 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
              {quickReplies.slice(0, 4).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => void sendMessage(prompt)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-[#0d4b5c] bg-[#F3F6FA] hover:bg-slate-200/70 border border-slate-200 rounded-md transition-colors cursor-pointer text-left disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <label htmlFor="chatbot-message-input" className="sr-only">
              Type your question
            </label>
            <input
              ref={inputRef}
              id="chatbot-message-input"
              data-testid="chatbot-input"
              type="text"
              maxLength={1500}
              disabled={isStreaming}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'আপনার প্রশ্ন লিখুন (বাংলা / English)...'
                  : 'Ask about routes, fares, GPS, food...'
              }
              className="flex-1 h-10 px-3 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:border-[#0d4b5c] focus:bg-white outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              data-testid="chatbot-send-btn"
              disabled={isStreaming || !inputValue.trim()}
              aria-label="Send message"
              className="w-10 h-10 rounded-lg bg-[#0d4b5c] hover:bg-[#0a3a48] disabled:opacity-50 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        data-testid="chatbot-toggle-btn"
        aria-expanded={isOpen}
        aria-label="Open Sagarika Express AI travel assistant chat"
        className="ml-auto inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#0B1F3A] hover:bg-[#132d50] text-white text-xs sm:text-sm font-bold shadow-lg shadow-slate-900/25 border border-[#D4A039]/40 transition-colors cursor-pointer"
      >
        <MessageCircle className="w-4 h-4 text-[#E5B95C] shrink-0" />
        <span>{language === 'bn' ? 'AI চ্যাট সাপোর্ট' : 'AI Help Chat'}</span>
      </button>
    </div>
  );
}
