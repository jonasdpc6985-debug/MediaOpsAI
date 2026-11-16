import { describe, it, expect } from "vitest";
import { computeDueDate, localParts, zonedToUtc, addBusinessDays } from "@/lib/domain/dates";

const TZ = "America/Recife"; // UTC-3
// 2026-11-16 é segunda-feira
const at = (iso: string) => new Date(iso);

describe("regras de prazo", () => {
  it("simples, segunda 09h → segunda", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T12:00:00Z"), tz: TZ, complexity: "simple" })).toBe("2026-11-16");
  });
  it("simples, segunda 14h → terça (regra do meio-dia)", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T17:00:00Z"), tz: TZ, complexity: "simple" })).toBe("2026-11-17");
  });
  it("exatamente 12h00 conta como tarde", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T15:00:00Z"), tz: TZ, complexity: "simple" })).toBe("2026-11-17");
  });
  it("sexta 14h → segunda", () => {
    expect(computeDueDate({ createdAt: at("2026-11-20T17:00:00Z"), tz: TZ, complexity: "simple" })).toBe("2026-11-23");
  });
  it("sábado de manhã → segunda", () => {
    expect(computeDueDate({ createdAt: at("2026-11-21T12:00:00Z"), tz: TZ, complexity: "simple" })).toBe("2026-11-23");
  });
  it("complexa, quinta 10h → +3 dias úteis = terça", () => {
    expect(computeDueDate({ createdAt: at("2026-11-19T13:00:00Z"), tz: TZ, complexity: "complex" })).toBe("2026-11-24");
  });
  it("moderada respeita feriado cadastrado", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T12:00:00Z"), tz: TZ, complexity: "moderate", holidays: ["2026-11-17"] })).toBe("2026-11-19");
  });
  it("urgente força regra simples", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T12:00:00Z"), tz: TZ, complexity: "complex", urgent: true })).toBe("2026-11-16");
  });
  it("feriado na data-base empurra para o próximo dia útil", () => {
    expect(computeDueDate({ createdAt: at("2026-11-16T12:00:00Z"), tz: TZ, complexity: "simple", holidays: ["2026-11-16"] })).toBe("2026-11-17");
  });
});

describe("fuso horário", () => {
  it("localParts em Recife", () => {
    const p = localParts(at("2026-11-16T11:00:00Z"), TZ);
    expect(p).toMatchObject({ date: "2026-11-16", hour: 8, minute: 0, weekday: 1 });
  });
  it("zonedToUtc 08:00 Recife = 11:00Z", () => {
    expect(zonedToUtc("2026-11-16", "08:00", TZ).toISOString()).toBe("2026-11-16T11:00:00.000Z");
  });
  it("addBusinessDays pula fim de semana", () => {
    expect(addBusinessDays("2026-11-20", 1)).toBe("2026-11-23");
  });
});
