import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RepositoryReact from "../../../../React/RepositoryReact";
import MainSetup from "../../../../React/MainSetupReact";
import ToolsFetch from "../../../../React/Tools/ToolsFetch";
import { LettersRegister as LettersSearch } from "./LettersRegister";
import OffersLettersSearch from "../../../../Offers/OffersLettersList/LettersSearch";
import OffersSearch from "../../../../Offers/OffersList/OffersSearch";
import MilestoneDatesSearch from "../../../../Contracts/Dates/MilestoneDatesSearch";
import InvoicesSearch from "../../../../Erp/InvoicesList/InvoicesSearch";
import { invoicesRepository } from "../../../../Erp/InvoicesList/InvoicesController";
import * as modal from "../../../Modals/GeneralModal";
import { icon, submitModal } from "./actions";
import { lettersRepository } from "../../../../Letters/LettersList/LettersController";
import { SigningApi } from "../../../../Signing/SigningApi";
import { resetLetterSignaturesStore } from "../../../../Letters/Signing/letterSignaturesStore";
import { lettersRepository as offerLetters } from "../../../../Offers/OffersLettersList/LettersController";
import { offersRepository } from "../../../../Offers/OffersList/OffersController";
import { milestoneDatesRepository } from "../../../../Contracts/Dates/MilestoneDatesController";
import { isolateRepositories, row } from "./table";

function open(page: React.ReactElement, id: string, storedObjects: object[]) {
    sessionStorage.setItem("filtersableTableSnapshot_" + id, JSON.stringify({ criteria: {}, storedObjects }));
    return render(<MemoryRouter>{page}</MemoryRouter>);
}

const transport = vi.fn<typeof ToolsFetch.fetchWithRetry>();
const originalRanges = MainSetup.contractRangesRepository;
const originalPersons = MainSetup.personsEnviRepository;
function emptyRepository<T extends { id: number }>(name: string) {
    return new RepositoryReact<T>({
        name, actionRoutes: { getRoute: name, editRoute: "", addNewRoute: "", deleteRoute: "" },
    });
}

function setRole(systemRoleName: string) {
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "test", systemRoleName }));
}

