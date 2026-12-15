import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CorrespondencePage from "./CorrespondencePage";
import { normalizeCriteria } from "./correspondenceApi";

const mocks = vi.hoisted(() => ({ table: vi.fn(), sync: vi.fn() }));
vi.mock("../View/Resultsets/FilterableTable/FilterableTable", () => ({
    default: (props: any) => { mocks.table(props); return <div data-testid="table" />; },
}));
vi.mock("./MessageView", () => ({ MessageView: () => null }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()), syncMailboxes: mocks.sync,
}));

const open = (url = "/correspondence") => render(<MemoryRouter initialEntries={[url]}><CorrespondencePage /></MemoryRouter>);
const lastCriteria = () => mocks.table.mock.calls[mocks.table.mock.calls.length - 1][0].fixedCriteria;

describe("CorrespondencePage", () => {
    beforeEach(() => vi.clearAllMocks());

    it("zmiana zakładki zmienia folder w kryteriach, a Szkice nie pytają o nic", () => {
        open("/correspondence?mailboxId=3&caseId=7");
        expect(lastCriteria()).toMatchObject({ folder: "INBOX", mailboxId: 3, caseId: 7 });
        fireEvent.click(screen.getByText("Wysłane"));
        expect(lastCriteria().folder).toBe("SENT");
        fireEvent.click(screen.getByText("Wymagające reakcji"));
        expect(lastCriteria().folder).toBe("ATTENTION");
        mocks.table.mockClear();
        fireEvent.click(screen.getByText("Szkice"));
        expect(mocks.table).not.toHaveBeenCalled();
        expect(screen.getByText(/Szkice pism powstają w PS/)).toBeInTheDocument();
    });

    it("nie synchronizuje przy otwarciu; Odśwież synchronizuje i pokazuje godzinę oraz błąd skrzynki", async () => {
        mocks.sync.mockResolvedValue({ remaining: 0, mailboxes: [{ id: 1, address: "nys@envi.com.pl", lastRunAt: "2026-12-16T10:05:00Z", error: "Logowanie odrzucone" }] });
        open();
        expect(mocks.sync).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Odśwież"));
        expect(await screen.findByText(/Zsynchronizowano \d\d:\d\d/)).toBeInTheDocument();
        expect(screen.getByText(/nys@envi.com.pl: Logowanie odrzucone/)).toBeInTheDocument();
        expect(mocks.sync).toHaveBeenCalledTimes(1);
    });
});

describe("normalizeCriteria", () => {
    it("zamienia _project na projectOurId i wyrzuca puste pola", () => {
        expect(normalizeCriteria({ folder: "SENT", _project: { ourId: "ABC" }, searchText: "  ", toReview: false, dateFrom: "", mailboxId: 3, extra: 1 }))
            .toEqual({ folder: "SENT", projectOurId: "ABC", mailboxId: 3 });
    });
});
