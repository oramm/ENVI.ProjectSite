import React from "react";
import * as api from "./correspondenceApi";
import { act, cleanup, within, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MailAccessProvider, useMailAccess } from "./MailAccess";
import { MailboxStatus } from "../Mailboxes/MailboxStatus";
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
        if (url.endsWith("/correspondenceFeed/access")) {
            calls.push({ access: true });
            return Response.json({ myDraftCount: 3 });
        }
        if (url.endsWith("/correspondenceFeed")) {
            const query = JSON.parse(String(init?.body));
            calls.push(query);
            return Response.json({ rows: query.cursor ? [message] : [letter, message], myDraftCount: 3, nextCursor: query.cursor ? null : cursor });
        }
        if (url.endsWith("/contracts")) return Response.json([{ id: 51, ourId: "UM-51", alias: "Projekt", _ourIdOrNumber_Name: "UM-51 Projekt" }]);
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
        if (url.endsWith("/contractsLetters")) return Response.json([{ id: 1201, draftCount: 3 }]);
        if (!url.endsWith("/correspondenceFeed") && !url.endsWith("/correspondenceFeed/access")) return Response.json({ mailboxes: [] });
        calls.push({});
        await pending;
        if (mode === "error") throw Error("offline");
        return Response.json({ rows: [], nextCursor: null, myDraftCount: mode === "zero" ? 0 : undefined });
    }));
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: {}, storedObjects: [{
        ...letter.letter, draftCount: 2, id: 1201, _project: { ourId: "PR" }, _cases: [{ id: 1, name: "Sprawa" }],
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
    expect(screen.queryByText("Szkice (2)")).toBeNull();
    if (mode === "zero") expect(await screen.findByText("Szkice (3)")).toBeVisible();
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
    fireEvent.change(screen.getByLabelText("Oznaczenie projektu"), { target: { value: "PR" } });
    expect(screen.getByText("Numer umowy")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Szukaj"));
    for (const [label, filter] of [["Maile", "MAIL"], ["Szkice", "DRAFTS"], ["Wymagające reakcji", "ATTENTION"], ["Wszystko", "ALL"]]) {
        fireEvent.click(screen.getByText(label));
        await waitFor(() => expect(calls[calls.length - 1]).toEqual({ filter, searchText: "odbiór", projectOurId: "PR" }));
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

function showRows(rows: unknown[], filter = "ATTENTION", item?: object, mailboxes: object[] = []) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/correspondenceFeed/access") ? { myDraftCount: 0 } : url.endsWith("/correspondenceFeed")
        ? { rows, nextCursor: null, myDraftCount: 0 }
        : url.endsWith("/mailDispatches/85") ? { id: 85, state: "SENT", to: [], cc: [] }
        : url.endsWith("/mailDispatches/84") ? item
        : url.endsWith("/mailDispatches") && item ? [item]
        : url.endsWith("/status") ? { mailboxes } : [])));
    render(<MemoryRouter initialEntries={["/correspondence?folder=" + filter]}><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
}

it.each(["letter", "mail", "dispatch"])("ATTENTION %s otwiera jedną właściwą wysyłkę", async kind => {
    const delivery = { id: 84, state: "TO_CLARIFY", copyState: "FAILED" } as const;
    const item = { ...delivery, subject: "Weryfikacja", to: [], cc: [] };
    const get = vi.spyOn(dispatchApi, "get");
    showRows([kind === "letter" ? { ...letter, delivery } : kind === "mail"
        ? { ...message, mail: { ...mail, direction: "OUT" }, delivery }
        : { kind, id: 84, key: "dispatch:84", date, dispatch: item }], "ATTENTION", item);
    expect(await screen.findByText("wymaga wyjaśnienia")).toBeVisible();
    expect(screen.getByText("Błąd kopii")).toBeVisible();
    expect(screen.queryByText("Wysłano")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Otwórz/ }));
    expect(await screen.findByText("Sprawdź wynik i zdecyduj")).toHaveAttribute("href", "/correspondence/dispatch/84");
    expect(get).toHaveBeenCalledExactlyOnceWith(84);
});

