import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CorrespondencePage from "./CorrespondencePage";
import { formatSyncTime } from "./correspondenceApi";
import { attachmentUrl, normalizeCriteria } from "./correspondenceApi";
import RepositoryReact from "../React/RepositoryReact";
import { dispatchApi, DispatchSummary } from "./dispatchApi";

const mocks = vi.hoisted(() => ({ table: vi.fn(), sync: vi.fn(), status: vi.fn() }));
vi.mock("../View/Resultsets/FilterableTable/FilterableTable", () => ({
    default: (props: any) => { mocks.table(props); return <div data-testid="table" />; },
}));
vi.mock("./MessageView", () => ({ MessageView: () => null }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()), syncMailboxes: mocks.sync, fetchSyncStatus: mocks.status,
}));

const open = (url = "/correspondence") => render(<MemoryRouter initialEntries={[url]}><CorrespondencePage /></MemoryRouter>);
const lastCriteria = () => mocks.table.mock.calls[mocks.table.mock.calls.length - 1][0].fixedCriteria;

describe("CorrespondencePage", () => {
    beforeEach(() => { vi.clearAllMocks(); mocks.status.mockResolvedValue({ mailboxes: [] }); });

    it("Szkice korzystają z listy wysyłek i zachowują zawężenie do skrzynki", async () => {
        mocks.status.mockResolvedValue({ mailboxes: [{ id: 3, address: "test@example.org" }] });
        const row = { mailboxId: 3, state: "DRAFT", copyState: "NONE" } as DispatchSummary;
        vi.spyOn(dispatchApi, "list").mockResolvedValue([
            { ...row, id: 8, subject: "Do poprawy" },
            { ...row, id: 9, subject: "W toku", state: "SENDING" },
            { ...row, id: 10, subject: "Sprawdź", state: "TO_CLARIFY" },
            { ...row, id: 11, subject: "Bez kopii", state: "SENT", copyState: "FAILED" },
            { ...row, id: 12, subject: "Z kopią", state: "SENT", copyState: "OK" },
            { ...row, id: 13, subject: "Inna skrzynka", mailboxId: 2 },
        ]);
        open("/correspondence?mailboxId=3&caseId=7");
        expect(lastCriteria()).toMatchObject({ folder: "INBOX", mailboxId: 3, caseId: 7 });
        fireEvent.click(screen.getByText("Wysłane"));
        expect(lastCriteria().folder).toBe("SENT");
        fireEvent.click(screen.getByText("Wymagające reakcji"));
        expect(lastCriteria().folder).toBe("ATTENTION");
        mocks.table.mockClear();
        fireEvent.click(screen.getByText("Szkice"));
        expect(mocks.table).not.toHaveBeenCalled();
        expect(await screen.findByRole("link", { name: /Do poprawy/ })).toHaveAttribute("href", "/correspondence/dispatch/8");
        expect(screen.getByText("W toku")).toBeInTheDocument();
        expect(screen.getByText("Sprawdź")).toBeInTheDocument();
        expect(screen.getByText(/brak potwierdzonej kopii/)).toBeInTheDocument();
        expect(screen.queryByText("Z kopią")).toBeNull();
        expect(screen.queryByText("Inna skrzynka")).toBeNull();
        fireEvent.click(screen.getByText("Odśwież szkice"));
        expect(await screen.findByText("Do poprawy")).toBeInTheDocument();
        expect(screen.queryByText("Inna skrzynka")).toBeNull();
        expect(mocks.status).toHaveBeenLastCalledWith({ mailboxId: 3, contractId: undefined, projectOurId: undefined });
        expect(mocks.sync).not.toHaveBeenCalled();
    });

    it("powrót z edytora otwiera zakładkę Szkice bez ładowania listy wątków", async () => {
        vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
        open("/correspondence?folder=DRAFTS");
        expect(await screen.findByText(/Brak szkiców/)).toBeInTheDocument();
        expect(mocks.table).not.toHaveBeenCalled();
    });

    it("nie synchronizuje przy otwarciu; Odśwież synchronizuje tylko skrzynki zawężenia i pokazuje godzinę oraz błąd skrzynki", async () => {
        mocks.sync.mockResolvedValue({ remaining: 0, mailboxes: [{ id: 1, address: "nys@example.org", lastAttemptAt: new Date().toISOString(), lastSuccessAt: new Date().toISOString(), error: "Logowanie odrzucone" }] });
        open("/correspondence?contractId=12");
        expect(mocks.sync).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Odśwież"));
        expect(await screen.findByText(/Zsynchronizowano \d\d:\d\d$/)).toBeInTheDocument();
        expect(screen.getByText(/nys@example.org: Logowanie odrzucone/)).toBeInTheDocument();
        expect(mocks.sync).toHaveBeenCalledTimes(1);
        expect(mocks.sync.mock.calls[0][0]).toEqual({ mailboxId: undefined, projectOurId: undefined, contractId: 12 }); // pkt 17
    });

    it("pkt 17: stan skrzynek z osobnej trasy przy otwarciu - błąd skrzynki bez wiadomości widać bez listy", async () => {
        mocks.status.mockResolvedValue({ mailboxes: [{ id: 4, address: "nys@example.org", lastAttemptAt: null, lastSuccessAt: null, error: "Logowanie odrzucone" }] });
        open("/correspondence?mailboxId=4");
        expect(await screen.findByText(/nys@example.org: Logowanie odrzucone/)).toBeInTheDocument();
        expect(screen.getByText("Brak informacji o ostatniej synchronizacji")).toBeInTheDocument();
        expect(mocks.status).toHaveBeenCalledWith({ mailboxId: 4, projectOurId: undefined, contractId: undefined });
        expect(mocks.sync).not.toHaveBeenCalled();
    });

    it("r3 pkt 12: próba bez zakończonej synchronizacji nie daje napisu „Zsynchronizowano”", async () => {
        mocks.status.mockResolvedValue({ mailboxes: [{ id: 4, address: "p@example.org", lastAttemptAt: new Date().toISOString(), lastSuccessAt: null, error: null }] });
        open("/correspondence?mailboxId=4");
        expect(await screen.findByText("Brak informacji o ostatniej synchronizacji")).toBeInTheDocument();
        expect(screen.queryByText(/Zsynchronizowano/)).toBeNull();
    });

    it("r3 pkt 9: projekt wybrany w formularzu wyszukiwania zawęża „Odśwież”", async () => {
        vi.spyOn(RepositoryReact.prototype, "fetchItemsFromServerPOST").mockResolvedValue([]);
        mocks.sync.mockResolvedValue({ remaining: 0, mailboxes: [] });
        open("/correspondence");
        const repository = mocks.table.mock.calls[mocks.table.mock.calls.length - 1][0].repository;
        await repository.fetchItemsFromServerPOST([{ folder: "INBOX", _project: { ourId: "XYZ.01" } }]); // jak FilterPanel po „Szukaj”
        fireEvent.click(screen.getByText("Odśwież"));
        await waitFor(() => expect(mocks.sync).toHaveBeenCalledWith({ mailboxId: undefined, projectOurId: "XYZ.01", contractId: undefined }));
    });

    it("pkt 14: tabela zapamiętuje w przeglądarce tylko kryteria, nie treść poczty", () => {
        open();
        expect(mocks.table.mock.calls[mocks.table.mock.calls.length - 1][0].snapshotMode).toBe("criteria-only");
    });
});

