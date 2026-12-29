import ToolsFetch from "../../../React/Tools/ToolsFetch";
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Item, items, mount, repository, row, snapshot } from "./tests/table";
import { useFilterableTableContext } from "./FilterableTableContext";
import FilterableTable from "./FilterableTable";

/** Prawdziwy komponent (bez makiety kontekstu): co odczytuje z sessionStorage przy wejściu. */
describe("FilterableTable - snapshotMode", () => {
    const id = "snapshotTest";
    const repository = () => ({ items: [] as any[], loadItemsFromServerPOST: vi.fn(async () => []) }) as any;
    const table = (repo: any, snapshotMode: "criteria-only" | "criteria+objects") => render(
        <MemoryRouter>
            <FilterableTable id={id} repository={repo} snapshotMode={snapshotMode} isDeletable={false}
                tableStructure={[{ renderTdBody: (item: any) => <span>{item.subject}</span> }] as any} />
        </MemoryRouter>,
    );

    beforeEach(() => {
        sessionStorage.clear();
        // snapshot z obiektami zapisany wcześniej (np. starszą wersją ekranu albo inną tabelą o tym samym id)
        sessionStorage.setItem(`filtersableTableSnapshot_${id}`, JSON.stringify({ criteria: {}, storedObjects: [{ id: 1, subject: "Treść z poczty" }] }));
    });

    it("criteria-only nie odczytuje zapisanych obiektów", () => {
        const repo = repository();
        table(repo, "criteria-only");
        expect(screen.queryByText("Treść z poczty")).toBeNull();
        expect(repo.items).toEqual([]);
    });

    it("criteria+objects (kontrola pozytywna) pokazuje zapisane obiekty", () => {
        const repo = repository();
        table(repo, "criteria+objects");
        expect(screen.getByText("Treść z poczty")).toBeInTheDocument();
    });
});

