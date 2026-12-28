import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { INDICATOR_TYPES } from '../utils/constants';

/**
 * How reports are connected: the shared phone numbers, accounts and websites in one column, the reports in the
 * next, and a line for every report that contains the detail. Pointing at something shows only its connections.
 *   details: [{ id, type, value }]
 *   reports: [{ key, title, note, to?, onOpen?, details: [id] }]
 *   self:    { title, note }  the report of the page, on the left of the details (if there is room)
 */
export default function LinkGraph({ details, reports, self, label }) {
  const box = useRef(null);
  const nodes = useRef({});
  const [lines, setLines] = useState([]);
  const [on, setOn] = useState(null);
  const [wide, setWide] = useState(false);
  const showSelf = !!self && wide;

  const edges = useMemo(
    () => [
      ...(showSelf ? details.map((d) => ({ from: 'self', to: d.id })) : []),
      ...reports.flatMap((r) => r.details.map((id) => ({ from: id, to: r.key }))),
    ],
    [details, reports, showSelf],
  );

  // The boxes are normal HTML, so the browser decides about their size. The lines are measured afterwards.
  const measure = useCallback(() => {
    const frame = box.current?.getBoundingClientRect();
    if (!frame) return;
    setWide(frame.width >= 560);
    setLines(edges.flatMap(({ from, to }) => {
      const [a, b] = [nodes.current[from], nodes.current[to]];
      if (!a || !b) return [];
      const [p, q] = [a.offsetParent, b.offsetParent];
      if (!p || !q) return [];
      const x1 = p.offsetLeft + a.offsetLeft + a.offsetWidth;
      const y1 = p.offsetTop + a.offsetTop + a.offsetHeight / 2;
      const x2 = q.offsetLeft + b.offsetLeft;
      const y2 = q.offsetTop + b.offsetTop + b.offsetHeight / 2;
      const bend = (x2 - x1) / 2;
      return [{ from, to, d: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}` }];
    }));
  }, [edges]);

  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [measure]);

  // Everything that is connected with the box under the pointer.
  const lit = useMemo(() => {
    if (!on) return null;
    const near = new Set([on]);
    edges.forEach((e) => {
      if (e.from === on) near.add(e.to);
      if (e.to === on) near.add(e.from);
    });
    // From a report also to the other side: this report shares the same details.
    if (reports.some((r) => r.key === on)) near.add('self');
    return near;
  }, [on, edges, reports]);
  const isOn = (key) => (lit?.has(key) ? 'is-on' : '');
  const touch = (key) => ({
    ref: (el) => { nodes.current[key] = el; },
    onMouseEnter: () => setOn(key),
    onMouseLeave: () => setOn(null),
    onFocus: () => setOn(key),
    onBlur: () => setOn(null),
  });

  const report = (r, i) => {
    const inside = <><strong>{r.title}</strong><small>{r.note}</small></>;
    const props = { className: `node ${isOn(r.key)}`, style: { '--i': i + details.length }, ...touch(r.key) };
    if (r.to) return <Link to={r.to} {...props}>{inside}</Link>;
    if (r.onOpen) return <button type="button" onClick={r.onOpen} {...props}>{inside}</button>;
    return <div {...props}>{inside}</div>;
  };

  return (
    <div ref={box} className={`link-graph ${lit ? 'has-focus' : ''}`} style={{ '--cols': showSelf ? 3 : 2 }} role="group" aria-label={label}>
      <svg aria-hidden="true">
        {lines.map((l, i) => <path key={`${l.from}-${l.to}`} d={l.d} pathLength="1" style={{ '--i': i }} className={lit?.has(l.from) && lit.has(l.to) ? 'is-on' : ''} />)}
      </svg>
      {showSelf && (
        <ul>
          <li className="g-title">This report</li>
          <li><div className={`node is-self ${isOn('self')}`} {...touch('self')}><strong>{self.title}</strong><small>{self.note}</small></div></li>
        </ul>
      )}
      <ul>
        <li className="g-title">Shared details</li>
        {details.map((d, i) => (
          <li key={d.id}>
            <div className={`node is-detail ${isOn(d.id)}`} style={{ '--i': i }} {...touch(d.id)}>
              <small><i className={`bi bi-${INDICATOR_TYPES[d.type].icon} me-1`} aria-hidden="true" />{INDICATOR_TYPES[d.type].label}</small>
              <strong>{d.value}</strong>
            </div>
          </li>
        ))}
      </ul>
      <ul>
        <li className="g-title">{self ? 'Other reports' : 'Reports'}</li>
        {reports.map((r, i) => <li key={r.key}>{report(r, i)}</li>)}
      </ul>
    </div>
  );
}