beforeEach(() => {
    sessionStorage.clear();
    transport.mockReset().mockResolvedValue([]);
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(transport);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
    vi.stubGlobal("innerHeight", 1200); // pierwszy ekran: 30 wierszy
    setRole("ADMIN");
    return isolateRepositories(lettersRepository, offerLetters, offersRepository, milestoneDatesRepository, invoicesRepository);
});
afterEach(() => {
    MainSetup.personsEnviRepository = originalPersons;
    MainSetup.contractRangesRepository = originalRanges;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

async function changeStatus(label: string, from: string, to: string, route: string, response: object) {
    transport.mockImplementation(async (_, options) => options.method === "PUT" ? response : []);
    fireEvent.click(within(row(label)! as HTMLElement).getByText(from));
    const dialog = await screen.findByRole("dialog");
    const select = within(dialog).getByRole("combobox");
    expect(select).toHaveValue(from);
    fireEvent.change(select, { target: { value: to } });
    await submitModal();
    const writes = transport.mock.calls.filter(([, options]) => options.method === "PUT");
    expect(writes).toHaveLength(1);
    const [[url, options]] = writes;
    expect(url).toBe(MainSetup.serverUrl + route + "/2");
    const data = JSON.parse(String(options.body));
    expect(data).toMatchObject({ id: 2, _fieldsToUpdate: ["status"] });
    expect(row(label)).toHaveTextContent(to);
    return data;
}

const letters = (ids = [1, 2]) => ids.map(id => ({
    id, number: "P-" + id, isOur: false, description: "Opis " + id, status: "Zarejestrowany", _cases: [],
}));

const registerSnapshot = () => JSON.parse(sessionStorage.getItem("filtersableTableSnapshot_contractsLetters")!);
const numbers = () => Array.from(document.querySelectorAll(".ui-row.tw-rounded-ps-md"), el =>
    el.textContent?.match(/P-\d+/)?.[0]);

async function searchLetters() {
    await act(async () => { fireEvent.click(screen.getByText("Szukaj")); });
}

it("duży rejestr zachowuje kolejność 536 pism, pełny zapis i wybór od pierwszego ekranu", async () => {
    const records = letters(Array.from({ length: 536 }, (_, i) => 536 - i));
    transport.mockImplementation(async url => url.endsWith("/contractsLetters") ? records : []);
    render(<MemoryRouter><LettersSearch title="Pisma" /></MemoryRouter>);
    await searchLetters();
    expect(lettersRepository.items).toEqual(records);
    expect(registerSnapshot().storedObjects).toEqual(records);
    const first = screen.getByText("P-536");
    expect(numbers()).toEqual(records.slice(0, 30).map(item => item.number));
    fireEvent.click(first);
    expect(lettersRepository.currentItems[0].id).toBe(536);
    const list = first.closest(".ui-row")!.parentElement!.parentElement!;
    await waitFor(() => expect(list.childElementCount).toBe(536), { timeout: 10000 });
    expect(numbers()).toEqual(records.map(item => item.number));
    expect(first.closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    for (const id of [268, 1]) {
        fireEvent.click(screen.getByText("P-" + id));
        expect(lettersRepository.currentItems[0].id).toBe(id);
        expect(registerSnapshot().activeRowId).toBe(id);
    }
}, 20000);

it("duży rejestr po kolejnym wyszukaniu nie dopisuje starych wierszy", async () => {
    vi.useFakeTimers();
    const mark = vi.fn();
    vi.stubGlobal("performance", { now: () => Date.now(), mark });
    const records = letters(Array.from({ length: 90 }, (_, i) => i + 1));
    const view = open(<React.StrictMode><LettersSearch title="Pisma" /></React.StrictMode>, "contractsLetters", records);
    try {
        expect(numbers()).toHaveLength(30);
        expect(mark.mock.calls).toEqual([["contractsLetters:firstScreenReady"]]);
        await act(async () => vi.advanceTimersByTimeAsync(60));
        expect(numbers().length).toBeGreaterThan(30);
        expect(numbers().length).toBeLessThan(90);
        let finish!: () => void;
        transport.mockImplementation(async url => url.endsWith("/contractsLetters")
            ? new Promise(resolve => { finish = () => resolve(letters([100])); }) : []);
        await searchLetters();
        const previous = numbers();
        await act(async () => vi.advanceTimersByTimeAsync(500));
        expect(numbers()).toEqual(previous);
        await act(async () => finish());
        await act(async () => vi.advanceTimersByTimeAsync(500));
        expect(numbers()).toEqual(["P-100"]);
        expect(registerSnapshot().storedObjects).toEqual(letters([100]));
        expect(mark.mock.calls).toEqual([
            ["contractsLetters:firstScreenReady"], ["contractsLetters:firstScreenReady"],
            ["contractsLetters:allRowsMounted"],
        ]);
    } finally {
        view.unmount();
        vi.useRealTimers();
    }
});

it("duży rejestr udostępnia pełne dane do eksportu, zgłasza uzupełnianie i kończy je przed drukiem", () => {
    const records = letters(Array.from({ length: 85 }, (_, i) => i + 1));
    open(<LettersSearch title="Pisma" />, "contractsLetters", records);
    expect(numbers()).toHaveLength(30);
    expect(lettersRepository.items.map(item => item.number)).toEqual(records.map(item => item.number));
    const status = screen.getByText(/Uzupełnianie listy/);
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveTextContent("85");
    act(() => {
        window.dispatchEvent(new Event("beforeprint"));
        expect(numbers()).toEqual(records.map(item => item.number));
    });
    expect(screen.queryByText(/Uzupełnianie listy/)).toBeNull();
});

it("duży rejestr ogłasza oczekiwanie, uzupełnianie i zakończenie przy tej samej liczbie wyników", async () => {
    const records = letters(Array.from({ length: 85 }, (_, i) => i + 1));
    open(<LettersSearch title="Pisma" />, "contractsLetters", records);
    const status = screen.getByText(/Uzupełnianie listy/);
    const initial = status.textContent;
    let finish!: () => void;
    transport.mockImplementation(async url => url.endsWith("/contractsLetters")
        ? new Promise(resolve => { finish = () => resolve([...records].reverse()); }) : []);
    await searchLetters();
    expect(status).toHaveTextContent("Wyszukiwanie");
    await act(async () => finish());
    expect(status.textContent).toBe(initial);
    await waitFor(() => expect(numbers().length).toBeGreaterThan(30));
    expect(status.textContent).toBe(initial);
    act(() => { window.dispatchEvent(new Event("beforeprint")); });
    expect(status).toHaveTextContent("Lista gotowa. Liczba wyników: 85.");
});

it.each(["Tab", "Shift+Tab", "po błędzie"])("udostępnia całą poprzednią listę podczas wyszukiwania: %s", async mode => {
    vi.stubGlobal("requestAnimationFrame", vi.fn());
    const records = letters(Array.from({ length: 60 }, (_, i) => i + 1));
    open(<LettersSearch title="Pisma" />, "contractsLetters", records);
    let finish!: () => void;
    transport.mockImplementation(async url => url.endsWith("/contractsLetters")
        ? new Promise((resolve, reject) => {
            finish = () => mode === "po błędzie" ? reject(new Error("Błąd odczytu")) : resolve(letters([100]));
        }) : []);
    await searchLetters();
    expect(screen.getByText("Wyszukiwanie…")).toBeInTheDocument();
    if (mode === "po błędzie") {
        await act(async () => finish());
        expect(screen.getByText("Błąd odczytu")).toBeInTheDocument();
    }
    expect(numbers()).toHaveLength(30);
    expect(fireEvent.keyDown(document, { key: "Tab", shiftKey: mode === "Shift+Tab" })).toBe(true);
    expect(numbers()).toEqual(records.map(item => item.number));
    if (mode !== "po błędzie") {
        await act(async () => finish());
        expect(numbers()).toEqual(["P-100"]);
    }
});

function trackTabListeners() {
    const added = vi.spyOn(document, "addEventListener");
    const removed = vi.spyOn(document, "removeEventListener");
    return () => added.mock.calls.filter(([type, listener, capture]) =>
        type === "keydown" && capture === true && !removed.mock.calls.some(
            ([event, handler, options]) => event === type && handler === listener && options === capture
        )
    ).length;
}

it("duży rejestr przy Tab z filtra udostępnia wybór pierwszego wiersza i plakietkę w wierszu 60, i kończy nasłuch", async () => {
    vi.stubGlobal("requestAnimationFrame", vi.fn());
    const listeners = trackTabListeners();
    const records = letters(Array.from({ length: 85 }, (_, i) => i + 1))
        .map(item => ({ ...item, isOur: true }));
    const entry = { count: 1, latestSignerName: "A", latestSignedAt: "", signatures: [] };
    const summary = vi.spyOn(SigningApi, "summarizeSignatures").mockResolvedValue({ summary: { "60": entry } });
    const view = open(<React.StrictMode><LettersSearch title="Pisma" /></React.StrictMode>, "contractsLetters", records);
    try {
        await waitFor(() => expect(summary).toHaveBeenCalled());
        const filter = screen.getByText("Wyczyść");
        filter.focus();
        expect(numbers()).toHaveLength(30);
        let mountedAtTarget = 0;
        filter.addEventListener("keydown", event => {
            mountedAtTarget = numbers().length;
            event.stopPropagation();
        }, { once: true });
        expect(fireEvent.keyDown(filter, { key: "Tab" })).toBe(true);
        expect(mountedAtTarget).toBe(85);
        expect(listeners()).toBe(0);
        // jsdom nie wykonuje domyślnego przejścia Tab. Odtwarzamy je w kolejności DOM.
        const controls = Array.from(document.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex]"))
            .filter(el => el.tabIndex >= 0 && !el.matches(":disabled, [type=hidden]"));
        expect(filter).toHaveFocus();
        controls[controls.indexOf(filter) + 1]?.focus();
        expect(document.querySelector(".ui-row [aria-pressed]")).toHaveFocus();
        const badge = screen.getByText("podpisane");
        expect(badge.closest(".ui-row")).toHaveTextContent("P-60");
        expect(controls).toContain(badge);
        expect(fireEvent.keyDown(badge, { key: "Tab" })).toBe(true);
        expect(listeners()).toBe(0);
    } finally {
        view.unmount();
        resetLetterSignaturesStore();
    }
});

it("duży rejestr kończy montaż również przy Shift+Tab spoza listy", () => {
    open(<LettersSearch title="Pisma" />, "contractsLetters", letters(Array.from({ length: 85 }, (_, i) => i + 1)));
    expect(fireEvent.keyDown(document.body, { key: "Tab", shiftKey: true })).toBe(true);
    expect(numbers()).toHaveLength(85);
});

it("duży rejestr zdejmuje nasłuch Tab po odmontowaniu w trakcie uzupełniania w StrictMode", () => {
    const listeners = trackTabListeners();
    const records = letters(Array.from({ length: 85 }, (_, i) => i + 1));
    const view = open(<React.StrictMode><LettersSearch title="Pisma" /></React.StrictMode>, "contractsLetters", records);
    expect(listeners()).toBe(1);
    view.unmount();
    expect(listeners()).toBe(0);
});

it.each([1, 42, 536])("duży rejestr przy powrocie z innego ekranu przywraca pozycję i fokus P-%i", id => {
    function Details() {
        const navigate = useNavigate();
        return <button onClick={() => navigate(-1)}>Powrót</button>;
    }
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
        open(<><Link to="/inny">Inny ekran</Link><Routes>
            <Route path="/" element={<LettersSearch title="Pisma" />} />
            <Route path="/inny" element={<Details />} />
        </Routes></>, "contractsLetters", letters(Array.from({ length: Math.max(85, id) }, (_, i) => i + 1)));
        act(() => { window.dispatchEvent(new Event("beforeprint")); });
        const label = "P-" + id;
        const number = screen.getByText(label);
        fireEvent.click(number);
        // Pismo nie ma własnego ekranu; podwójne kliknięcie prowadziło na pustą stronę.
        fireEvent.doubleClick(number);
        expect(row(label)).toBeInTheDocument();
        fireEvent.click(screen.getByText("Inny ekran"));
        fireEvent.click(screen.getByText("Powrót"));
        const restored = row(label)!;
        expect(restored).toHaveClass("tw-bg-ps-surface-selected");
        expect(restored.parentElement).toHaveFocus();
        expect(scroll.mock.instances).toContain(document.activeElement);
        expect(scroll).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
        expect(lettersRepository.currentItems[0].id).toBe(id);
    } finally {
        HTMLElement.prototype.scrollIntoView = original;
    }
}, 20000);

it("duży rejestr w StrictMode zachowuje jedno zapytanie o podpisy i zastępuje wynik filtrem", async () => {
    const records = letters(Array.from({ length: 80 }, (_, i) => i + 1))
        .map(item => ({ ...item, isOur: item.id % 2 === 0 }));
    const summary = vi.spyOn(SigningApi, "summarizeSignatures").mockResolvedValue({
        summary: { "80": { count: 1, latestSignerName: "A", latestSignedAt: "", signatures: [] } },
    });
    const view = open(<React.StrictMode><LettersSearch title="Pisma" /></React.StrictMode>, "contractsLetters", records);
    try {
        expect(numbers()).toHaveLength(30);
        expect((await screen.findByText("podpisane", {}, { timeout: 5000 })).closest(".ui-row")).toHaveTextContent("P-80");
        expect(summary.mock.calls).toEqual([[records.filter(item => item.isOur).map(item => item.id)]]);
        fireEvent.click(screen.getByText("P-80"));
        transport.mockImplementation(async url => url.endsWith("/contractsLetters") ? letters([99]) : []);
        await searchLetters();
        expect(numbers()).toEqual(["P-99"]);
        expect(lettersRepository.currentItems).toEqual([]);
    } finally {
        view.unmount();
        resetLetterSignaturesStore();
    }
});

it("status pisma montuje edytor dopiero przy otwarciu, po Escape przywraca fokus i czysty formularz", async () => {
    const hosts = vi.spyOn(modal, "GeneralModal");
    open(<LettersSearch title="Pisma" />, "contractsLetters", letters([1, 2, 3]));
    const statuses = () => hosts.mock.calls.filter(([props]) => props.title?.startsWith("Edycja statusu pisma"));
    expect.soft(statuses()).toHaveLength(0);
    const origin = screen.getByText("Szukaj");
    origin.focus();
    const trigger = within(row("P-2")! as HTMLElement).getByText("Zarejestrowany");
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog");
    expect(statuses().map(([props]) => props.title)).toEqual(["Edycja statusu pisma P-2"]);
    const field = within(dialog).getByRole("combobox");
    field.focus();
    fireEvent.change(field, { target: { value: "Wymaga odpowiedzi" } });
    fireEvent.keyDown(field, { key: "Escape", code: "Escape", keyCode: 27 });
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(origin).toHaveFocus();
    fireEvent.click(trigger);
    expect(within(await screen.findByRole("dialog")).getByRole("combobox")).toHaveValue("Zarejestrowany");
});

it("zapis statusu A po wyborze B pozostawia zaznaczone B", async () => {
    const records = letters();
    const status = "Wymaga odpowiedzi";
    let finish!: () => void;
    transport.mockImplementation(async (_, options) => options.method === "PUT"
        ? new Promise(resolve => { finish = () => resolve({ ...records[0], status }); }) : []);
    open(<LettersSearch title="Pisma" />, "contractsLetters", records);
    fireEvent.click(within(row("P-1")! as HTMLElement).getByText(records[0].status));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: status } });
    const submit = within(dialog).getByRole("button", { name: /Zatwierdź/ });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByText("P-2"));
    await act(async () => finish());
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(row("P-1")).toHaveTextContent(status);
    expect(row("P-2")).toHaveClass("tw-bg-ps-surface-selected");
    expect(lettersRepository.currentItems[0].id).toBe(2);
});