it.each([true, false])("SENDING z kopertą %s zachowuje czas przejęcia", async envelope => {
    showRows([{ ...letter, envelope: envelope ? { ...letter.envelope, date: "2026-12-17T08:30:00Z" } : undefined,
        delivery: { id: 55, state: "SENDING", copyState: "NONE" } }], "ALL");
    expect(await screen.findByText("wysyła się")).toBeVisible();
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

it("koperta wyłącznie przy poczcie, statusy pisma i kopii, liczba pokazanych pozycji", async () => {
    const plain = { ...letter, envelope: undefined, letter: { ...letter.letter, status: "CREATED" } };
    showRows([plain, { ...letter, key: "letter:2", id: 2, delivery: { id: 84, state: "SENT", copyState: "OK" } },
        { ...plain, key: "letter:3", id: 3, draft: { author: "Jan", date } },
        { ...plain, key: "letter:4", id: 4, delivery: { id: 8, state: "SENDING" } }], "ALL", { id: 84, state: "SENT", copyState: "OK", to: [], cc: [] });
    await screen.findByText("Pokazano 4");
    expect(screen.getByText("Szkice (1)")).toBeVisible();
    expect(screen.queryByText(/Znaleziono/)).toBeNull();
    const buttons = screen.getAllByRole("button", { name: /Otwórz pocztę/ });
    expect(buttons.map(b => !!b.querySelector('[data-icon="envelope"]'))).toEqual([false, true, true, true]);
    expect(screen.getAllByText("Utworzony")).toHaveLength(3);
    expect(screen.getByText("Kopia zapisana")).toHaveClass("tw-bg-ps-success-bg");
    expect(screen.getByText("wysłana")).toBeVisible();
    expect(screen.queryByText("Wysłany")).toBeNull();
    vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
    fireEvent.click(buttons[1]);
    await screen.findByText("Szczegóły wysyłki");
    expect(screen.getAllByText("wysłana")).toHaveLength(2);
    expect(screen.queryByText("Wysłany")).toBeNull();
    fireEvent.click(screen.getByText("Zamknij"));
    expect(screen.queryByRole("dialog")).toBeNull();
});

function deferred() {
    let finish!: () => void;
    const promise = new Promise<void>(resolve => { finish = resolve; });
    return { promise, finish };
}

const from = "Anna Nowak | Firma Projektowa <anna@example.org>";
function renderMail(options: { envelopeLocked?: boolean; page?: Promise<void>; save?: Promise<void>; draft?: Promise<void>; removeOlder?: boolean; failStatus?: boolean } = {}) {
    let statuses = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/correspondenceFeed/access")) {
            calls.push({ access: true });
            return Response.json({ myDraftCount: 3 });
        }
        if (url.endsWith("/correspondenceFeed")) {
            const query = JSON.parse(String(init?.body));
            calls.push(query);
            if (query.cursor) await options.page;
            if (options.removeOlder && query.cursor && calls.length > 3) {
                return Response.json({ rows: [], myDraftCount: 0, nextCursor: null });
            }
            const row = { ...message, mail: { ...mail, from }, messagesInThread: 1,
                delivery: { id: 8, attempt: 1, mailboxId: 5, state: "SENT", copyState: "OK" } };
            return Response.json({ rows: query.cursor ? [letter] : [row], myDraftCount: 0, nextCursor: query.cursor ? null : cursor });
        }
        if (url.endsWith("/status")) {
            if (options.failStatus && !statuses++) throw Error("offline");
            expect(JSON.parse(String(init?.body))).toEqual({});
            return Response.json({ mailboxes: [{ id: 5, canDispatch: true }] });
        }
        if (url.endsWith("/mailDispatch")) { await options.draft; return Response.json({ id: 777 }); }
        if (url.endsWith("/sync")) return Response.json({ mailboxes: [], remaining: 0 });
        if (url.endsWith("/letter")) { await options.save; return Response.json({}); }
        if (url.includes("/correspondenceMessages/1201?")) return Response.json([{ ...mail, from, date, id: 1201,
            locations: [{ mailboxId: 5, direction: "OUT", folder: "Sent" }],
            replyFrom: { mailboxId: 5, address: "a@example.org" }, body: "Pierwsza treść", _regardingLetter: { id: 4, number: "R-4" }, _letters: [{ id: 7, number: "P7", envelopeLocked: options.envelopeLocked }],
            attachments: ["a", "b"].map(part => ({ filename: part, part, size: 12, contentType: "text/plain" })) }]);
        if (url.endsWith("/mailDispatches/8")) return Response.json({ id: 8, attempt: 1, incomingMailId: 1201, state: "SENT", bodyText: "Pierwsza treść", to: [], cc: [] });
        return Response.json([]);
    }));
    render(<MemoryRouter><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
}

it("klik tematu, pojedyncza treść i powrót do wiersza po dołączeniu strony", async () => {
    const page = deferred();
    renderMail({ page: page.promise });
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    expect(screen.getByText("Anna Nowak")).toBeVisible();
    expect(screen.queryByText(/Firma Projektowa/)).toBeNull();
    expect(screen.queryByText("Otwórz")).toBeNull();
    expect(screen.getByText("Mail").querySelector('[data-icon="envelope"]')).toBeTruthy();
    fireEvent.click(screen.getByText("Termin wizji"));
    await screen.findByText("Pierwsza treść");
    expect(screen.getByRole("heading", { name: "Mail · Termin wizji" })).toBeVisible();
    expect(screen.getByText(/Firma Projektowa/)).toBeVisible();
    expect(screen.getAllByText("Pierwsza treść")).toHaveLength(1);
    expect(screen.queryByText("Wiadomość i odpowiedzi")).toBeNull();
    page.finish();
    await screen.findByText("Pokazano 2");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: /Otwórz wiadomość/ })).toHaveFocus());
});

