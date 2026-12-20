import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MailAccessProvider } from "./MailAccess";
import { FeedScreen } from "./FeedScreen";
import { LettersMenu } from "./LettersMenu";
import { dispatchApi } from "./dispatchApi";

const date = "2026-12-19T13:05:00Z";
const mail = { from: "anna@example.org", subject: "Termin wizji", direction: "IN", mailboxId: 5 };
const letter = { id: 1201, date, kind: "letter", key: "letter:1201",
    letter: { number: "K-1", description: "Protokół", status: "Wysłany", isOur: true }, envelope: { ...mail, id: 12, date } };
const message = { id: 1201, date, key: "mail:1201", kind: "mail", mail };
const cursor = { date, id: 1201, kind: "mail" };
const calls: Record<string, unknown>[] = [];
function role(systemRoleName: string) {
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName }));
}
beforeEach(() => {
    sessionStorage.clear();
    role("ADMIN");
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/correspondenceFeed")) {
            const query = JSON.parse(String(init?.body));
            calls.push(query);
            return Response.json({ rows: query.cursor ? [message] : [letter, message], myDraftCount: 3, nextCursor: query.cursor ? null : cursor });
        }
        if (url.endsWith("/correspondence/status")) return Response.json({ mailboxes: [{ id: 5, projectOurId: "PR", canDispatch: true }] });
        if (url.includes("/correspondenceMessages/12?")) return Response.json([{ ...mail, id: 12, date, to: "biuro@example.org", body: "Dane prywatne" }]);
        return Response.json([]);
    }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it.each(["CLIENT", "CONTRACT_WORKER", "EXTERNAL_USER"])("bez poczty (%s) zostaje rejestr bez licznika i zapytań o maile", roleName => {
    role(roleName);
    render(<MemoryRouter><MailAccessProvider><LettersMenu /><FeedScreen register /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(screen.getByText("Pisma"));
    expect(screen.getByRole("button", { name: "Pisma" })).toBeVisible();
    expect(screen.queryByText("Korespondencja")).toBeNull();
    expect(screen.queryByText("Dane prywatne")).toBeNull();
    expect(calls).toHaveLength(0);
});

it("menu udostępnia licznik użytkownika przy obu pozycjach", async () => {
    render(<MemoryRouter><MailAccessProvider><LettersMenu /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Pisma.*Twoje szkice.*3/ }));
    expect(screen.getByText("Korespondencja")).toHaveAccessibleName(/Korespondencja.*Twoje szkice.*3/);
    expect(screen.getByText("Rejestr pism")).toHaveAttribute("href", "/letters");
});

it.each(["error", "denied", "zero"])("dostęp %s po opóźnieniu na trasie i w rejestrze", async mode => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
        if (!url.endsWith("/correspondenceFeed")) return Response.json({ mailboxes: [] });
        calls.push({});
        await pending;
        if (mode === "error") throw Error("offline");
        return Response.json({ rows: [], nextCursor: null, myDraftCount: mode === "zero" ? 0 : undefined });
    }));
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: {}, storedObjects: [{
        ...letter.letter, id: 1201, _project: { ourId: "PR" }, _cases: [{ id: 1, name: "Sprawa" }],
    }] }));
    const app = (register: boolean) => <MemoryRouter initialEntries={["/correspondence"]}><MailAccessProvider>
        <LettersMenu /><FeedScreen register={register} />
    </MailAccessProvider></MemoryRouter>;
    const view = render(app(false));
    fireEvent.click(screen.getByText("Pisma"));
    expect(screen.getByText(/Sprawdzam dostęp/)).toBeVisible();
    expect(screen.queryByText("Korespondencja")).toBeNull();
    expect(screen.queryByText("Odśwież")).toBeNull();
    finish();
    if (mode === "zero") {
        expect(await screen.findByText("Odśwież")).toBeVisible();
        expect(screen.getByText("Korespondencja")).toBeVisible();
        expect(screen.queryByText(/Twoje szkice/)).toBeNull();
    } else {
        expect(await screen.findByText(mode === "error" ? /Nie udało się sprawdzić/ : /Brak dostępu/)).toBeVisible();
        expect(screen.queryByText("Odśwież")).toBeNull();
        expect(screen.queryByText("Korespondencja")).toBeNull();
    }
    view.rerender(app(true));
    expect(screen.getByText("Rejestruj wychodzące")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Wybierz wiersz 1201" }));
    for (const label of ["Maile", "Szkice", "Wymagające reakcji", "Poczta pisma"]) {
        expect(!!screen.queryByText(label)).toBe(mode === "zero");
    }
    expect(calls).toHaveLength(mode === "zero" ? 2 : 1);
});