describe("FilterableTable – źródło danych i wybór", () => {
    beforeEach(() => sessionStorage.clear());

    afterEach(() => { vi.restoreAllMocks(); });

    it.each([true, false])("repozytorium nie loguje wyników (skipCache=%s)", async skipCache => {
        const rows = items(1);
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        const repo = repository();
        expect(await repo.loadItemsFromServerPOST([], undefined, { skipCache })).toBe(rows);
        expect(repo.items).toBe(rows);
        expect(log).not.toHaveBeenCalledWith(expect.anything(), rows);
    });

    it.each([0, 1])("initialObjects o długości %i wygrywa ze snapshotem", count => {
        sessionStorage.setItem("filtersableTableSnapshot_lista", JSON.stringify({ criteria: {}, storedObjects: items(9) }));
        mount(items(1).slice(0, count));
        expect(screen.queryByText("Wpis 9")).toBeNull();
        expect(screen.queryAllByText("Wpis 1")).toHaveLength(count);
        expect(screen.getByText("Znaleziono: " + count + " pozycji")).toBeInTheDocument();
    });

    it("klik wybiera dokładnie raz właściwą referencję i przenosi zaznaczenie", () => {
        const onRowClick = vi.fn();
        const rows = items(1, 2);
        const { repo } = mount(rows, { onRowClick });
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(onRowClick).toHaveBeenCalledTimes(1);
        expect(onRowClick.mock.calls[0][0]).toBe(rows[1]);
        expect(repo.currentItems[0]).toBe(rows[1]);
        fireEvent.click(screen.getByText("Wpis 1"));
        expect(row("Wpis 1")).toHaveClass("tw-bg-ps-surface-selected");
        expect(row("Wpis 2")).toHaveClass("hover:tw-bg-ps-surface-hover");
        expect(snapshot().activeRowId).toBe(1);
    });

    it("ponowny klik wybranego wiersza zapisuje rekord podmieniony w tej samej tablicy", () => {
        const rows = items(1, 2);
        const { update } = mount(rows);
        update({ externalUpdate: 1 });
        fireEvent.click(screen.getByText("Wpis 2"));
        const write = vi.spyOn(Storage.prototype, "setItem");
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(write).not.toHaveBeenCalled();
        rows.splice(1, 1, { id: 2, name: "Nowy" });
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(snapshot().storedObjects[1].name).toBe("Nowy");
    });

    it("powrót na posortowaną listę ze wspólnym ID przywraca zaznaczenie i aktualne currentItems", () => {
        const first = mount(items(1, 2));
        fireEvent.click(screen.getByText("Wpis 2"));
        first.unmount();
        const next = items(2, 1);
        const { repo } = mount(next);
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected");
        expect(repo.currentItems[0]).toBe(next[0]);
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(repo.currentItems[0]).toBe(next[0]);
    });

    it("różne identyfikatory izolują zaznaczenie", () => {
        const first = mount(items(1));
        fireEvent.click(screen.getByText("Wpis 1"));
        first.unmount();
        mount(items(1), { id: "inna" });
        expect(row("Wpis 1")).toHaveClass("hover:tw-bg-ps-surface-hover");
    });

    // N (commit 4) – odrzucić wyniki i zaznaczenie A w zakresie B.
    it.each(["invoices", "contracts", "securities"])("%s przywraca tylko zgodny zakres fixedCriteria", async id => {
        const first = mount([], { id, FilterBodyComponent: () => null, fixedCriteria: { scope: "A" } });
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(items(8));
        fireEvent.click(screen.getByText("Szukaj"));
        fireEvent.click(await screen.findByText("Wpis 8"));
        first.unmount();
        const restore = (scope: string) => mount([], { id, initialObjects: undefined, FilterBodyComponent: () => null, fixedCriteria: { scope } });
        const same = restore("A");
        expect(row("Wpis 8")).toHaveClass("tw-bg-ps-surface-selected");
        expect(same.repo.currentItems[0]).toBe(same.repo.items[0]);
        same.unmount();
        const other = restore("B");
        expect(screen.queryByText("Wpis 8")).toBeNull();
        expect(other.repo.items).toEqual([]);
        expect(other.repo.currentItems).toEqual([]);
    });

    it("różne zakresy biznesowe izolują wybór mimo identycznego ID rekordu", () => {
        const first = mount(items(1), { snapshotScope: "contract:1" });
        fireEvent.click(screen.getByText("Wpis 1"));
        first.unmount();
        mount(items(1), { snapshotScope: "contract:2" });
        expect(row("Wpis 1")).toHaveClass("hover:tw-bg-ps-surface-hover");
    });

    it("filtr zastępuje listę i obiekt kliknięcia, render rodzica nie cofa filtra", async () => {
        const onRowClick = vi.fn();
        const { repo, update } = mount(items(1, 2), { onRowClick, FilterBodyComponent: () => null });
        const fresh = { id: 2, name: "Wynik" };
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue([fresh]);
        fireEvent.click(screen.getByText("Szukaj"));
        await screen.findByText("Wynik");
        update({ initialObjects: items(3) });
        expect(screen.getByText("Znaleziono: 1 pozycji")).toBeInTheDocument();
        expect(screen.queryByText(/^Wpis/)).toBeNull();
        fireEvent.click(screen.getByText("Wynik"));
        expect(onRowClick.mock.calls[0][0]).toBe(fresh);
    });

    // N (commit 4) – obie kolekcje mają zawierać fresh przed kliknięciem i być puste po [].
    it("externalUpdate wiąże wybór i akcję z nową referencją, [] usuwa wybór", () => {
        const onRowClick = vi.fn();
        const old = items(1)[0];
        const { repo, update } = mount([old], { onRowClick });
        fireEvent.click(screen.getByText("Wpis 1"));
        const fresh = { id: 1, name: "Po zmianie" };
        update({ initialObjects: [fresh], externalUpdate: 1 });
        expect(repo.items[0]).toBe(fresh);
        expect(repo.currentItems[0]).toBe(fresh);
        expect(row(fresh.name)).toHaveClass("tw-bg-ps-surface-selected");
        expect(screen.queryByText("Wpis 1")).toBeNull();
        fireEvent.click(screen.getByText(fresh.name));
        expect(onRowClick.mock.calls[1][0]).toBe(fresh);
        update({ initialObjects: [], externalUpdate: 2 });
        expect(screen.queryByText(fresh.name)).toBeNull();
        expect(screen.getByText("Znaleziono: 0 pozycji")).toBeInTheDocument();
        expect(repo.items).toEqual([]);
        expect(repo.currentItems).toEqual([]);
        expect(snapshot().activeRowId).toBe(0);
        update({ initialObjects: [fresh], externalUpdate: 3 });
        expect(row(fresh.name)).toHaveClass("hover:tw-bg-ps-surface-hover");
    });

    it("externalUpdate odświeża status mimo tej samej tablicy i referencji rekordu", () => {
        const rows = items(1);
        rows[0].status = "Roboczy";
        const { repo, update } = mount(rows, { tableStructure: [{ objectAttributeToShow: "status" }] });
        fireEvent.click(screen.getByText("Roboczy"));
        expect(screen.getByText("Roboczy")).toBeInTheDocument();
        rows[0].status = "Gotowy";
        update({ externalUpdate: 1 });
        expect(row("Gotowy")).toHaveClass("tw-bg-ps-surface-selected");
        expect(repo.currentItems[0]).toBe(rows[0]);
        expect(repo.items[0]).toBe(rows[0]);
        expect(repo.currentItems[0].status).toBe("Gotowy");
        expect(screen.queryByText("Roboczy")).toBeNull();
    });

    it("edycja inline zachowuje szkic po sortowaniu i aktualizuje drugą komórkę oraz snapshot", () => {
        function Editor({ item }: { item: Item }) {
            const { handleEditObject } = useFilterableTableContext<Item>();
            return <input aria-label={"Pole " + item.id} defaultValue={item.name} onBlur={event => {
                item.name = event.target.value;
                handleEditObject(item);
            }} />;
        }
        const rows = items(1, 2);
        const { update } = mount(rows, { tableStructure: [
            { objectAttributeToShow: "name" }, { renderTdBody: item => <Editor item={item} /> },
        ] });
        fireEvent.click(screen.getByText("Wpis 2"));
        fireEvent.change(screen.getByLabelText("Pole 2"), { target: { value: "Szkic" } });
        update({ initialObjects: [...rows].reverse(), externalUpdate: 1 });
        expect(screen.getByLabelText("Pole 2")).toHaveValue("Szkic");
        fireEvent.blur(screen.getByLabelText("Pole 2"));
        expect(row("Szkic")).toHaveClass("tw-bg-ps-surface-selected");
        const saved: Item[] = snapshot().storedObjects;
        expect(saved.find(item => item.id === 2)?.name).toBe("Szkic");
        // N (commit 4) – po zapisie zachować kolejność [2, 1].
        expect(saved.map(item => item.id)).toEqual([2, 1]);
        expect(screen.getAllByRole("textbox").map(input => input.getAttribute("aria-label"))).toEqual(["Pole 2", "Pole 1"]);
        expect(screen.getByText("Wpis 1")).toBeInTheDocument();
    });

    it("dodanie z przycisku aktualizuje licznik, snapshot i wybór", async () => {
        const rows = items(1);
        Object.freeze(rows);
        const added = items(2)[0];
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(added);
        const { repo } = mount(rows, { AddNewButtonComponents: [({ modalProps }) =>
            <button onClick={async () => {
                const created = await repo.addNewItem({ name: added.name });
                modalProps.onAddNew(created);
            }}>Dodaj</button>] });
        fireEvent.click(screen.getByText("Wpis 1"));
        fireEvent.click(screen.getByText("Dodaj"));
        expect(await screen.findByText("Znaleziono: 2 pozycji")).toBeInTheDocument();
        expect(snapshot().storedObjects).toEqual([...rows, added]);
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(repo.currentItems[0]).toBe(added);
    });
});

