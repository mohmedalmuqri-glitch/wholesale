import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Check, Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import type { CartItem, CartUnit, Product } from '@/types';
import { parseCommand, type ParsedItem } from '@/lib/assistantNlp';
import { useSpeechRecognition, useSpeechSynthesis } from '@/hooks/useSpeech';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  addedItems?: Array<{ name: string; qty: number; unit: CartUnit }>;
};

type AIAssistantProps = {
  open: boolean;
  onClose: () => void;
  products: Product[];
  cart: CartItem[];
  onAddToCart: (productId: string, unit: CartUnit, qty: number) => void;
};

const WELCOME = 'أهلاً وسهلاً بك في مول شعوب يا غالي! سمّ واطلب، ايش تحب أضيف لك اليوم؟';

const CONFIRMATIONS = [
  'ابشر يا طيّب، اضفت لك {items} للسلة. ايش كمان اضيف لك؟',
  'عيوني لك، تمت اضافة {items}. تحب ازيد لك شيء ثاني ولا نعتمد الطلب؟',
  'تمام يا غالي، {items} صارت في السلة. سمّ واطلب ايش بعد؟',
  'خلاص يا طيب، اضفت {items}. تريد شيء ثاني ولا نكمل؟',
];

function pickConfirmation(itemsText: string): string {
  const idx = Math.floor(Math.random() * CONFIRMATIONS.length);
  return CONFIRMATIONS[idx].replace('{items}', itemsText);
}

function formatAddedItems(items: ParsedItem[]): string {
  if (items.length === 1) {
    const item = items[0];
    const label = item.unit === 'half' ? 'نصف كرتون' : 'كرتون';
    if (item.qty === 1) {
      return `${label} ${item.product.name}`;
    }
    return `${item.qty} ${label} ${item.product.name}`;
  }
  return items
    .map((item) => {
      const label = item.unit === 'half' ? 'نصف كرتون' : 'كرتون';
      return `${item.qty} ${label} ${item.product.name}`;
    })
    .join(' و');
}

function generateAssistantReply(
  input: string,
  products: Product[],
  onAdd: (productId: string, unit: CartUnit, qty: number) => void
): { text: string; addedItems?: ChatMessage['addedItems'] } {
  const result = parseCommand(input, products);

  if (result.items.length === 0) {
    const suggestions = findSuggestions(input, products);
    if (suggestions.length > 0) {
      const names = suggestions.slice(0, 3).map((p) => p.name).join('، ');
      return {
        text: `ما لقيت هذا الصنف بالضبط يا غالي، لكن عندي متوفر: ${names}. تحب اضيف لك واحد منهم؟`,
      };
    }
    return {
      text: 'ما فهمت الصنف اللي تبيه يا غالي، ممكن تسميه لي بوضوح؟ اكتب او تكلم وانا اخدمك.',
    };
  }

  for (const item of result.items) {
    onAdd(item.product.id, item.unit, item.qty);
  }

  const itemsText = formatAddedItems(result.items);
  const reply = pickConfirmation(itemsText);

  return {
    text: reply,
    addedItems: result.items.map((item) => ({
      name: item.product.name,
      qty: item.qty,
      unit: item.unit,
    })),
  };
}