it.each(["pobranie", "zapis"])("opóźnione %s z A nie zamyka B", async action => {
    const pending = deferred();
    const save = vi.spyOn(api, "saveBlob").mockImplementation(() => {});
    vi.spyOn(api, "fetchAttachmentBlob").mockImplementation(async () => { await pending.promise; return new Blob(); });
    renderMail({ save: pending.promise });
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await screen.findByText("Pokazano 2");
    fireEvent.click(screen.getByText("Mail"));
    await screen.findByText("Pierwsza treść");
    if (action === "pobranie") fireEvent.click(screen.getAllByText("Pobierz")[0]);
    else fireEvent.click(screen.getByLabelText("Odepnij pismo P7"));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(await screen.findByText("Protokół"));
    await screen.findByRole("heading", { name: "Pismo K-1" });
    await act(async () => pending.finish());
    if (action === "pobranie") {
        expect(save).toHaveBeenCalledOnce();
        expect(calls[calls.length - 1]?.cursor).toEqual(cursor);
    } else await waitFor(() => expect(calls).toHaveLength(5));
    expect(screen.getByRole("heading", { name: "Pismo K-1" })).toBeVisible();
    expect(screen.getByText("Pokazano 2")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Otwórz pocztę pisma K-1" })).toHaveFocus());
});

it("pobranie zachowuje drugą stronę, wątek i drugi plik", async () => {
    const pending = deferred();
    const save = vi.spyOn(api, "saveBlob").mockImplementation(() => {});
    vi.spyOn(api, "fetchAttachmentBlob").mockImplementation(async () => { await pending.promise; return new Blob(); });
    renderMail();
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await screen.findByText("Pokazano 2");
    fireEvent.click(screen.getByText("Mail"));
    fireEvent.click((await screen.findAllByText("Pobierz"))[0]);
    await act(async () => pending.finish());
    expect(save).toHaveBeenCalledOnce();
    expect(screen.getAllByText("Pobierz")).toHaveLength(2);
    expect(screen.getByText("Pokazano 2")).toBeInTheDocument();
    expect(calls[calls.length - 1]?.cursor).toEqual(cursor);
});

it("Odśwież po błędzie statusu przywraca odpowiedzi z pełnej listy skrzynek", async () => {
    renderMail({ failStatus: true });
    await screen.findByText(/Nie udało się odczytać stanu/);
    fireEvent.click(screen.getByText("Odśwież"));
    await waitFor(() => expect(calls).toHaveLength(3));
    fireEvent.click(await screen.findByText("Mail"));
    expect(await screen.findByText("Odpowiedz")).toBeEnabled();
    expect(screen.getByText("Przekaż")).toBeEnabled();
});

it.each(["Odpowiedz", "Odpowiedz wszystkim", "Przekaż"])("spóźnione %s nie przejmuje B ani ponownie otwartego A", async action => {
    for (const reopen of [false, true]) {
        const pending = deferred();
        const origin = window.location.hash;
        calls.length = 0;
        renderMail({ draft: pending.promise });
        fireEvent.click(await screen.findByText("Pokaż starsze"));
        await screen.findByText("Pokazano 2");
        fireEvent.click(screen.getByText("Mail"));
        fireEvent.click(await screen.findByText(action));
        fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
        fireEvent.click(screen.getByText(reopen ? "Mail" : "Protokół"));
        const title = await screen.findByRole("heading", { name: reopen ? "Mail · Termin wizji" : "Pismo K-1" });
        await act(async () => pending.finish());
        await waitFor(() => expect(calls.filter(q => q.access)).toHaveLength(2));
        expect(window.location.hash).toBe(origin);
        expect(title).toBeVisible();
        cleanup();
    }
});

it.each([undefined, 0, 1])("zarządzanie skrzynką i link przy liczniku %s", async count => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ rows: [], myDraftCount: count })));
    await act(async () => { render(<MailAccessProvider><MailboxStatus initialMailbox={{ id: 5, address: mail.from,
        code: "PR", projectId: 1, contractId: null, statusCode: "ACTIVE", lastError: null,
        agentCopyStatus: "SET", agentCopyLastError: null }} /></MailAccessProvider>); });
    expect(screen.getByText("Zmień hasło")).toBeEnabled();
    expect(!!screen.queryByText("Korespondencja")).toBe(count !== undefined);
});

it.each(["mail", "bez wysyłki", "koperta"])("OUT w wątku dwóch wiadomości — %s", async kind => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "TO_CLARIFY", copyState: "OK" };
    const source = kind === "koperta" ? 12 : message.id;
    const outgoing = { ...mail, direction: "OUT" };
    vi.spyOn(api, "fetchThread").mockResolvedValue([
        { ...outgoing, date, to: mail.from, id: source, body: "Tekst koperty", locations: [{ mailboxId: 5, folder: "Sent", direction: "OUT" }] },
        { ...mail, date, to: mail.from, id: 55, subject: "Druga wiadomość", body: "Odpowiedź" },
    ]);
    showRows([kind === "koperta" ? { ...letter, envelope: { ...letter.envelope, direction: "OUT" }, delivery }
        : { ...message, mail: outgoing, delivery: kind === "mail" ? delivery : undefined }],
        kind === "bez wysyłki" ? "ALL" : "ATTENTION", { ...delivery, incomingMailId: source, bodyText: "Tekst koperty", to: [], cc: [] });
    fireEvent.click(await screen.findByRole("button", { name: /^Otwórz/ }));
    await screen.findByText("Druga wiadomość");
    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.getByText("Wychodząca")).toBeVisible();
    expect(drawer.queryByText("Wysłana")).toBeNull();
    if (kind !== "bez wysyłki") {
        expect(await drawer.findByText("Sprawdź wynik i zdecyduj")).toHaveAttribute("href", "/correspondence/dispatch/84");
        expect(drawer.getByText("wymaga wyjaśnienia")).toBeVisible();
        expect(drawer.getByText("Kopia zapisana")).toBeVisible();
    }
    await waitFor(() => expect(drawer.getAllByText("Tekst koperty")).toHaveLength(1));
    fireEvent.click(drawer.getByText("Druga wiadomość"));
    const inputs = ["Przypisz pismo…", "Przypisz sprawę…"].flatMap(name => {
        const fields = drawer.getAllByLabelText(name);
        expect(fields).toHaveLength(2);
        return fields;
    });
    expect(new Set(inputs.map(field => field.id)).size).toBe(4);
    inputs[0].focus();
    fireEvent.change(inputs[0], { target: { value: "K" } });
    expect(inputs[0]).toHaveAccessibleName("Przypisz pismo…");
});

