import { BarElement, CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js';
import { useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { Link } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { plural } from '../utils/format';
import { prefersReducedMotion } from '../utils/motion';
import { PERIODS, periodName, periodTick } from '../utils/periods';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend, Filler);
ChartJS.defaults.font.family = "'Source Sans 3 Variable', 'Segoe UI', system-ui, sans-serif";
ChartJS.defaults.font.size = 13;

// A chart is a picture, so it cannot use the CSS variables of the theme. The same five solid colours as in
// styles/_tokens.scss, checked for colour-vision deficiency. main: a number, done: what of it was resolved.
// series: for charts that compare scam types with each other, from strong to quiet; "Other" gets an edge as well.
const COLORS = {
  light: { main: '#3d616d', done: '#162329', series: ['#162329', '#3d616d', '#8da9ad'], other: '#dbeae5', edge: '#8da9ad', ink: '#162329', text: '#465c64', grid: '#e3edea', surface: '#ffffff', tip: '#162329' },
  bright: { main: '#3d616d', done: '#010101', series: ['#010101', '#3d616d', '#8da9ad'], other: '#dbeae5', edge: '#8da9ad', ink: '#010101', text: '#465c64', grid: '#e3edea', surface: '#ffffff', tip: '#010101' },
  dark: { main: '#8da9ad', done: '#dbeae5', series: ['#dbeae5', '#8da9ad', '#567d89'], other: '#24373f', edge: '#6f8b91', ink: '#f2f8f6', text: '#a3b9bc', grid: '#24373f', surface: '#162329', tip: '#010101' },
};
const TYPES_SHOWN = 3; // scam types with a colour of their own in the weekly chart

/** Colours and the options that all charts share, for the theme that is switched on. */
function useChart() {
  const colors = COLORS[useTheme().theme];
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    // Bars and points arrive one after the other, only when the chart appears or its numbers change.
    animation: prefersReducedMotion()
      ? false
      : { duration: 750, easing: 'easeOutCubic', delay: ({ type, mode, dataIndex }) => (type === 'data' && mode === 'default' ? Math.min(dataIndex, 12) * 35 : 0) },
    plugins: {
      legend: { position: 'bottom', labels: { color: colors.text, boxWidth: 12, boxHeight: 12, useBorderRadius: true, borderRadius: 3 } },
      tooltip: { backgroundColor: colors.tip, titleColor: '#fff', bodyColor: '#dbeae5', padding: 12, cornerRadius: 8, titleFont: { weight: 600 } },
    },
  };
  const countAxis = { beginAtZero: true, suggestedMax: 4, ticks: { precision: 0, color: colors.text }, grid: { color: colors.grid }, border: { display: false } };
  return { colors, base, countAxis };
}

/**
 * A chart and the same numbers as a table, because a picture and its tooltips are not enough for
 * everybody. head: column titles; rows: [{ key, cells }], the first cell is the name of the row.
 */
