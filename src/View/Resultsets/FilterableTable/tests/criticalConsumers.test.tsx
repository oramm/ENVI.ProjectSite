import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ToolsFetch from "../../../../React/Tools/ToolsFetch";
import MailsToCheckList from "../../../../Offers/OffersList/MailInvitations/MailsToCheckList";
import { mailsToCheckRepository } from "../../../../Offers/OffersList/OffersController";
import PersonProfilePage from "../../../../Persons/PersonProfile/PersonProfilePage";
import CorrespondencePage from "../../../../Correspondence/CorrespondencePage";
import { confirmDelete } from "./actions";
import { isolateRepositories, row } from "./table";

const request = vi.fn<typeof ToolsFetch.fetchWithRetry>();
const http = vi.fn(async (_url: string, _options: RequestInit) => Response.json([]));
beforeEach(() => {
    sessionStorage.clear();
    http.mockClear();
    vi.stubGlobal("fetch", http);
    request.mockReset().mockResolvedValue([]);
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(request);
    return isolateRepositories(mailsToCheckRepository);
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const messages = [1, 2].map(id => ({
    id, uid: id + 100, subject: "Wiadomość " + id, from: "test@example.org", to: "biuro@example.org", date: "2026-01-02",
}));

it("poczta do sprawdzenia pobiera raz szczegóły wskazanego maila i przekazuje go do ofertowania", async () => {
    const details = { ...messages[1], body: "Treść drugiego maila" };
    request.mockImplementation(async url => url.endsWith("/getEmailDetails") ? details : []);
    const add = vi.spyOn(mailsToCheckRepository, "addNewItem").mockResolvedValue(details);
    sessionStorage.setItem("filtersableTableSnapshot_mailsTocheck", JSON.stringify({ criteria: {}, storedObjects: messages }));
    render(<MemoryRouter><MailsToCheckList show handleClose={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Temat: Wiadomość 2"));
    const preview = await screen.findByText(/Treść drugiego maila/);
    expect(row("Temat: Wiadomość 2")).toContainElement(preview);
    expect(row("Temat: Wiadomość 1")).toHaveClass("row-hover");
    expect(mailsToCheckRepository.currentItems[0]).toBe(details);
    fireEvent.click(screen.getByText("Do ofertowania"));
    expect(await screen.findByText("Mail przypisany do ofertowania")).toBeInTheDocument();
    expect(add).toHaveBeenCalledExactlyOnceWith(details);
    const reads = request.mock.calls.filter(([url]) => url.endsWith("/getEmailDetails"));
    expect(reads).toHaveLength(1);
    expect(reads[0][1]).toMatchObject({ method: "POST", body: JSON.stringify({ id: 2 }) });
});

it("profil osoby utrzymuje trzy wybory o tym samym ID, po usunięciu odświeża tylko wykształcenie", async () => {
    request.mockImplementation(async url => {
        if (url.endsWith("/skills/search")) return [{ id: 5, _skill: { name: "Geodezja" } }];
        if (url.endsWith("/educations/search")) return [{ id: 5, schoolName: "Akademia" }, { id: 6, schoolName: "Liceum" }];
        if (url.endsWith("/experiences/search")) return [{ id: 5, organizationName: "Pracownia" }];
        return [];
    });
    render(<MemoryRouter initialEntries={["/person/17"]}>
        <Routes><Route path="/person/:id" element={<PersonProfilePage />} /></Routes>
    </MemoryRouter>);
    for (const name of ["Geodezja", "Pracownia", "Akademia"]) fireEvent.click(await screen.findByText(name));
    for (const part of ["skills", "educations", "experiences"]) {
        const key = "filtersableTableSnapshot_person_17_" + part;
        expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ activeRowId: 5 });
        expect(request.mock.calls.filter(([url]) => url.endsWith("/persons/17/profile/" + part + "/search"))).toHaveLength(1);
    }
    await confirmDelete(row("Akademia")!);
    await waitFor(() => expect(screen.queryByText("Akademia")).toBeNull());
    expect(request).toHaveBeenCalledTimes(3);
    expect(http.mock.calls.filter(([, options]) => options?.method === "DELETE")).toEqual([
        [expect.stringMatching(/persons\/17\/profile\/educations\/5$/), expect.objectContaining({ method: "DELETE" })],
    ]);
    expect(row("Liceum")).toBeInTheDocument();
    expect(row("Geodezja")).toHaveClass("bg-primary");
    expect(row("Pracownia")).toHaveClass("bg-primary");
});

it("Korespondencja filtruje w skrzynce, otwiera wątek i zachowuje kryteria bez treści poczty", async () => {
    const thread = { ...messages[1], body: "Treść wątku" };
    const criteria = { folder: "INBOX", mailboxId: 4, searchText: "remont" };
    const read = vi.spyOn(ToolsFetch, "fetchJsonWithSafeError").mockImplementation(async url => {
        if (url.endsWith("/status")) return { mailboxes: [] };
        if (url.endsWith("/correspondenceMessages/2?mailboxId=4")) return [thread];
        throw new Error(url);
    });
    const filtered = vi.fn();
    request.mockImplementation(async (url, options) => {
        if (!url.endsWith("/correspondenceMessages") || options.method !== "POST") throw new Error(url);
        const [query] = JSON.parse(String(options.body)).orConditions;
        if (query.folder !== criteria.folder || query.mailboxId !== criteria.mailboxId) throw new Error("Zakres");
        if (!query.searchText) return messages;
        if (query.searchText !== criteria.searchText) throw new Error("Filtr");
        filtered(query);
        return [messages[1]];
    });
    const open = () => render(<MemoryRouter initialEntries={["/correspondence?mailboxId=4"]}>
        <CorrespondencePage />
    </MemoryRouter>);
    const first = open();
    await screen.findByText("Wiadomość 1");
    fireEvent.change(screen.getByPlaceholderText(/Temat, nadawca/), { target: { value: "remont" } });
    fireEvent.click(screen.getByText("Szukaj"));
    await waitFor(() => expect(screen.queryByText("Wiadomość 1")).toBeNull());
    expect(filtered).toHaveBeenCalledExactlyOnceWith(criteria);
    fireEvent.click(await screen.findByText("Wiadomość 2"));
    expect(await screen.findByText(thread.body)).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith(expect.stringMatching(/correspondenceMessages\/2\?mailboxId=4$/), expect.anything());
    const key = Object.keys(sessionStorage).find(key => key.startsWith("filtersableTableSnapshot_correspondence-"))!;
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    expect(saved).toMatchObject({ criteria, activeRowId: 2 });
    expect(saved).not.toHaveProperty("storedObjects");
    expect(JSON.stringify(sessionStorage)).not.toMatch(/Wiadomość 2|Treść wątku|test@example/);
    first.unmount();
    open();
    await screen.findByText("Wiadomość 2");
    expect(filtered).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Wiadomość 1")).toBeNull();
});
