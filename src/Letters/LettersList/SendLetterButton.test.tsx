import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OurLetterContract, IncomingLetterContract } from "../../../Typings/bussinesTypes";
import * as correspondence from "../../Correspondence/correspondenceApi";
import { dispatchApi, Dispatch, DispatchSummary } from "../../Correspondence/dispatchApi";
import { SendLetterButton } from "./SendLetterButton";

function open(isOur = true) {
    const letter = { id: 8, isOur, _project: { ourId: "ABC" } } as OurLetterContract | IncomingLetterContract;
    render(<MemoryRouter><Routes>
        <Route path="/" element={<SendLetterButton layout="vertical" dataObject={letter} />} />
        <Route path="/correspondence/dispatch/11" element={<p>Edytor</p>} />
    </Routes></MemoryRouter>);
}

describe("SendLetterButton", () => {
    afterEach(() => vi.restoreAllMocks());

    it("pomija pisma przychodzące", () => {
        const list = vi.spyOn(dispatchApi, "list");
        open(false);
        expect(screen.queryByRole("button")).toBeNull();
        expect(list).not.toHaveBeenCalled();
    });

    it("wyłącza akcję bez skrzynki i nie tworzy szkicu przy sprawdzaniu", async () => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        const status = vi.spyOn(correspondence, "fetchSyncStatus").mockResolvedValue({ mailboxes: [] });
        const create = vi.spyOn(dispatchApi, "create");
        open();
        expect(await screen.findByTitle(/Brak dostępnej skrzynki/)).toBeInTheDocument();
        expect(status).toHaveBeenCalledWith({ projectOurId: "ABC" });
        expect(screen.getByRole("button", { name: "Wyślij pismo" })).toBeDisabled();
        expect(create).not.toHaveBeenCalled();
    });

    it.each(["szkic", "odmowa"])("jawne otwarcie pisma bez zlecenia – %s", async outcome => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        vi.spyOn(correspondence, "fetchSyncStatus").mockResolvedValue({ mailboxes: [
            { id: 4, address: "test@example.org", lastAttemptAt: null, lastSuccessAt: null },
        ] });
        const create = vi.spyOn(dispatchApi, "create");
        if (outcome === "szkic") create.mockResolvedValue({ id: 11 } as Dispatch);
        else create.mockRejectedValue({ status: 404 });
        open();
        const button = screen.getByRole("button", { name: "Wyślij pismo" });
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        expect(create).toHaveBeenCalledWith({ letterId: 8 });
        if (outcome === "szkic") expect(await screen.findByText("Edytor")).toBeInTheDocument();
        else {
            expect(await screen.findByText(/Brak dostępnej skrzynki/)).toBeInTheDocument();
            expect(button).toBeDisabled();
        }
    });

    it.each([["DRAFT", "szkic"], ["TO_CLARIFY", "do wyjaśnienia"], ["SENT", "wysłano z PS"]])(
        "otwiera istniejącą wysyłkę – %s", async (state, label) => {
            const list = vi.spyOn(dispatchApi, "list").mockResolvedValue([{ id: 11, state } as DispatchSummary]);
            const create = vi.spyOn(dispatchApi, "create");
            open();
            fireEvent.click(await screen.findByRole("button", { name: "Wysyłka: " + label }));
            expect(list).toHaveBeenCalledWith(8);
            expect(await screen.findByText("Edytor")).toBeInTheDocument();
            expect(create).not.toHaveBeenCalled();
        });
});
