import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { casesApi, indicatorsApi, reportsApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import { useDialog } from '../hooks/useDialog';
import { useTheme } from '../hooks/useTheme';
import { INDICATOR_TYPES, REPORT_STATUS, THEMES } from '../utils/constants';
import { plural } from '../utils/format';
import { NAVIGATION } from '../utils/navigation';

/** Records that contain the text. The API returns only what this user may open. */
async function searchRecords(search, isStaff) {
  const [reports, cases, details] = await Promise.all([
    reportsApi.list({ search, limit: 5 }),
    isStaff ? casesApi.list({ search, limit: 4 }) : { data: [] },
    isStaff ? indicatorsApi.list({ search, limit: 4 }) : { data: [] },
  ]);
  return [
    { title: 'Reports', items: reports.data.map((r) => ({ id: r.id, icon: 'file-earmark-text', label: r.title, note: `${r.referenceNo}, ${REPORT_STATUS[r.status].label.toLowerCase()}`, to: `/reports/${r.id}` })) },
    { title: 'Cases', items: cases.data.map((c) => ({ id: c.id, icon: 'folder2', label: c.title, note: `${c.caseNumber}, ${plural(c.reportCount, 'report')}`, to: `/cases/${c.id}` })) },
    { title: 'Scammer details', items: details.data.map((i) => ({ id: i.id, icon: INDICATOR_TYPES[i.type].icon, label: i.maskedValue, note: `${INDICATOR_TYPES[i.type].label}, ${plural(i.reportCount, 'report')}`, to: `/intelligence/${i.id}` })) },
  ];
}

/** Search window (Ctrl+K): jump to a page, report, case or scammer detail with a few keys. */
export default function CommandPalette({ onClose }) {
  const { user, isStaff, canTriage } = useAuth();
  const { theme, chooseTheme } = useTheme();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const dialog = useDialog(true, onClose);
  const term = useDebounce(text.trim(), 250);
  const found = useApi(() => (term.length >= 2 ? searchRecords(term, isStaff) : Promise.resolve([])), [term, isStaff]);

  const pages = useMemo(() => {
    const links = NAVIGATION[user.role].flatMap((group) => group.links);
    return [
      ...links.map((l) => ({ id: l.to, icon: l.icon, label: l.label, to: l.to })),
      ...(canTriage ? [{ id: 'new-case', icon: 'folder-plus', label: 'New case', to: '/cases/new' }] : []),
      { id: 'profile', icon: 'person-circle', label: 'Profile', to: '/profile' },
      ...Object.keys(THEMES).filter((key) => key !== theme).map((key) => ({ id: `theme-${key}`, icon: THEMES[key].icon, label: `${THEMES[key].label} theme`, run: () => chooseTheme(key) })),
    ];
  }, [user.role, canTriage, theme, chooseTheme]);

  const wanted = text.trim().toLowerCase();
  const groups = [
    { title: 'Pages', items: pages.filter((p) => p.label.toLowerCase().includes(wanted)).slice(0, wanted ? 5 : 20) },
    ...(wanted.length >= 2 ? found.data ?? [] : []),
  ].filter((g) => g.items.length > 0);
  const items = groups.flatMap((g) => g.items);
  const current = Math.min(active, items.length - 1);
  const waiting = wanted.length >= 2 && (found.loading || term.toLowerCase() !== wanted);

  const choose = (item) => {
    onClose();
    if (item.run) item.run();
    else navigate(item.to);
  };
  const onKeyDown = (e) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move && items.length) {
      e.preventDefault();
      const next = (current + move + items.length) % items.length;
      setActive(next);
      document.getElementById(`palette-${next}`)?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter' && items[current]) {
      e.preventDefault();
      choose(items[current]);
    }
  };

  let index = -1;
  return (
    <div className="palette-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-input">
          <i className="bi bi-search" aria-hidden="true" />
          <input type="text" value={text} placeholder={isStaff ? 'Report, case, phone number, account or page' : 'Report or page'} role="combobox" aria-label="Search" aria-expanded="true" aria-controls="palette-list"
            aria-activedescendant={items.length ? `palette-${current}` : undefined} autoComplete="off" spellCheck="false" onChange={(e) => { setText(e.target.value); setActive(0); }} onKeyDown={onKeyDown} />
          {waiting && <span className="spinner-border spinner-border-sm" role="status"><span className="visually-hidden">Searching…</span></span>}
        </div>
        <div id="palette-list" className="palette-list" role="listbox" aria-label="Results">
          {groups.map((group) => (
            <div key={group.title} role="group" aria-label={group.title}>
              <div className="palette-group" aria-hidden="true">{group.title}</div>
              {group.items.map((item) => {
                index += 1;
                const i = index;
                return (
                  <div key={item.id} id={`palette-${i}`} className="palette-item" role="option" aria-selected={i === current} onMouseMove={() => i !== current && setActive(i)} onClick={() => choose(item)}>
                    <i className={`bi bi-${item.icon}`} aria-hidden="true" />
                    <span className="min-w-0 text-truncate">{item.label}{item.note && <small>{item.note}</small>}</span>
                    <kbd className="enter" aria-hidden="true">Enter</kbd>
                  </div>
                );
              })}
            </div>
          ))}
          {items.length === 0 && !waiting && <p className="text-center text-muted-strong py-4 mb-0">Nothing found for &quot;{text.trim()}&quot;.{isStaff && ' A phone number or account must be complete.'}</p>}
        </div>
        <div className="palette-foot" aria-hidden="true"><span><kbd>↑</kbd> <kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
      </div>
    </div>
  );
}