it("po wypadnięciu B z wyników Escape przenosi fokus do wyszukiwania", async () => {
    const pending = deferred();
    renderMail({ save: pending.promise, removeOlder: true });
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await screen.findByText("Pokazano 2");
    fireEvent.click(screen.getByText("Mail"));
    fireEvent.click(await screen.findByLabelText("Odepnij pismo P7"));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    fireEvent.click(screen.getByText("Protokół"));
    await act(async () => pending.finish());
    await screen.findByText("Pokazano 1");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
});

it.each(["SENDING", "brak wątku", "inna próba", "szkic"])("osobna treść wysyłki — %s", async mode => {
    const delivery = { id: mode === "inna próba" ? 85 : 84, state: mode === "SENDING" ? "SENDING" : "SENT", copyState: "OK" };
    const bodyText = "Ta sama treść";
    vi.spyOn(api, "fetchThread").mockResolvedValue(mode === "brak wątku" ? [] : [
        { ...mail, id: 12, date, to: mail.from, body: bodyText },
    ]);
    showRows([{ ...letter, delivery }], "ALL", { ...delivery, id: 84, state: mode === "szkic" ? "DRAFT" : delivery.state,
        bodyText, to: [], cc: [] });
    fireEvent.click(await screen.findByRole("button", { name: /^Otwórz/ }));
    await screen.findByText(mode === "szkic" ? "Otwórz szkic" : "Szczegóły wysyłki");
    if (mode === "brak wątku") await screen.findByText(/Nie ma tej wiadomości/);
    else await screen.findByText(bodyText, { selector: "pre" });
    expect(screen.getAllByText(bodyText)).toHaveLength(mode === "brak wątku" ? 1 : 2);
});

function RefreshCount() {
    const { refresh, access } = useMailAccess();
    return <button onClick={refresh}>Licznik {access}</button>;
}

it("spóźniona strona ALL nie cofa licznika po nowszym odczycie access", async () => {
    const pending = deferred();
    let count = 1;
    const fetch = vi.fn(async (url: string) => {
        if (url.endsWith("/access")) return Response.json({ draftCount: count + 5, myDraftCount: count++ });
        if (url.endsWith("/status")) return Response.json({ mailboxes: [] });
        await pending.promise;
        return Response.json({ rows: [letter], myDraftCount: 1 });
    });
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter><MailAccessProvider><RefreshCount /><FeedScreen /></MailAccessProvider></MemoryRouter>);
    await screen.findByText("Ładuję korespondencję…");
    fireEvent.click(screen.getByText("Licznik 1"));
    await screen.findByText("Licznik 2");
    pending.finish();
    await screen.findByText("Protokół");
    expect(screen.getByText("Licznik 2")).toBeVisible();
    expect(screen.getByRole("link", { name: /Szkice.*7, moje 2/ })).toBeVisible();
});

it("503 po utworzeniu odpowiedzi i Ponów zachowują wybrane pismo przy tym samym ID maila", async () => {
    const pending = deferred();
    const access = vi.fn().mockResolvedValueOnce({ myDraftCount: 1 })
        .mockRejectedValueOnce({ status: 503 }).mockResolvedValue({ myDraftCount: 2 });
    const feed = await import("./feed");
    vi.spyOn(feed, "fetchAccess").mockImplementation(access);
    renderMail({ draft: pending.promise });
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await screen.findByText("Protokół");
    fireEvent.click(screen.getByText("Mail"));
    fireEvent.click(await screen.findByText("Odpowiedz"));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    fireEvent.click(screen.getByText("Protokół"));
    const heading = await screen.findByRole("heading", { name: "Pismo K-1" });
    await act(async () => pending.finish());
    const retry = await screen.findByText("Ponów");
    expect(heading).toBeVisible();
    fireEvent.click(retry);
    await waitFor(() => expect(access).toHaveBeenCalledTimes(3));
    expect(heading).toBeVisible();
    expect(screen.queryByText("Ponów")).toBeNull();
});

it.each(["hide", "restore"])("%s dotyczy jednej wiadomości i odświeża filtr", async action => {
    const hidden = action === "restore";
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/access")) return Response.json({ myDraftCount: 0 });
        if (url.endsWith("/status")) return Response.json({ mailboxes: [] });
        if (url.endsWith("/correspondenceFeed")) {
            const filter = JSON.parse(String(init?.body)).filter;
            requests.push(filter);
            return Response.json({ rows: requests.length > 1 ? [] : [{ ...message, hiddenAt: hidden ? date : undefined, hiddenBy: 8 }], myDraftCount: 0 });
        }
        if (url.endsWith("/" + action)) {
            requests.push(init?.method + " " + url.split("/").slice(-3).join("/"));
            return Response.json({ id: 1201, hidden: !hidden });
        }
        return Response.json([{ ...mail, id: 1201, date, hidden, canHide: !hidden, body: "Tekst" }]);
    }));
    const filter = hidden ? "HIDDEN" : "ALL";
    render(<MemoryRouter initialEntries={["/correspondence?folder=" + filter]}><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText("Mail"));
    fireEvent.click(await screen.findByText(hidden ? "Przywróć" : "Ukryj"));
    await waitFor(() => expect(requests).toEqual([filter, "POST correspondenceMessages/1201/" + action, filter]));
    expect(screen.queryByText("Mail")).toBeNull();
});