describe("attachmentUrl", () => {
    it("pkt 6: podgląd idzie trasą, na której backend odrzuca pliki niezgodne z PDF i obrazem", () => {
        expect(attachmentUrl(5, "2.1", "preview")).toMatch(/\/correspondenceMessages\/5\/attachments\/2\.1\?preview=1$/);
        expect(attachmentUrl(5, "2", "download")).toMatch(/\?download=1$/);
    });
});

describe("normalizeCriteria", () => {
    it("zamienia _project na projectOurId i wyrzuca puste pola", () => {
        expect(normalizeCriteria({ folder: "SENT", _project: { ourId: "ABC" }, searchText: "  ", toReview: false, dateFrom: "", mailboxId: 3, extra: 1 }))
            .toEqual({ folder: "SENT", projectOurId: "ABC", mailboxId: 3 });
    });
});

describe("formatSyncTime (przegląd ekranu: status z innego dnia z datą)", () => {
    it("dziś sama godzina, inny dzień - data i godzina", () => {
        const now = new Date(2026, 11, 16, 12, 0);
        expect(formatSyncTime(new Date(2026, 11, 16, 0, 45), now)).toBe("00:45");
        expect(formatSyncTime(new Date(2026, 11, 15, 23, 10), now)).toBe("15.12.2026 23:10");
    });
});
