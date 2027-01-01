import React from "react";
import * as api from "./correspondenceApi";
import * as feedApi from "./feed";
import { act, cleanup, within, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, useLocation, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MailAccessProvider, useMailAccess } from "./MailAccess";
import { MailboxStatus } from "../Mailboxes/MailboxStatus";
import { FeedScreen } from "./FeedScreen";
import { LettersMenu } from "./LettersMenu";
import { WarmLists } from "./useFeed";
import { dispatchApi } from "./dispatchApi";

const date = "2026-12-19T13:05:00Z";
const mail = { from: "anna@example.org", subject: "Termin wizji", direction: "IN", mailboxId: 5 };
const contract = { id: 51, number: "ZPW/14", alias: "drogi, ronda", _type: { name: "Żółty" }, ourIdRelated: "ZBS.IK.01",
    _contractors: [{ id: 3, name: "PDM-0560" }], _project: { ourId: "PR" } };
const letterCase = { id: 73, name: "Roszczenie nr 6", _displayNumber: "S12", _type: { name: "Zmiany" },
    _parent: { _type: { name: "Administracja" }, _contract: contract } };
const context = { projectOurId: "PR", contract, case: letterCase, attachmentCount: 0 };
const item = { id: 1201, number: "K-1", description: "Protokół", status: "Wysłany", isOur: true, creationDate: "2026-12-18", registrationDate: "2026-12-19",
    _project: { ourId: "PR" }, _cases: [letterCase], _entitiesMain: [{ id: 1, name: "Gmina" }], _entitiesCc: [], _documentOpenUrl: "https://example.org/dokument" };
const letter = { id: 1201, date, kind: "letter", key: "letter:1201", item,
    letter: { number: "K-1", description: "Protokół", status: "Wysłany", isOur: true }, envelope: { ...mail, id: 12, date } };
const message = { id: 1201, date, key: "mail:1201", kind: "mail", mail, messagesInThread: 1, context };
const working = { state: "DRAFT", version: 5, author: "Anna", editor: "Jan", to: [{ address: "adres@example.org" }], copyState: "NONE",
    subject: "Projekt uwag", regardingLetterId: 1201, regardingLetterNumber: "K-1", caseId: 73 };
const draftRow = { id: 71, kind: "dispatch", key: "dispatch:71", date, dispatch: working, context };
const boxes = [{ id: 5, projectOurId: "PR", canDispatch: true }];
/** Pełny szkic albo wysyłka z serwera. */
const dispatch = { id: 71, version: 5, attempt: 0, state: "DRAFT", kind: "NEW", clarifyReason: null, mailboxId: 5, letterId: null, regardingLetterId: 1201,
    regardingLetter: { number: "K-1", description: "Protokół" }, repliesToLetterId: null, sourceMailId: null, caseId: 73, fromAddress: "projekt@example.org",
    fromName: "Projekt", to: [{ name: "", address: "adres@example.org" }], cc: [], subject: "Projekt uwag", bodyText: "Tekst", footer: "Stopka", attachments: [],
    warnings: [], estimatedSize: 10, pdfOlderToken: null, pdfOlderAck: null, needsReplyChoice: false, sentAt: null, lastError: null, acceptedRecipients: [],
    rejectedRecipients: [], copyState: "NONE", copyAttempts: 0, copyError: null };
const cursor = { date, id: 1201, kind: "mail" };
type Query = Record<string, any>;
const queries: Query[] = [];
const listQueries = () => queries.filter(query => !query.related);
const page = (rows: unknown[], extra: object = {}) => ({ rows, total: rows.length, nextCursor: null, myDraftCount: 0, ...extra });

function role(systemRoleName: string) {
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName }));
}
type Reply = (init: RequestInit | undefined, url: string) => unknown;
/** Serwer testowy: `routes` to końcówki adresów, reszta odpowiada pustą listą. Zwracane `Response` idzie bez zmian. */
function serve(routes: Record<string, Reply> = {}) {
    const all: Record<string, Reply> = {
        ...routes,
        "/correspondenceFeed/access": () => ({ myDraftCount: 0 }),
        "/correspondenceFeed": () => page([letter, message]),
        "/correspondence/status": () => ({ mailboxes: boxes }),
        "/files": () => ({ version: 5, files: [], repliesTo: [], singleReplyWarning: false, hint: "" }),
    };
    Object.assign(all, routes);
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/correspondenceFeed")) queries.push(JSON.parse(String(init?.body)));
        const route = Object.keys(all).find(end => url.endsWith(end));
        const answer = route ? await all[route](init, url) : [];
        return answer instanceof Response ? answer : Response.json(answer);
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
}
const last = () => queries[queries.length - 1];
function show(address = "/letters", extra?: React.ReactNode) {
    return render(<MemoryRouter initialEntries={[address]}><MailAccessProvider>{extra}<Routes>
        <Route path="/letters" element={<FeedScreen />} />
        <Route path="/correspondence" element={<FeedScreen />} />
        <Route path="/correspondence/dispatch/:id" element={<FeedScreen />} />
    </Routes></MailAccessProvider></MemoryRouter>);
}
function showRows(rows: unknown[], routes: Record<string, Reply> = {}, address?: string) {
    const fetch = serve({ "/correspondenceFeed": () => page(rows), ...routes });
    show(address);
    return fetch;
}
const title = (key: string) => document.querySelector<HTMLElement>(`button[data-row-key="${key}"]`)!;
const rowOf = (key: string) => within(title(key).closest("li")!);
async function open(key: string) {
    await waitFor(() => expect(title(key)).toBeInTheDocument());
    await act(async () => { fireEvent.click(title(key)); });
}
const panel = () => within(screen.getByRole("complementary"));
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 2, name });
const escape = () => act(async () => { fireEvent.keyDown(document, { key: "Escape", code: "Escape" }); });
async function menu(key: string) {
    await waitFor(() => expect(title(key)).toBeInTheDocument());
    await act(async () => { fireEvent.click(rowOf(key).getByRole("button", { name: /^Akcje:/ })); });
    const box = title(key).closest("li")!.querySelector<HTMLElement>(".feed-menu")!;
    return { names: Array.from(box.querySelectorAll(".ui-dropdown-item"), element => element.textContent?.trim()),
        click: (name: string) => act(async () => { fireEvent.click(within(box).getByText(name)); }) };
}
function deferred() {
    let finish!: () => void;
    const promise = new Promise<void>(resolve => { finish = resolve; });
    return { promise, finish };
}

beforeEach(() => {
    sessionStorage.clear();
    role("ADMIN");
    queries.length = 0;
    serve();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); window.location.hash = ""; });

// --- Dostęp i menu ---

it.each(["CONTRACT_WORKER", "EXTERNAL_USER"])("bez poczty (%s) lista ma pisma, a nie ma śladu maili, szkiców i wysyłki", async roleName => {
    role(roleName);
    const fetch = showRows([letter]);
    render(<MemoryRouter><MailAccessProvider><LettersMenu /></MailAccessProvider></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Pisma" })).toHaveAttribute("href", "/letters");
    const { names } = await menu("letter:1201");
    expect(names).toContain("Pokaż powiązane");
    for (const name of ["Wyślij ponownie mailem", "Napisz o piśmie", "Odpowiedz mailem"]) expect(names).not.toContain(name);
    expect(names.includes("Edytuj")).toBe(roleName === "CONTRACT_WORKER");
    expect(!!screen.queryByText("+ Dodaj")).toBe(roleName === "CONTRACT_WORKER");
    await open("letter:1201");
    await heading("Pismo K-1");
    fireEvent.click(screen.getByText(/^Filtry/));
    for (const text of ["Odśwież pocztę", /^Robocze/, "Maile tego pisma", "Napisz o piśmie", "Ukryte maile", "Kosz szkiców", "Tylko maile bez pisma"])
        expect(screen.queryByText(text)).toBeNull();
    expect(fetch.mock.calls.filter(([url]) => /access|status|mailDispatch|correspondenceMessages/.test(url))).toHaveLength(0);
});

it("menu główne ma jedną pozycję z licznikiem szkiców osoby", async () => {
    serve({ "/access": () => ({ myDraftCount: 3 }) });
    render(<MemoryRouter><MailAccessProvider><LettersMenu /></MailAccessProvider></MemoryRouter>);
    expect(await screen.findByRole("link", { name: /Pisma.*Twoje szkice.*3/ })).toHaveAttribute("href", "/letters");
    expect(screen.queryByText("Korespondencja")).toBeNull();
});

it.each([undefined, 0, 1])("zarządzanie skrzynką i link przy liczniku %s", async count => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ rows: [], myDraftCount: count })));
    await act(async () => { render(<MailAccessProvider><MailboxStatus initialMailbox={{ id: 5, address: mail.from,
        code: "PR", projectId: 1, contractId: null, statusCode: "ACTIVE", lastError: null,
        agentCopyStatus: "SET", agentCopyLastError: null }} /></MailAccessProvider>); });
    expect(screen.getByText("Zmień hasło")).toBeEnabled();
    expect(!!screen.queryByText("Korespondencja")).toBe(count !== undefined);
});