function ChartBox({ label, height, head, rows, children }) {
  const [table, setTable] = useState(false);
  return (
    <>
      <div className="chart-box" style={{ height }} role="img" aria-label={label}>{children}</div>
      <button type="button" className="btn btn-link btn-sm p-0 mt-2" onClick={() => setTable(!table)} aria-expanded={table}>
        <i className={`bi bi-${table ? 'x-lg' : 'table'}`} aria-hidden="true" />
        {table ? 'Hide table' : 'Show as table'}
        <span className="visually-hidden">: {label}</span>
      </button>
      {table && (
        <div className="table-responsive mt-2 row-enter">
          <table className="table table-sm small mb-0">
            <caption className="visually-hidden">{label}</caption>
            <thead><tr>{head.map((h, i) => <th scope="col" key={h} className={i ? 'text-end' : ''}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ key, cells: [name, ...numbers] }) => (
                <tr key={key}><th scope="row" className="fw-normal">{name}</th>{numbers.map((n, i) => <td key={i} className="text-end amount">{n}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- over time
/** A thin vertical line at the week or month under the pointer. */
const crosshair = {
  id: 'crosshair',
  beforeDatasetsDraw(chart) {
    const [point] = chart.tooltip?.getActiveElements() ?? [];
    if (!point) return;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.strokeStyle = chart.options.scales.x.ticks.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(point.element.x, chartArea.top);
    ctx.lineTo(point.element.x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};
const LINE_PLUGINS = [crosshair];

/** Created and resolved per week or month. points: [{ start, created, resolved, incomplete }] */
export function CreatedResolvedChart({ what, period, points }) {
  const { colors, base: baseOptions, countAxis } = useChart();
  const label = `${what} created and resolved per ${PERIODS[period].word}`;
  const incomplete = points.some((p) => p.incomplete);
  const line = (key, name, color) => ({
    label: name,
    data: points.map((p) => p[key]),
    borderColor: color,
    backgroundColor: color,
    borderWidth: 2.5,
    borderJoinStyle: 'round',
    tension: 0.25,
    cubicInterpolationMode: 'monotone', // smooth, but never higher or lower than the real numbers
    // Close together, the white rings would cut the line into dashes, and dashes mean "not over yet".
    pointRadius: points.length > 13 ? 0 : 4,
    pointHoverRadius: 6,
    pointBorderColor: colors.surface,
    pointBorderWidth: 2,
    pointHoverBorderColor: colors.surface,
    pointHoverBorderWidth: 2,
    segment: { borderDash: ({ p0DataIndex: a, p1DataIndex: b }) => (points[a]?.incomplete || points[b]?.incomplete ? [5, 4] : undefined) },
  });
  const options = {
    ...baseOptions,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { ...baseOptions.plugins.legend, labels: { color: colors.text, boxWidth: 20, boxHeight: 1 } }, // short lines
      tooltip: {
        ...baseOptions.plugins.tooltip,
        usePointStyle: true,
        callbacks: {
          title: ([{ dataIndex }]) => `${periodName(points[dataIndex].start, period)}${points[dataIndex].incomplete ? ' (not complete)' : ''}`,
          label: ({ parsed, dataset }) => ` ${parsed.y} ${dataset.label.toLowerCase()}`,
          labelPointStyle: () => ({ pointStyle: 'line', rotation: 0 }),
          labelColor: ({ dataset }) => ({ borderColor: dataset.borderColor, backgroundColor: dataset.borderColor, borderWidth: 2 }),
        },
      },
    },
    scales: { x: { grid: { display: false }, ticks: { color: colors.text, maxRotation: 0, autoSkipPadding: 14 } }, y: countAxis },
  };
  return (
    <>
      <ChartBox label={`Line chart: ${label}`} head={[period === 'MONTH' ? 'Month' : 'Week', 'Created', 'Resolved']}
        rows={points.map((p) => ({ key: p.start, cells: [periodName(p.start, period), p.created, p.resolved] }))}>
        <Line data={{ labels: points.map((p) => periodTick(p.start, period)), datasets: [{ ...line('created', 'Created', colors.main), fill: 'origin', backgroundColor: `${colors.main}1f`, pointBackgroundColor: colors.main }, line('resolved', 'Resolved', colors.done)] }} options={options} plugins={LINE_PLUGINS} />
      </ChartBox>
      {incomplete && <p className="footnote mb-0">Dashed: that {PERIODS[period].word} is not over yet, or your dates include only a part of it.</p>}
    </>
  );
}

// ---------------------------------------------------------------- comparing names
/** Writes the value at the end of every bar (the sum of its parts), so that no axis is needed. */
const barValues = {
  id: 'barValues',
  afterDatasetsDraw(chart, _args, { format, color }) {
    const parts = chart.getSortedVisibleDatasetMetas();
    if (parts.length === 0) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = `600 13px ${ChartJS.defaults.font.family}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    parts[0].data.forEach((bar, i) => {
      const values = parts.map((p) => chart.data.datasets[p.index].data[i]);
      const sum = values.includes(null) ? null : values.reduce((a, b) => a + b, 0);
      ctx.fillText(format(sum), Math.max(...parts.map((p) => p.data[i].x)) + 6, bar.y);
    });
    ctx.restore();
  },
};
const BAR_PLUGINS = [barValues];

/** Up to two lines; anything longer is cut, and the full name is in the tooltip and the table. */
function wrap(text, length) {
  const cut = (s) => (s.length > length ? `${s.slice(0, length - 1)}…` : s);
  const lines = [];
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && longer.length <= length) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines.length > 1 ? [cut(lines[0]), cut(lines.slice(1).join(' '))] : cut(lines[0]);
}

/**
 * Horizontal bars, one row per name. rows: [{ id, name, ...numbers }].
 * bars: [{ key, label, done }], several are stacked. columns: more numbers for the tooltip and the
 * table, [{ key, label, format }]. onSelect(row): what a click on a row does. linkTo(row): its page.
 */
export function BarChart({ label, nameLabel, rows, bars, columns = [], format = String, max, onSelect, linkTo }) {
  const { colors, base: baseOptions } = useChart();
  const stacked = bars.length > 1;
  const numbers = [...bars, ...columns];
  const show = (row, { key, format: own = format }) => own(row[key]);
  const longest = Math.max(...rows.map((r) => (bars.some((b) => r[b.key] === null) ? 1 : format(bars.reduce((sum, b) => sum + r[b.key], 0)).length)));
  const options = {
    ...baseOptions,
    indexAxis: 'y',
    layout: { padding: { right: longest * 7.8 + 10 } },
    // The whole row reacts, not only the coloured part.
    interaction: { mode: 'index', axis: 'y', intersect: false },
    onClick: (_event, [hit]) => hit && onSelect?.(rows[hit.index]),
    onHover: (event, hits) => {
      event.native.target.style.cursor = onSelect && hits.length ? 'pointer' : 'default';
    },
    plugins: {
      legend: { ...baseOptions.plugins.legend, display: stacked },
      barValues: { format, color: colors.ink },
      tooltip: {
        ...baseOptions.plugins.tooltip,
        displayColors: stacked,
        callbacks: {
          title: ([{ dataIndex }]) => rows[dataIndex].name,
          label: ({ dataIndex, dataset }) => ` ${show(rows[dataIndex], bars.find((b) => b.label === dataset.label))} ${dataset.label.toLowerCase()}`,
          afterBody: ([{ dataIndex }]) => columns.map((c) => ` ${show(rows[dataIndex], c)} ${c.label.toLowerCase()}`),
        },
      },
    },
    scales: {
      x: { display: false, stacked, beginAtZero: true, max },
      y: {
        stacked,
        grid: { display: false },
        border: { color: colors.grid },
        ticks: {
          color: colors.text,
          autoSkip: false,
          callback(value) {
            return wrap(this.getLabelForValue(value), this.chart.width < 480 ? 17 : 30);
          },
        },
      },
    },
  };
  // A long name needs two lines in a narrow chart.
  const rowHeight = rows.some((r) => r.name.length > 17) ? 42 : 34;
  const datasets = bars.map((b, i) => ({
    label: b.label,
    data: rows.map((r) => r[b.key]),
    backgroundColor: b.done ? colors.done : colors.main,
    hoverBackgroundColor: `${b.done ? colors.done : colors.main}cc`,
    borderRadius: 5,
    maxBarThickness: 18,
    // A thin gap between the parts of a stack.
    ...(i > 0 && { borderColor: colors.surface, borderWidth: { left: 2 }, borderSkipped: false }),
  }));
  return (
    <ChartBox label={`Bar chart: ${label}`} height={rows.length * rowHeight + (stacked ? 48 : 12)} head={[nameLabel, ...numbers.map((n) => n.label)]}
      rows={rows.map((r) => ({ key: r.id, cells: [linkTo ? <Link to={linkTo(r)}>{r.name}</Link> : r.name, ...numbers.map((n) => show(r, n))] }))}>
      <Bar data={{ labels: rows.map((r) => r.name), datasets }} options={options} plugins={BAR_PLUGINS} />
    </ChartBox>
  );
}

/** Reports per week, stacked by scam type: the biggest types keep their own colour, the rest fold into "Other". */
export function WeeklyTrendChart({ trend }) {
  const { colors, base: baseOptions, countAxis } = useChart();
  const sum = (s) => s.counts.reduce((a, b) => a + b, 0);
  const ranked = [...trend.series].sort((a, b) => sum(b) - sum(a));
  const series = ranked.slice(0, TYPES_SHOWN).sort((a, b) => a.scamType.localeCompare(b.scamType)).map((s, i) => ({ ...s, color: colors.series[i], edge: colors.surface }));
  const rest = ranked.slice(TYPES_SHOWN);
  if (rest.length) {
    series.push({
      scamType: `Other (${plural(rest.length, 'type')})`,
      color: colors.other,
      edge: colors.edge,
      counts: trend.weeks.map((_, w) => rest.reduce((n, s) => n + s.counts[w], 0)),
    });
  }
  const labels = trend.weeks.map((w) => periodTick(w, 'WEEK'));
  const data = {
    labels,
    datasets: series.map((s) => ({
      label: s.scamType,
      data: s.counts,
      backgroundColor: s.color,
      borderColor: s.edge,
      borderWidth: s.edge === colors.surface ? { top: 2, left: 0, right: 0, bottom: 0 } : 1,
      borderRadius: 3,
      maxBarThickness: 24,
    })),
  };
  const options = {
    ...baseOptions,
    plugins: { ...baseOptions.plugins, tooltip: { ...baseOptions.plugins.tooltip, callbacks: { title: ([{ dataIndex }]) => periodName(trend.weeks[dataIndex], 'WEEK') } } },
    scales: { x: { stacked: true, grid: { display: false }, ticks: { color: colors.text, maxRotation: 0 } }, y: { ...countAxis, stacked: true } },
  };
  return (
    <ChartBox label="Stacked bar chart: reports created per week by scam type" head={['Scam type', ...labels]}
      rows={series.map((s) => ({ key: s.scamType, cells: [<><span className="legend-swatch" style={{ background: s.color, borderColor: s.edge }} />{s.scamType}</>, ...s.counts] }))}>
      <Bar data={data} options={options} />
    </ChartBox>
  );
}
