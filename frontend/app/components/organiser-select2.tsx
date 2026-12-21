"use client";

import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

export interface OrganiserOption {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

interface OrganiserSelect2Props {
  organisers: OrganiserOption[];
  value: OrganiserOption | null;
  onChange: (organiser: OrganiserOption | null) => void;
}

export default function OrganiserSelect2({
  organisers,
  value,
  onChange,
}: OrganiserSelect2Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (open) {
      searchInputRef.current?.focus();
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return organisers;
    return organisers.filter((org) => {
      const matchName = org.name.toLowerCase().includes(q);
      const matchPhone = org.phone.toLowerCase().includes(q);
      const matchEmail = (org.email ?? "").toLowerCase().includes(q);
      return matchName || matchPhone || matchEmail;
    });
  }, [organisers, query]);

  const clampedIndex =
    filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!open || clampedIndex < 0) return;
    optionRefs.current[clampedIndex]?.scrollIntoView({ block: "nearest" });
  }, [clampedIndex, open]);

  function selectOrganiser(org: OrganiserOption) {
    onChange(org);
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setActiveIndex(0);
        setOpen(true);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (clampedIndex >= 0 && filtered[clampedIndex]) {
        selectOrganiser(filtered[clampedIndex]);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        role="combobox"
        aria-controls="organiser-select2-listbox"
        aria-expanded={open}
        aria-haspopup="listbox"
        tabIndex={0}
        onClick={() => {
          setActiveIndex(0);
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-[13px] transition ${
          open
            ? "border-[#6330c7] ring-2 ring-[#6330c7]/20"
            : "border-[#dcd6e6] hover:border-[#b9aecb]"
        }`}
      >
        {value ? (
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-[#1f1930]">
              {value.name}
            </p>
            <p className="truncate text-[11px] text-[#726b80]">
              {value.phone}
              {value.email ? ` · ${value.email}` : ""}
            </p>
          </div>
        ) : (
          <span className="text-[#9c95a8]">School / company / person</span>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          {value && (
            <button
              type="button"
              aria-label="Clear selected organiser"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
                setQuery("");
              }}
              className="grid h-5 w-5 place-items-center rounded text-xs text-[#726b80] hover:bg-slate-100 hover:text-[#1f1930]"
            >
              ✕
            </button>
          )}
          <span className="text-[10px] text-[#726b80]">{open ? "▲" : "▼"}</span>
        </div>
      </div>

      {open && (
        <div className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-lg border border-[#dcd6e6] bg-white shadow-lg">
          <div className="border-b border-[#edeaf2] bg-[#faf9fe] p-2">
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search name, phone or email..."
              className="w-full rounded-md border border-[#dcd6e6] bg-white px-2.5 py-1.5 text-xs text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:outline-none"
            />
          </div>

          <ul
            id="organiser-select2-listbox"
            role="listbox"
            className="max-h-56 divide-y divide-[#f3f0f8] overflow-y-auto py-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-center text-xs text-[#726b80]">
                {organisers.length === 0
                  ? "No registered organisers yet."
                  : "No matching organisers found."}
              </li>
            ) : (
              filtered.map((org, idx) => {
                const isSelected = value?.id === org.id;
                const isHighlighted = idx === clampedIndex;
                return (
                  <li
                    key={org.id}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOrganiser(org)}
                    className={`cursor-pointer px-3 py-2 text-xs transition ${
                      isHighlighted
                        ? "bg-[#6330c7]/15 text-[#3a1170]"
                        : isSelected
                          ? "bg-[#6330c7]/5 text-[#3a1170]"
                          : "hover:bg-[#faf8ff]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1f1930]">
                        {org.name}
                      </span>
                      {isSelected && (
                        <span className="text-[11px] font-bold text-[#6330c7]">
                          ✓
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#726b80]">
                      {org.phone}
                      {org.email ? ` · ${org.email}` : ""}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