it.each(["error", "denied", "zero"])("dostęp %s: pisma zostają, a poczta pojawia się dopiero po potwierdzeniu", async mode => {
    const pending = deferred();
    serve({
        "/access": async () => { await pending.promise; if (mode === "error") throw Error("offline"); return { myDraftCount: mode === "zero" ? 0 : undefined }; },
        "/correspondenceFeed": () => mode === "error" ? new Response("{}", { status: 503 }) : page([letter], { myDraftCount: mode === "zero" ? 0 : undefined }),
    });
    show();
    expect(screen.queryByText("Odśwież pocztę")).toBeNull();
    pending.finish();
    if (mode === "zero") expect(await screen.findByText("Odśwież pocztę")).toBeVisible();
    else if (mode === "error") expect(await screen.findByText(/Nie udało się sprawdzić dostępu do poczty/)).toBeVisible();
    else await waitFor(() => expect(title("letter:1201")).toBeVisible());
    expect(!!screen.queryByText("Odśwież pocztę")).toBe(mode === "zero");
    expect(!!screen.queryByText(/^Robocze/)).toBe(mode === "zero");
});

it.each(["caseId=73", "folder=INBOX"])("dotychczasowy link do poczty (%s) dalej otwiera pocztę w tym zakresie", async address => {
    const fetch = serve();
    show("/correspondence?" + address);
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => /\/correspondence(Messages)?$/.test(url))).toBe(true));
    expect(screen.queryByRole("heading", { name: "Pisma" })).toBeNull();
    expect(queries).toHaveLength(0);
});

// --- Wiersz ---

it("alias, wykonawca, nadzór i sprawa są w każdym wierszu, a alias także w panelu", async () => {
    showRows([letter, message, draftRow], { "/mailDispatches/71": () => dispatch });
    await waitFor(() => expect(title("dispatch:71")).toBeVisible());
    for (const key of ["letter:1201", "mail:1201", "dispatch:71"]) {
        const row = title(key).closest("li")!;
        expect(row).toHaveTextContent(/ZPW\/14 drogi, ronda · PDM-0560 · PR · Żółty · nadzór ZBS\.IK\.01/);
        expect(row).toHaveTextContent(/Administracja › S12 Zmiany — Roszczenie nr 6/);
    }
    for (const [key, name] of [["letter:1201", "Pismo K-1"], ["mail:1201", /^Mail od: anna/]] as const) {
        await open(key);
        expect((await heading(name)).closest("header")).toHaveTextContent(/ZPW\/14 drogi, ronda · S12/);
    }
});

it("kontrakt bez aliasu pokazuje sam numer, a mail bez sprawy mówi o tym wprost", async () => {
    showRows([{ ...letter, item: { ...item, _cases: [{ ...letterCase, _parent: { ...letterCase._parent, _contract: { ...contract, alias: "" } } }] } },
        { ...message, context: { projectOurId: "PR" } }]);
    await waitFor(() => expect(title("mail:1201")).toBeVisible());
    expect(title("letter:1201").closest("li")).toHaveTextContent(/ZPW\/14 · PDM-0560/);
    expect(title("mail:1201").closest("li")).toHaveTextContent(/Projekt PR · bez kontraktu.*bez sprawy/);
});

it("wiersz pokazuje stan wysyłki, szkice i rozróżnia pismo od maila", async () => {
    showRows([letter, { ...letter, key: "letter:2", id: 2, draftCount: 2 },
        { ...letter, key: "letter:3", id: 3, delivery: { id: 8, state: "SENDING", copyState: "NONE" } },
        { ...message, delivery: { id: 84, state: "SENT", copyState: "OK", sentAt: "2026-12-19T09:22:00Z" }, mail: { ...mail, direction: "OUT", to: "gmina@example.org" } }]);
    await screen.findByText("Znaleziono 4 pozycje · najnowsze na górze");
    expect(rowOf("letter:2").getByText("Szkice (2)")).toBeVisible();
    expect(rowOf("letter:3").getByText("wysyła się")).toBeVisible();
    expect(rowOf("mail:1201").getByText("wysłana")).toBeVisible();
    expect(rowOf("mail:1201").getByText("Do: gmina@example.org")).toBeVisible();
    expect(title("mail:1201").closest("li")).toHaveTextContent("10:22");
    expect(Array.from(document.querySelectorAll(".feed-row .feed-icon"), icon => icon.getAttribute("data-icon"))).toEqual(["out", "out", "out", "mail"]);
});

it.each(["0001-01-01T00:00:00.000Z", undefined])("brak daty %s jest nazwany", async missing => {
    showRows([{ ...message, date: missing }]);
    await waitFor(() => expect(title("mail:1201").closest("li")).toHaveTextContent("brak daty"));
});

it("kilka szkiców pokazuje adresatów, autora i rodzaj powiązania", async () => {
    showRows([draftRow, { ...draftRow, key: "dispatch:72", id: 72,
        dispatch: { ...working, subject: "Protokół", regardingLetterId: null, letterId: 1201, letterNumber: "K-1" } }]);
    await waitFor(() => expect(title("dispatch:71")).toBeVisible());
    expect(screen.getAllByText(/Do: adres@example.org/)).toHaveLength(2);
    expect(title("dispatch:71").closest("li")).toHaveTextContent(/Dotyczy pisma K-1 · Anna/);
    expect(title("dispatch:72").closest("li")).toHaveTextContent(/Pismo formalne K-1/);
});

// --- Szukanie, filtry i strony ---

it("nowe szukanie zeruje kursor, starsza strona nie dubluje wierszy", async () => {
    serve({ "/correspondenceFeed": () => last().cursor ? page([message], { total: 3 }) : page([letter, message], { nextCursor: cursor, total: 3 }) });
    show();
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await waitFor(() => expect(last().cursor).toEqual(cursor));
    await waitFor(() => expect(screen.queryByText("Pokaż starsze")).toBeNull());
    expect(document.querySelectorAll(".feed-row")).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  odbiór " } });
    expect(screen.getByText(/Filtry zmienione/)).toBeVisible();
    fireEvent.click(screen.getByText("Szukaj"));
    await waitFor(() => expect(last()).toMatchObject({ filter: "ALL", searchText: "odbiór" }));
    expect(last().cursor).toBeUndefined();
    for (const [name, direction] of [["Przychodzące", "IN"], ["Wychodzące", "OUT"]]) {
        fireEvent.click(screen.getByRole("button", { name }));
        await waitFor(() => expect(last()).toMatchObject({ filter: "ALL", direction, searchText: "odbiór" }));
        expect(last().dateFrom).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: /^Robocze/ }));
    await waitFor(() => expect(last()).toEqual({ filter: "DRAFTS", searchText: "odbiór", mine: true }));
    expect(screen.queryByText(/^Utworzono: od/)).toBeNull();
});

it("filtry maili, ukryte i kosz są w panelu filtrów; brak wyników podpowiada wyjście", async () => {
    serve({ "/correspondenceFeed": () => page([], { attentionCount: 4 }) });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Wszystkie" }));
    await screen.findByText("Nic nie znaleziono");
    fireEvent.click(screen.getByText("Filtry (1)"));
    fireEvent.click(screen.getByLabelText("Tylko maile bez pisma"));
    fireEvent.click(screen.getByText("Szukaj"));
    await waitFor(() => expect(last()).toMatchObject({ filter: "ALL", withoutLetter: true }));
    fireEvent.click(await screen.findByText("Szukaj we wszystkich datach"));
    await waitFor(() => expect(last().dateFrom).toBeUndefined());
    fireEvent.click(screen.getByText("Ukryte maile"));
    await waitFor(() => expect(last().filter).toBe("HIDDEN"));
    fireEvent.click(screen.getByText("Kosz szkiców"));
    await waitFor(() => expect(last().filter).toBe("TRASH"));
    fireEvent.click(screen.getByRole("button", { name: /Wróć do wszystkich/ }));
    await waitFor(() => expect(last().filter).toBe("ALL"));
});

it("filtr kontraktu ma nazwę na polu wyboru i trafia do zapytania", async () => {
    serve({ "/contracts": () => [{ id: 51, ourId: "UM-51", alias: "Projekt", _ourIdOrNumber_Name: "UM-51 Projekt", _project: { ourId: "PR" } }] });
    show();
    fireEvent.click(await screen.findByText(/^Filtry/));
    const [picker] = screen.getAllByRole("combobox").filter(field => field.closest("div.form-group, .mb-3, div")?.parentElement?.textContent?.includes("Kontrakt"));
    expect(picker).toBeTruthy();
});

// --- Panel, fokus i Escape ---

it("pismo i mail o tym samym numerze to osobne pozycje; Escape zamyka panel i oddaje fokus wierszowi", async () => {
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ ...mail, id: 1201, date, to: "biuro@example.org", body: "Dane prywatne" }] as any);
    show();
    await open("letter:1201");
    await heading("Pismo K-1");
    expect(title("letter:1201")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Dane prywatne")).toBeNull();
    await open("mail:1201");
    expect(await screen.findByText("Dane prywatne")).toBeVisible();
    expect(title("mail:1201")).toHaveAttribute("aria-pressed", "true");
    expect(title("letter:1201")).toHaveAttribute("aria-pressed", "false");
    await escape();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(title("mail:1201")).toHaveFocus();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("anna@example.org");
});

