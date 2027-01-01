import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import AiModelsPage from "./AiModelsPage";

afterEach(() => vi.unstubAllGlobals());

it("zmienia model czynności i mówi, gdy dostawca nie ma klucza na serwerze", async () => {
    let model = "claude-haiku-5-5";
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") model = JSON.parse(String(init.body)).model;
        return Response.json({ groups: [{ id: "PS", name: "Notatki", limitUsd: 10, spentUsd: 0.004 }, { id: "MEETING", name: "Spotkania", limitUsd: 10, spentUsd: 10 }, { id: "HELP", name: "Pomoc", limitUsd: null, spentUsd: 2 }],
            tasks: [{ task: "TIDY", group: "PS", name: "Porządkowanie notatek", model, changedBy: null, changedAt: null, uses: 3, usd: 0.4,
            models: [{ id: "claude-haiku-5-5", label: "Claude Haiku 5.5", ready: true }, { id: "gpt-6-luna", label: "OpenAI GPT-6 Luna", ready: false }] }] });
    });
    vi.stubGlobal("fetch", fetch);
    await act(async () => { render(<MemoryRouter><AiModelsPage title="Modele AI" /></MemoryRouter>); });
    const select = screen.getByRole("combobox", { name: "Porządkowanie notatek" });
    expect(select).toHaveValue("claude-haiku-5-5");
    expect(screen.queryByText(/nie ma klucza/)).toBeNull();
    expect(screen.getByRole("region", { name: "Notatki" })).toHaveTextContent(/poniżej 0,01/);
    expect(screen.getAllByText(/jest wyczerpany/)).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Spotkania" })).toHaveTextContent(/jest wyczerpany/);
    await act(async () => { fireEvent.change(select, { target: { value: "gpt-6-luna" } }); });
    expect(fetch.mock.calls.find(([, init]) => init?.method === "PUT")![0]).toMatch(/admin\/ai-models\/TIDY$/);
    expect(select).toHaveValue("gpt-6-luna");
    expect(screen.getByText("Zapisano.")).toBeVisible();
    expect(screen.getByText(/nie ma klucza/)).toBeVisible();
});
