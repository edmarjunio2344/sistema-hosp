import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SelectableUser {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

interface SearchableUserSelectProps {
  users: SelectableUser[];
  value: string;
  onChange: (userId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  className?: string;
  disabled?: boolean;
}

function normalizeText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export const SearchableUserSelect: React.FC<SearchableUserSelectProps> = ({
  users,
  value,
  onChange,
  placeholder = 'Selecionar usuário...',
  emptyLabel,
  className = '',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === value) || null,
    [users, value],
  );

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return users;
    return users.filter(
      (u) =>
        normalizeText(u.name).includes(q) ||
        (u.email ? normalizeText(u.email).includes(q) : false),
    );
  }, [users, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      setQuery('');
    }
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 text-xs input-clean flex items-center justify-between gap-2 text-left disabled:opacity-50"
      >
        <span className={`truncate ${selectedUser ? '' : 'text-slate-400'}`}>
          {selectedUser ? selectedUser.name : emptyLabel || placeholder}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden min-w-[220px]">
          <div className="p-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar usuário..."
              className="w-full bg-transparent text-xs outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="max-h-52 overflow-y-auto py-1">
            {emptyLabel !== undefined && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-indigo-50 dark:hover:bg-indigo-950/50 ${
                  !value ? 'font-semibold text-indigo-600 dark:text-indigo-400' : 'text-slate-500'
                }`}
              >
                <span className="truncate">{emptyLabel}</span>
                {!value && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            )}

            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-slate-400">
                Nenhum usuário encontrado
              </div>
            ) : (
              filtered.map((u) => {
                const active = u.id === value;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onChange(u.id);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 ${
                      active ? 'font-semibold text-indigo-600 dark:text-indigo-400' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{u.name}</div>
                      {u.email && (
                        <div className="text-[10px] text-slate-400 truncate">{u.email}</div>
                      )}
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