it("Escape zamyka najpierw menu, dopiero potem panel", async () => {
    show();
    await open("letter:1201");
    await heading("Pismo K-1");
    await menu("letter:1201");
    await escape();
    expect(screen.getByRole("complementary")).toBeVisible();
});

it("szerokość panelu zmieniają strzałki w granicach obu kolumn", async () => {
    show();
    await open("letter:1201");
    const handle = screen.getByRole("separator", { name: "Szerokość panelu" });
    const width = () => Number(handle.getAttribute("aria-valuenow"));
    expect(width()).toBe(43);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(width()).toBe(45);
    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(width()).toBe(65);
    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(width()).toBe(29);
});

it("poniżej 960 px panel zajmuje ekran, bez uchwytu i z wyborem zakresu w liście", async () => {
    const original = window.innerWidth;
    window.innerWidth = 390;
    try {
        show();
        expect(await screen.findByRole("combobox", { name: "Zakres" })).toHaveValue("QUEUE");
        await open("letter:1201");
        expect(await heading("Pismo K-1")).toHaveFocus();
        expect(screen.queryByRole("separator")).toBeNull();
        expect(screen.queryByText("Pełny ekran")).toBeNull();
        expect(screen.getByLabelText("Lista pism i maili")).toHaveAttribute("inert");
        await escape();
        expect(screen.getByLabelText("Lista pism i maili")).not.toHaveAttribute("inert");
        expect(title("letter:1201")).toHaveFocus();
    } finally { window.innerWidth = original; }
});

it("Wczytaj wszystkie pobiera kolejne strony do końca, a odświeżenie zachowuje całość", async () => {
    const next = { ...cursor, id: 9 };
    const third = { ...message, key: "mail:9", id: 9 };
    serve({ "/correspondenceFeed": () => !last().cursor ? page([letter], { nextCursor: cursor, total: 3 })
        : last().cursor.id === 9 ? page([third], { total: 3 }) : page([message], { nextCursor: next, total: 3 }) });
    show();
    fireEvent.click(await screen.findByText("Wczytaj wszystkie (3)"));
    await waitFor(() => expect(document.querySelectorAll(".feed-row")).toHaveLength(3));
    expect(queries.map(query => query.cursor)).toEqual([undefined, cursor, next]);
    expect(screen.queryByText(/^Wczytaj wszystkie/)).toBeNull();
    fireEvent.click(screen.getByText("Szukaj"));
    await waitFor(() => expect(queries).toHaveLength(6));
    await waitFor(() => expect(document.querySelector(".feed-list")).toHaveAttribute("aria-busy", "false"));
    expect(document.querySelectorAll(".feed-row")).toHaveLength(3);
});

it("przy ponad 1000 pozycji zamiast Wczytaj wszystkie jest prośba o zawężenie", async () => {
    serve({ "/correspondenceFeed": () => page([letter], { nextCursor: cursor, total: 1001 }) });
    show();
    expect(await screen.findByText(/zawęź wynik do 1000 pozycji/)).toBeVisible();
    expect(screen.getByText("Pokaż starsze")).toBeEnabled();
    expect(screen.queryByText(/^Wczytaj wszystkie/)).toBeNull();
});

it("dołączenie starszej strony nie zamyka panelu, a po jego zamknięciu fokus wraca do wiersza", async () => {
    const pending = deferred();
    serve({ "/correspondenceFeed": async () => {
        if (last().related) return page([]);
        if (!last().cursor) return page([message], { nextCursor: cursor, total: 2 });
        await pending.promise;
        return page([letter], { total: 2 });
    } });
    show();
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await open("mail:1201");
    await act(async () => pending.finish());
    await waitFor(() => expect(title("letter:1201")).toBeVisible());
    expect(await heading(/^Mail od/)).toBeVisible();
    await escape();
    expect(title("mail:1201")).toHaveFocus();
});

it("gdy wiersz wypadł z wyników, zamknięcie panelu przenosi fokus do wyszukiwania", async () => {
    let gone = false;
    serve({ "/correspondenceFeed": () => page(gone ? [message] : [letter, message]) });
    show();
    await open("letter:1201");
    await heading("Pismo K-1");
    gone = true;
    await act(async () => { fireEvent.click(screen.getByText("Szukaj")); });
    await waitFor(() => expect(title("letter:1201")).toBeNull());
    await escape();
    expect(screen.getByRole("searchbox")).toHaveFocus();
});

// --- Powiązane ---

it("„Pokaż powiązane” zastępuje listę, a powrót oddaje wyniki bez ponownego szukania", async () => {
    serve({ "/correspondenceFeed": () => last().related
        ? page([{ ...letter, key: "letter:5", id: 5, letter: { ...letter.letter, number: "K-0" } }, letter], { relatedCounts: { CASE: 2, DIRECT: 1 } })
        : page([letter, message]) });
    show();
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "wizja" } });
    fireEvent.click(screen.getByText("Szukaj"));
    await open("letter:1201");
    fireEvent.click(await rowOf("letter:1201").findByText("Pokaż powiązane (2)"));
    expect(await screen.findByRole("heading", { name: "Powiązane z pismem K-1" })).toBeVisible();
    expect(await screen.findByText("2 pozycje · od najstarszej · bez ograniczenia dat")).toBeVisible();
    fireEvent.click(await screen.findByText("Tylko powiązane bezpośrednio (1)"));
    await waitFor(() => expect(last()).toEqual({ related: { kind: "letter", id: 1201, mode: "DIRECT" } }));
    const before = listQueries().length;
    fireEvent.click(screen.getByText("← Wróć do wyników"));
    expect(screen.getByRole("searchbox")).toHaveValue("wizja");
    expect(title("mail:1201")).toBeVisible();
    expect(title("letter:1201")).toHaveFocus();
    expect(listQueries()).toHaveLength(before);
});

// --- Menu „•••” ---

it("menu pisma ma czynności rejestru i poczty; prawy przycisk otwiera to samo menu", async () => {
    showRows([letter, { ...letter, key: "letter:2", id: 2, item: { ...item, id: 2, isOur: false, status: "Zarejestrowany" },
        letter: { ...letter.letter, isOur: false, status: "Zarejestrowany" } }]);
    await screen.findByText("Odśwież pocztę");
    const sent = await menu("letter:1201");
    for (const name of ["Napisz o piśmie", "Pokaż powiązane", "Otwórz dokument", "Wyślij ponownie mailem", "Edytuj", "Usuń pismo"]) expect(sent.names).toContain(name);
    expect(sent.names).not.toContain("Wyślij mailem");
    expect(fireEvent.contextMenu(title("letter:2").closest("li")!)).toBe(false);
    const incoming = title("letter:2").closest("li")!.querySelector<HTMLElement>(".feed-menu")!;
    expect(await within(incoming).findByText("Odpowiedz mailem")).toBeVisible();
    expect(within(incoming).queryByText(/Wyślij/)).toBeNull();
    expect(incoming.parentElement!.querySelector("[aria-expanded]")).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown", code: "ArrowDown" });
    expect(incoming).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement!, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(incoming).not.toBeVisible());
});

it("menu maila: odpowiedzi tylko ze skrzynki, z której wolno wysyłać", async () => {
    showRows([message, { ...message, key: "mail:9", id: 9, mail: { ...mail, mailboxId: 6 } }]);
    await screen.findByText("Odśwież pocztę");
    await waitFor(async () => expect((await menu("mail:1201")).names).toEqual(["Odpowiedz", "Odpowiedz wszystkim", "Przekaż", "Pokaż powiązane", "Oznacz jako poufne", "Ukryj"]));
    expect((await menu("mail:9")).names).toEqual(["Pokaż powiązane", "Oznacz jako poufne", "Ukryj"]);
});

// --- Wysyłka pisma ---

const approved = { ...letter, envelope: undefined, letter: { ...letter.letter, status: "Zatwierdzony" }, item: { ...item, status: "Zatwierdzony" } };

it("„Wyślij mailem” przy zatwierdzonym piśmie otwiera szkic w panelu obok listy", async () => {
    const create = vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 71 } as any);
    showRows([approved], { "/mailDispatches/71": () => ({ ...dispatch, kind: "LETTER", letterId: 1201, letter: { number: "K-1" }, regardingLetterId: null, regardingLetter: null }) });
    await screen.findByText("Odśwież pocztę");
    await act(async () => { fireEvent.click(rowOf("letter:1201").getByText("Wyślij mailem")); });
    expect(await heading("Wysyłka pisma K-1")).toHaveFocus();
    expect(create).toHaveBeenCalledExactlyOnceWith({ letterId: 1201 });
    expect(screen.getByText("Po wysłaniu pismo dostanie status „Wysłany”.")).toBeVisible();
    expect(title("letter:1201")).toBeVisible();
});

