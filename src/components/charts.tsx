"use client";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";

export function SpendResultChart({ data, resultLabel, costLabel }: { data: { date: string; spend: number; results: number; cost: number | null }[]; resultLabel: string; costLabel: string }) {
  const fmt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#EEF1F5" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmt} tick={{ fontSize: 11, fill: "#8A94A0" }} axisLine={false} tickLine={false} minTickGap={16} />
          <YAxis yAxisId="l" tick={{ fontSize: 11, fill: "#8A94A0" }} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => `R$${Math.round(v)}`} />
          <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: "#8A94A0" }} axisLine={false} tickLine={false} width={40} />
          <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #E4E8EE", fontSize: 12 }} labelFormatter={(l) => fmt(String(l))}
            formatter={(v: any, n: any) => (n === "Investimento" || n === costLabel ? `R$ ${Number(v).toFixed(2)}` : Number(v).toFixed(0))} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="l" dataKey="spend" name="Investimento" fill="#A6CCF1" radius={[3, 3, 0, 0]} maxBarSize={18} />
          <Line yAxisId="r" dataKey="results" name={resultLabel} stroke="#0062C6" strokeWidth={2} dot={false} />
          <Line yAxisId="l" dataKey="cost" name={costLabel} stroke="#1F2933" strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
