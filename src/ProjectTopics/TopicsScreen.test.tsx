import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import { TopicsScreen } from "./TopicsScreen";

const today = "2026-12-23";
const makeStep = (over: object = {}) => ({
    id: 5, contractId: 10, topicId: 1, action: "Wysłać opinię", personId: 7, entityId: null, partyName: null, performerName: "Anna Próbna", dueDate: "2026-12-22", conditionText: null, dueKind: null,
    sourceText: null, sourceLetterId: null, sourceLetterNumber: null, status: "OPEN", doneAt: null, outcome: null, remindedAt: null, version: 3, ...over,
});
const record = { id: 1, contractId: 10, title: "Zmiana terminu", summary: "Opis", leadPersonId: 7, leadName: "Anna Próbna", noteInfo: null, checkedAt: null, closedAt: null, closedBasis: null, version: 2, createdAt: today, updatedAt: today };
const contract = (project: string) => ({ id: 10, projectOurId: project, ourId: "PR.IK.01", number: "1", name: "Umowa inżyniera", alias: null, gdFolderUrl: null, ...links, urgent: null });
let links: { fidmanUrl: string | null; chatUrl: string | null };
let step: ReturnType<typeof makeStep>;
const makeBoard = (project: string) => ({
    today, weekEnd: "2026-12-27", projects: [{ ourId: project, name: `Projekt ${project}`, alias: null }], contracts: [contract(project), ...planning.projects.filter(item => item.ourId === project).flatMap(item => item.contracts).filter((item: any) => item.id !== 10).map((item: any) => ({ ...contract(project), ...item }))],
    topics: [{ ...record, title: project === "PR.2" ? "Sprawa drugiego projektu" : record.title, column: "ours", dueDate: "2026-12-22", overdue: true, letterCount: 2, noteCount: 0, relationCount: 0, replyLetterIds: [] },
        { ...record, id: 2, title: "Bez kroku", leadPersonId: null, leadName: null, column: "check", dueDate: null, overdue: false, letterCount: 1, noteCount: 0, relationCount: 0, replyLetterIds: [] }],
    steps: [step], relations: [], replyLetters: [], tasks: [], closedTopics: [], olderClosedCount: 0, notices: [],
});
let favorites: object[];
let planning: { day: string; people: { id: number; name: string }[]; projects: any[] };
/** Zastępuje jedną odpowiedź serwera; `undefined` = zwykła. */
let answer: (path: string, method: string, body: any) => Response | Promise<Response> | undefined;
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname: path, searchParams } = new URL(url, "http://x");
    const special = answer(path + (searchParams.get("projects") ?? ""), init?.method ?? "GET", init?.body && JSON.parse(String(init.body)));
    if (special) return special;
    if (path.endsWith("/v2/planning")) {
        const body = init?.body && JSON.parse(String(init.body));
        for (const item of planning.projects.flatMap(project => project.contracts)) if (body?.contractIds.includes(item.id)) Object.assign(item, { state: body.state, note: body.note ?? null });
        return Response.json(planning);
    }
    if (/v2\/notes$/.test(path)) return Response.json({ notes: [], total: 0, speech: false });
    if (path.endsWith("/v2/favorite-projects")) return Response.json(favorites);
    if (path.endsWith("/v2/topics/board")) return Response.json(makeBoard(searchParams.get("projects")!.split(",")[0]));
    if (/v2\/topics\/\d+$/.test(path)) return Response.json({ topic: { ...record, caseIds: [], letterIds: [], relations: [] }, contract: contract("PR.1"), steps: [step], letters: [], cases: [], relations: [], history: [] });
    if (path.endsWith("/persons")) return Response.json([{ id: 7, name: "Anna", surname: "Próbna" }]);
    if (path.endsWith("/access")) return Response.json({ canManage: false, canSeeSb: true, sb: { status: "ACTIVE" } });
    return Response.json([]);
});
const writes = () => fetch.mock.calls.filter(([url, init]) => url.includes("v2/topic") && ["POST", "PUT"].includes(init?.method ?? "")).map(([, init]) => JSON.parse(String(init!.body)));
const boards = () => fetch.mock.calls.filter(([url]) => url.includes("/board"));
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
let address = "";
let place: { pathname: string; from?: string };
const Address = () => { const { search, pathname, state } = useLocation(); address = decodeURIComponent(search); place = { pathname, from: state?.from }; return null; };
const open = (path: string) => act(async () => { render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/contract/:id" element={null} /><Route path="*" element={<TopicsScreen />} /></Routes><Address /></MemoryRouter>); });

beforeEach(() => {
    links = { fidmanUrl: null, chatUrl: null };
    step = makeStep();
    favorites = [{ id: 1, ourId: "PR.1", name: "Pierwszy" }, { id: 2, ourId: "PR.2", name: "Drugi" }];
    const item = (id: number, state: string | null = null) => ({ id, ourId: null, number: String(id), name: `Umowa ${id}`, alias: null, state, note: null, lastDiscussed: "2026-12-14",
        topicCount: id === 10 ? 2 : 0, coordinatorId: id === 20 ? 8 : 7, personIds: id === 11 ? [7, 9] : id === 20 ? [8, 9] : [7] });
    planning = { day: "2026-12-21", people: [{ id: 8, name: "Adam Ewa" }, { id: 9, name: "Inspektor Jan" }, { id: 7, name: "Próbna Anna" }], projects: [{ ourId: "PR.0", name: "Zerowy", alias: null, contracts: [item(1, "discussed")] },
        { ourId: "PR.1", name: "Pierwszy", alias: null, contracts: [item(10), item(11)] }, { ourId: "PR.2", name: "Drugi", alias: null, contracts: [item(20)] }] };
    answer = () => undefined;
    fetch.mockClear();
    vi.stubGlobal("EventSource", class { addEventListener() {} removeEventListener() {} close() {} });
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(MainSetup, "currentUser", "get").mockReturnValue({ enviId: 7, systemRoleName: "ENVI_EMPLOYEE" } as any);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("bez projektu w adresie otwiera pierwszy ulubiony jednym odczytem tablicy", async () => {
    await open("/");
    expect(await screen.findByRole("button", { name: "Zmiana terminu" })).toBeVisible();
    expect(address).toBe("?projekt=PR.1");
    expect(boards()).toHaveLength(1);
    expect(screen.getByText("Termin 22 gru · 1 dzień po terminie")).toBeVisible();
    expect(screen.getByText("2 otwarte sprawy · 1 umowa")).toBeVisible();
    // Sprawa bez ruchu jest widoczna osobno.
    expect(screen.getByText("Do sprawdzenia")).toBeVisible();
    expect(button("Bez kroku")).toBeVisible();
});
it("widok, filtr i otwarta sprawa są w adresie i działają z odnośnika", async () => {
    await open("/?projekt=PR.1&filtr=po-terminie&sprawa=1");
    expect(await screen.findByRole("heading", { level: 2, name: "Zmiana terminu" })).toBeVisible();
    expect(button("Po terminie")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Bez kroku" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(address).toBe("?projekt=PR.1&filtr=po-terminie"));
    await click(button("Według daty"));
    expect(address).toContain("widok=daty");
    expect(boards().pop()![0]).toContain("projects=PR.1,PR.2");
});
it("nazwa umowy otwiera szczegóły z drogą powrotną, strzałka zwija, a brak przypisania nie zostawia odnośnika", async () => {
    links = { fidmanUrl: "https://nowy.fidman.eu/#/contract/7", chatUrl: null };
    await open("/projectTopics?projekt=PR.1&filtr=moj-ruch");
    const name = await screen.findByRole("link", { name: "PR.IK.01 · Umowa inżyniera" });
    expect(screen.getByRole("link", { name: "FIDman" })).toHaveAttribute("href", links.fidmanUrl);
    expect(screen.queryByRole("link", { name: "Czat" })).toBeNull();
    await click(button("Zwiń umowę PR.IK.01 · Umowa inżyniera"));
    expect(screen.queryByRole("button", { name: "Zmiana terminu" })).toBeNull();
    await click(button("Rozwiń umowę PR.IK.01 · Umowa inżyniera"));
    expect(button("Zmiana terminu")).toBeVisible();
    await click(name);
    expect(place).toEqual({ pathname: "/contract/10", from: "/projectTopics?projekt=PR.1&filtr=moj-ruch" });
});
it("spóźniona odpowiedź poprzedniego projektu nie nadpisuje bieżącego", async () => {
    let late!: (response: Response) => void;
    answer = path => path.endsWith("boardPR.1") ? new Promise<Response>(resolve => { late = resolve; }) : undefined;
    await open("/?projekt=PR.1");
    await click(button("PR.2"));
    expect(await screen.findByRole("button", { name: "Sprawa drugiego projektu" })).toBeVisible();
    await act(async () => { late(Response.json(makeBoard("PR.1"))); });
    expect(screen.queryByRole("button", { name: "Zmiana terminu" })).toBeNull();
    expect(button("Sprawa drugiego projektu")).toBeVisible();
});
async function editStep() {
    await open("/?projekt=PR.1&sprawa=1");
    await click(await screen.findByRole("button", { name: "Zmień krok: Wysłać opinię" }));
    const field = screen.getByLabelText<HTMLTextAreaElement>("Co trzeba zrobić?");
    fireEvent.change(field, { target: { value: "Mój tekst" } });
    return field;
}
it("po 409 zostawia wpisany tekst, pokazuje aktualny i zapisuje na nowej wersji", async () => {
    const field = await editStep();
    answer = (path, method) => {
        if (method !== "PUT" || writes().length > 1) return;
        step = makeStep({ action: "Cudzy tekst", dueDate: "2026-12-30", version: 4 });
        return Response.json({ errorMessage: "Konflikt", current: step }, { status: 409 });
    };
    await click(button("Zapisz krok"));
    expect(await screen.findByText(/Ktoś zmienił ten rekord/)).toBeVisible();
    expect(field).toHaveValue("Mój tekst");
    expect(screen.getByText("Cudzy tekst", { selector: "b" })).toBeVisible();
    expect(screen.getByLabelText(/Do kiedy/)).toHaveValue("2026-12-30");
    await click(button("Zapisz krok"));
    const [first, second] = writes();
    expect(first).toMatchObject({ action: "Mój tekst", version: 3 });
    expect(second).toMatchObject({ action: "Mój tekst", version: 4 });
    expect(second.dueDate).toBeUndefined();
    expect(second.requestId).not.toBe(first.requestId);
});
it("po błędzie sieci tekst zostaje, a ponowienie wysyła to samo z tym samym requestId", async () => {
    const field = await editStep();
    answer = (path, method) => method === "PUT" && writes().length === 1 ? Promise.reject(new TypeError("Failed to fetch")) : undefined;
    await click(button("Zapisz krok"));
    const again = await screen.findByRole("button", { name: "Ponów zapis" });
    expect(field).toHaveValue("Mój tekst");
    await click(again);
    expect(await screen.findByText("Zapisano krok.")).toBeVisible();
    const [first, second] = writes();
    expect(first.requestId).toBeTruthy();
    expect(second).toEqual(first);
});
it("podwójne kliknięcie zapisuje raz, a niezapisany tekst nie ginie bez pytania", async () => {
    await editStep();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await click(button("Zamknij panel"));
    expect(confirm).toHaveBeenCalledOnce();
    let finish!: (response: Response) => void;
    answer = (path, method) => method === "PUT" ? new Promise<Response>(resolve => { finish = resolve; }) : undefined;
    const save = button("Zapisz krok");
    await act(async () => { fireEvent.click(save); fireEvent.click(save); });
    await act(async () => { finish(Response.json(step)); });
    expect(writes()).toHaveLength(1);
});
it("pokazuje brak ulubionych bez odczytu tablicy", async () => {
    favorites = [];
    await open("/?widok=daty");
    expect(await screen.findByText("Nie masz ulubionych projektów")).toBeVisible();
    expect(boards()).toHaveLength(0);
});
it.each([[403, "Brak uprawnień"], [500, "Nie udało się wczytać spraw"]])("odpowiedź %i tablicy: %s", async (status, text) => {
    answer = path => path.includes("/board") ? Response.json({ errorMessage: "x" }, { status }) : undefined;
    await open("/?projekt=PR.1");
    expect(await screen.findByText(text)).toBeVisible();
    if (status !== 500) return;
    answer = () => undefined;
    await click(button("Ponów"));
    expect(await screen.findByRole("button", { name: "Zmiana terminu" })).toBeVisible();
});
it("osoba bez dostępu do agenta widzi zamiast przycisku jedno wyjaśnienie", async () => {
    answer = path => path.endsWith("/access") ? new Response("{}", { status: 403 }) : undefined;
    await open("/?projekt=PR.1&sprawa=1");
    const panel = within(await screen.findByRole("region", { name: "Agent" }));
    expect(await panel.findByText(/Nie masz dostępu do agenta/)).toBeVisible();
    expect(panel.queryByText("Sprawdź i kontynuuj sprawę")).toBeNull();
    expect(panel.queryByText(/Agent przeczyta/)).toBeNull();
});

it("planowanie: zaczyna od pierwszego nieomówionego, odkłada z powodem i wraca do odłożonego na końcu", async () => {
    await open("/?widok=planowanie");
    expect(await screen.findByRole("heading", { level: 2, name: "Pierwszy" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Omówione 1 z 3");
    expect(screen.getByText("Ostatnio omawiany 14 gru")).toBeVisible();
    // Skala projektu na liście: ile umów i spraw.
    expect(button(/^PR\.1.*2 umowy.*2 sprawy/)).toBeVisible();
    // Omówiona jedna z dwóch umów nie zamyka projektu.
    await click(button("Oznacz omówioną: 10 · Umowa 10"));
    expect(await screen.findByText("1 z 2")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Omówione 1 z 3");
    await click(button("Wróć do niego później"));
    fireEvent.change(screen.getByPlaceholderText("np. brak decyzji"), { target: { value: "czekamy na Jana" } });
    await click(button("Odłóż na koniec"));
    expect(await screen.findByRole("heading", { level: 2, name: "Drugi" })).toBeVisible();
    expect(planning.projects[1].contracts.map((item: any) => item.state)).toEqual(["discussed", "later"]);
    expect(screen.getByText("czekamy na Jana")).toBeVisible();
    await click(button(/^Omówione, następny/));
    expect(await screen.findByRole("heading", { level: 2, name: "Pierwszy" })).toBeVisible();
    await click(button(/^Omówione →/));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Omówione 3 z 3"));
});
it("planowanie: nieudany zapis zostawia projekt na miejscu", async () => {
    answer = (path, method) => path.endsWith("/v2/planning") && method === "PUT" ? Response.json({}, { status: 500 }) : undefined;
    await open("/?widok=planowanie&projekt=PR.1");
    await click(await screen.findByRole("button", { name: /^Omówione, następny/ }));
    expect(await screen.findByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeVisible();
    expect(address).toContain("projekt=PR.1");
});
it("planowanie: odhaczenie projektu na liście nie przełącza otwartego, daje się cofnąć i widać częściowe omówienie", async () => {
    await open("/?widok=planowanie&projekt=PR.2");
    const box = (name: RegExp) => screen.getByRole("checkbox", { name });
    await screen.findByRole("heading", { level: 2, name: "Drugi" });
    planning.projects[1].contracts[0].state = "discussed";
    await click(box(/^Omówiony: PR\.2/));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Omówione 2 z 3"));
    expect(address).toContain("projekt=PR.2");
    expect(box(/PR\.1/)).toBePartiallyChecked();
    await click(box(/PR\.1/));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Omówione 3 z 3"));
    await click(button(/^Omówione 3/));
    expect(box(/PR\.1/)).toBeChecked();
    await click(box(/PR\.1/));
    await waitFor(() => expect(planning.projects[1].contracts.map((item: any) => item.state)).toEqual([null, null]));
    expect(planning.projects[2].contracts[0].state).toBe("discussed");
});
it("planowanie: nieudane odhaczenie na liście pokazuje błąd i nie zaznacza projektu", async () => {
    answer = (path, method) => path.endsWith("/v2/planning") && method === "PUT" ? Response.json({}, { status: 500 }) : undefined;
    await open("/?widok=planowanie&projekt=PR.1");
    await click(await screen.findByRole("checkbox", { name: /PR\.2/ }));
    expect(await screen.findByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /PR\.2/ })).not.toBeChecked();
});
it("planowanie: umowa jest zwinięta, a po rozwinięciu pokazuje te same karty co tablica, z terminami i pismami pod spodem", async () => {
    await open("/?widok=planowanie&projekt=PR.1");
    const contract = await screen.findByRole("button", { name: /Umowa inżyniera/, expanded: false });
    expect(screen.queryByRole("button", { name: "Zmiana terminu" })).toBeNull();
    // Cała tablica projektu jest na miejscu, bez dodawania spraw na spotkaniu.
    for (const name of ["Pisma jeszcze nie na tablicy", "Zadania PS w trakcie", "Uwagi", "Zamknięte w 14 dni"]) expect(screen.getByRole("region", { name })).toBeVisible();
    expect(button("Pokaż terminy · 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: "+ Nowa sprawa" })).toBeNull();
    await click(contract);
    expect(screen.getByText("Termin 22 gru · 1 dzień po terminie")).toBeVisible();
    await click(button("Zmiana terminu"));
    expect(address).toContain("sprawa=1");
    expect(button("Zmiana terminu")).toHaveAttribute("aria-expanded", "true");
    await click(screen.getByRole("button", { name: /Umowa inżyniera/, expanded: true }));
    expect(screen.queryByText("Do sprawdzenia")).toBeNull();
});
const choose = async (field: string, text: string) => {
    fireEvent.focus(screen.getByLabelText(field));
    fireEvent.change(screen.getByLabelText(field), { target: { value: text } });
    await click(await screen.findByRole("option", { name: new RegExp(text) }));
};
it("planowanie: wybór osoby zostawia tylko jej umowy, a „Omówione, następny” nie odhacza pozostałych", async () => {
    await open("/?widok=planowanie&projekt=PR.0");
    await screen.findByRole("heading", { level: 2, name: "Zerowy" });
    await choose("Filtruj po innych osobach", "Inspektor Jan");
    expect(await screen.findByRole("heading", { level: 2, name: "Pierwszy" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Umowa inżyniera/ })).toBeNull();
    expect(screen.getByText(/^Poza wyborem osób: 1/)).toBeVisible();
    await click(button(/^Omówione, następny/));
    expect(await screen.findByRole("heading", { level: 2, name: "Drugi" })).toBeVisible();
    expect(planning.projects[1].contracts.map((item: any) => item.state)).toEqual([null, "discussed"]);
    expect(screen.getByText(/^To ostatni projekt z wyboru osób/)).toBeVisible();
    // Pasek postępu dalej liczy całe spotkanie.
    expect(screen.getByRole("status")).toHaveTextContent("Omówione 1 z 3");
    await click(button("Wyczyść filtry"));
    expect(button(/PR\.1 Pierwszy/)).toBeVisible();
});
it("planowanie: koordynatorzy do wyboru i kolejność według koordynatora", async () => {
    await open("/?widok=planowanie&projekt=PR.1");
    fireEvent.focus(await screen.findByLabelText("Filtruj po koordynatorach"));
    expect(within(await screen.findByRole("listbox")).getAllByRole("option").map(item => item.textContent)).toEqual(["Adam Ewa", "Próbna Anna"]);
    fireEvent.change(screen.getByLabelText("Kolejność projektów"), { target: { value: "coordinator" } });
    const list = within(screen.getByRole("navigation", { name: "Projekty na planowaniu" }));
    expect(list.getAllByRole("listitem").map(item => item.textContent)).toEqual([expect.stringContaining("PR.2"), expect.stringContaining("PR.1")]);
});
it("planowanie: skok do umowy otwiera jej projekt z rozwiniętą umową, także spoza wyboru osób", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await open("/?widok=planowanie&projekt=PR.2");
    await choose("Filtruj po koordynatorach", "Adam Ewa");
    await choose("Skocz do umowy", "Umowa 11");
    expect(await screen.findByRole("button", { name: /11 · Umowa 11/, expanded: true })).toBeVisible();
    expect(address).toContain("projekt=PR.1");
    expect(screen.queryByRole("button", { name: "Wyczyść filtry" })).toBeNull();
});
it("planowanie: trzy widoki projektu, wybór zostaje przy następnym projekcie", async () => {
    await open("/?widok=planowanie&projekt=PR.1");
    await click(await screen.findByRole("button", { name: "Według osób" }));
    expect(await screen.findByRole("region", { name: "Anna Próbna" })).toBeVisible();
    await click(button("Wysłać opinię"));
    expect(address).toContain("sprawa=1");
    await click(button("Według daty"));
    expect(screen.getByRole("heading", { name: /^Po terminie/ })).toBeVisible();
    await click(button(/^Omówione, następny/));
    await screen.findByRole("heading", { level: 2, name: "Drugi" });
    expect(button("Według daty")).toHaveAttribute("aria-pressed", "true");
});
it("według osób: cała firma jednym wyborem, a wzięcie sprawy zapisuje tylko prowadzącego", async () => {
    favorites = [];
    await open("/?widok=osoby");
    await click(await screen.findByRole("button", { name: "Pokaż wszystkie projekty" }));
    expect(boards().pop()![0]).toContain("projects=all");
    const card = await screen.findByRole("region", { name: "Anna Próbna" });
    expect(card).toHaveTextContent("prowadzi 1 sprawę · ma ruch w 1 sprawie");
    await click(button("Biorę tę sprawę: Bez kroku"));
    expect(writes()).toEqual([{ leadPersonId: 7, version: 2, requestId: expect.any(String) }]);
    expect(screen.getByText("Prowadzisz sprawę „Bez kroku”.")).toBeVisible();
});
it("gdy ktoś wziął sprawę wcześniej, zostaje jej prowadzącym, a osoba widzi, kto to", async () => {
    let lead: object = { leadPersonId: 8, leadName: "Adam Ewa" };
    answer = (path, method) => method === "PUT" && writes().length === 1 ? Response.json({ errorMessage: "Konflikt", current: {} }, { status: 409 })
        : /topics\/2$/.test(path) && method === "GET" ? Response.json({ topic: { ...record, id: 2, title: "Bez kroku", version: 5, ...lead } }) : undefined;
    await open("/?widok=osoby");
    await click(await screen.findByRole("button", { name: "Biorę tę sprawę: Bez kroku" }));
    expect(await screen.findByText("Sprawę „Bez kroku” prowadzi już Adam Ewa.")).toBeVisible();
    expect(writes()).toHaveLength(1);
    // Zmienił się tylko opis: sprawa nadal jest wolna, więc zapis idzie na nowej wersji.
    fetch.mockClear();
    lead = { leadPersonId: null, leadName: null };
    await click(button("Biorę tę sprawę: Bez kroku"));
    expect(writes().map(body => body.version)).toEqual([2, 5]);
});
it("inny formularz w tej samej sprawie nie kasuje niezapisanego tekstu bez pytania", async () => {
    const field = await editStep();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await click(button("Zamknij sprawę"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(field).toBeVisible();
    confirm.mockReturnValue(true);
    await click(button("Zamknij sprawę"));
    expect(field).not.toBeInTheDocument();
});
it("wzięcie sprawy obok otwartego formularza nie kasuje wpisanego tekstu", async () => {
    let lead: object = { leadPersonId: null, leadName: null };
    answer = (path, method) => {
        if (method === "PUT") lead = {};
        return /topics\/1$/.test(path) && method === "GET" ? Response.json({ topic: { ...record, ...lead, caseIds: [], letterIds: [], relations: [] }, contract: contract("PR.1"), steps: [step], letters: [], cases: [], relations: [], history: [] }) : undefined;
    };
    const field = await editStep();
    await click(within(screen.getByRole("complementary")).getByRole("button", { name: "Biorę tę sprawę: Zmiana terminu" }));
    expect(await screen.findByText("Prowadzisz sprawę „Zmiana terminu”.")).toBeVisible();
    expect(field).toBeVisible();
    expect(field).toHaveValue("Mój tekst");
});
it("według osób: pismo wspólne dla dwóch spraw prowadzi do obu, a sprawa z odpowiedzią bez terminu zostaje w „Mój ruch”", async () => {
    let due: string | null = "2026-12-24";
    let second: object = { leadPersonId: 7, leadName: "Anna Próbna" };
    answer = path => {
        if (!path.includes("/board")) return;
        const base = makeBoard("PR.1");
        return Response.json({ ...base, steps: [], topics: [base.topics[0], { ...base.topics[1], title: "Druga", ...second }],
            replyLetters: [{ id: 9, contractId: 10, number: "PZ 1", responseDueDate: due, topicIds: [1, 2] }] });
    };
    await open("/?widok=osoby");
    const card = await screen.findByRole("region", { name: "Anna Próbna" });
    await click(within(card).getByRole("button", { name: "Druga" }));
    expect(address).toContain("sprawa=2");
    due = null;
    await click(button("Mój ruch"));
    await click(button("Wszystkie projekty"));
    const again = await screen.findByRole("region", { name: "Anna Próbna" });
    expect(within(again).getByRole("button", { name: "Zmiana terminu" })).toBeVisible();
    expect(within(again).getByRole("button", { name: "Druga" })).toBeVisible();
    // Druga sprawa może mieć innego prowadzącego, a ruch w niej dalej jest mój.
    second = { leadPersonId: 8, leadName: "Adam Ewa" };
    await click(button(/^Moje projekty/));
    expect(within(await screen.findByRole("region", { name: "Adam Ewa" })).getByRole("button", { name: "Druga" })).toBeVisible();
});
