import React, { useId, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';

export type FieldKind = 'text' | 'url' | 'textarea' | 'lines';

export interface FieldSpec {
  key: string;
  label: string;
  kind?: FieldKind;
  placeholder?: string;
  hint?: string;
  /** Half-width fields sit side by side on wider screens. */
  half?: boolean;
}

interface EntryListSectionProps<T extends { id: string }> {
  title: string;
  description: string;
  addLabel: string;
  itemNoun: string;
  items: T[];
  onChange: (items: T[]) => void;
  createEmpty: () => Omit<T, 'id'>;
  idPrefix: string;
  fields: FieldSpec[];
  /** Returns the message to show when required fields are missing, or null. */
  validate: (draft: T) => string | null;
  renderEntry: (item: T) => React.ReactNode;
  isBlank: (item: T) => boolean;
  newestFirst?: boolean;
}

const NEW_ENTRY = '__new__';

const inputClass =
  'w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] placeholder:text-[#9AA6A6] dark:placeholder:text-[#5F6F6F] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none';

function readField(draft: Record<string, unknown>, field: FieldSpec): string {
  const value = draft[field.key];
  if (field.kind === 'lines') return Array.isArray(value) ? value.join('\n') : '';
  return typeof value === 'string' ? value : '';
}

function cleanDraft<T>(draft: T, fields: FieldSpec[]): T {
  const cleaned = { ...draft } as Record<string, unknown>;
  for (const field of fields) {
    const value = cleaned[field.key];
    if (field.kind === 'lines' && Array.isArray(value)) {
      cleaned[field.key] = value.map((line) => String(line).trim()).filter(Boolean);
    } else if (typeof value === 'string') {
      cleaned[field.key] = value.trim();
    }
  }
  return cleaned as T;
}

export function EntryListSection<T extends { id: string }>({
  title,
  description,
  addLabel,
  itemNoun,
  items,
  onChange,
  createEmpty,
  idPrefix,
  fields,
  validate,
  renderEntry,
  isBlank,
  newestFirst = false,
}: EntryListSectionProps<T>) {
  const formId = useId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<T | null>(null);
  const [error, setError] = useState('');

  const startAdd = () => {
    setEditingId(NEW_ENTRY);
    setDraft({ id: NEW_ENTRY, ...createEmpty() } as T);
    setError('');
  };

  const startEdit = (item: T) => {
    setEditingId(item.id);
    setDraft({ ...item });
    setError('');
  };

  const cancel = () => {
    setEditingId(null);
    setDraft(null);
    setError('');
  };

  const save = () => {
    if (!draft) return;
    const cleaned = cleanDraft(draft, fields);
    const problem = validate(cleaned);
    if (problem) {
      setError(problem);
      return;
    }
    if (editingId === NEW_ENTRY) {
      const entry = { ...cleaned, id: `${idPrefix}-${Date.now()}` };
      onChange(newestFirst ? [entry, ...items] : [...items, entry]);
    } else {
      onChange(items.map((item) => (item.id === editingId ? cleaned : item)));
    }
    cancel();
  };

  const remove = (item: T) => {
    onChange(items.filter((entry) => entry.id !== item.id));
    if (editingId === item.id) cancel();
  };

  const updateField = (field: FieldSpec, raw: string) => {
    if (!draft) return;
    const value = field.kind === 'lines' ? raw.split('\n') : raw;
    setDraft({ ...draft, [field.key]: value });
    if (error) setError('');
  };

  const renderForm = () => {
    if (!draft) return null;
    const values = draft as unknown as Record<string, unknown>;
    return (
      <div
        role="group"
        aria-label={editingId === NEW_ENTRY ? `New ${itemNoun}` : `Edit ${itemNoun}`}
        className="rounded-xl border border-[#D4CFC2] dark:border-[#2D3C3C] bg-[#FAF9F5] dark:bg-[#121A1A] p-4 space-y-3"
        onKeyDown={(event) => {
          if (event.key === 'Escape') cancel();
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map((field) => {
            const inputId = `${formId}-${field.key}`;
            const value = readField(values, field);
            const multiline = field.kind === 'textarea' || field.kind === 'lines';
            return (
              <div key={field.key} className={field.half ? '' : 'sm:col-span-2'}>
                <label
                  htmlFor={inputId}
                  className="block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1"
                >
                  {field.label}
                </label>
                {multiline ? (
                  <textarea
                    id={inputId}
                    rows={field.kind === 'lines' ? 4 : 3}
                    value={value}
                    placeholder={field.placeholder}
                    onChange={(event) => updateField(field, event.target.value)}
                    className={`${inputClass} leading-relaxed`}
                  />
                ) : (
                  <input
                    id={inputId}
                    type={field.kind === 'url' ? 'url' : 'text'}
                    value={value}
                    placeholder={field.placeholder}
                    onChange={(event) => updateField(field, event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        save();
                      }
                    }}
                    className={inputClass}
                  />
                )}
                {field.hint && (
                  <p className="mt-1 text-[11px] text-[#6B7979] dark:text-[#869797]">
                    {field.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={cancel}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] cursor-pointer"
          >
            Save {itemNoun}
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030] last:border-b-0">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
            {title}
          </h4>
          <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">{description}</p>
        </div>
        {editingId !== NEW_ENTRY && (
          <button
            type="button"
            onClick={startAdd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addLabel}</span>
          </button>
        )}
      </div>

      {editingId === NEW_ENTRY && newestFirst && <div className="mb-4">{renderForm()}</div>}

      {items.length === 0 && editingId !== NEW_ENTRY ? (
        <p className="text-xs text-[#7A8888] dark:text-[#7D8E8E] italic">
          Nothing here yet.
        </p>
      ) : (
        <ul className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
          {items.map((item) => (
            <li key={item.id} className="py-4 first:pt-1 last:pb-1">
              {editingId === item.id ? (
                renderForm()
              ) : (
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 text-sm">
                    {isBlank(item) ? (
                      <p className="text-xs italic text-[#C46D28] dark:text-[#E3944E]">
                        Empty {itemNoun}. Edit it to add details, or remove it.
                      </p>
                    ) : (
                      renderEntry(item)
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      disabled={editingId !== null}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(item)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editingId === NEW_ENTRY && !newestFirst && <div className="mt-4">{renderForm()}</div>}
    </section>
  );
}