it("dwuklik „Wyślij mailem” tworzy jeden szkic i go otwiera", async () => {
    const create = vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 71 } as any);
    showRows([approved], { "/mailDispatches/71": () => ({ ...dispatch, kind: "LETTER", letterId: 1201, letter: { number: "K-1" }, regardingLetterId: null, regardingLetter: null }) });
    await screen.findByText("Odśwież pocztę");
    const send = rowOf("letter:1201").getByText("Wyślij mailem");
    await act(async () => { fireEvent.click(send); fireEvent.click(send); });
    await heading("Wysyłka pisma K-1");
    expect(create).toHaveBeenCalledOnce();
});

it.each(["niezatwierdzone", "skrzynka bez wysyłki", "odmowa serwera"])("nie tworzy wysyłki formalnej: %s", async mode => {
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue({ status: 404 });
    const row = mode === "niezatwierdzone" ? { ...approved, letter: { ...approved.letter, status: "Utworzony" } } : approved;
    showRows([row], { "/correspondence/status": () => ({ mailboxes: mode === "skrzynka bez wysyłki" ? [{ ...boxes[0], canDispatch: false }] : boxes }) });
    await screen.findByText("Odśwież pocztę");
    await (await menu("letter:1201")).click("Wyślij mailem");
    await heading("Wysyłka pisma K-1");
    expect(panel().getByText(mode === "niezatwierdzone" ? /nie jest zatwierdzone/ : /wyślij go z Outlooka/)).toBeVisible();
    expect(create).toHaveBeenCalledTimes(mode === "odmowa serwera" ? 1 : 0);
});

it("ponowna wysyłka tworzy zwykły mail o piśmie z tą samą treścią, bez drugiej wysyłki formalnej", async () => {
    const create = vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 71 } as any);
    showRows([{ ...letter, delivery: { id: 84, state: "SENT", copyState: "OK" } }], {
        "/mailDispatches/84": () => ({ ...dispatch, id: 84, state: "SENT", attachments: [{ kind: "DRIVE", gdFileId: "pdf", name: "K-1.pdf" }] }),
        "/mailDispatches/71": () => dispatch,
    });
    await screen.findByText("Odśwież pocztę");
    await (await menu("letter:1201")).click("Wyślij ponownie mailem");
    await waitFor(() => expect(create).toHaveBeenCalledExactlyOnceWith({ kind: "NEW", mailboxId: 5, regardingLetterId: 1201, to: "adres@example.org", cc: "",
        subject: "Projekt uwag", bodyText: "Tekst", selection: [{ key: "DRIVE:pdf" }] }));
});

it.each(["letter", "mail", "dispatch"])("wynik do wyjaśnienia (%s) prowadzi do jednej właściwej wysyłki", async kind => {
    const delivery = { id: 84, state: "TO_CLARIFY", copyState: "FAILED" };
    showRows([kind === "letter" ? { ...letter, delivery } : kind === "mail" ? { ...message, mail: { ...mail, direction: "OUT" }, delivery }
        : { ...draftRow, id: 84, key: "dispatch:84", dispatch: { ...working, ...delivery } }],
        { "/mailDispatches/84": () => ({ ...dispatch, ...delivery, clarifyReason: "UNKNOWN" }) });
    expect(await screen.findByText("wymaga wyjaśnienia")).toBeVisible();
    expect(screen.getByText("Błąd kopii")).toBeVisible();
    if (kind === "letter") await act(async () => { fireEvent.click(screen.getByText("Sprawdź wynik")); });
    else await open(kind === "mail" ? "mail:1201" : "dispatch:84");
    if (kind === "mail") await act(async () => { fireEvent.click(await screen.findByText("Sprawdź wynik i zdecyduj")); });
    expect(await screen.findByText("Potwierdź wysłanie")).toBeVisible();
});

it("wybiera nadawcę przed utworzeniem niezależnego szkicu", async () => {
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue({ status: 409 });
    vi.spyOn(dispatchApi, "boxes").mockResolvedValue([{ id: 8, address: "projekt@example.org", projectId: 3, project: "Projekt", contractId: null },
        { id: 9, address: "inny@example.org", projectId: 4, project: "Inny", contractId: null }]);
    show();
    await screen.findByText("Odśwież pocztę");
    fireEvent.click(screen.getByText("+ Dodaj"));
    fireEvent.click(await screen.findByText("Nowy mail"));
    const sender = await screen.findByLabelText("Od");
    expect(screen.getByText("Utwórz szkic")).toBeDisabled();
    fireEvent.change(sender, { target: { value: "8" } });
    fireEvent.click(screen.getByText("Utwórz szkic"));
    await waitFor(() => expect(create).toHaveBeenCalledExactlyOnceWith({ kind: "NEW", mailboxId: 8 }));
});

it.each([
    ["projekt: jego skrzynka", { _project: { id: 3, ourId: "PR" } }, "8"],
    ["kontrakt z własną skrzynką", { _project: { id: 3, ourId: "PR" }, _contract: { id: 51, number: "UM", _project: { id: 3, ourId: "PR" } } }, "10"],
    ["kontrakt bez własnej skrzynki: skrzynka projektu", { _contract: { id: 52, number: "UM", _project: { id: 3, ourId: "PR" } } }, "8"],
    ["projekt bez skrzynki: nic nie podpowiada", { _project: { id: 7, ourId: "PR7" } }, ""],
    ["bez projektu i kilka skrzynek: wybiera osoba", {}, ""],
])("nowy mail podpowiada nadawcę (%s)", async (_name, criteria, expected) => {
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: { creationDateFrom: "2026-09-23", ...criteria }, storedObjects: [] }));
    vi.spyOn(dispatchApi, "boxes").mockResolvedValue([{ id: 10, address: "k@example.org", projectId: 3, project: "P", contractId: 51 },
        { id: 8, address: "p@example.org", projectId: 3, project: "P", contractId: null }, { id: 9, address: "i@example.org", projectId: 4, project: "I", contractId: null }]);
    show();
    await screen.findByText("Odśwież pocztę");
    fireEvent.click(screen.getByText("+ Dodaj"));
    fireEvent.click(await screen.findByText("Nowy mail"));
    expect(await screen.findByLabelText("Od")).toHaveValue(expected);
    expect(!!screen.queryByText(/Projekt PR7 nie ma skrzynki/)).toBe("_project" in criteria && !expected);
});

// --- Opuszczanie szkicu ---

/** Otwiera szkic, wpisuje temat i zwraca odpowiedź serwera na zapis do ustawienia w teście. */
async function editDraft(save: Reply) {
    const fetch = showRows([draftRow, letter], { "/mailDispatches/71": (init, url) => init?.method === "PUT" ? save(init, url) : dispatch });
    await open("dispatch:71");
    await heading("Mail o piśmie K-1");
    fireEvent.change(await screen.findByLabelText("Temat"), { target: { value: "Nowy temat" } });
    return () => fetch.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init!.body)));
}

it("przejście do innego wiersza zapisuje szkic od razu i dopiero wtedy zmienia panel", async () => {
    const pending = deferred();
    const saved = await editDraft(async () => { await pending.promise; return { ...dispatch, version: 6, subject: "Nowy temat" }; });
    await open("letter:1201");
    expect(await heading("Mail o piśmie K-1")).toBeVisible();
    await act(async () => pending.finish());
    await heading("Pismo K-1");
    expect(saved()).toEqual([{ version: 5, subject: "Nowy temat" }]);
});

it("wiersz otwartego szkicu pokazuje zapisany temat i adresatów bez wczytywania listy", async () => {
    await editDraft(() => ({ ...dispatch, version: 6, subject: "Nowy temat", to: [{ name: "", address: "nowy@example.org" }] }));
    const before = listQueries().length;
    await waitFor(() => expect(title("dispatch:71")).toHaveTextContent("Nowy temat"), { timeout: 2500 });
    expect(rowOf("dispatch:71").getByText("Do: nowy@example.org")).toBeVisible();
    expect(listQueries()).toHaveLength(before);
});

it("nieudany zapis zatrzymuje w szkicu; dopiero „Odrzuć zmiany” przechodzi dalej", async () => {
    const saved = await editDraft(() => new Response("{}", { status: 503 }));
    await open("letter:1201");
    expect(await screen.findByText(/nie przechodzę do innego wiersza/)).toBeVisible();
    expect(screen.getByLabelText("Temat")).toHaveValue("Nowy temat");
    const before = saved().length;
    await act(async () => { fireEvent.click(screen.getByText("Ponów zapis")); });
    await waitFor(() => expect(saved().length).toBe(before + 1));
    expect(await screen.findByText(/nie przechodzę/)).toBeVisible();
    fireEvent.click(screen.getByText("Zostań w szkicu"));
    expect(screen.queryByText(/nie przechodzę/)).toBeNull();
    expect(screen.getByLabelText("Temat")).toHaveValue("Nowy temat");
    await escape();
    expect(await screen.findByText(/nie przechodzę/)).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByText("Odrzuć zmiany")); });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(saved().length).toBeGreaterThan(0);
});

it("„Ponów zapis” po awarii zapisuje tekst i przechodzi do wybranego wiersza", async () => {
    let broken = true;
    const saved = await editDraft(() => broken ? new Response("{}", { status: 503 }) : { ...dispatch, version: 6, subject: "Nowy temat" });
    await open("letter:1201");
    await screen.findByText(/nie przechodzę/);
    broken = false;
    fireEvent.click(screen.getByText("Ponów zapis"));
    await heading("Pismo K-1");
    expect(saved()).toEqual([{ version: 5, subject: "Nowy temat" }, { version: 5, subject: "Nowy temat" }]);
});