it.each([404, 409])("ukrywanie wyjaśnia błąd %s bez usuwania wiadomości", async status => {
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ ...mail, id: 1201, date, canHide: true, to: mail.from, body: "Tekst" }]);
    vi.spyOn(api, "setMessageHidden").mockRejectedValue({ status });
    showRows([message], "MAIL");
    fireEvent.click(await screen.findByText("Mail"));
    fireEvent.click(await screen.findByText("Ukryj"));
    expect(await screen.findByText(status === 409 ? /chroni ją/ : /Wiadomość jest niedostępna/)).toBeVisible();
    expect(screen.getByText("Ukryj")).toBeEnabled();
});

it("pokazuje czas przyjęcia z delivery zamiast daty sortowania samodzielnej wysyłki", async () => {
    const delivery = { id: 84, state: "SENT", copyState: "OK", sentAt: "2026-12-19T09:22:00Z" };
    showRows([{ kind: "dispatch", id: 84, key: "dispatch:84", date, dispatch: { ...delivery, subject: "Protokół" }, delivery }],
        "ALL", { ...delivery, to: [], cc: [], attempt: 1, attempts: [{ attempt: 1, outcome: "ACCEPTED", acceptedRecipients: [], rejectedRecipients: [], smtpResponse: "250 OK" }] });
    fireEvent.click(await screen.findByText("Protokół"));
    expect(await screen.findByText("250 OK")).not.toBeVisible();
    fireEvent.click(screen.getByText("Odpowiedź serwera w tej próbie"));
    expect(screen.getByText("250 OK")).toBeVisible();
    expect(screen.getAllByText(/10:22/)).toHaveLength(2);
    expect(screen.queryByText(/14:05/)).toBeNull();
    expect(screen.queryByText("Otwórz szkic")).toBeNull();
});

it.each(["UNKNOWN", "PARTIAL"])("decyzja i czas bieżącej próby %s", async outcome => {
    const delivery = { id: 84, attempt: 2, state: "SENT", copyState: "OK", sentAt: outcome === "UNKNOWN" ? date : "2026-12-19T09:22Z" };
    showRows([{ ...message, delivery }], "ALL", { ...delivery, incomingMailId: message.id, sentAt: date, attempt: 2, smtpResponse: "550 no",
        attempts: [{ attempt: 1, outcome: "ACCEPTED" }, { attempt: 2, outcome, resolution: "CONFIRM_SENT",
            resolvedByName: "Jan Test", resolvedAt: "2026-12-19T15:11Z", resolutionNote: "Telefon", finishedAt: "2026-12-19T09:22Z",
            smtpResponse: "550 no", acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"] }] });
    fireEvent.click(await screen.findByText("Mail"));
    expect(await screen.findByText(/Jan Test.*16:11/)).toBeVisible();
    expect(screen.getByText("Telefon")).toBeVisible();
    expect(screen.getByText("550 no")).not.toBeVisible();
    if (outcome === "UNKNOWN") {
        expect(screen.getByText(/Brak dowodu/)).toBeVisible();
        expect(screen.queryByText(/Serwer pocztowy przyjął/)).toBeNull();
        expect(screen.queryByText(/Przyjęte adresy/)).toBeNull();
    } else {
        expect(screen.getAllByText(/10:22/)).toHaveLength(2);
        expect(screen.getByText(/Odrzucone adresy/)).toBeVisible();
    }
});

it("starsza karta wysyła własny numer, chroniona kopia nie ma akcji", async () => {
    vi.spyOn(api, "fetchThread").mockResolvedValue([1201, 55, 56].map(id =>
        ({ ...mail, id, date, subject: "Karta " + id, locations: [{ mailboxId: id === 55 ? 6 : 5, direction: "IN" as const, folder: "Inbox" }], to: mail.from, canHide: id !== 56, body: "Tekst" })));
    const hide = vi.spyOn(api, "setMessageHidden").mockRejectedValue({ status: 409 });
    showRows([message], "MAIL");
    fireEvent.click(await screen.findByText("Mail"));
    fireEvent.click(await screen.findByText("Karta 55"));
    fireEvent.click(screen.getByText("Karta 56"));
    expect(screen.getAllByText("Ukryj")).toHaveLength(2);
    fireEvent.click(within(screen.getByText("Karta 55").closest(".card") as HTMLElement).getByText("Ukryj"));
    await waitFor(() => expect(hide).toHaveBeenCalledWith(55, true));
});

it.each([true, false])("starszy access po nowszej stronie MAIL, błąd %s", async failed => {
    const pending = deferred();
    let first = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/access")) {
            if (first) { first = false; return Response.json({ myDraftCount: 1 }); }
            await pending.promise;
            return Response.json({ myDraftCount: 2 }, { status: failed ? 503 : 200 });
        }
        if (url.endsWith("/status")) return Response.json({ mailboxes: [] });
        return Response.json({ rows: [message], myDraftCount: JSON.parse(String(init?.body)).filter === "MAIL" ? 3 : 1 });
    }));
    render(<MemoryRouter><MailAccessProvider><RefreshCount /><FeedScreen /></MailAccessProvider></MemoryRouter>);
    await screen.findByText("Mail");
    fireEvent.click(screen.getByText("Licznik 1"));
    fireEvent.click(screen.getByText("Maile"));
    await screen.findByText("Licznik 3");
    await act(async () => pending.finish());
    expect(screen.getByText("Licznik 3")).toBeVisible();
    expect(screen.queryByText("Ponów")).toBeNull();
});

