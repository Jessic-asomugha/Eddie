import React, { useEffect, useId, useState } from 'react';
import { Loader2, MessageCircleHeart } from 'lucide-react';
import { answerCheckIn, loadCheckIn } from '../services/backendApi';

interface CheckInPromptProps {
  authToken: string;
  onOpenJourney?: () => void;
  onAnswered?: () => void;
}

const QUESTIONS: Record<string, string> = {
  day: 'How did today go?',
  week: 'How did this week go?',
  'two-weeks': 'How have the last two weeks gone?',
};

export const CheckInPrompt: React.FC<CheckInPromptProps> = ({
  authToken,
  onOpenJourney,
  onAnswered,
}) => {
  const fieldId = useId();
  const [frequency, setFrequency] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadCheckIn(authToken)
      .then((status) => {
        if (active && status.due) setFrequency(status.frequency);
      })
      .catch(() => {
        // A missed check-in prompt is not worth an error on every screen.
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  if (!frequency) return null;

  const answer = async (action: 'note' | 'skip' | 'snooze') => {
    if (action === 'note' && !text.trim()) {
      setError('Write a few words, or tap Skip.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await answerCheckIn(authToken, action, action === 'note' ? text.trim() : '');
      setFrequency(null);
      onAnswered?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Eddie couldn’t save this.');
    } finally {
      setBusy(false);
    }
  };

  const buttonBase =
    'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap';
  return (
    <section
      aria-label="Check-in"
      className="max-w-[980px] mx-auto mt-6 px-4 sm:px-8"
    >
      <div className="rounded-2xl border border-[#BFDCD8] dark:border-[#24504D] bg-[#EEF6F4] dark:bg-[#132322] p-5 space-y-3">
        <div className="flex items-start gap-3">
          <MessageCircleHeart className="w-5 h-5 mt-0.5 shrink-0 text-[#0F5C5B] dark:text-[#4AD2C5]" />
          <div>
            <h2 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              Check-in: {QUESTIONS[frequency] ?? 'How is it going?'}
            </h2>
            <p className="text-xs text-[#4B5858] dark:text-[#A3B1B1]">
              A line or two is plenty. It goes into your Digital Journey.
            </p>
          </div>
        </div>
        <div>
          <label
            htmlFor={fieldId}
            className="block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1"
          >
            What did you work on or learn?
          </label>
          <textarea
            id={fieldId}
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="e.g. Finished the README for my tracker project"
            className="w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] placeholder:text-[#9AA6A6] dark:placeholder:text-[#5F6F6F] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none"
          />
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('note')}
            className={`${buttonBase} bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5]`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save note
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('snooze')}
            className={`${buttonBase} border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727]`}
          >
            Later
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('skip')}
            className={`${buttonBase} text-[#4B5858] dark:text-[#A3B1B1] hover:underline`}
          >
            Skip
          </button>
          {onOpenJourney && (
            <button
              type="button"
              onClick={onOpenJourney}
              className={`${buttonBase} ml-auto text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline`}
            >
              Open Digital Journey
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