it("zmiana roli bez odmontowania aktualizuje akcje i edycję statusu wybranego pisma", async () => {
    const view = open(<LettersSearch title="Pisma" />, "contractsLetters", letters([2]));
    fireEvent.click(screen.getByText("P-2"));
    const selected = row("P-2")!;
    expect(icon("pencil", selected)).toBeInTheDocument();
    function changeRole(role: string) {
        setRole(role);
        view.rerender(<MemoryRouter><LettersSearch title="Pisma" /></MemoryRouter>);
        expect(row("P-2")).toBe(selected);
        expect(selected).toHaveClass("tw-bg-ps-surface-selected");
        fireEvent.click(screen.getByText("Zarejestrowany"));
    }
    changeRole("EXTERNAL_USER");
    expect(icon("pencil", selected)).toBeNull();
    expect(icon("ellipsis-vertical", selected)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    changeRole("ADMIN");
    expect(icon("pencil", selected)).toBeInTheDocument();
    expect(icon("ellipsis-vertical", selected)).toBeInTheDocument();
    expect(await screen.findByRole("dialog")).toHaveTextContent("Edycja statusu pisma P-2");
});

it("pisma kontraktowe zapisują status drugiego pisma i odtwarzają go w trybie odczytu", async () => {
    const records = letters();
    const page = <LettersSearch title="Pisma" />;
    const first = open(page, "contractsLetters", records);
    fireEvent.click(screen.getByText("P-1"));
    expect(icon("pencil")).toBeInTheDocument();
    const status = "Wymaga odpowiedzi";
    const data = await changeStatus("P-2", records[1].status, status, "letter", { ...records[1], status });
    expect(data.status).toBe(status);
    expect(row("P-1")).toHaveTextContent(records[0].status);
    first.unmount();
    setRole("EXTERNAL_USER");
    render(<MemoryRouter>{page}</MemoryRouter>);
    fireEvent.click(await screen.findByText(status));
    expect(row("P-2")).toHaveClass("tw-bg-ps-surface-selected");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Rejestruj wychodzące")).toBeNull();
    expect(icon("pencil")).toBeNull();
    expect(icon("ellipsis-vertical")).toBeNull();
});

// znany stan, do decyzji – EXTERNAL_USER widzi w tym rejestrze akcje zapisu mimo ograniczenia w pismach kontraktowych.
it("pisma ofertowe przy tej samej roli udostępniają rejestrację, edycję i usuwanie, bez edycji statusu", async () => {
    setRole("EXTERNAL_USER");
    transport.mockImplementation(async url => url.endsWith("/offersLetters") ? letters() : []);
    MainSetup.personsEnviRepository = emptyRepository("editors");
    render(<MemoryRouter><OffersLettersSearch title="Pisma ofertowe" /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Wpisz tekst"), { target: { value: "Opis" } });
    fireEvent.click(screen.getByText("Szukaj"));
    await screen.findByText("P-2");
    const search = transport.mock.calls.find(([url]) => url.endsWith("/offersLetters"))!;
    expect(JSON.parse(String(search[1].body)).orConditions).toMatchObject([{ searchText: "Opis" }]);
    fireEvent.click(screen.getAllByText("Zarejestrowany")[1]);
    expect(row("P-2")).toHaveClass("tw-bg-ps-surface-selected");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Rejestruj przychodzące")).toBeEnabled();
    expect(icon("pencil")).toBeInTheDocument();
    fireEvent.click(icon("ellipsis-vertical")!);
    expect(icon("trash")).toBeInTheDocument();
    // znany stan, do decyzji – przy otwieraniu formularza React ostrzega o ref przekazanym do FileInput.
    fireEvent.click(icon("pencil")!);
    expect(await screen.findByText("Edycja pisma przychodzącego")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Opis 2")).toBeInTheDocument();
});

it("oferta o tym samym ID otrzymuje i traci status bez błędu hooków", async () => {
    const errors = vi.spyOn(console, "error");
    const offer = { id: 2, isOur: false, form: "Email", employerName: "Klient 2", status: "Do złożenia",
        _type: { name: "Projekt" }, _city: { name: "Opole" }, submissionDeadline: "2030-01-01" };
    open(<OffersSearch />, "Offers", [{ ...offer, status: "" }]);
    const original = offersRepository.items[0];
    const search = vi.spyOn(offersRepository, "fetchItemsFromServerPOST")
        .mockResolvedValueOnce([{ ...original, status: offer.status } as typeof original])
        .mockResolvedValueOnce([original]);
    for (const label of [offer.status, "Brak statusu"]) {
        fireEvent.click(screen.getByText("Szukaj"));
        expect(await screen.findByText(label)).toBeInTheDocument();
    }
    expect(search).toHaveBeenCalledTimes(2);
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/order of Hooks|Rendered (more|fewer) hooks/i);
});

function offersRows(...ids: number[]) {
    return ids.map(id => ({
        id, isOur: id === 1, form: "Email", employerName: "Klient " + id, status: "Do złożenia",
        _type: { name: "Projekt" }, _city: { name: "Opole" }, submissionDeadline: "2030-01-01",
    }));
}

it("po zmianie zegara sprawdza dzień przy powrocie do karty i sprząta zegar po odmontowaniu", () => {
    vi.useFakeTimers();
    try {
        vi.setSystemTime(new Date(2025, 0, 29, 12));
        const view = open(<OffersSearch />, "Offers", offersRows(1, 2, 3).map(item => ({ ...item, submissionDeadline: "2025-02-01" })));
        const third = within(row("Klient 3")! as HTMLElement);
        expect(third.getByText("3 dni")).toBeInTheDocument();
        vi.setSystemTime(new Date(2025, 0, 30, 23, 59, 59));
        fireEvent(document, new Event("visibilitychange"));
        expect(third.getByText("2 dni")).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(1000); });
        expect(third.getByText("1 dni")).toBeInTheDocument();
        const before = vi.getTimerCount();
        view.unmount();
        expect(vi.getTimerCount()).toBeLessThan(before);
        const timers = vi.getTimerCount();
        fireEvent(document, new Event("visibilitychange"));
        expect(vi.getTimerCount()).toBe(timers);
    } finally {
        vi.useRealTimers();
    }
});