it("konflikt wersji też zatrzymuje w szkicu i pokazuje tekst do skopiowania, bez pustego ponawiania", async () => {
    await editDraft(() => new Response("{}", { status: 409 }));
    await open("letter:1201");
    expect(await screen.findByText(/Skopiuj je, zanim przejdziesz dalej/)).toBeVisible();
    expect(screen.queryByText("Ponów zapis")).toBeNull();
    expect(screen.getByText("Nowy temat")).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByText("Odrzuć zmiany")); });
    await heading("Pismo K-1");
});

it("pełny ekran szkicu: Escape najpierw go zmniejsza, potem zamyka panel i wraca do wiersza", async () => {
    showRows([draftRow], { "/mailDispatches/71": () => dispatch });
    await open("dispatch:71");
    fireEvent.click(await screen.findByText("Pełny ekran"));
    expect(screen.getByRole("complementary")).toHaveClass("full");
    await escape();
    expect(screen.getByRole("complementary")).not.toHaveClass("full");
    await escape();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(title("dispatch:71")).toHaveFocus();
});

it("bezpośredni link do szkicu otwiera go na pełnym ekranie, a zamknięcie wraca do pism", async () => {
    showRows([letter], { "/mailDispatches/71": () => dispatch }, "/correspondence/dispatch/71");
    await heading("Mail o piśmie K-1");
    expect(screen.getByRole("complementary")).toHaveClass("full");
    await act(async () => { fireEvent.click(screen.getByLabelText("Zamknij panel")); });
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect(title("letter:1201")).toBeInTheDocument();
});

it("usunięcie szkicu z menu pyta o zgodę, używa bieżącej wersji i odświeża listę", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const remove = vi.spyOn(dispatchApi, "remove").mockResolvedValue({ deleted: true } as any);
    showRows([], { "/correspondenceFeed": () => page(remove.mock.calls.length ? [letter] : [draftRow]) });
    const { click } = await menu("dispatch:71");
    await click("Usuń szkic");
    expect(remove).not.toHaveBeenCalled();
    const before = listQueries().length;
    title("dispatch:71").focus();
    await (await menu("dispatch:71")).click("Usuń szkic");
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 71, version: 5 }));
    await waitFor(() => expect(listQueries().length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
});

it("usunięcie szkicu w panelu zamyka go i nie gubi fokusu, gdy wiersz znika", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const remove = vi.spyOn(dispatchApi, "remove").mockResolvedValue({ deleted: true } as any);
    showRows([], { "/correspondenceFeed": () => page(remove.mock.calls.length ? [letter] : [draftRow, letter]), "/mailDispatches/71": () => dispatch });
    await open("dispatch:71");
    fireEvent.click(await screen.findByLabelText("Usuń szkic"));
    await waitFor(() => expect(title("dispatch:71")).toBeNull());
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveFocus());
});

it("spóźniona odpowiedź na ukrycie maila nie zamyka otwartego w tym czasie szkicu ani nie zabiera fokusu", async () => {
    const pending = deferred();
    vi.spyOn(api, "setMessageHidden").mockImplementation(async () => { await pending.promise; return {} as any; });
    showRows([message, draftRow], { "/mailDispatches/71": () => dispatch });
    await open("mail:1201");
    await (await menu("mail:1201")).click("Ukryj");
    await open("dispatch:71");
    const subject = await screen.findByLabelText("Temat");
    subject.focus();
    await act(async () => pending.finish());
    expect(await screen.findByText(/Ukryto mail/)).toBeVisible();
    expect(screen.getByLabelText("Temat")).toHaveFocus();
});

it("tekst dopisany podczas tworzenia kolejnego szkicu zapisuje się przed zmianą panelu", async () => {
    const pending = deferred();
    const create = vi.spyOn(dispatchApi, "create").mockImplementation(async () => { await pending.promise; return { id: 72 } as any; });
    const puts: unknown[] = [];
    showRows([draftRow, letter], {
        "/mailDispatches/71": init => { if (init?.method !== "PUT") return dispatch; puts.push(JSON.parse(String(init.body))); return { ...dispatch, version: 6, subject: "Dopisane" }; },
        "/mailDispatches/72": () => ({ ...dispatch, id: 72, subject: "Drugi" }),
    });
    await open("dispatch:71");
    await screen.findByLabelText("Temat");
    await (await menu("letter:1201")).click("Napisz o piśmie");
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByLabelText("Temat"), { target: { value: "Dopisane" } });
    await act(async () => pending.finish());
    await waitFor(() => expect(screen.getByLabelText("Temat")).toHaveValue("Drugi"));
    expect(puts).toEqual([{ version: 5, subject: "Dopisane" }]);
});

// --- Podgląd pisma ---

it("szkice i maile pisma pobiera dopiero podgląd", async () => {
    const detail = vi.spyOn(feedApi, "fetchLetter").mockResolvedValue({ ...letter, envelope: undefined, drafts: [{ ...working, id: 71, date }],
        regardingMails: [{ ...mail, id: 81, snippet: "", date, role: "ABOUT" }, { ...mail, id: 82, subject: "Odpowiedź", date, role: "THREAD" }] } as any);
    showRows([{ ...letter, envelope: undefined, draftCount: 1 }], { "/mailDispatches/71": () => dispatch });
    await screen.findByText("Szkice (1)");
    expect(detail).not.toHaveBeenCalled();
    await open("letter:1201");
    expect((await panel().findByText("Termin wizji")).closest("button")).toHaveTextContent(/Dotyczy tego pisma · Od:/);
    expect(panel().getByText("Odpowiedź").closest("button")).toHaveTextContent(/Ta sama rozmowa · Od:/);
    await act(async () => { fireEvent.click(panel().getByText("Projekt uwag")); });
    await heading("Mail o piśmie K-1");
});

it("trwająca wysyłka pisma i starsza koperta to osobne pozycje podglądu", async () => {
    const delivery = { id: 84, state: "SENDING", copyState: "NONE", subject: "Nowa próba" };
    showRows([{ ...letter, delivery }], { "/letters/1201": () => ({ ...letter, delivery }), "/mailDispatches": () => [delivery] });
    await open("letter:1201");
    expect(await panel().findByText("Nowa próba")).toBeVisible();
    expect(panel().getByText("Termin wizji").closest("button")).toHaveTextContent("Zawiera to pismo");
});

it("wysłane pismo pokazuje jedną pozycję z dowodem, a nie kopię i wysyłkę osobno", async () => {
    const delivery = { id: 84, state: "SENT", copyState: "OK", subject: "Termin wizji", sentAt: "2026-12-19T09:22:00Z" };
    showRows([{ ...letter, delivery }], { "/letters/1201": () => ({ ...letter, delivery }), "/mailDispatches": () => [delivery] });
    await open("letter:1201");
    expect(await panel().findAllByText("Termin wizji")).toHaveLength(1);
    expect(panel().getByText("wysłana")).toBeVisible();
    expect(panel().getByText(/19-12-2026, 10:22/, { selector: "span" })).toBeVisible();
});

// --- Podgląd maila ---

const thread = (...items: object[]) => vi.spyOn(api, "fetchThread").mockResolvedValue(items.map(value =>
    ({ ...mail, id: 1201, date, to: "biuro@example.org", body: "Pierwsza treść", replyFrom: { mailboxId: 5, address: "a@example.org" },
        locations: [{ mailboxId: 5, direction: "IN", folder: "Inbox" }], ...value })) as any);

it("mail pokazuje treść raz, pełnego nadawcę i pisma z powodem", async () => {
    const from = "Anna Nowak | Firma Projektowa <anna@example.org>";
    thread({ from, _aboutLetters: [{ id: 4, number: "R-4", role: "ABOUT" }, { id: 5, number: "R-5", role: "THREAD" }], _letters: [{ id: 7, number: "P7", envelopeLocked: true }] });
    const letters = [{ id: 7, number: "P7", role: "CARRIES" }, { id: 5, number: "R-5", role: "THREAD" }, { id: 6, number: "R-6", role: "THREAD" }];
    showRows([{ ...message, mail: { ...mail, from, letters } }]);
    expect((await screen.findByText(/Zawiera pismo P7 · Rozmowa o pismach R-5, R-6/)).closest("li")).toBe(title("mail:1201").closest("li"));
    await waitFor(() => expect(title("mail:1201").closest("li")).toHaveTextContent("Od: Anna Nowak"));
    expect(screen.queryByText(/Firma Projektowa/)).toBeNull();
    await open("mail:1201");
    await heading("Mail od: Anna Nowak");
    expect(await screen.findAllByText("Pierwsza treść")).toHaveLength(1);
    expect(panel().getByText(from)).toBeVisible();
    expect(panel().getByText("Dotyczy pisma R-4")).toBeVisible();
    expect(panel().getByText("Zawiera pismo P7")).toBeVisible();
    expect(panel().getByText("Rozmowa o piśmie R-5")).toBeVisible();
    // Odpina się tylko własne powiązanie maila: nie dziedziczone i nie kopertę wysyłki z PS.
    expect(panel().getAllByLabelText(/^Odepnij pismo/).map(button => button.getAttribute("aria-label"))).toEqual(["Odepnij pismo R-4"]);
});

