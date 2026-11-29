"use client";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";

export function SpendResultChart({ data, resultLabel, costLabel }: { data: { date: string; spend: number; results: number; cost: number | null }[]; resultLabel: string; costLabel: string }) {
  const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#1B2643" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmt} tick={{ fontSize: 11, fill: "#8D9BB8" }} axisLine={false} tickLine={false} minTickGap={16} />
          <YAxis yAxisId="l" tick={{ fontSize: 11, fill: "#8D9BB8" }} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => `R$${Math.round(v)}`} />
          <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: "#8D9BB8" }} axisLine={false} tickLine={false} width={40} />
          <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #26345A", background: "#111A30", color: "#E7ECF7", fontSize: 12 }} labelFormatter={(l) => fmt(String(l))}
            formatter={(v: any, n: any) => (n === "Investimento" || n === costLabel ? `R$ ${Number(v).toFixed(2)}` : Number(v).toFixed(0))} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="l" dataKey="spend" name="Investimento" fill="#3A2B78" radius={[3, 3, 0, 0]} maxBarSize={18} />
          <Line yAxisId="r" dataKey="results" name={resultLabel} stroke="#9B7BFF" strokeWidth={2} dot={false} />
          <Line yAxisId="l" dataKey="cost" name={costLabel} stroke="#5C6B8C" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