function datesRows(...ids: number[]) {
    return ids.map(id => ({
        id, description: "Termin " + id, startDate: "2025-01-01", endDate: "2025-02-01", lastUpdated: "2025-01-01",
        _milestone: { id: id + 10, status: "W trakcie", _type: { name: "Odbiór" },
            _contract: { id: id + 20, status: "Nie rozpoczęty", name: "Budowa" } },
    }));
}

it.each(["Klient ", "Termin ", "P-"])("po północy zmienia termin niezaznaczonego wiersza %s3", label => {
    vi.useFakeTimers();
    try {
        vi.setSystemTime(new Date(2025, 0, 29, 23, 59, 59));
        if (label === "Klient ") {
            open(<OffersSearch />, "Offers", offersRows(1, 2, 3).map(item => ({ ...item, submissionDeadline: "2025-02-01" })));
        } else if (label === "Termin ") {
            MainSetup.contractRangesRepository = emptyRepository("ranges");
            open(<MilestoneDatesSearch title="Daty" />, "milestone-dates", datesRows(1, 2, 3));
        } else {
            open(<LettersSearch title="Pisma" />, "contractsLetters", letters([1, 2, 3]).map(item => ({ ...item, responseDueDate: "2025-01-29" })));
        }
        fireEvent.click(screen.getByText(label + 1));
        const third = () => within(row(label + 3)! as HTMLElement);
        if (label === "P-") expect(third().getByText("29-01-2025")).not.toHaveStyle({ fontWeight: "600" });
        else expect(third().getByText("3 dni")).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(1000); });
        if (label === "P-") expect(third().getByText("29-01-2025")).toHaveStyle({ fontWeight: "600" });
        else expect(third().getByText("2 dni")).toBeInTheDocument();
        fireEvent.click(screen.getByText(label + 2));
    } finally {
        vi.useRealTimers();
    }
});

