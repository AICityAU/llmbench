import {
  ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip, Legend,
  BarChart, Bar as RBar, XAxis, YAxis, CartesianGrid, ScatterChart, Scatter, ZAxis, LineChart, Line, Cell, LabelList, ReferenceLine,
} from 'recharts';
import { ChartTooltip } from './ui';
import { modelColor, shortName, speedOf, fmtNum, fmtMs, SHORT, REFERENCE } from '../util';
import type { Suite } from '../api';

const tick = { fill: '#9391a8', fontSize: 12 };

export function RadarCompare({ models, suites, height = 360 }: { models: any[]; suites: Suite[]; height?: number }) {
  const qs = suites.filter((s) => s.id !== 'speed' && s.id !== 'energy');
  const data = qs.map((s) => {
    const row: any = { suite: SHORT[s.id] || s.name, full: s.name, ref: 100 };
    models.forEach((m) => { row[`m${m.id}`] = m.suites?.[s.id]?.score != null ? Math.round(m.suites[s.id].score * 100) : 0; });
    return row;
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={data} outerRadius="74%">
        <PolarGrid />
        <PolarAngleAxis dataKey="suite" tick={tick} />
        <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fill: '#5f5d73', fontSize: 10 }} axisLine={false} tickCount={5} />
        <Radar name={`${REFERENCE.name} (ref.)`} dataKey="ref" stroke={REFERENCE.color} fill="none" strokeDasharray="5 4" strokeWidth={1.6} dot={false} isAnimationActive={false} />
        {models.map((m) => (
          <Radar key={m.id} name={shortName(m)} dataKey={`m${m.id}`} stroke={modelColor(m.id)} fill={modelColor(m.id)} fillOpacity={0.14} strokeWidth={2.2} animationDuration={1100} dot={{ r: 3, fill: modelColor(m.id), strokeWidth: 0 }} />
        ))}
        <Tooltip content={<ChartTooltip fmt={(v: number) => `${v}%`} />} />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function SuiteBars({ models, suites, height = 360 }: { models: any[]; suites: Suite[]; height?: number }) {
  const qs = suites.filter((s) => s.id !== 'speed' && s.id !== 'energy');
  const data = qs.map((s) => {
    const row: any = { suite: SHORT[s.id] || s.name };
    models.forEach((m) => { row[`m${m.id}`] = m.suites?.[s.id]?.score != null ? Math.round(m.suites[s.id].score * 100) : null; });
    return row;
  });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 10, right: 10, left: -18, bottom: 0 }} barGap={3}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="suite" tick={tick} axisLine={false} tickLine={false} interval={0} angle={-20} textAnchor="end" height={64} />
        <YAxis domain={[0, 105]} tick={tick} axisLine={false} tickLine={false} />
        <ReferenceLine y={100} stroke={REFERENCE.color} strokeDasharray="5 4" label={{ value: `${REFERENCE.name} = 100%`, position: 'insideTopRight', fill: REFERENCE.color, fontSize: 11 }} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} content={<ChartTooltip fmt={(v: number) => `${v}%`} />} />
        {models.map((m) => (
          <RBar key={m.id} name={shortName(m)} dataKey={`m${m.id}`} fill={modelColor(m.id)} radius={[6, 6, 2, 2]} maxBarSize={26} animationDuration={900} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MetricBars({ models, pick, unit, better = 'high', height }: { models: any[]; pick: (m: any) => number | null; unit?: string; better?: 'high' | 'low'; height?: number }) {
  const data = models.map((m) => ({ name: shortName(m), v: pick(m), id: m.id })).filter((d) => d.v != null).sort((a, b) => (better === 'high' ? b.v - a.v : a.v - b.v));
  const h = height || Math.max(120, data.length * 46 + 20);
  if (!data.length) return <div className="muted small" style={{ padding: 20 }}>No data yet</div>;
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }}>
        <XAxis type="number" hide domain={[0, 'dataMax']} />
        <YAxis type="category" dataKey="name" width={150} tick={tick} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} content={<ChartTooltip fmt={(v: number) => `${fmtNum(v)}${unit ? ` ${unit}` : ''}`} />} />
        <RBar dataKey="v" name={unit || 'value'} radius={[4, 10, 10, 4]} barSize={20} animationDuration={900}>
          {data.map((d) => <Cell key={d.id} fill={modelColor(d.id)} />)}
          <LabelList dataKey="v" position="right" formatter={(v: number) => (unit === 'ms' ? fmtMs(v) : fmtNum(v))} style={{ fill: '#ecebf5', fontSize: 12, fontWeight: 600 }} />
        </RBar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SpeedQuality({ models, height = 340 }: { models: any[]; height?: number }) {
  const pts = models.map((m) => ({ id: m.id, name: shortName(m), x: speedOf(m).tps, y: m.overall != null ? m.overall * 100 : null, z: m.params_b || 4 })).filter((p) => p.x != null && p.y != null);
  if (!pts.length) return <div className="muted small" style={{ padding: 40, textAlign: 'center' }}>Run a speed + quality benchmark to see the trade-off map.</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ top: 16, right: 24, left: -8, bottom: 14 }}>
        <CartesianGrid />
        <XAxis type="number" dataKey="x" name="Decode" unit=" t/s" tick={tick} axisLine={false} tickLine={false} label={{ value: 'decode speed (tokens/s) →', position: 'insideBottom', offset: -8, fill: '#5f5d73', fontSize: 11 }} />
        <YAxis type="number" dataKey="y" name="Quality" unit="%" domain={[0, 100]} tick={tick} axisLine={false} tickLine={false} label={{ value: 'quality ↑', angle: -90, position: 'insideLeft', offset: 18, fill: '#5f5d73', fontSize: 11 }} />
        <ZAxis type="number" dataKey="z" range={[110, 620]} />
        <Tooltip cursor={{ strokeDasharray: '4 4', stroke: 'rgba(255,255,255,.2)' }} content={({ active, payload }: any) => active && payload?.length ? (
          <div className="tooltip-box"><div className="t">{payload[0].payload.name}</div>
            <div className="r"><span>Decode</span><b className="num">{fmtNum(payload[0].payload.x)} t/s</b></div>
            <div className="r"><span>Quality</span><b className="num">{payload[0].payload.y.toFixed(0)}%</b></div></div>) : null} />
        <Scatter data={pts} animationDuration={900}>
          {pts.map((p) => <Cell key={p.id} fill={modelColor(p.id)} fillOpacity={0.75} stroke={modelColor(p.id)} strokeWidth={2} />)}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({ data, lines, height = 220, yFmt }: { data: any[]; lines: { key: string; name: string; color: string }[]; height?: number; yFmt?: (v: number) => string }) {
  if (data.length < 2) return <div className="muted small" style={{ padding: '30px 0', textAlign: 'center' }}>Run this model at least twice to see a trend.</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} />
        <YAxis tick={tick} axisLine={false} tickLine={false} tickFormatter={yFmt} />
        <Tooltip content={<ChartTooltip fmt={(v: number) => (yFmt ? yFmt(v) : fmtNum(v))} />} />
        {lines.map((l) => <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2.6} dot={{ r: 4, fill: l.color, strokeWidth: 0 }} activeDot={{ r: 6 }} animationDuration={900} connectNulls />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function LiveSpark({ values, color = '#22d3ee', height = 70 }: { values: number[]; color?: string; height?: number }) {
  const data = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 6, right: 4, left: 4, bottom: 6 }}>
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2.2} dot={false} isAnimationActive={false} />
        <YAxis hide domain={[0, 'dataMax']} />
      </LineChart>
    </ResponsiveContainer>
  );
}
