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
            models: [{ id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "Anthropic", ready: true }, { id: "gpt-6-luna", label: "OpenAI GPT-6 Luna", provider: "OpenAI", ready: false }] }] });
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

it("przy szybkich zmianach z klawiatury zapisuje ostatni wybór, a nieudany zapis wraca do modelu z serwera", async () => {
    let model = "a", fail = false;
    const sent: string[] = [], release: (() => void)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
            const next = JSON.parse(String(init.body)).model;
            sent.push(next);
            await new Promise<void>(resolve => release.push(resolve));
            if (fail) return Response.json({ errorMessage: "x" }, { status: 500 });
            model = next;
        }
        return Response.json({ groups: [{ id: "HELP", name: "Pomoc", limitUsd: null, spentUsd: 0 }], tasks: [{ task: "HELP", group: "HELP", name: "Odpowiedzi", model, changedBy: null, changedAt: null, uses: 0, usd: 0,
            models: ["a", "b", "c"].map(id => ({ id, label: id, provider: "Firma", ready: true })) }] });
    }));
    await act(async () => { render(<MemoryRouter><AiModelsPage title="Modele AI" /></MemoryRouter>); });
    const select = screen.getByRole("combobox", { name: "Odpowiedzi" });
    const pick = (value: string) => act(async () => { fireEvent.change(select, { target: { value } }); });
    await pick("b"); await pick("c");
    expect(select).toHaveValue("c");
    expect(select).toBeEnabled();
    await act(async () => release.shift()!()); await act(async () => release.shift()!());
    expect(sent).toEqual(["b", "c"]);
    expect(select).toHaveValue("c");
    fail = true;
    await pick("off");
    await act(async () => release.shift()!());
    expect(screen.getByRole("alert")).toHaveTextContent(/Nie udało się potwierdzić/);
    expect(select).toHaveValue("c");
});