function findSuggestions(input: string, products: Product[]): Product[] {
  const normalized = input
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();

  if (!normalized || normalized.length < 2) return [];

  return products
    .filter((p) => {
      const name = p.name
        .replace(/[\u064B-\u0652]/g, '')
        .replace(/[إأآ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه');
      return name.includes(normalized) || normalized.includes(name);
    })
    .slice(0, 3);
}

let messageIdCounter = 0;
function nextId(): string {
  messageIdCounter += 1;
  return `msg-${messageIdCounter}`;
}

export function AIAssistant({ open, onClose, products, cart, onAddToCart }: AIAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { supported: sttSupported, listening, transcript, error: sttError, start, stop, setTranscript } = useSpeechRecognition();
  const { supported: ttsSupported, speaking, speak, stopSpeaking } = useSpeechSynthesis();

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{ id: nextId(), role: 'assistant', text: WELCOME }]);
      if (voiceEnabled) speak(WELCOME);
    }
  }, [open, messages.length, voiceEnabled, speak]);

  useEffect(() => {
    if (transcript) setInput(transcript);
  }, [transcript]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking]);

  useEffect(() => {
    if (!open) {
      stopSpeaking();
      stop();
      setTranscript('');
    }
  }, [open, stopSpeaking, stop, setTranscript]);

  const handleAddToCart = useCallback(
    (productId: string, unit: CartUnit, qty: number) => {
      onAddToCart(productId, unit, qty);
    },
    [onAddToCart]
  );

  const sendUserMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const userMsg: ChatMessage = { id: nextId(), role: 'user', text: trimmed };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setTranscript('');
      setThinking(true);

      window.setTimeout(() => {
        const reply = generateAssistantReply(trimmed, products, handleAddToCart);
        const assistantMsg: ChatMessage = {
          id: nextId(),
          role: 'assistant',
          text: reply.text,
          addedItems: reply.addedItems,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setThinking(false);
        if (voiceEnabled && ttsSupported) speak(reply.text);
      }, 500);
    },
    [products, handleAddToCart, voiceEnabled, ttsSupported, speak, setTranscript]
  );

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    sendUserMessage(input);
  };

  const handleMicToggle = () => {
    if (listening) {
      stop();
    } else {
      start();
    }
  };

  const handleVoiceToggle = () => {
    if (speaking) {
      stopSpeaking();
    }
    setVoiceEnabled((prev) => !prev);
  };

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white animate-fade-in" dir="rtl">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-sand-200 bg-gradient-to-l from-brand-700 to-brand-600 px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Bot size={22} />
          </span>
          <div>
            <p className="text-sm font-extrabold">المساعد الذكي</p>
            <p className="text-[11px] text-white/80">مساعد التسوق الذكي التفاعلي</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cartCount > 0 && (
            <span className="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-white/20 px-2 text-xs font-bold">
              {cartCount} في السلة
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto bg-sand-50 px-4 py-4">
        <div className="mx-auto max-w-md space-y-3">
          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-card ${
                  msg.role === 'user'
                    ? 'rounded-bl-md bg-white text-sand-800'
                    : 'rounded-br-md bg-brand-600 text-white'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-white/70">
                    <Sparkles size={12} />
                    مساعد شعوب
                  </div>
                )}
                <p>{msg.text}</p>
                {msg.addedItems && msg.addedItems.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-white/15 pt-2">
                    {msg.addedItems.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-xs font-bold text-white/90">
                        <Check size={14} className="text-green-300" />
                        {item.qty}× {item.name} ({item.unit === 'half' ? 'نصف كرتون' : 'كرتون'})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {thinking && (
            <div className="flex justify-end">
              <div className="flex items-center gap-1.5 rounded-2xl rounded-br-md bg-brand-600 px-4 py-3 shadow-card">
                <span className="h-2 w-2 animate-bounce rounded-full bg-white/60" style={{ animationDelay: '0ms' }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-white/60" style={{ animationDelay: '150ms' }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-white/60" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          {sttError && (
            <p className="text-center text-xs text-red-500">{sttError}</p>
          )}
          {!sttSupported && (
            <p className="text-center text-xs text-sand-400">
              المتصفح لا يدعم الإدخال الصوتي، يمكنك الكتابة مباشرة
            </p>
          )}
        </div>
      </div>

      {/* Quick suggestions */}
      {messages.length <= 1 && products.length > 0 && (
        <div className="border-t border-sand-200 bg-white px-4 py-2.5">
          <div className="mx-auto flex max-w-md gap-2 overflow-x-auto pb-1">
            {products.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => sendUserMessage(`اضف لي ${p.name}`)}
                className="shrink-0 rounded-full border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-bold text-sand-700 transition hover:border-brand-300 hover:text-brand-700"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input bar */}
      <form onSubmit={handleSubmit} className="border-t border-sand-200 bg-white px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md items-center gap-2">
          {sttSupported && (
            <button
              type="button"
              onClick={handleMicToggle}
              aria-label={listening ? 'إيقاف التسجيل' : 'تحدث'}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 ${
                listening
                  ? 'bg-red-500 text-white animate-pulse shadow-lg'
                  : 'bg-brand-50 text-brand-700 hover:bg-brand-100'
              }`}
            >
              {listening ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'استمع إليك...' : 'اكتب طلبك أو اضغط الميكروفون'}
            className="h-12 flex-1 rounded-full border border-sand-200 bg-sand-50 px-4 text-sm text-sand-800 outline-none transition-colors focus:border-brand-400 focus:bg-white"
          />
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label="تبديل الرد الصوتي"
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 ${
              voiceEnabled ? 'bg-brand-50 text-brand-700' : 'bg-sand-100 text-sand-400'
            }`}
          >
            <Volume2 size={20} />
          </button>
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="إرسال"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:bg-sand-300 active:scale-95"
          >
            <Send size={20} />
          </button>
        </div>
      </form>
    </div>
  );
}