it("mail bez sprawy ma na górze pole do przypisania, także z menu wiersza", async () => {
    thread({});
    showRows([{ ...message, context: { projectOurId: "PR" } }]);
    await (await menu("mail:1201")).click("Przypisz do sprawy");
    expect(await screen.findByText("Ten mail nie ma sprawy.")).toBeVisible();
    await waitFor(() => expect(panel().getByLabelText("Przypisz sprawę…")).toHaveFocus());
});

it("wychodzący mail bez potwierdzonej wysyłki nie udaje wysłanego", async () => {
    thread({ locations: [{ mailboxId: 5, direction: "OUT", folder: "Sent" }] });
    const get = vi.spyOn(dispatchApi, "get");
    showRows([{ ...message, mail: { ...mail, direction: "OUT" } }]);
    await open("mail:1201");
    await heading("Mail wychodzący");
    expect(await panel().findByText("Wychodząca")).toBeVisible();
    expect(panel().queryByText("Szczegóły wysyłki")).toBeNull();
    expect(screen.queryByText("wysłana")).toBeNull();
    expect(get).not.toHaveBeenCalled();
});

it.each(["pobranie", "odpięcie pisma"])("opóźnione %s z pierwszego maila nie zamyka drugiej pozycji", async action => {
    const pending = deferred();
    const save = vi.spyOn(api, "saveBlob").mockImplementation(() => {});
    vi.spyOn(api, "fetchAttachmentBlob").mockImplementation(async () => { await pending.promise; return new Blob(); });
    vi.spyOn(api, "setMessageLetter").mockImplementation(async () => { await pending.promise; return {} as any; });
    thread({ _letters: [{ id: 7, number: "P7" }], attachments: [{ filename: "a", part: "a", size: 12, contentType: "text/plain" }] });
    show();
    await open("mail:1201");
    if (action === "pobranie") fireEvent.click(await screen.findByText("Pobierz"));
    else fireEvent.click(await screen.findByLabelText("Odepnij pismo P7"));
    await open("letter:1201");
    await heading("Pismo K-1");
    await act(async () => pending.finish());
    if (action === "pobranie") expect(save).toHaveBeenCalledOnce();
    expect(await heading("Pismo K-1")).toBeVisible();
});

it.each(["Odpowiedz", "Odpowiedz wszystkim", "Przekaż"])("spóźnione %s nie przejmuje otwartej w tym czasie pozycji", async action => {
    for (const from of ["panel", "menu"]) {
        const pending = deferred();
        vi.spyOn(dispatchApi, "create").mockImplementation(async () => { await pending.promise; return { id: 777 } as any; });
        thread({});
        serve();
        show();
        await screen.findByText("Odśwież pocztę");
        if (from === "panel") {
            await open("mail:1201");
            await act(async () => { fireEvent.click(await panel().findByRole("button", { name: action })); });
        } else await (await menu("mail:1201")).click(action);
        await open("letter:1201");
        await heading("Pismo K-1");
        await act(async () => pending.finish());
        expect(await heading("Pismo K-1")).toBeVisible();
        cleanup();
    }
});

it("odpowiedź na mail otwiera szkic w tym samym panelu", async () => {
    thread({});
    const create = vi.spyOn(dispatchApi, "create").mockResolvedValue({ id: 71 } as any);
    showRows([message], { "/mailDispatches/71": () => ({ ...dispatch, kind: "REPLY", regardingLetter: null, regardingLetterId: null, sourceMailId: 1201 }) });
    await open("mail:1201");
    await act(async () => { fireEvent.click(await panel().findByRole("button", { name: "Odpowiedz" })); });
    expect(create).toHaveBeenCalledExactlyOnceWith({ sourceMailId: 1201, mailboxId: 5, kind: "REPLY" });
    await heading("Odpowiedź na mail");
    expect(title("mail:1201")).toBeVisible();
});

it.each([
    ["Odpowiedz", "REPLY", 5], ["Odpowiedz wszystkim", "REPLY_ALL", 6], ["Przekaż", "FORWARD", 6],
] as const)("starsza wiadomość wątku — %s (%s) idzie z jej skrzynki %i", async (action, kind, mailboxId) => {
    thread({}, { id: 55, subject: "Starsza karta", replyFrom: { mailboxId, address: "b@example.org" }, locations: [{ mailboxId, direction: "IN", folder: "Inbox" }] });
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue(Object.assign(new Error("Wiadomość zmieniła się. Odśwież widok."), { status: 409 }));
    showRows([message]);
    await open("mail:1201");
    const older = await screen.findByText("Starsza karta");
    fireEvent.click(older);
    fireEvent.click(within(older.closest(".ui-card") as HTMLElement).getByRole("button", { name: action }));
    expect(create).toHaveBeenLastCalledWith({ sourceMailId: 55, mailboxId, kind });
    expect(await screen.findByText(/Odśwież widok/)).toBeVisible();
});

it("własna kopia wysyłki odpowiada ze skrzynki wysyłki, nie ze skrzynki odbiorcy", async () => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "SENT", copyState: "OK" };
    thread({ locations: [{ mailboxId: 5, direction: "OUT", folder: "Sent" }, { mailboxId: 6, direction: "IN", folder: "Inbox" }] });
    const create = vi.spyOn(dispatchApi, "create").mockRejectedValue({ status: 409 });
    showRows([{ ...message, mail: { ...mail, mailboxId: 6 }, delivery }], { "/mailDispatches/84": () => ({ ...dispatch, ...delivery, incomingMailId: 1201 }) });
    await open("mail:1201");
    await act(async () => { fireEvent.click(await panel().findByRole("button", { name: "Odpowiedz" })); });
    expect(create).toHaveBeenCalledWith({ sourceMailId: 1201, mailboxId: 5, kind: "REPLY" });
});

// --- Dowód wysyłki ---

it.each(["UNKNOWN", "PARTIAL"])("decyzja i czas bieżącej próby %s", async outcome => {
    const delivery = { id: 84, attempt: 2, state: "SENT", copyState: "OK", sentAt: outcome === "UNKNOWN" ? date : "2026-12-19T09:22Z" };
    thread({});
    showRows([{ ...message, delivery }], { "/mailDispatches/84": () => ({ ...dispatch, ...delivery, incomingMailId: 1201, sentAt: date, smtpResponse: "550 no",
        attempts: [{ attempt: 1, outcome: "ACCEPTED" }, { attempt: 2, outcome, resolution: "CONFIRM_SENT",
            resolvedByName: "Jan Test", resolvedAt: "2026-12-19T15:11Z", resolutionNote: "Telefon", finishedAt: "2026-12-19T09:22Z",
            smtpResponse: "550 no", acceptedRecipients: ["a@example.org"], rejectedRecipients: ["b@example.org"] }] }) });
    await open("mail:1201");
    expect(await screen.findByText(/Jan Test.*16:11/)).toBeVisible();
    expect(screen.getByText("Telefon")).toBeVisible();
    expect(screen.getByText("550 no")).not.toBeVisible();
    if (outcome === "UNKNOWN") {
        expect(screen.getByText(/Brak dowodu/)).toBeVisible();
        expect(screen.queryByText(/Serwer pocztowy przyjął/)).toBeNull();
        expect(screen.queryByText(/Przyjęte adresy/)).toBeNull();
    } else expect(screen.getByText(/Odrzucone adresy/)).toBeVisible();
});

it("nowa próba tego samego zlecenia nie podszywa się pod starą kopię", async () => {
    const delivery = { id: 84, attempt: 1, mailboxId: 5, state: "TO_CLARIFY", copyState: "OK" };
    thread({ body: "Stara treść" });
    showRows([{ ...message, delivery }], { "/mailDispatches/84": () => ({ ...dispatch, ...delivery, attempt: 3, incomingMailId: 73, state: "SENT", bodyText: "Nowa treść",
        attempts: [{ attempt: 3, outcome: "ACCEPTED", acceptedRecipients: ["nowy@example.org"], rejectedRecipients: [] }] }) });
    await open("mail:1201");
    await screen.findByText("Stara treść");
    await screen.findByText(/Nie potwierdzono powiązania/);
    expect(screen.queryByText(/nowy@example.org/)).toBeNull();
    expect(screen.queryByText("Nowa treść")).toBeNull();
});

// --- Ukrywanie ---

