import React, { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { JobApplication } from '../types/eddie';

interface ApplicationEmailProps {
  app: JobApplication;
  isEditing: boolean;
  onChange: (updated: JobApplication) => void;
}

const inputClass =
  'w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3.5 py-2.5 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none';
const labelClass = 'block text-xs font-semibold text-[#617070] dark:text-[#8E9E9E] mb-1';
const buttonClass =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors cursor-pointer';

export const ApplicationEmail: React.FC<ApplicationEmailProps> = ({
  app,
  isEditing,
  onChange,
}) => {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const to = app.emailTo ?? '';
  const subject = app.emailSubject ?? '';
  const body = app.emailBody ?? '';

  const copyBody = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  if (isEditing) {
    return (
      <div className="space-y-4 pt-1">
        <label className="block">
          <span className={labelClass}>To</span>
          <input
            type="email"
            value={to}
            onChange={(event) => onChange({ ...app, emailTo: event.target.value })}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Subject</span>
          <input
            type="text"
            value={subject}
            onChange={(event) => onChange({ ...app, emailSubject: event.target.value })}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Message</span>
          <textarea
            rows={9}
            value={body}
            onChange={(event) => onChange({ ...app, emailBody: event.target.value })}
            className={inputClass}
          />
        </label>
      </div>
    );
  }

  const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;

  return (
    <div className="space-y-4 pt-1 text-sm text-[#2B3636] dark:text-[#D5DFDF]">
      <p>
        <span className={labelClass}>To</span>
        {to}
      </p>
      <p>
        <span className={labelClass}>Subject</span>
        {subject}
      </p>
      <div>
        <span className={labelClass}>Message</span>
        <div className="whitespace-pre-line leading-relaxed max-w-[65ch]">{body}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <a href={mailto} className={buttonClass}>
          <Mail className="w-3.5 h-3.5" />
          <span>Open in email app</span>
        </a>
        <button type="button" onClick={() => void copyBody()} className={buttonClass}>
          {copyState === 'copied' ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copyState === 'copied' ? 'Copied' : 'Copy message'}</span>
        </button>
      </div>
      {copyState === 'failed' && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          Your browser blocked copying. Select the message and copy it yourself.
        </p>
      )}
      <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
        Attach your downloaded CV and cover letter before sending.
      </p>
    </div>
  );
};