it.each(["Jan Test", null])("ukrycie bez klucza osoby, nazwa %s", async hiddenByName => {
    showRows([{ ...message, mail: { ...mail, subject: "" }, hiddenAt: date, hiddenBy: 8, hiddenByName }], "HIDDEN");
    fireEvent.click(await screen.findByRole("button", { name: /Otwórz wiadomość anna@example.org.*14:05/ }));
    await screen.findByRole("dialog");
    expect(screen.queryByText(/#8/)).toBeNull();
    if (hiddenByName) expect(screen.getAllByText(/Ukrył\(a\): Jan Test, .*14:05/)).toHaveLength(2);
});

it("spóźniony błąd strony po access nie cofa licznika i ponawia brakującą stronę", async () => {
    const pending = deferred();
    let access = 0, pages = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
        if (url.endsWith("/access")) return Response.json({ myDraftCount: ++access });
        if (url.endsWith("/status")) return Response.json({ mailboxes: [] });
        if (++pages === 1) {
            await pending.promise;
            return Response.json({}, { status: 503 });
        }
        return Response.json({ rows: [letter], myDraftCount: 2 });
    }));
    render(<MemoryRouter><MailAccessProvider><RefreshCount /><FeedScreen /></MailAccessProvider></MemoryRouter>);
    await screen.findByText("Ładuję korespondencję…");
    fireEvent.click(screen.getByText("Licznik 1"));
    await screen.findByText("Licznik 2");
    pending.finish();
    await screen.findByText("Protokół");
    expect(screen.getByText("Licznik 2")).toBeVisible();
    expect(pages).toBe(2);
    expect(screen.queryByText("Ponów")).toBeNull();
});

it.each(["mail", "letter"])("nowa próba tego samego zlecenia nie zastępuje kopii — %s", async kind => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "TO_CLARIFY", copyState: "OK" };
    const id = kind === "mail" ? message.id : 12;
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ ...mail, id, date, to: mail.from, body: "Stara treść" }]);
    showRows([{ ...(kind === "mail" ? message : letter), delivery }], "ALL", {
        ...delivery, attempt: 3, incomingMailId: 73, state: "SENT", to: [], cc: [], bodyText: "Nowa treść",
        attempts: [{ attempt: 3, outcome: "ACCEPTED", acceptedRecipients: ["nowy@example.org"], rejectedRecipients: [] }],
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Otwórz/ }));
    await screen.findByText("Stara treść");
    if (kind === "mail") {
        await screen.findByText(/Nie potwierdzono powiązania/);
        expect(screen.queryByText(/nowy@example.org/)).toBeNull();
    } else expect(await screen.findByText("Nowa treść")).toBeVisible();
});

it.each([true, false])("kopie OUT w A i IN w B, widok wysyłki %s", async sent => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "SENT", copyState: "OK" };
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ ...mail, id: message.id, date, to: mail.from, body: "Tekst", replyFrom: { mailboxId: 5, address: "a@example.org" },
        locations: [{ mailboxId: 5, direction: "OUT", folder: "Sent" }, { mailboxId: 6, direction: "IN", folder: "Inbox" }] }]);
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue({ status: 409 });
    showRows([{ ...message, mail: { ...mail, mailboxId: 6 }, delivery: sent ? delivery : undefined }], "ALL",
        { ...delivery, incomingMailId: message.id }, [5, 6].map(id => ({ id, canDispatch: true })));
    fireEvent.click(await screen.findByText("Mail"));
    fireEvent.click(await screen.findByRole("button", { name: "Odpowiedz" }));
    expect(create).toHaveBeenCalledWith({ sourceMailId: message.id, mailboxId: 5, kind: "REPLY" });
});