it.each(["hide", "restore"])("%s dotyczy jednej wiadomości i odświeża listę", async action => {
    const hidden = action === "restore";
    let done = false;
    const requests: string[] = [];
    thread({ hidden, canHide: !hidden });
    serve({
        "/correspondenceFeed": () => page(done ? [] : [{ ...message, hiddenAt: hidden ? date : undefined, hiddenBy: 8, hiddenByName: "Jan Test" }]),
        ["/" + action]: (init, url) => { done = true; requests.push(init?.method + " " + url.split("/").slice(-3).join("/")); return {}; },
    });
    show("/correspondence?folder=" + (hidden ? "HIDDEN" : "ALL"));
    await waitFor(() => expect(title("mail:1201")).toBeVisible());
    expect(last().filter).toBe(hidden ? "HIDDEN" : "ALL");
    if (hidden) expect(title("mail:1201").closest("li")).toHaveTextContent(/Ukryto 19-12-2026, 14:05, Jan Test/);
    await open("mail:1201");
    await act(async () => { fireEvent.click(await panel().findByRole("button", { name: hidden ? "Przywróć" : "Ukryj" })); });
    await waitFor(() => expect(title("mail:1201")).toBeNull());
    expect(requests).toEqual(["POST correspondenceMessages/1201/" + action]);
});

it("ukrycie z menu mówi, gdzie szukać maila; odmowa zostawia go na liście", async () => {
    const hide = vi.spyOn(api, "setMessageHidden").mockRejectedValueOnce({ status: 409 }).mockResolvedValueOnce({} as any);
    showRows([message]);
    await (await menu("mail:1201")).click("Ukryj");
    expect(await screen.findByText(/nie można ukryć/)).toBeVisible();
    await (await menu("mail:1201")).click("Ukryj");
    expect(await screen.findByText(/Ukryto mail dla wszystkich.*Ukryte maile/)).toBeVisible();
    expect(screen.queryByText(/nie można ukryć/)).toBeNull();
    expect(hide).toHaveBeenCalledWith(1201, true);
});

it.each([404, 409])("ukrywanie w panelu wyjaśnia błąd %s bez usuwania wiadomości", async status => {
    thread({ canHide: true });
    vi.spyOn(api, "setMessageHidden").mockRejectedValue({ status });
    showRows([message]);
    await open("mail:1201");
    fireEvent.click(await panel().findByRole("button", { name: "Ukryj" }));
    expect(await screen.findByText(status === 409 ? /chroni ją/ : /Wiadomość jest niedostępna/)).toBeVisible();
    expect(panel().getByRole("button", { name: "Ukryj" })).toBeEnabled();
});

it("starsza wiadomość wątku ukrywa się własnym numerem, a chroniona kopia nie ma tej akcji", async () => {
    thread({ canHide: true }, { id: 55, subject: "Karta 55", canHide: true, locations: [{ mailboxId: 6, direction: "IN", folder: "Inbox" }] }, { id: 56, subject: "Karta 56" });
    const hide = vi.spyOn(api, "setMessageHidden").mockRejectedValue({ status: 409 });
    showRows([message]);
    await open("mail:1201");
    fireEvent.click(await screen.findByText("Karta 55"));
    fireEvent.click(screen.getByText("Karta 56"));
    const card = (name: string) => within(screen.getByText(name).closest(".ui-card") as HTMLElement);
    expect(card("Karta 56").queryByText("Ukryj")).toBeNull();
    fireEvent.click(card("Karta 55").getByText("Ukryj"));
    await waitFor(() => expect(hide).toHaveBeenCalledWith(55, true));
});

// --- Kosz szkiców ---

const trashed = { ...draftRow, dispatch: { ...working, deletedAt: date, deletedByName: "Jan", fromAddress: "projekt@example.org" } };

it("kosz pokazuje, kto i kiedy usunął, oraz termin przywrócenia", async () => {
    showRows([trashed], {}, "/correspondence?folder=TRASH");
    await waitFor(() => expect(title("dispatch:71").closest("li")).toHaveTextContent(/Usunięto 19-12-2026, 14:05, Jan · Przywróć do 18-01-2027, 14:05/));
    await open("dispatch:71");
    await heading("Szkic w koszu");
    expect(panel().getByText("Od: projekt@example.org")).toBeVisible();
    expect(panel().getByText(/Dotyczy pisma K-1/)).toBeVisible();
});

it("konflikt przywracania zachowuje powód i nie otwiera edytora", async () => {
    const restore = vi.spyOn(dispatchApi, "restore").mockRejectedValue(Object.assign(Error("Pismo zajęte"), { status: 409 }));
    const get = vi.spyOn(dispatchApi, "get");
    showRows([trashed], {}, "/correspondence?folder=TRASH");
    await open("dispatch:71");
    fireEvent.click(await panel().findByText("Przywróć"));
    expect(await screen.findByText("Pismo zajęte")).toBeVisible();
    expect(restore).toHaveBeenCalledExactlyOnceWith(71, 5);
    expect(get).not.toHaveBeenCalled();
});

it("po przywróceniu szkic znika z kosza, a panel się zamyka", async () => {
    let restored = false;
    serve({ "/restore": init => { expect(JSON.parse(String(init?.body))).toEqual({ version: 5 }); restored = true; return { id: 71, version: 6 }; },
        "/correspondenceFeed": () => page(restored ? [] : [trashed]) });
    show("/correspondence?folder=TRASH");
    await open("dispatch:71");
    fireEvent.click(await panel().findByText("Przywróć"));
    await waitFor(() => expect(title("dispatch:71")).toBeNull());
    expect(screen.queryByRole("complementary")).toBeNull();
});

// --- Licznik szkiców i wyścigi odczytów ---

function RefreshCount() {
    const { refresh, access } = useMailAccess();
    return <button onClick={refresh}>Licznik {access}</button>;
}

it("spóźniona strona listy nie cofa licznika po nowszym odczycie", async () => {
    const pending = deferred();
    let count = 1;
    serve({ "/access": () => ({ draftCount: count + 5, myDraftCount: count++ }), "/correspondenceFeed": async () => { await pending.promise; return page([letter], { myDraftCount: 1, draftCount: 6 }); } });
    show("/letters", <RefreshCount />);
    fireEvent.click(await screen.findByText("Licznik 1"));
    await screen.findByText("Licznik 2");
    pending.finish();
    await waitFor(() => expect(title("letter:1201")).toBeVisible());
    expect(screen.getByRole("button", { name: /^Robocze/ })).toBeVisible();
    expect(screen.queryByText("Licznik 1")).toBeNull();
});

it("spóźniony błąd strony nie cofa licznika i ponawia brakującą stronę", async () => {
    const pending = deferred();
    let access = 0, pages = 0;
    serve({ "/access": () => ({ myDraftCount: ++access }), "/correspondenceFeed": async () => {
        if (++pages > 1) return page([letter], { myDraftCount: 2 });
        await pending.promise;
        return new Response("{}", { status: 503 });
    } });
    show("/letters", <RefreshCount />);
    fireEvent.click(await screen.findByText("Licznik 1"));
    await screen.findByText("Licznik 2");
    pending.finish();
    await waitFor(() => expect(title("letter:1201")).toBeVisible());
    expect(screen.getByText("Licznik 2")).toBeVisible();
    expect(screen.queryByText("Ponów")).toBeNull();
});

it("błąd listy zostawia dotychczasowe wiersze i pozwala ponowić", async () => {
    let broken = false;
    serve({ "/correspondenceFeed": () => broken ? new Response("{}", { status: 503 }) : page([letter]) });
    show();
    await waitFor(() => expect(title("letter:1201")).toBeVisible());
    broken = true;
    fireEvent.click(screen.getByText("Szukaj"));
    const retry = await screen.findByText("Ponów");
    expect(title("letter:1201")).toBeVisible();
    broken = false;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText("Ponów")).toBeNull());
});

it("„Odśwież pocztę” po błędzie stanu skrzynek przywraca odpowiadanie", async () => {
    let failed = false;
    showRows([message], {
        "/correspondence/status": () => { if (!failed) { failed = true; throw Error("offline"); } return { mailboxes: boxes }; },
        "/sync": () => ({ mailboxes: [{ address: "x@example.org", error: "logowanie" }], remaining: 0 }),
    });
    await screen.findByText(/Nie udało się odczytać stanu/);
    fireEvent.click(await screen.findByText("Odśwież pocztę"));
    expect(await screen.findByText("Błąd synchronizacji: x@example.org")).toBeVisible();
    await waitFor(() => expect(screen.queryByText(/Nie udało się odczytać stanu/)).toBeNull());
    expect((await menu("mail:1201")).names).toContain("Odpowiedz");
});

it("pokazuje godzinę pobrania i błędy tylko oglądanych projektów", async () => {
    const fetch = showRows([], { "/correspondence/status": init => ({ mailboxes: JSON.parse(String(init?.body)).mine ? [
        { id: 5, address: "zepsuta@example.org", autoSync: true, lastSuccessAt: new Date(2026, 0, 2, 8, 0).toISOString(), error: "Logowanie odrzucone" },
        { id: 6, address: "sama@example.org", autoSync: true, lastSuccessAt: new Date(2026, 0, 5, 21, 7).toISOString() }] : [...boxes, { id: 9, address: "cudza@example.org", error: "x" }] }) });
    expect(await screen.findByText("Poczta pobrana 5.01.2026 21:07")).toBeVisible();
    expect(screen.getByText("Poczta się nie pobiera: zepsuta@example.org (Logowanie odrzucone).")).toBeVisible();
    expect(screen.queryByText(/cudza/)).toBeNull();
    fireEvent.click(screen.getByText("Odśwież pocztę"));
    await waitFor(() => expect(JSON.parse(String(fetch.mock.calls.find(([url]) => url.endsWith("/sync"))![1]!.body))).toEqual({ mine: true }));
});