it("oferty przełączają akcje wysyłki i wadium, zapisują status oferty obcej", async () => {
    const offers = offersRows(1, 2);
    open(<OffersSearch />, "Offers", offers);
    fireEvent.click(screen.getByText("Klient 1"));
    expect(screen.getByText("Wyślij mailem")).toBeInTheDocument();
    expect(screen.queryByText("Dodaj wadium")).toBeNull();
    const status = "Czekamy na wynik";
    const data = await changeStatus("Klient 2", offers[1].status, status, "offer", { ...offers[1], status });
    expect(data.status).toBe(status);
    expect(row("Klient 1")).toHaveTextContent(offers[0].status);
    expect(screen.queryByText("Wyślij mailem")).toBeNull();
    expect(row("Klient 2")).toContainElement(screen.getByText("Dodaj wadium"));
});

it.each(["milestoneDateContract", "milestoneDateMilestone"])("daty wysyłają status przez %s dla drugiej daty", async route => {
    MainSetup.contractRangesRepository = emptyRepository("ranges");
    const dates = datesRows(1, 2);
    open(<MilestoneDatesSearch title="Daty" />, "milestone-dates", dates);
    fireEvent.click(screen.getByText("Termin 1"));
    const contract = route === "milestoneDateContract";
    const updated = structuredClone(dates[1]);
    const target = contract ? updated._milestone._contract : updated._milestone;
    const from = target.status;
    target.status = "Zakończony";
    const data = await changeStatus("Termin 2", from, target.status, route, updated);
    expect(data._milestone).toMatchObject(updated._milestone);
    expect(row("Termin 1")).toHaveTextContent(from);
    expect(row("Termin 2")).toHaveTextContent(contract ? "W trakcie" : "Nie rozpoczęty");
});

