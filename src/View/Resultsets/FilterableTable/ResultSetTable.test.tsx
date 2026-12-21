import React, { useContext } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Col } from "react-bootstrap";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FilterableTableContext } from "./FilterableTableContext";
import { FilterableTableRow } from "./FilterableTableRow";
import { ResultSetTable } from "./ResultSetTable";
import { items, mount, row } from "./tests/table";

beforeEach(() => sessionStorage.clear());

describe("ResultSetTable – kolejność i zawartość", () => {
    const names = () => screen.getAllByText(/^Wpis /).map(cell => cell.textContent);

    it("legacy przekazuje treść komórki bez dodatkowej tablicy dzieci wariantu PS", () => {
        const columns = vi.spyOn(Col as typeof Col & {
            render: (props: React.ComponentProps<typeof Col>) => React.ReactNode;
        }, "render");
        try {
            const content = <span>Treść</span>;
            mount(items(1), { showTableHeader: false, tableStructure: [
                { objectAttributeToShow: "name" }, { renderTdBody: () => content },
            ] });
            const cells = columns.mock.calls.filter(([props]) => "xs" in props);
            expect(cells.map(([props]) => props.children)).toEqual(["Wpis 1", content]);
        } finally {
            columns.mockRestore();
        }
    });

    it("pokazuje komplet wyników w kolejności źródła", () => {
        mount(items(3, 1, 2));
        expect(names()).toEqual(["Wpis 3", "Wpis 1", "Wpis 2"]);
        expect(screen.getByText("Znaleziono: 3 pozycji")).toBeInTheDocument();
    });

    it("po sortowaniu przez rodzica zaznaczenie podąża za ID, a klik wybiera nowy pierwszy rekord", () => {
        const rows = items(3, 1, 2);
        const { update, repo } = mount(rows);
        fireEvent.click(screen.getByText("Wpis 3"));
        update({ initialObjects: [rows[2], rows[0], rows[1]], externalUpdate: 1 });
        expect(names()).toEqual(["Wpis 2", "Wpis 3", "Wpis 1"]);
        expect(row("Wpis 3")).toHaveClass("bg-primary");
        expect(row("Wpis 2")).toHaveClass("row-hover");
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(repo.currentItems[0]).toBe(rows[2]);
    });

    it("samodzielny wiersz obsługuje bezpośredni Provider bez rewizji", () => {
        function Single() {
            const context = useContext(FilterableTableContext);
            return <FilterableTableContext.Provider value={{
                ...context, tableStructure: [{ objectAttributeToShow: "id" }],
            }}>
                <FilterableTableRow dataObject={{ id: 7 }} isActive={false} isStriped={false} onRowClick={vi.fn()} />
            </FilterableTableContext.Provider>;
        }
        render(<MemoryRouter><Single /></MemoryRouter>);
        expect(screen.getByText("7")).toBeInTheDocument();
    });

    it("bezpośredni Provider obsługuje podzbiór, pustą sekcję i powrót do wszystkich wyników", () => {
        const commits: string[][] = [];
        const record = () => { commits.push(screen.queryAllByText(/^[12]$/).map(cell => cell.textContent!)); };
        const click = vi.fn();
        function List({ ids }: { ids?: number[] }) {
            const context = useContext(FilterableTableContext);
            return (
                <MemoryRouter>
                    <FilterableTableContext.Provider value={{
                        ...context, objects: items(1, 2), tableStructure: [{ objectAttributeToShow: "id" }],
                    }}>
                        <React.Profiler id="wyniki" onRender={record}>
                            <ResultSetTable showTableHeader={false} onRowClick={click}
                                parentSectionId="A" filteredObjects={ids && items(...ids)} />
                        </React.Profiler>
                    </FilterableTableContext.Provider>
                </MemoryRouter>
            );
        }
        const { rerender } = render(<List ids={[2]} />);
        expect(screen.queryByText("1")).toBeNull();
        fireEvent.click(screen.getByText("2"));
        expect(click).toHaveBeenCalledWith(2, "A");
        commits.length = 0;
        rerender(<List ids={[]} />);
        expect(commits.length).toBeGreaterThan(0);
        for (const result of commits) expect(result).toEqual([]);
        expect(screen.queryByText(/^[12]$/)).toBeNull();
        rerender(<List />);
        expect(screen.getAllByText(/^[12]$/)).toHaveLength(2);
    });

    it.each([5, 6])("naprzemienne tło dla %i wyników zależy od progu i zaznaczenia", count => {
        mount(items(...[1, 2, 3, 4, 5, 6].slice(0, count)));
        expect(row("Wpis 1")).not.toHaveClass("bg-light");
        expect(row("Wpis 2")?.classList.contains("bg-light")).toBe(count > 5);
        fireEvent.click(screen.getByText("Wpis 2"));
        expect(row("Wpis 2")).not.toHaveClass("bg-light");
    });

    it("ukrywa nagłówek bez ukrywania komórek", () => {
        mount(items(1), { showTableHeader: false });
        expect(screen.queryByText("Nazwa")).toBeNull();
        expect(screen.getByText("Wpis 1")).toBeVisible();
    });

    it("header i atrybut mają pierwszeństwo przed funkcjami renderującymi", () => {
        mount(items(1), { tableStructure: [
            { header: "Nazwa", renderThBody: () => <>Pominięty</>,
                objectAttributeToShow: "name", renderTdBody: () => <>Pominięty</> },
            { renderThBody: () => <>Numer</>, renderTdBody: item => <>Nr {item.id}</> },
        ] });
        for (const text of ["Nazwa", "Wpis 1", "Numer", "Nr 1"]) expect(screen.getByText(text)).toBeInTheDocument();
        expect(screen.queryByText("Pominięty")).toBeNull();
    });

    it("wyjątek renderera tylko dla ID 2 przerywa renderowanie całej listy", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(() => mount(items(1, 2, 3), { tableStructure: [{ renderTdBody: item => {
                if (item.id === 2) throw new Error("Komórka 2");
                return <span>{item.name}</span>;
            } }] })).toThrow("Komórka 2");
            expect(screen.queryByText("Wpis 1")).toBeNull();
        } finally {
            error.mockRestore();
        }
    });

    it("błąd okna zastępuje oba wiersze, ponowienie przywraca tylko jeden", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            mount(items(1, 2));
            fireEvent(window, new ErrorEvent("error", { error: new Error("test") }));
            expect(screen.getAllByText("Wystąpił błąd.")).toHaveLength(2);
            fireEvent.click(screen.getAllByText("Spróbuj ponownie")[0]);
            expect(names()).toEqual(["Wpis 1"]);
            expect(screen.getByText("Wystąpił błąd.")).toBeInTheDocument();
        } finally {
            error.mockRestore();
        }
    });
});