describe("Inicjalizacja i transport FilterPanel w tabeli", () => {
    const key = "filtersableTableSnapshot_lista";
    const filter = { FilterBodyComponent: () => null };
    beforeEach(() => {
        sessionStorage.clear();
        return () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); };
    });

    // N (commit 4) – zamiast wyjątku oczekiwać pustej, działającej tabeli.
    it.each(["brak dostępu", "JSON", "struktura"])("%s nie blokuje tabeli ani późniejszego wyboru", kind => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        if (kind === "brak dostępu") {
            vi.stubGlobal("sessionStorage", { getItem() { throw new DOMException("Blokada", "SecurityError"); } });
        } else {
            sessionStorage.setItem(key, kind === "JSON" ? "{" : '{"storedObjects":{}}');
        }
        const { update } = mount([], { initialObjects: undefined, ...filter });
        expect(screen.getByText("Znaleziono: 0 pozycji")).toBeInTheDocument();
        update({ externalUpdate: 1, initialObjects: items(3) });
        fireEvent.click(screen.getByText("Wpis 3"));
        expect(row("Wpis 3")).toHaveClass("tw-bg-ps-surface-selected");
    });

    // N (commit 4) – ponownie ustalić źródło i wybór.
    it.each(["id", "repository"])("zmiana %s bez odmontowania inicjalizuje nowy widok", field => {
        const first = mount(items(1));
        fireEvent.click(screen.getByText("Wpis 1"));
        const next = items(2);
        first.update({ initialObjects: next, ...(field === "id" ? { id: "inna" } : { repository: repository(next) }) });
        expect(row("Wpis 2")).toHaveClass("hover:tw-bg-ps-surface-hover");
        expect(screen.queryByText("Wpis 1")).toBeNull();
    });

    it("externalUpdate bez danych zachowuje bieżący wynik", () => {
        const { update, repo } = mount(items(1));
        sessionStorage.setItem(key, JSON.stringify({ criteria: {}, storedObjects: items(9) }));
        update({ externalUpdate: 1, initialObjects: undefined });
        expect(row("Wpis 1")).toBeInTheDocument();
        expect(repo.items).toEqual(items(1));
    });

    it("odczytuje snapshot raz, także z panelem i przy zmianie wyboru", () => {
        sessionStorage.setItem(key, JSON.stringify({ criteria: {}, storedObjects: items(1, 2) }));
        const read = vi.fn(sessionStorage.getItem.bind(sessionStorage));
        vi.stubGlobal("sessionStorage", { getItem: read, setItem: sessionStorage.setItem.bind(sessionStorage) });
        mount([], { ...filter, initialObjects: undefined });
        fireEvent.click(screen.getByText("Wpis 2"));
        fireEvent.click(screen.getByText("Wpis 1"));
        expect(read.mock.calls.filter(([name]) => name === key)).toHaveLength(1);
    });

    it("wymiana źródła repozytorium odrzuca jego poprzednie wyniki", async () => {
        const { update, repo } = mount([], { ...filter, initialObjects: undefined });
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(items(8));
        fireEvent.click(screen.getByText("Szukaj"));
        fireEvent.click(await screen.findByText("Wpis 8"));
        const other = repository();
        other.actionRoutes.getRoute = "other";
        update({ repository: other });
        expect(screen.queryByText("Wpis 8")).toBeNull();
        expect(other.currentItems).toEqual([]);
    });

    it("reset bez zapytania zachowuje wyniki i możliwość wyboru", () => {
        const rows = items(1);
        const { repo } = mount(rows, filter);
        fireEvent.click(screen.getByText("Wyczyść"));
        expect(repo.items[0]).toBe(rows[0]);
        fireEvent.click(screen.getByText("Wpis 1"));
        expect(repo.currentItems[0]).toBe(rows[0]);
    });

    it("criteria-only wiąże zaznaczenie z wynikiem serwera bez zapisu obiektów", async () => {
        sessionStorage.setItem(key, JSON.stringify({ criteria: {}, activeRowId: 2, storedObjects: items(9) }));
        const rows = items(2);
        vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
        const { repo } = mount([], { ...filter, snapshotMode: "criteria-only", searchOnMount: true });
        await screen.findByText("Wpis 2");
        expect(repo.currentItems[0]).toBe(rows[0]);
        expect(snapshot().storedObjects).toBeUndefined();
        expect(snapshot().activeRowId).toBe(2);
    });

    it("StrictMode wykonuje jeden searchOnMount i przywraca wybór po ID", async () => {
        sessionStorage.setItem(key, JSON.stringify({ criteria: {}, activeRowId: 2, storedObjects: items(9) }));
        const repo = repository();
        const rows = items(2, 1);
        const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
        render(<React.StrictMode><MemoryRouter>
            <FilterableTable<Item> id="lista" repository={repo} {...filter} searchOnMount
                tableStructure={[{ objectAttributeToShow: "name" }]} />
        </MemoryRouter></React.StrictMode>);
        await screen.findByText("Wpis 2");
        expect(transport).toHaveBeenCalledTimes(1);
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected");
        expect(screen.queryByText("Wpis 9")).toBeNull();
        expect(repo.items).toEqual(rows);
        expect(repo.currentItems[0]).toBe(rows[0]);
        expect(snapshot().activeRowId).toBe(2);
        expect(snapshot().storedObjects).toEqual(rows);
    });

    it("odmontowanie unieważnia wyszukanie przed mutacją repozytorium", async () => {
        let finish!: (rows: Item[]) => void;
        const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockReturnValue(new Promise(resolve => { finish = resolve; }));
        const { repo, unmount } = mount(items(3), filter);
        fireEvent.click(screen.getByText("Wpis 3"));
        const selected = repo.currentItems[0];
        const saved = snapshot();
        fireEvent.click(screen.getByText("Szukaj"));
        await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
        unmount();
        await act(async () => finish(items(1)));
        expect(repo.items[0]).toBe(selected);
        expect(repo.currentItems[0]).toBe(selected);
        expect(snapshot()).toEqual(saved);
        expect(sessionStorage.getItem(repo.name)).toBeNull();
    });

    it("po powrocie A → B → A identyczne zapytanie nie przejmuje poprzedniej odpowiedzi", async () => {
        let finish!: (rows: Item[]) => void;
        const pending = new Promise<Item[]>(resolve => { finish = resolve; });
        const fresh = items(2);
        const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockReturnValueOnce(pending).mockResolvedValue(fresh);
        const { update, repo } = mount([], { ...filter, fixedCriteria: { scope: "A" } });
        fireEvent.click(screen.getByText("Szukaj"));
        await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
        update({ fixedCriteria: { scope: "B" } });
        update({ fixedCriteria: { scope: "A" } });
        fireEvent.click(screen.getByText("Szukaj"));
        await screen.findByText("Wpis 2");
        expect(transport).toHaveBeenCalledTimes(2);
        await act(async () => finish(items(1)));
        expect(repo.items[0]).toBe(fresh[0]);
        expect(snapshot().storedObjects).toEqual(fresh);
    });

    async function startSearches() {
        let finishA!: (rows: Item[]) => void;
        let finishB!: (rows: Item[]) => void;
        const a = new Promise<Item[]>(resolve => { finishA = resolve; });
        const b = new Promise<Item[]>(resolve => { finishB = resolve; });
        const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) =>
            JSON.parse(String(options.body)).orConditions[0].scope === "A" ? a : b);
        const { update, repo } = mount([], { ...filter, fixedCriteria: { scope: "A" } });
        fireEvent.click(screen.getByText("Szukaj"));
        await screen.findByRole("status", { hidden: true });
        update({ fixedCriteria: { scope: "B" } });
        fireEvent.click(screen.getByText("Szukaj"));
        await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
        return { repo, finishA, finishB };
    }

    // N (commit 4a) – spóźnione A nie może zmieniać żadnej części stanu B.
    it("odpowiedź A przed końcem B nie wyłącza ładowania i nie publikuje danych", async () => {
        const { repo, finishA, finishB } = await startSearches();
        await act(async () => finishA(items(1)));
        expect(screen.queryByRole("status", { hidden: true })).toBeInTheDocument();
        expect(screen.queryByText("Wpis 1")).toBeNull();
        expect(repo.items).toEqual([]);
        expect(snapshot()).toBeNull();
        await act(async () => finishB(items(2)));
        expect(row("Wpis 2")).toBeInTheDocument();
    });

    it("transport A kończy się po B i nie zmienia widoku, repozytorium ani pamięci", async () => {
        const { repo, finishA, finishB } = await startSearches();
        const newer = items(2);
        const loading = () => screen.queryByRole("status", { hidden: true });
        await act(async () => finishB(newer));
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(loading()).toBeNull();
        expect(repo.items[0]).toBe(newer[0]);
        expect(repo.currentItems[0]).toBe(newer[0]);
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected");
        expect(snapshot()).toMatchObject({ criteria: { scope: "B" }, activeRowId: 2, storedObjects: newer });
        const cache = sessionStorage.getItem(repo.name);
        const saved = snapshot();
        await act(async () => finishA(items(1)));
        expect(screen.queryByText("Wpis 1")).toBeNull();
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected");
        expect(repo.items[0]).toBe(newer[0]);
        expect(repo.currentItems[0]).toBe(newer[0]);
        expect(snapshot()).toEqual(saved);
        expect(sessionStorage.getItem(repo.name)).toBe(cache);
        expect(loading()).toBeNull();
    });
});
