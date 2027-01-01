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
        return Response.json({ limitUsd: 10, spentUsd: 0.4, meetingLimitUsd: 10, meetingSpentUsd: 1.5, tasks: [{ task: "TIDY", name: "Porządkowanie notatek", model, changedBy: null, changedAt: null, uses: 3, usd: 0.4,
            models: [{ id: "claude-haiku-5-5", label: "Claude Haiku 5.5", ready: true }, { id: "gpt-6-luna", label: "OpenAI GPT-6 Luna", ready: false }] }] });
    });
    vi.stubGlobal("fetch", fetch);
    await act(async () => { render(<MemoryRouter><AiModelsPage title="Modele AI" /></MemoryRouter>); });
    const select = screen.getByRole("combobox", { name: "Porządkowanie notatek" });
    expect(select).toHaveValue("claude-haiku-5-5");
    expect(screen.queryByText(/nie ma klucza/)).toBeNull();
    expect(screen.getByText(/osobny limit/)).toHaveTextContent(/1,50/);
    await act(async () => { fireEvent.change(select, { target: { value: "gpt-6-luna" } }); });
    expect(fetch.mock.calls.find(([, init]) => init?.method === "PUT")![0]).toMatch(/admin\/ai-models\/TIDY$/);
    expect(select).toHaveValue("gpt-6-luna");
    expect(screen.getByText(/nie ma klucza/)).toBeVisible();
});
