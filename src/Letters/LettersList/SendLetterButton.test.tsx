import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OurLetterContract, IncomingLetterContract } from "../../../Typings/bussinesTypes";
import * as correspondence from "../../Correspondence/correspondenceApi";
import { dispatchApi, Dispatch, DispatchSummary } from "../../Correspondence/dispatchApi";
import DispatchEditor from "../../Correspondence/DispatchEditor";
import { SendLetterButton, SendLetterProvider } from "./SendLetterButton";

const box = { id: 4, address: "test@example.org", projectOurId: "ABC", canDispatch: true, lastAttemptAt: null, lastSuccessAt: null };
function open(isOur = true, count = 1, appearance?: "legacy" | "ps") {
    const letter = { id: 8, isOur, _project: { ourId: "ABC" } } as OurLetterContract | IncomingLetterContract;
    render(<MemoryRouter><Routes>
        <Route path="/" element={<SendLetterProvider>
            {Array.from({ length: count }, (_, i) =>
                <SendLetterButton key={i} layout="vertical" appearance={appearance} dataObject={{ ...letter, id: letter.id + i }} />)}
        </SendLetterProvider>} />
        <Route path="/correspondence/dispatch/11" element={<p>Edytor</p>} />
    </Routes></MemoryRouter>);
}

describe("SendLetterButton", () => {
    beforeEach(() => { vi.spyOn(correspondence, "fetchSyncStatus").mockResolvedValue({ mailboxes: [box] }); });
    afterEach(() => vi.restoreAllMocks());

    it("aktywny wiersz pokazuje czas, otwiera SENT i odczytuje ponownie po przeładowaniu", async () => {
        const sent = { id: 11, state: "SENT", sentAt: "2026-12-19T09:22:00Z", subject: "Protokół", to: [], cc: [],
            warnings: [], attachments: [], acceptedRecipients: [], rejectedRecipients: [], estimatedSize: 1 } as unknown as Dispatch;
        vi.spyOn(dispatchApi, "list").mockResolvedValue([sent]);
        const get = vi.spyOn(dispatchApi, "get").mockResolvedValue(sent);
        const app = (path: string) => <MemoryRouter initialEntries={[path]}><Routes>
            <Route path="/" element={<SendLetterProvider>
                <SendLetterButton layout="vertical" appearance="ps" dataObject={{ id: 8, isOur: true, _project: { ourId: "ABC" } } as OurLetterContract} />
            </SendLetterProvider>} />
            <Route path="/correspondence/dispatch/:id" element={<DispatchEditor />} />
        </Routes></MemoryRouter>;
        const view = render(app("/"));
        expect(await screen.findByText(/Wysyłka maila: .*10:22/)).toBeVisible();
        fireEvent.click(screen.getByRole("button", { name: "Wysyłka: wysłana" }));
        await screen.findByText("Protokół");
        expect(screen.queryByLabelText("Temat")).toBeNull();
        view.unmount();
        render(app("/correspondence/dispatch/11"));
        await screen.findByText("Protokół");
        expect(get).toHaveBeenCalledTimes(2);
        expect(get).toHaveBeenLastCalledWith(11);
        expect(screen.queryByLabelText("Temat")).toBeNull();
    });

    it("pomija pisma przychodzące", () => {
        const list = vi.spyOn(dispatchApi, "list");
        open(false);
        expect(screen.queryByRole("button")).toBeNull();
        expect(list).not.toHaveBeenCalled();
    });

    it.each([[], [{ ...box, canDispatch: false }], [{ ...box, projectOurId: "XYZ" }]].map(mailboxes => ({ mailboxes })))(
        "ukrywa akcję bez skrzynki projektu w pilotażu, jedno sprawdzenie na listę %#", async status => {
        const list = vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        vi.mocked(correspondence.fetchSyncStatus).mockResolvedValue(status);
        const create = vi.spyOn(dispatchApi, "create");
        open(true, 3);
        await waitFor(() => expect(correspondence.fetchSyncStatus).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole("button")).toBeNull();
        expect(list).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
    });

    it("po błędzie sprawdzania skrzynek pokazuje zablokowaną akcję z wyjaśnieniem", async () => {
        vi.mocked(correspondence.fetchSyncStatus).mockRejectedValue(new Error("offline"));
        const list = vi.spyOn(dispatchApi, "list");
        open();
        const button = await screen.findByRole("button", { name: "Wyślij pismo" });
        expect(button).toBeDisabled();
        expect(screen.getByTitle("Nie udało się sprawdzić dostępności wysyłki.")).toContainElement(button);
        expect(list).not.toHaveBeenCalled();
    });

    it("udostępnia wysyłkę wielu pismom po jednym pobraniu skrzynek", async () => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        open(true, 3);
        await waitFor(() => expect(screen.getAllByRole("button", { name: "Wyślij pismo" })).toHaveLength(3));
        expect(correspondence.fetchSyncStatus).toHaveBeenCalledTimes(1);
    });

    it.each(["szkic", "odmowa"])("jawne otwarcie pisma bez zlecenia – %s", async outcome => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        const create = vi.spyOn(dispatchApi, "create");
        if (outcome === "szkic") create.mockResolvedValue({ id: 11 } as Dispatch);
        else create.mockRejectedValue({ status: 404 });
        open();
        const button = await screen.findByRole("button", { name: "Wyślij pismo" });
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        expect(create).toHaveBeenCalledWith({ letterId: 8 });
        if (outcome === "szkic") expect(await screen.findByText("Edytor")).toBeInTheDocument();
        else {
            expect(await screen.findByText(/Brak dostępnej skrzynki/)).toBeInTheDocument();
            expect(button).toBeDisabled();
        }
    });

    it("ps: natywny przycisk z dostępną nazwą, blokada, brak propagacji kliknięcia do wiersza", async () => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 11 } as Dispatch);
        const row = vi.fn();
        render(<MemoryRouter><Routes>
            <Route path="/" element={<SendLetterProvider><div onClick={row}>
                <SendLetterButton layout="vertical" appearance="ps" dataObject={{ id: 8, isOur: true, _project: { ourId: "ABC" } } as OurLetterContract} />
            </div></SendLetterProvider>} />
            <Route path="/correspondence/dispatch/11" element={<p>Edytor</p>} />
        </Routes></MemoryRouter>);
        const button = await screen.findByRole("button", { name: "Wyślij pismo" });
        expect(button).toHaveClass("tw-text-ps-primary-outline", "disabled:tw-text-ps-disabled-text");
        expect(button).not.toHaveClass("icon");
        expect(button).not.toHaveClass("text-primary");
        expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        expect(await screen.findByText("Edytor")).toBeInTheDocument();
        expect(row).not.toHaveBeenCalled();
    });

    it.each(["legacy", "ps"] as const)("%s: ikona jest ukryta przed czytnikiem (aria-hidden=true), przycisk ma dostępną nazwę", async appearance => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        open(true, 1, appearance);
        const button = await screen.findByRole("button", { name: "Wyślij pismo" });
        expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    });

    it("ps: po błędzie sprawdzania blokada zostaje, a nazwa i wyjaśnienie są dostępne", async () => {
        vi.mocked(correspondence.fetchSyncStatus).mockRejectedValue(new Error("offline"));
        open(true, 1, "ps");
        const button = await screen.findByRole("button", { name: "Wyślij pismo" });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("aria-description", "Nie udało się sprawdzić dostępności wysyłki.");
    });

    it.each([["DRAFT", "szkic"], ["TO_CLARIFY", "wymaga wyjaśnienia"], ["SENT", "wysłana"]])(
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