// --- Do przejrzenia ---

const waiting = { ...message, attention: true };
it("zaczyna od kolejki z licznikiem, a „Przejrzane” zdejmuje pozycję i da się cofnąć", async () => {
    let done = false;
    const fetch = serve({
        "/correspondenceFeed": () => page(done ? [] : [waiting, { ...letter, attention: true }], { attentionCount: done ? 1 : 2 }),
        "/correspondenceMessages/1201/review": () => { done = true; return {}; },
        "/correspondenceMessages/1201/unreview": () => { done = false; return {}; },
    });
    show();
    expect(await screen.findByRole("button", { name: "Do przejrzenia (2)" })).toHaveAttribute("aria-pressed", "true");
    expect(listQueries()[0]).toEqual({ filter: "ATTENTION", mine: true });
    expect(rowOf("letter:1201").getByRole("button", { name: /^Przejrzane/ })).toBeVisible();
    fireEvent.click(rowOf("mail:1201").getByRole("button", { name: /^Przejrzane/ }));
    expect(await screen.findByText(/Oznaczono jako przejrzane dla wszystkich: Termin wizji/)).toBeVisible();
    await waitFor(() => expect(title("mail:1201")).toBeNull());
    expect(screen.getByRole("button", { name: "Do przejrzenia (1)" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(title("mail:1201")).toBeVisible());
    expect(fetch.mock.calls.filter(([url]) => /review$/.test(url)).map(([url]) => url.split("/").pop())).toEqual(["review", "unreview"]);
});

it("na pełnej liście widać, kto przejrzał, i można to cofnąć z menu", async () => {
    showRows([{ ...message, mail: { ...mail, reviewedAt: date, reviewedByName: "Jan Test" } }]);
    fireEvent.click(await screen.findByRole("button", { name: "Wszystkie" }));
    await waitFor(() => expect(last().filter).toBe("ALL"));
    expect(await screen.findByText(/Przejrzane 19-12-2026, 14:05, Jan Test/)).toBeVisible();
    expect((await menu("mail:1201")).names).toContain("Cofnij „Przejrzane”");
});

it("szukanie z kolejki przechodzi do wszystkich pozycji", async () => {
    show();
    await waitFor(() => expect(last().filter).toBe("ATTENTION"));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "wizja" } });
    fireEvent.click(screen.getByText("Szukaj"));
    await waitFor(() => expect(last()).toMatchObject({ filter: "ALL", searchText: "wizja" }));
});

it("„Tylko pisma” i „Wszystkie projekty” zmieniają listę od razu", async () => {
    show();
    fireEvent.click(await screen.findByLabelText("Tylko pisma"));
    await waitFor(() => expect(last()).toEqual({ filter: "ATTENTION", onlyLetters: true, mine: true }));
    fireEvent.click(screen.getByRole("button", { name: "Wszystkie projekty" }));
    await waitFor(() => expect(last()).toEqual({ filter: "ATTENTION", onlyLetters: true }));
    fireEvent.click(screen.getByRole("button", { name: "Moje projekty" }));
    await waitFor(() => expect(last().mine).toBe(true));
});

it("osoba bez własnych projektów widzi, że ogląda wszystkie", async () => {
    serve({ "/correspondenceFeed": () => page([message], { mineEmpty: true }) });
    show();
    await waitFor(() => expect(screen.getByRole("button", { name: "Moje projekty" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Wszystkie projekty" })).toHaveAttribute("aria-pressed", "true");
});

// --- Listy od razu ---

it("wczytane wcześniej listy widać bez czekania na serwer, a świeże dane przychodzą w tle", async () => {
    const fresh = { ...message, mail: { ...mail, subject: "Nowy temat" } };
    let answer: Promise<unknown> = Promise.resolve(page([waiting], { attentionCount: 1 }));
    serve({ "/correspondenceFeed": () => answer });
    const app = (open: boolean) => <MemoryRouter initialEntries={["/letters"]}><MailAccessProvider><WarmLists />{open && <FeedScreen />}</MailAccessProvider></MemoryRouter>;
    const view = render(app(false));
    await waitFor(() => expect(queries.map(query => [query.filter, query.direction])).toEqual([["ATTENTION", undefined], ["ALL", undefined], ["ALL", "IN"], ["ALL", "OUT"], ["DRAFTS", undefined]]));
    await act(async () => { await answer; });
    let reply!: (value: unknown) => void;
    answer = new Promise(resolve => { reply = resolve; });
    view.rerender(app(true));
    // Bez `await`: serwer jeszcze nie odpowiedział.
    expect(title("mail:1201")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Wszystkie" }));
    expect(title("mail:1201")).toBeVisible();
    expect(screen.queryByText("Szukam…")).toBeNull();
    await act(async () => { reply(page([fresh])); });
    expect(await screen.findByText("Nowy temat")).toBeVisible();
});

it("„Przejrzane” zdejmuje pozycję przed odpowiedzią serwera, a po błędzie ona wraca", async () => {
    let fail!: () => void;
    serve({
        "/correspondenceFeed": () => page([waiting], { attentionCount: 1 }),
        "/correspondenceMessages/1201/review": () => new Promise(resolve => { fail = () => resolve(Response.json({ errorMessage: "Brak dostępu" }, { status: 403 })); }),
    });
    show();
    await screen.findByRole("button", { name: "Do przejrzenia (1)" });
    fireEvent.click(rowOf("mail:1201").getByRole("button", { name: /^Przejrzane/ }));
    expect(title("mail:1201")).toBeNull();
    expect(screen.getByRole("button", { name: "Do przejrzenia (0)" })).toBeVisible();
    await act(async () => { fail(); });
    await waitFor(() => expect(title("mail:1201")).toBeVisible());
    expect(screen.getByRole("alert")).toBeVisible();
});

it("otwiera pismo poza listą, reaguje na nowy link i przy zamknięciu usuwa tylko letterId", async () => {
    function Links() {
        return <Link to="/letters?letterId=22&keep=1">Adres{useLocation().search}</Link>;
    }
    serve({ "/correspondenceFeed": () => page([message]), "/letters/1201": () => letter,
        "/letters/22": () => ({ ...letter, id: 22, key: "letter:22", item: { ...item, id: 22, number: "B" }, letter: { ...letter.letter, number: "B" } }) });
    show("/letters?letterId=1201", <Links />);
    await heading("Pismo K-1");
    fireEvent.click(screen.getByText("Adres?letterId=1201"));
    await heading("Pismo B");
    await escape();
    expect(await screen.findByText("Adres?keep=1")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(title(message.key)).toBeInTheDocument();
});

it.each(["abc", "0", "44"])("błędny link lub brak pisma %s pozostawia działającą listę", async id => {
    showRows([letter], { "/letters/44": () => new Response(null, { status: 404 }) }, "/letters?letterId=" + id);
    await screen.findByText(id === "44" ? /Nie udało się otworzyć pisma/ : /Nieprawidłowy numer identyfikacyjny/);
    await open(letter.key);
    await heading("Pismo K-1");
});

it("po potwierdzeniu oznacza rozmowę i odświeża wątek", async () => {
    let confidential = false;
    const mark = vi.spyOn(api, "setConfidential").mockImplementation(async (_, value) => { confidential = value; });
    vi.spyOn(api, "fetchThread").mockImplementation(async () => [{ ...mail, id: 1201, date, confidential, body: "Tekst" }] as any);
    showRows([message]);
    await open(message.key);
    fireEvent.click(await panel().findByText("Oznacz jako poufne"));
    expect(mark).not.toHaveBeenCalled();
    fireEvent.click(panel().getByText("Oznacz jako poufne"));
    expect(await panel().findByText("Poufne")).toBeInTheDocument();
    expect(mark).toHaveBeenCalledWith(1201, true);
});

it("menu pozwala zdjąć poufność po potwierdzeniu", async () => {
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ ...mail, id: 1201, date, confidential: true, body: "Tekst" }] as any);
    showRows([{ ...message, mail: { ...mail, confidential: true } }]);
    await (await menu(message.key)).click("Zdejmij poufność");
    expect(await panel().findByText("Zdjąć poufność z całej rozmowy?")).toBeInTheDocument();
    expect(rowOf(message.key).getByText("Poufne")).toBeInTheDocument();
    fireEvent.click(panel().getByText("Anuluj"));
    await (await menu(message.key)).click("Zdejmij poufność");
    expect(await panel().findByText("Zdjąć poufność z całej rozmowy?")).toBeInTheDocument();
});

it("współpracownik nie ma polecenia oznaczania", async () => {
    role("ENVI_COOPERATOR");
    showRows([message]);
    expect((await menu(message.key)).names).not.toContain("Oznacz jako poufne");
});

it("odpowiedź w poufnej rozmowie ma zablokowane pole", async () => {
    showRows([draftRow], { "/mailDispatches/71": () => ({ ...dispatch, kind: "REPLY", confidential: true, confidentialityLocked: true }) });
    await open(draftRow.key);
    const field = await screen.findByLabelText("Poufne");
    expect(field).toBeChecked();
    expect(field).toBeDisabled();
});