it.each([
    ["Odpowiedz", "REPLY", 5, true], ["Odpowiedz wszystkim", "REPLY_ALL", 5, true], ["Przekaż", "FORWARD", 5, true],
    ["Odpowiedz", "REPLY", 6, true], ["Odpowiedz wszystkim", "REPLY_ALL", 6, true], ["Przekaż", "FORWARD", 6, true],
    ["Odpowiedz", "REPLY", 6, false], ["Odpowiedz wszystkim", "REPLY_ALL", 6, false], ["Przekaż", "FORWARD", 6, false],
] as const)("starsza karta — %s (%s) ze skrzynki %i, dodatkowa OUT w A: %s", async (action, kind, mailboxId, hasOut) => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "SENT", copyState: "OK" };
    vi.spyOn(api, "fetchThread").mockResolvedValue([
        { ...mail, id: message.id, date, to: mail.from, body: "Tekst", replyFrom: { mailboxId: 5, address: "a@example.org" },
            locations: [{ mailboxId: 5, direction: "OUT", folder: "Sent" }, { mailboxId: 6, direction: "IN", folder: "Inbox" }] },
        { ...mail, id: 55, subject: "Starsza karta", date, to: mail.from, body: "Wcześniej", replyFrom: { mailboxId, address: mailboxId === 5 ? "a@example.org" : "b@example.org" },
            locations: [...(hasOut ? [{ mailboxId: 5, direction: "OUT" as const, folder: "Sent" }] : []),
                { mailboxId: 6, direction: "IN", folder: "Inbox" }] },
    ]);
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue(Object.assign(new Error("Wiadomość zmieniła się. Odśwież widok."), { status: 409 }));
    showRows([{ ...message, mail: { ...mail, mailboxId: 6 }, delivery }], "ALL",
        { ...delivery, incomingMailId: message.id }, [5, 6].map(id => ({ id, canDispatch: true })));
    fireEvent.click(await screen.findByText("Mail"));
    if (kind !== "FORWARD") {
        fireEvent.click(await screen.findByRole("button", { name: action }));
        expect(await screen.findByText(/Odśwież widok/)).toBeVisible();
        expect(create).toHaveBeenCalledWith({ sourceMailId: message.id, mailboxId: 5, kind });
    }
    const older = await screen.findByText("Starsza karta");
    fireEvent.click(older);
    const button = within(older.closest(".card") as HTMLElement).getByRole("button", { name: action });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(create).toHaveBeenLastCalledWith({ sourceMailId: 55, mailboxId, kind });
    await waitFor(() => expect(button).toBeEnabled());
});

it("filtry umowy i sprawy mają nazwy na polach wyboru", async () => {
    render(<MemoryRouter><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText("Filtry"));
    const contract = screen.getByRole("combobox", { name: "Numer umowy" });
    fireEvent.focus(contract);
    fireEvent.change(contract, { target: { value: "UM-51" } });
    fireEvent.click(await screen.findByRole("option", { name: /UM-51/ }));
    expect(await screen.findByRole("combobox", { name: "Sprawa" })).toBeVisible();
});

it("wybiera nadawcę przed utworzeniem niezależnego szkicu", async () => {
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue({ status: 409 });
    vi.spyOn(dispatchApi, "boxes").mockResolvedValue([{ id: 8, address: "projekt@example.org", projectId: 3, project: "Projekt", contractId: null }]);
    showRows([], "DRAFTS");
    fireEvent.click(await screen.findByText("Nowa wiadomość"));
    const sender = await screen.findByLabelText("Od");
    expect(screen.getByText("Utwórz szkic")).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(sender, { target: { value: "8" } });
    fireEvent.click(screen.getByText("Utwórz szkic"));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ kind: "NEW", mailboxId: 8 }));
    expect(create).toHaveBeenCalledTimes(1);
});

const working = { state: "DRAFT", version: 5, author: "Anna", editor: "Jan", to: [{ address: "adres@example.org" }],
    subject: "Projekt uwag", regardingLetterId: 1201, regardingLetterNumber: "K-1", caseId: 73 };
const draftRow = { id: 71, kind: "dispatch", key: "dispatch:71", date, dispatch: working };

it("pokazuje kilka szkiców i rozróżnia ich powiązania", async () => {
    showRows([draftRow, { ...draftRow, key: "dispatch:72", id: 72,
        dispatch: { ...working, subject: "Protokół", regardingLetterId: null, letterId: 1201, letterNumber: "K-1" } }], "DRAFTS");
    await screen.findByText("Projekt uwag");
    expect(screen.getAllByText(/Do: adres@example.org/)).toHaveLength(2);
    expect(screen.getByText(/Dotyczy pisma K-1/)).toBeVisible();
    expect(screen.getByText(/Pismo formalne K-1/)).toBeVisible();
});

it("pobiera szkice i maile robocze dopiero w szufladzie", async () => {
    const feed = await import("./feed");
    const detail = vi.spyOn(feed, "fetchLetter").mockResolvedValue({
        ...letter, envelope: undefined, kind: "letter", drafts: [{ ...working, state: "DRAFT", mailboxId: 5,
            copyState: "NONE", letterId: null, id: 71, date }], regardingMails: [{ ...mail, direction: "IN", id: 81, snippet: "", date }],
    });
    showRows([{ ...letter, envelope: undefined, draftCount: 1 }], "ALL");
    const badge = await screen.findByText("Szkice (1)");
    expect(detail).not.toHaveBeenCalled();
    fireEvent.click(badge);
    expect(await screen.findByText("Projekt uwag")).toHaveAttribute("href", "/correspondence/dispatch/71");
    expect(screen.getByText("Termin wizji")).toBeVisible();
});

it("konflikt przywracania odświeża kosz i zachowuje powód bez otwierania edytora", async () => {
    const restore = vi.spyOn(dispatchApi, "restore").mockRejectedValue(Object.assign(Error("Pismo zajęte"), { status: 409 }));
    const get = vi.spyOn(dispatchApi, "get");
    showRows([{ ...draftRow, dispatch: { ...working, deletedAt: date, deletedByName: "Jan" } }], "TRASH");
    fireEvent.click(await screen.findByText("Projekt uwag"));
    fireEvent.click(await screen.findByText("Przywróć"));
    expect(await screen.findByText("Pismo zajęte")).toBeVisible();
    expect(restore).toHaveBeenCalledWith(71, 5);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
});

