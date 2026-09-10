// Small chart primitives built from inline SVG rather than a charting library — AGENTS.md rule
// 5 asks for a written reason before any new dependency, and these are simple enough (a bar
// chart, a stat card, a status breakdown) that hand-rolling them keeps the bundle unchanged.
// Every value is also rendered as text per DESIGN.md section 11: colour is never the only
// carrier of meaning here.

export type StatCardProps = {
    label: string;
    value: string;
    helper?: string;
    tone?: "primary" | "accent" | "success" | "warning";
};

const toneClasses: Record<NonNullable<StatCardProps["tone"]>, string> = {
    primary: "bg-primary-soft text-primary-soft-fg",
    accent: "bg-accent-soft text-accent-soft-fg",
    success: "bg-success-soft text-success-soft-fg",
    warning: "bg-warning-soft text-warning-soft-fg",
};

export function StatCard({ label, value, helper, tone = "primary" }: StatCardProps) {
    return (
        <div className={`rounded-lg p-3 ${toneClasses[tone]}`}>
            <p className="text-xs">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-fg">{value}</p>
            {helper && <p className="mt-1 text-xs text-fg-muted">{helper}</p>}
        </div>
    );
}

export type BarChartProps = {
    title: string;
    data: { label: string; value: number }[];
    valueFormatter?: (value: number) => string;
    barClassName?: string;
};

/** A single-series vertical bar chart. Each bar carries its own value label. */
export function BarChart({
    title,
    data,
    valueFormatter = (value) => String(value),
    barClassName = "fill-primary",
}: BarChartProps) {
    const max = Math.max(...data.map((point) => point.value), 1);
    const width = 640;
    const height = 220;
    const paddingLeft = 8;
    const paddingBottom = 28;
    const chartHeight = height - paddingBottom;
    const barGap = 16;
    const barWidth = (width - paddingLeft * 2 - barGap * (data.length - 1)) / data.length;

    return (
        <figure aria-label={title}>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-auto w-full overflow-visible"
                aria-hidden="true"
            >
                <title>{title}</title>
                <line
                    x1={paddingLeft}
                    y1={chartHeight}
                    x2={width - paddingLeft}
                    y2={chartHeight}
                    className="stroke-line"
                    strokeWidth={1}
                />
                {data.map((point, index) => {
                    const barHeight = (point.value / max) * (chartHeight - 24);
                    const x = paddingLeft + index * (barWidth + barGap);
                    const y = chartHeight - barHeight;
                    return (
                        <g key={point.label}>
                            <rect
                                x={x}
                                y={y}
                                width={barWidth}
                                height={barHeight}
                                rx={4}
                                className={barClassName}
                            />
                            <text
                                x={x + barWidth / 2}
                                y={y - 8}
                                textAnchor="middle"
                                className="fill-fg-muted font-sans text-[11px] tabular-nums"
                            >
                                {valueFormatter(point.value)}
                            </text>
                            <text
                                x={x + barWidth / 2}
                                y={chartHeight + 18}
                                textAnchor="middle"
                                className="fill-fg-subtle font-sans text-[11px]"
                            >
                                {point.label}
                            </text>
                        </g>
                    );
                })}
            </svg>
            <figcaption className="sr-only">
                {data.map((point) => `${point.label}: ${valueFormatter(point.value)}`).join(", ")}
            </figcaption>
        </figure>
    );
}

export type StatusBreakdownProps = {
    items: {
        label: string;
        value: number;
        tone: "primary" | "accent" | "success" | "warning" | "danger" | "neutral";
    }[];
};

const dotClasses: Record<StatusBreakdownProps["items"][number]["tone"], string> = {
    primary: "bg-primary",
    accent: "bg-accent",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
    neutral: "bg-ink-400",
};

/** A labelled list rather than a pie chart, so status is always legible as text, not just hue. */
export function StatusBreakdown({ items }: StatusBreakdownProps) {
    const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
    return (
        <ul className="space-y-2.5">
            {items.map((item) => (
                <li key={item.label} className="flex items-center gap-3">
                    <span
                        className={`size-2.5 shrink-0 rounded-full ${dotClasses[item.tone]}`}
                        aria-hidden="true"
                    />
                    <span className="w-32 shrink-0 truncate text-sm text-fg-muted">
                        {item.label}
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                        <span
                            className={`block h-full rounded-full ${dotClasses[item.tone]}`}
                            style={{ width: `${(item.value / total) * 100}%` }}
                        />
                    </span>
                    <span className="w-10 shrink-0 text-right font-mono text-sm tabular-nums text-fg">
                        {item.value}
                    </span>
                </li>
            ))}
        </ul>
    );
}
