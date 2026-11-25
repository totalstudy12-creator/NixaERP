// src/components/SearchableSelect.tsx
import React, { useState, useRef, useEffect, useMemo, useId } from 'react';
import { FiChevronDown, FiSearch, FiX, FiCheck } from 'react-icons/fi';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export interface SearchableSelectProps {
  options: (string | SearchableSelectOption)[];
  value?: string;
  onChange: (val: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  label?: string;
  error?: string | boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  id?: string;
  name?: string;
  allowCustom?: boolean;
  clearable?: boolean;
}

export function SearchableSelect({
  options,
  value = '',
  onChange,
  placeholder = 'Select option...',
  searchPlaceholder = 'Search...',
  label,
  error,
  disabled = false,
  required = false,
  className = '',
  id,
  name,
  allowCustom = true,
  clearable = true,
}: SearchableSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Normalize options
  const normalizedOptions: SearchableSelectOption[] = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'string') {
        return { value: opt, label: opt };
      }
      return opt;
    });
  }, [options]);

  // Filter options based on search query
  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  }, [normalizedOptions, search]);

  // Selected option label
  const selectedOption = useMemo(() => {
    return normalizedOptions.find((opt) => opt.value.toLowerCase() === value.trim().toLowerCase());
  }, [normalizedOptions, value]);

  const displayValue = selectedOption ? selectedOption.label : value;

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setSearch('');
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setHighlightedIndex(0);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev < filteredOptions.length - 1 ? prev + 1 : 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : Math.max(0, filteredOptions.length - 1)));
        break;
      case 'Enter':
        e.preventDefault();
        if (filteredOptions[highlightedIndex]) {
          handleSelect(filteredOptions[highlightedIndex].value);
        } else if (allowCustom && search.trim()) {
          handleSelect(search.trim());
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        setSearch('');
        break;
      case 'Tab':
        setIsOpen(false);
        setSearch('');
        break;
    }
  };

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setSearch('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setSearch('');
  };

  return (
    <div className={`relative w-full ${className}`} ref={containerRef}>
      {label && (
        <label
          htmlFor={selectId}
          className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500"
        >
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      {/* Trigger Button */}
      <div
        id={selectId}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) setIsOpen(!isOpen);
        }}
        onKeyDown={handleKeyDown}
        className={`flex h-9 w-full cursor-pointer items-center justify-between rounded-xl border bg-white px-3 py-1.5 text-xs text-slate-900 shadow-sm transition-all outline-none ${
          disabled
            ? 'cursor-not-allowed bg-slate-50 opacity-60 text-slate-400'
            : 'hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
        } ${
          error
            ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
            : isOpen
            ? 'border-indigo-500 ring-2 ring-indigo-500/20'
            : 'border-slate-200'
        }`}
      >
        <span className={`block truncate ${!displayValue ? 'text-slate-400' : 'font-medium'}`}>
          {displayValue || placeholder}
        </span>

        <div className="flex items-center gap-1.5 text-slate-400">
          {clearable && displayValue && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="rounded-full p-0.5 hover:bg-slate-100 hover:text-slate-600 focus:outline-none"
              title="Clear"
            >
              <FiX className="h-3 w-3" />
            </button>
          )}
          <FiChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-indigo-600' : ''
            }`}
          />
        </div>
      </div>

      {name && <input type="hidden" name={name} value={value} />}

      {/* Dropdown Box */}
      {isOpen && (
        <div className="absolute z-50 mt-1 max-h-64 w-full rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-black/5 animate-in fade-in-0 zoom-in-95 duration-100">
          {/* Search Box inside dropdown */}
          <div className="p-2 border-b border-slate-100">
            <div className="relative flex items-center">
              <FiSearch className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 text-slate-400 hover:text-slate-600"
                >
                  <FiX className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <ul
            ref={listRef}
            role="listbox"
            className="max-h-48 overflow-y-auto p-1 text-xs focus:outline-none divide-y divide-slate-50/50"
          >
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-400">
                {allowCustom && search.trim() ? (
                  <button
                    type="button"
                    onClick={() => handleSelect(search.trim())}
                    className="w-full rounded-lg bg-indigo-50 px-2 py-1.5 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Use &ldquo;<span className="underline">{search.trim()}</span>&rdquo;
                  </button>
                ) : (
                  'No matching results'
                )}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value.toLowerCase() === value.trim().toLowerCase();
                const isHighlighted = idx === highlightedIndex;

                return (
                  <li
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt.value)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors ${
                      isSelected
                        ? 'bg-indigo-50 font-semibold text-indigo-700'
                        : isHighlighted
                        ? 'bg-slate-50 text-slate-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-col truncate">
                      <span className="truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="text-[10px] text-slate-400 truncate">{opt.sublabel}</span>
                      )}
                    </div>
                    {isSelected && <FiCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {typeof error === 'string' && error && (
        <p className="mt-1 text-[11px] font-medium text-rose-500">{error}</p>
      )}
    </div>
  );
}