it("po przywróceniu pobiera kosz ponownie i zamyka szczegóły", async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/restore")) {
            expect(JSON.parse(String(init?.body))).toEqual({ version: 5 });
            return Response.json({ id: 71, version: 6 });
        }
        if (url.endsWith("/access")) return Response.json({ myDraftCount: 1 });
        if (url.endsWith("/status")) return Response.json({ mailboxes: [] });
        return Response.json({ myDraftCount: 1, rows: fetch.mock.calls.some(([path]) => path.endsWith("/restore"))
            ? [] : [{ ...draftRow, dispatch: { ...working, deletedAt: date, deletedByName: "Jan" } }] });
    });
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter initialEntries={["/correspondence?folder=TRASH"]}><MailAccessProvider><FeedScreen /></MailAccessProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText("Projekt uwag"));
    fireEvent.click(await screen.findByText("Przywróć"));
    await waitFor(() => expect(screen.queryByText("Projekt uwag")).toBeNull());
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/correspondenceFeed"))).toHaveLength(2);
});

it("P2.3 opóźniona odpowiedź unieważnia nawet rozpoczętą listę szkiców", async () => {
    const pending = deferred(), old = deferred();
    renderMail({ draft: pending.promise });
    fireEvent.click(await screen.findByText("Mail"));
    fireEvent.click(await screen.findByText("Odpowiedz"));
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    const feed = await import("./feed");
    const read = vi.spyOn(feed, "fetchFeed").mockImplementationOnce(async () => {
        await old.promise;
        return { rows: [], myDraftCount: 0, nextCursor: null };
    }).mockResolvedValue({ rows: [draftRow] as any, myDraftCount: 1, draftCount: 1, nextCursor: null });
    fireEvent.click(screen.getByText("Szkice"));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => pending.finish());
    await act(async () => old.finish());
    expect(await screen.findByText("Projekt uwag")).toBeVisible();
});

it("P2.5 i P3.2 Kosz pokazuje opis i tylko jeden czas usunięcia na widok", async () => {
    showRows([{ ...draftRow, dispatch: { ...working, deletedAt: date, deletedByName: "Jan",
        caseNumber: 8, caseName: "Odbiór", contractNumber: "U-3", contractName: "Budowa",
        fromAddress: "projekt@example.org", regardingLetterNumber: null, regardingLetterDescription: "Wniosek" } }], "TRASH");
    fireEvent.click(await screen.findByText("Projekt uwag"));
    await screen.findByText("Przywróć");
    expect(screen.getAllByText(/Od: projekt@example.org/)).toHaveLength(2);
    expect(screen.getAllByText(/Dotyczy pisma Wniosek.*U-3.*Budowa.*8.*Odbiór/)).toHaveLength(2);
    expect(screen.getAllByText(/14:05/)).toHaveLength(2);
});

it("P2.6 wątek odróżnia robocze i formalne powiązanie", async () => {
    renderMail();
    fireEvent.click(await screen.findByText("Mail"));
    expect(await screen.findByText("Dotyczy pisma R-4")).toBeVisible();
    expect(screen.getByText(/Pismo formalne:/)).toHaveTextContent("P7");
});

it("P2.7 ukrycie starszej karty odświeża pismo i listę", async () => {
    const feed = await import("./feed");
    const read = vi.spyOn(feed, "fetchFeed");
    const detail = vi.spyOn(feed, "fetchLetter").mockResolvedValue({ ...letter, kind: "letter", envelope: undefined,
        regardingMails: [{ ...mail, direction: "IN", id: 81, snippet: "", date }] });
    vi.spyOn(api, "fetchThread").mockResolvedValue([81, 55].map(id => ({ ...mail, id, date, subject: "Karta " + id,
        locations: [{ mailboxId: 5, direction: "IN" as const, folder: "Inbox" }], to: mail.from, canHide: id === 55, body: "Tekst" })));
    showRows([{ ...letter, envelope: undefined }], "ALL");
    fireEvent.click(await screen.findByText("Protokół"));
    fireEvent.click(await screen.findByText("Termin wizji"));
    fireEvent.click(await screen.findByText("Karta 55"));
    fireEvent.click(screen.getByText("Ukryj"));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(read).toHaveBeenCalledTimes(2);
});

it("P3.2 Kosz nie powtarza daty w niepodpisanym polu", async () => {
    showRows([{ ...draftRow, dispatch: { ...working, deletedAt: date, deletedByName: "Jan" } }], "TRASH");
    await screen.findByText(/Usunął.*Jan.*Przywróć do/);
    expect(screen.getAllByText(/14:05/)).toHaveLength(1);
});

it("N4 koperta wysyłki formalnej nie ma odpięcia", async () => {
    renderMail({ envelopeLocked: true });
    fireEvent.click(await screen.findByText("Termin wizji"));
    await screen.findByText("Pierwsza treść");
    expect(screen.queryByLabelText("Odepnij pismo P7")).toBeNull();
});