it.each([true, false])("faktury KSeF=%s pozwalają anulować i potwierdzić kopię, usuwanie zależy od numeru", async ksef => {
    const invoices = [1, 2].map(id => ({ id, number: "FV-" + id, ksefNumber: id === 2 && ksef ? "TEST-2" : null }));
    transport.mockImplementation(async url => url.endsWith("/invoices") ? invoices : []);
    const remove = vi.spyOn(invoicesRepository, "deleteItemNodeJS");
    const copy = vi.spyOn(invoicesRepository, "copyItem").mockImplementation(async () => {
        const added = { ...invoicesRepository.items[1], id: 3, number: "FV-3" };
        invoicesRepository.items.push(added);
        return added;
    });
    render(<MemoryRouter><InvoicesSearch title="Faktury" /></MemoryRouter>);
    fireEvent.click(await screen.findByText("FV-1"));
    expect(icon("ellipsis-vertical")).toBeInTheDocument();
    fireEvent.click(screen.getByText("FV-2"));
    expect(Boolean(icon("ellipsis-vertical"))).toBe(!ksef);
    if (!ksef) {
        fireEvent.click(icon("ellipsis-vertical")!);
        fireEvent.click(icon("trash")!);
        fireEvent.click(await screen.findByText("Anuluj"));
        await waitFor(() => expect(screen.queryByText("Anuluj")).toBeNull());
        expect(remove).not.toHaveBeenCalled();
        expect(row("FV-2")).toHaveClass("tw-bg-ps-surface-selected");
    }
    fireEvent.click(icon("copy")!);
    fireEvent.click(await screen.findByText("Anuluj"));
    await waitFor(() => expect(screen.queryByText("Anuluj")).toBeNull());
    expect(copy).not.toHaveBeenCalled();
    fireEvent.click(icon("copy")!);
    fireEvent.click(await screen.findByText("Ok"));
    expect(await screen.findByText("FV-3")).toBeInTheDocument();
    expect(copy).toHaveBeenCalledTimes(1);
    // znany stan, do decyzji – akcja tabeli przekazuje do copyItem również oryginalny numer KSeF.
    expect(copy.mock.calls[0][0]).toBe(invoices[1]);
    expect(copy.mock.calls[0][0].ksefNumber).toBe(ksef ? "TEST-2" : null);
});
