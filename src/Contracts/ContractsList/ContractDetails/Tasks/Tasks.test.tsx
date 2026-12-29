import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import ToolsFetch from "../../../../React/Tools/ToolsFetch";
import InlineStatusDropdown from "../../../../Scrumboard/CurrentSprint/InlineStatusDropdown";
import { ContractDetailsProvider } from "../ContractDetailsContext";
import Tasks from "./Tasks";

vi.mock("./TasksFilterBody", () => ({ TasksFilterBody: () => null }));

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

const task = { id: 5, name: "Odbiór dokumentacji", status: "W trakcie", _owner: { id: 1, name: "Jan", surname: "Kowalski" } };

it("zakładka Zadania pokazuje zadania otwartej umowy także wtedy, gdy umowa wczyta się później", async () => {
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue([task]);
    const tab = (contract?: object) => <MemoryRouter><ContractDetailsProvider contract={contract as any}><Tasks /></ContractDetailsProvider></MemoryRouter>;
    const { rerender } = render(tab());
    expect(transport).not.toHaveBeenCalled();
    rerender(tab({ id: 321 }));
    expect(await screen.findByText("Odbiór dokumentacji")).toBeInTheDocument();
    expect(JSON.parse(String(transport.mock.calls[0][1].body)).orConditions).toEqual([{ contractId: 321 }]);
});

it("listę statusów otwiera też Enter na plakietce", async () => {
    render(<InlineStatusDropdown task={task as any} onSaved={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "W trakcie" }), { key: "Enter" });
    expect(await screen.findByText("Zrobione")).toBeVisible();
});
