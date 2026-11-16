import { describe, it, expect } from "vitest";
import { matchClient } from "@/lib/domain/matching";

const clients = [
  { id: "r4x", name: "Restaurante 4X", aliases: ["4x", "rest 4x"] },
  { id: "joy", name: "JoyDrinks", aliases: ["joy drinks", "joy"] },
  { id: "voltz", name: "Voltz Motors", aliases: ["voltz"] },
  { id: "cx", name: "Cliente X", aliases: [] },
  { id: "r5", name: "Restaurante Sabor", aliases: [] },
];

describe("identificação de cliente", () => {
  it.each([
    ["restaurante 4x subir campanha", "r4x", "launch_campaign"],
    ["subir campanha restaurante 4x", "r4x", "launch_campaign"],
    ["joydrinks ajustar formulário", "joy", "form"],
    ["voltz campanha search", "voltz", "search_campaign"],
    ["cliente x revisar criativos", "cx", "creatives"],
    ["Restaurante 4X - Subir campanha", "r4x", "launch_campaign"],
  ])("%s", (title, id, cat) => {
    const r = matchClient(title, clients);
    expect(r.clientId).toBe(id);
    expect(r.needsConfirmation).toBe(false);
    expect(r.actionCategory).toBe(cat);
  });

  it("título com só 'restaurante' é ambíguo e pede confirmação", () => {
    const r = matchClient("restaurante subir campanha", clients);
    expect(r.needsConfirmation).toBe(true);
  });

  it("sem cliente reconhecido → null e confirmação", () => {
    const r = matchClient("reunião semanal de alinhamento", clients);
    expect(r.clientId).toBeNull();
    expect(r.needsConfirmation).toBe(true);
  });

  it("tolera erro de digitação em nome longo", () => {
    expect(matchClient("joydrink revisar criativos", clients).clientId).toBe("joy");
  });

  it("extrai a atividade sem o nome do cliente", () => {
    expect(matchClient("subir campanha restaurante 4x", clients).actionText).toBe("subir campanha");
  });
});
