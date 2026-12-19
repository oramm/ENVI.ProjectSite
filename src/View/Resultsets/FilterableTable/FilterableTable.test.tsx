import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Item, items, mount, row, snapshot } from "./tests/table";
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
        expect(row("Wpis 1")).toHaveClass("bg-primary");
        expect(row("Wpis 2")).toHaveClass("row-hover");
        expect(snapshot().activeRowId).toBe(1);
    });

    it("powrót na posortowaną listę ze wspólnym ID przywraca zaznaczenie, ale nie currentItems", () => {
        const first = mount(items(1, 2));
        fireEvent.click(screen.getByText("Wpis 2"));
        first.unmount();
        // znany stan, do decyzji – ten sam identyfikator odtwarza wybór także w innym zakresie, bez currentItems.
        const next = [{ id: 2, name: "Drugi zakres" }, ...items(1)];
        const { repo } = mount(next, { fixedCriteria: { contractId: 7 } });
        expect(row("Drugi zakres")).toHaveClass("bg-primary");
        expect(repo.currentItems).toEqual([]);
        fireEvent.click(screen.getByText("Drugi zakres"));
        expect(repo.currentItems[0]).toBe(next[0]);
    });

    it("różne identyfikatory izolują zaznaczenie", () => {
        const first = mount(items(1));
        fireEvent.click(screen.getByText("Wpis 1"));
        first.unmount();
        mount(items(1), { id: "inna" });
        expect(row("Wpis 1")).toHaveClass("row-hover");
    });

    // znany stan, do decyzji – wspólne ID przenosi wyniki rejestru do innego zakresu.
    it.each(["invoices", "contracts", "securities"])("%s odtwarza poprzedni zakres mimo nowych fixedCriteria", async id => {
        const first = mount([], { id, FilterBodyComponent: () => null, fixedCriteria: { scope: "A" } });
        vi.spyOn(first.repo, "loadItemsFromServerPOST").mockResolvedValue(items(8));
        fireEvent.click(screen.getByText("Szukaj"));
        await screen.findByText("Wpis 8");
        first.unmount();
        mount([], { id, initialObjects: undefined, FilterBodyComponent: () => null, fixedCriteria: { scope: "B" } });
        expect(screen.getByText("Wpis 8")).toBeInTheDocument();
    });

    it("filtr zastępuje listę i obiekt kliknięcia, render rodzica nie cofa filtra", async () => {
        const onRowClick = vi.fn();
        const { repo, update } = mount(items(1, 2), { onRowClick, FilterBodyComponent: () => null });
        const fresh = { id: 2, name: "Wynik" };
        vi.spyOn(repo, "loadItemsFromServerPOST").mockImplementation(async () => {
            repo.items = [fresh];
            return repo.items;
        });
        fireEvent.click(screen.getByText("Szukaj"));
        await screen.findByText("Wynik");
        update({ initialObjects: items(3) });
        expect(screen.getByText("Znaleziono: 1 pozycji")).toBeInTheDocument();
        expect(screen.queryByText(/^Wpis/)).toBeNull();
        fireEvent.click(screen.getByText("Wynik"));
        expect(onRowClick.mock.calls[0][0]).toBe(fresh);
    });

    it("externalUpdate wymienia treść i akcję dla tego samego ID, potem czyści zakres", () => {
        const onRowClick = vi.fn();
        const { repo, update } = mount(items(1), { onRowClick });
        fireEvent.click(screen.getByText("Wpis 1"));
        const fresh = { id: 1, name: "Po zmianie" };
        repo.items = [fresh];
        update({ initialObjects: repo.items, externalUpdate: 1 });
        expect(row(fresh.name)).toHaveClass("bg-primary");
        expect(screen.queryByText("Wpis 1")).toBeNull();
        fireEvent.click(screen.getByText(fresh.name));
        expect(onRowClick.mock.calls[1][0]).toBe(fresh);
        update({ initialObjects: [], externalUpdate: 2 });
        expect(screen.queryByText(fresh.name)).toBeNull();
        expect(screen.getByText("Znaleziono: 0 pozycji")).toBeInTheDocument();
    });

    // znany stan, do decyzji – externalUpdate nie synchronizuje repository.items.
    it("podmiana samych propsów zmienia tekst, ale klik nadal zwraca poprzedni obiekt", () => {
        const old = items(1);
        const onRowClick = vi.fn();
        const { update } = mount(old, { onRowClick });
        update({ initialObjects: [{ id: 1, name: "Nowy" }], externalUpdate: 1 });
        fireEvent.click(screen.getByText("Nowy"));
        expect(onRowClick.mock.calls[0][0]).toBe(old[0]);
    });

    it("externalUpdate odświeża status mimo tej samej tablicy i referencji rekordu", () => {
        const rows = items(1);
        rows[0].status = "Roboczy";
        const { repo, update } = mount(rows, { tableStructure: [{ objectAttributeToShow: "status" }] });
        fireEvent.click(screen.getByText("Roboczy"));
        expect(screen.getByText("Roboczy")).toBeInTheDocument();
        rows[0].status = "Gotowy";
        update({ externalUpdate: 1 });
        expect(row("Gotowy")).toHaveClass("bg-primary");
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
        expect(row("Szkic")).toHaveClass("bg-primary");
        expect(snapshot().storedObjects[1].name).toBe("Szkic");
        expect(screen.getByText("Wpis 1")).toBeInTheDocument();
    });

    it("dodanie z przycisku aktualizuje licznik, snapshot i wybór", () => {
        const rows = items(1);
        const added = items(2)[0];
        const { repo } = mount(rows, { AddNewButtonComponents: [({ modalProps }) =>
            <button onClick={() => { rows.push(added); modalProps.onAddNew(added); }}>Dodaj</button>] });
        fireEvent.click(screen.getByText("Wpis 1"));
        fireEvent.click(screen.getByText("Dodaj"));
        expect(screen.getByText("Znaleziono: 2 pozycji")).toBeInTheDocument();
        expect(snapshot().storedObjects).toEqual(rows);
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(repo.currentItems[0]).toBe(added);
    });
});
