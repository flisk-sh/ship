// Lines or bars over time, in the data colors of Astryx. The numbers are also in a table for people who cannot see the picture.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@astryxdesign/core/Card';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { StopIcon } from '@heroicons/react/24/solid';

const COLORS = ['blue', 'orange', 'purple', 'teal'] as const;
const ink = (i: number) => `var(--color-data-categorical-${COLORS[i % COLORS.length]})`;
const tick = { fontSize: 12, fill: 'var(--color-text-secondary)' };

export interface ChartSeries { key: string; label: string }
export interface ChartProps {
  /** What the picture shows, in words. */
  label: string;
  /** Rows with "at" for the bottom axis and one number for each series. */
  rows: { at: string; [key: string]: string | number }[];
  series: ChartSeries[];
  kind?: 'line' | 'bar';
  height?: number;
}

function Hover({ active, payload, label }: { active?: boolean; label?: string | number; payload?: readonly { name?: string | number; value?: unknown }[] }) {
  if (!active || !payload?.length) return null;
  return (
    <Card padding={3} elevation="med">
      <VStack gap={1}>
        <Text type="supporting" color="secondary">{label}</Text>
        {payload.map((p) => <Text key={p.name} type="supporting" hasTabularNumbers>{p.name}: {String(p.value)}</Text>)}
      </VStack>
    </Card>
  );
}

export default function Chart({ label, rows, series, kind = 'line', height = 260 }: ChartProps) {
  const Frame = kind === 'line' ? LineChart : BarChart;
  return (
    <VStack gap={3} role="group" aria-label={label}>
      <ResponsiveContainer width="100%" height={height}>
        <Frame data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="at" tick={tick} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
          <Tooltip content={<Hover />} cursor={{ stroke: 'var(--color-border)', fill: 'var(--color-background-muted)' }} />
          {series.map((s, i) => (kind === 'line'
            ? <Line key={s.key} dataKey={s.key} name={s.label} stroke={ink(i)} strokeWidth={2} dot={false} isAnimationActive={false} />
            : <Bar key={s.key} dataKey={s.key} name={s.label} fill={ink(i)} radius={[4, 4, 0, 0]} isAnimationActive={false} />))}
        </Frame>
      </ResponsiveContainer>
      {series.length > 1 && (
        <HStack gap={4} wrap="wrap">
          {series.map((s, i) => <HStack key={s.key} gap={1} vAlign="center"><Icon icon={(p) => <StopIcon {...p} fill={ink(i)} />} size="xsm" /><Text type="supporting" color="secondary">{s.label}</Text></HStack>)}
        </HStack>
      )}
      <VisuallyHidden>
        <Table data={rows} idKey="at" columns={[{ key: 'at', header: 'When' }, ...series.map((s) => ({ key: s.key, header: s.label }))]} />
      </VisuallyHidden>
    </VStack>
  );
}
