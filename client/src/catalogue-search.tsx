import { useEffect, useRef, useState } from "react";
import type { SearchSuggestion } from "../../server/src/suggestions.js";
import { money } from "./api.js";

function recentSearches(owner: string): string[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem("twiggy-search:" + owner) ?? "[]");
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
  } catch { return []; }
}
export function rememberSearch(owner: string, text: string) {
  if (!owner || !text.trim()) return;
  const previous = recentSearches(owner).filter(item => item.toLowerCase() !== text.toLowerCase());
  try { sessionStorage.setItem("twiggy-search:" + owner, JSON.stringify([text, ...previous].slice(0, 5))); }
  catch { /* The browser may block storage. */ }
}

export function CatalogueSearch({ filters, identity, owner, choose }: {
  filters: string; identity: string; owner: string; choose: (option: SearchSuggestion | string) => void;
}) {
  const region = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const [matches, setMatches] = useState<{ key: string; results: SearchSuggestion[]; failed?: boolean }>();
  const term = text.trim();
  const key = JSON.stringify([term, filters, identity]);
  const options: (SearchSuggestion | string)[] = term.length < 2 ? recent : matches?.key === key ? matches.results : [];
  const expanded = open && (term.length >= 2 || options.length > 0);
  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const query = new URLSearchParams(filters);
      query.set("q", term);
      void fetch("/api/search/suggestions?" + query, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error("Search unavailable");
        const data = await response.json() as { suggestions: SearchSuggestion[] };
        if (!controller.signal.aborted) setMatches({ key, results: data.suggestions });
      }).catch(() => {
        if (!controller.signal.aborted) setMatches({ key, results: [], failed: true });
      });
    }, 300);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [filters, key, open, term]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !region.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  function select(option: SearchSuggestion | string) {
    const name = typeof option === "string" ? option : option.name;
    setText(name); setOpen(false); setSelected(-1); choose(option);
  }
  function highlight(name: string) {
    const at = name.toLowerCase().indexOf(term.toLowerCase());
    return at < 0 ? name : <>{name.slice(0, at)}<mark>{name.slice(at, at + term.length)}</mark>{name.slice(at + term.length)}</>;
  }
  return <div className="search-autocomplete" ref={region}>
    <label>Search<input type="search" name="query" value={text} maxLength={100} autoComplete="off"
      placeholder="Dish, cuisine or restaurant" role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? "catalogue-suggestions" : undefined}
      aria-activedescendant={open && options[selected] ? "search-option-" + selected : undefined}
      onChange={event => { setText(event.target.value); setOpen(true); setSelected(-1); }} onFocus={() => {
        setRecent(recentSearches(owner)); setOpen(true);
      }}
      onKeyDown={event => {
        if (event.key === "Escape" || event.key === "Tab") { setOpen(false); setSelected(-1); return; }
        if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
          event.preventDefault(); setOpen(true);
          setSelected(index => event.key === "ArrowDown" ? (index + 1) % options.length : (index <= 0 ? options.length - 1 : index - 1));
        }
        if (event.key === "Enter" && open && options[selected]) { event.preventDefault(); select(options[selected]); }
        else if (event.key === "Enter") setOpen(false);
      }} /></label>
    {expanded && <div id="catalogue-suggestions" className="search-suggestions" role="listbox" aria-label="Search suggestions">
      {options.map((option, index) => {
        const previous = options[index - 1];
        const title = typeof option === "string" ? (index === 0 ? "Recent searches" : null) :
          typeof previous !== "string" && previous?.type !== option.type ? (option.type === "cuisine" ? "Cuisines" : option.type + "s") : null;
        return <div role="presentation" key={typeof option === "string" ? option : option.type + option.id}>
        {title && <small className="eyebrow" aria-hidden="true">{title}</small>}
        <button id={"search-option-" + index} role="option" aria-selected={selected === index} type="button" tabIndex={-1}
          onMouseDown={event => event.preventDefault()} onClick={() => select(option)}>
          {highlight(typeof option === "string" ? option : option.name)}
          {typeof option !== "string" && <small>{option.type === "dish" && option.price !== undefined ? option.restaurant_name + " · " + money(option.price) :
            option.type === "restaurant" ? option.rating.toFixed(1) + " rating" : ""}
            {!option.open_now && " · Closed"}</small>}
        </button>
      </div>;
      })}
      {!options.length && <small role="status">{matches?.key !== key ? "Searching the catalogue…" :
        matches.failed ? "Suggestions are unavailable." : "No eligible suggestions found."}</small>}
    </div>}
  </div>;
}