it("zmiana filtrów zeruje kursor, starsza strona nie dubluje wyników", async () => {
    render(<MemoryRouter><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await waitFor(() => expect(calls[calls.length - 1]).toEqual({ filter: "ALL", cursor }));
    expect(screen.getAllByText("Termin wizji")).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  odbiór " } });
    fireEvent.change(screen.getByLabelText("ID sprawy"), { target: { value: "12" } });
    fireEvent.click(screen.getByText("Szukaj"));
    for (const [label, filter] of [["Maile", "MAIL"], ["Szkice", "DRAFTS"], ["Wymagające reakcji", "ATTENTION"], ["Wszystko", "ALL"]]) {
        fireEvent.click(screen.getByText(label));
        await waitFor(() => expect(calls[calls.length - 1]).toEqual({ filter, searchText: "odbiór", caseId: 12 }));
    }
});

it("jedno pismo z kopertą, oddzielny mail o tym samym id, Escape i powrót fokusu", async () => {
    render(<MemoryRouter><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
    const first = await screen.findByRole("button", { name: "Otwórz pocztę pisma K-1" });
    const second = screen.getByRole("button", { name: "Otwórz wiadomość Termin wizji" });
    expect(screen.getAllByText("Protokół")).toHaveLength(1);
    expect(first.querySelector("svg")).toBeInTheDocument();
    first.focus();
    fireEvent.click(first);
    expect(await screen.findByText("Dane prywatne")).toBeVisible();
    expect(first).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(first).toHaveFocus());
    fireEvent.click(second);
    expect(await screen.findByText(/Nie ma tej wiadomości/)).toBeVisible();
    expect(screen.queryByText("Dane prywatne")).toBeNull();
    expect(second).toHaveAttribute("aria-pressed", "true");
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(sessionStorage.getItem("filtersableTableSnapshot_correspondenceFeed")).not.toContain("anna@example.org");
});

it("Pisma zachowują dodawanie, odpowiedź, eksport i kopertę", async () => {
    vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: {}, storedObjects: [{
        ...letter.letter, id: 1201, _project: { ourId: "PR" }, _cases: [{ id: 1, name: "Sprawa" }],
    }] }));
    render(<MemoryRouter><MailAccessProvider><FeedScreen register /></MailAccessProvider></MemoryRouter>);
    expect(screen.getByText("Rejestruj wychodzące")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Wybierz wiersz 1201" }));
    for (const name of ["Odpowiedz", "Pokaż PDF", "Wyślij pismo"]) expect(await screen.findByRole("button", { name })).toBeVisible();
});

function showRows(rows: unknown[], filter = "ATTENTION", item?: object) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/correspondenceFeed")
        ? { rows, nextCursor: null, myDraftCount: 0 }
        : url.endsWith("/mailDispatches/84") ? item
        : url.endsWith("/mailDispatches") && item ? [item]
        : url.endsWith("/status") ? { mailboxes: [] } : [])));
    render(<MemoryRouter initialEntries={["/correspondence?folder=" + filter]}><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
}

it.each(["letter", "mail", "dispatch"])("ATTENTION %s otwiera jedną właściwą wysyłkę", async kind => {
    const delivery = { id: 84, state: "TO_CLARIFY", copyState: "FAILED" } as const;
    const item = { ...delivery, subject: "Weryfikacja", to: [], cc: [] };
    const get = vi.spyOn(dispatchApi, "get");
    showRows([kind === "letter" ? { ...letter, delivery } : kind === "mail"
        ? { ...message, mail: { ...mail, direction: "OUT" }, delivery }
        : { kind, id: 84, key: "dispatch:84", date, dispatch: item }], "ATTENTION", item);
    expect(await screen.findByText("do wyjaśnienia")).toBeVisible();
    expect(screen.getByText("Błąd kopii")).toBeVisible();
    expect(screen.queryByText("Wysłano")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Otwórz/ }));
    expect(await screen.findByText("Szczegóły wysyłki")).toHaveAttribute("href", "/correspondence/dispatch/84");
    expect(get).toHaveBeenCalledExactlyOnceWith(84);
});

it.each([true, false])("SENDING z kopertą %s zachowuje czas przejęcia", async envelope => {
    showRows([{ ...letter, envelope: envelope ? { ...letter.envelope, date: "2026-12-17T08:30:00Z" } : undefined,
        delivery: { id: 55, state: "SENDING", copyState: "NONE" } }], "ALL");
    expect(await screen.findByText("wysyłanie")).toBeVisible();
    expect(screen.getByText(/14:05/)).toBeVisible();
    expect(!!screen.queryByText(/09:30/)).toBe(envelope);
});

it.each(["0001-01-01T00:00:00.000Z", undefined])("brak daty %s i delivery", async missing => {
    const get = vi.spyOn(dispatchApi, "get");
    vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
    showRows([{ ...letter, date: missing, envelope: undefined }], "ALL");
    fireEvent.click(await screen.findByRole("button", { name: /^Otwórz/ }));
    await screen.findByText("Brak dostępnych wysyłek z PS.");
    expect(screen.getAllByText("Brak daty")).toHaveLength(2);
    expect(get).not.toHaveBeenCalled();
});

it("wychodzący mail bez delivery nie potwierdza wysłania ani nie otwiera wysyłki", async () => {
    const get = vi.spyOn(dispatchApi, "get");
    showRows([{ ...message, mail: { ...mail, direction: "OUT" } }], "MAIL");
    expect(await screen.findByText("Wychodząca")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /^Otwórz/ }));
    await screen.findByText(/Nie ma tej wiadomości/);
    expect(screen.queryByText("Szczegóły wysyłki")).toBeNull();
    expect(get).not.toHaveBeenCalled();
});
