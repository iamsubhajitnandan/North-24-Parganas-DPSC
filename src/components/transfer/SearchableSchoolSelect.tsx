import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { MasterSchoolEntry } from '../../lib/transferTypes';

interface SearchableSchoolSelectProps {
  label: string;
  schools: MasterSchoolEntry[];
  value: MasterSchoolEntry | null;
  onChange: (school: MasterSchoolEntry | null) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function SearchableSchoolSelect({
  label,
  schools,
  value,
  onChange,
  disabled = false,
  placeholder = 'Search school name or DISE code…',
}: SearchableSchoolSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? schools.filter((s) =>
          `${s.schoolName} ${s.diseCode} ${s.medium}`.toLowerCase().includes(q)
        )
      : schools;
    return list.slice(0, 120);
  }, [schools, query]);

  return (
    <div ref={wrapperRef} className="relative space-y-1">
      <label className="block text-xs font-bold text-slate-700">{label}</label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full px-3.5 py-2.5 rounded-lg border text-left text-sm flex items-center justify-between gap-2 transition-colors ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            : 'bg-white border-amber-300/80 hover:border-[#D97706] text-slate-900 cursor-pointer'
        }`}
      >
        <span className="truncate flex-1">
          {value ? (
            <>
              <span className="font-semibold">{value.schoolName}</span>
              <span className="ml-2 text-xs font-mono text-amber-800">
                ({value.diseCode || 'N/A'} · Vac: {value.vacancies})
              </span>
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selected school"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange(null);
                }
              }}
              className="p-0.5 rounded hover:bg-amber-100 text-slate-500 hover:text-amber-900"
            >
              <X className="size-3.5" />
            </span>
          )}
          <ChevronDown className={`size-4 text-amber-700 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-40 mt-1 w-full bg-white border border-amber-300 rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-amber-100 bg-amber-50/60">
            <div className="relative">
              <Search className="size-4 text-amber-700/70 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type school name, DISE or medium…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-amber-200 bg-white text-sm focus:outline-none focus:border-[#D97706]"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-amber-50">
            {filtered.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">
                No schools with vacancies match your search.
              </p>
            ) : (
              filtered.map((s, idx) => {
                const isSelected =
                  value &&
                  value.diseCode === s.diseCode &&
                  value.schoolName === s.schoolName &&
                  value.circle === s.circle;
                return (
                  <button
                    key={`${s.circle}-${s.diseCode}-${idx}`}
                    type="button"
                    onClick={() => {
                      onChange(s);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3.5 py-2.5 text-left text-sm flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected ? 'bg-amber-100/80' : 'hover:bg-amber-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 leading-snug">{s.schoolName}</p>
                      <p className="text-[11px] text-slate-600 font-mono mt-0.5">
                        DISE: {s.diseCode || '—'} · {s.medium} · Vacancies:{' '}
                        <strong className="text-emerald-700">{s.vacancies}</strong>
                      </p>
                    </div>
                    {isSelected && <Check className="size-4 text-[#B45309] shrink-0 mt-0.5" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
