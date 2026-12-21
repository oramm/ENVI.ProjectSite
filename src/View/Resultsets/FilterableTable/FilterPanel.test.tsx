import React, { StrictMode, useEffect } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionsFilterHandlers, SnapshotMode } from "./FilterableTableTypes";
import { FilterPanel } from "./FilterPanel";
import { useFormContext } from "../../Modals/FormContext";

const hoisted = vi.hoisted(() => ({
    contextMock: {
        setObjects: vi.fn(),
        id: "testTable",
        sections: [] as any[],
        setSections: vi.fn(),
        snapshotMode: "criteria+objects" as SnapshotMode,
        sectionsFilterHandlers: undefined as SectionsFilterHandlers | undefined,
    },
}));

vi.mock("./FilterableTableContext", () => ({
    useFilterableTableContext: () => hoisted.contextMock,
}));

/** Repozytorium udaje tylko tyle, ile FilterPanel naprawdę woła przy wyszukiwaniu. */
function makeRepositoryMock(items: any[] = [{ id: 1 }]) {
    return { publishItems: vi.fn(), fetchItemsFromServerPOST: vi.fn(async () => items) } as any;
}

function FilterBodyMock() {
    return null;
}

/** Tak samo jak DateRangeInput: pole filtra wpisuje wartość domyślną we własnym efekcie. */
function FilterBodyWithDefaultMock() {
    const { setValue } = useFormContext();
    useEffect(() => {
        setValue("issueDateFrom", "2026-01-01");
    }, [setValue]);
    return null;
}

describe("FilterPanel - searchOnMount", () => {
    beforeEach(() => {
        sessionStorage.clear();
        hoisted.contextMock.setObjects.mockReset();
    });

    it("ładuje dane po wejściu, bez klikania „Szukaj”", async () => {
        const repository = makeRepositoryMock([{ id: 7 }]);

        render(<FilterPanel FilterBodyComponent={FilterBodyMock} repository={repository} searchOnMount={true} />);

        await waitFor(() => expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledTimes(1));
        expect(hoisted.contextMock.setObjects).toHaveBeenCalledWith([{ id: 7 }]);
    });

    it("bez searchOnMount czeka na kliknięcie „Szukaj”", async () => {
        const repository = makeRepositoryMock();

        render(<FilterPanel FilterBodyComponent={FilterBodyMock} repository={repository} />);

        await waitFor(() => expect(hoisted.contextMock.setObjects).not.toHaveBeenCalled());
        expect(repository.fetchItemsFromServerPOST).not.toHaveBeenCalled();
    });

    it("wysyła jedno żądanie mimo podwójnego montowania w StrictMode", async () => {
        const repository = makeRepositoryMock();

        render(
            <StrictMode>
                <FilterPanel FilterBodyComponent={FilterBodyMock} repository={repository} searchOnMount={true} />
            </StrictMode>
        );

        await waitFor(() => expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledTimes(1));
    });

    it("bierze wartości domyślne ustawione przez pola filtra", async () => {
        const repository = makeRepositoryMock();

        render(
            <FilterPanel FilterBodyComponent={FilterBodyWithDefaultMock} repository={repository} searchOnMount={true} />
        );

        await waitFor(() =>
            expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledWith([{ issueDateFrom: "2026-01-01" }])
        );
    });

    it("bierze kryteria zapamiętane w snapshocie", async () => {
        sessionStorage.setItem(
            "filtersableTableSnapshot_testTable",
            JSON.stringify({ criteria: { searchText: "abc" } })
        );
        const repository = makeRepositoryMock();

        render(<FilterPanel FilterBodyComponent={FilterBodyMock} repository={repository} searchOnMount={true} />);

        await waitFor(() => expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledWith([{ searchText: "abc" }]));
    });
});

function Fields() {
    const { register } = useFormContext();
    return <>
        <input aria-label="Zakres" {...register("scope")} />
        <input aria-label="Tekst" {...register("text")} />
    </>;
}

describe("FilterPanel – kryteria, zapis i ponowienie", () => {
    const context = hoisted.contextMock;
    const key = "filtersableTableSnapshot_testTable";
    const saved = () => JSON.parse(sessionStorage.getItem(key)!);
    const search = () => fireEvent.click(screen.getByText("Szukaj"));
    const reset = () => fireEvent.click(screen.getByText("Wyczyść"));
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

    beforeEach(() => {
        sessionStorage.clear();
        context.setObjects.mockReset();
        context.setSections.mockReset();
        context.sectionsFilterHandlers = undefined;
        context.snapshotMode = "criteria+objects";
    });

    it("stały zakres wygrywa ze snapshotem i zachowuje pozostałe pola", () => {
        sessionStorage.setItem(key, JSON.stringify({ criteria: { scope: "A", text: "fraza" } }));
        render(<FilterPanel FilterBodyComponent={Fields} repository={makeRepositoryMock()} fixedCriteria={{ scope: "B" }} />);
        expect(screen.getByLabelText("Zakres")).toHaveValue("B");
        expect(screen.getByLabelText("Tekst")).toHaveValue("fraza");
    });

    it("stały zakres wygrywa z formularzem w żądaniu i zapisie", async () => {
        const repository = makeRepositoryMock();
        render(<FilterPanel FilterBodyComponent={Fields} repository={repository} fixedCriteria={{ scope: "B" }} />);
        change("Zakres", "C");
        change("Tekst", "nowa");
        search();
        const criteria = { scope: "B", text: "nowa" };
        await waitFor(() => expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledWith([criteria]));
        expect(saved()).toEqual({ criteria, storedObjects: [{ id: 1 }] });
    });

    it.each([false, true])("reset przy autoSearchOnReset=%s przywraca domyślne pola i respektuje zakres", async auto => {
        const repository = makeRepositoryMock();
        render(<FilterPanel FilterBodyComponent={Fields} repository={repository} fixedCriteria={{ scope: "A" }}
            resetCriteria={{ scope: "B", text: "start" }} autoSearchOnReset={auto} />);
        change("Tekst", "inna");
        reset();
        await waitFor(() => expect(saved().criteria).toEqual({ scope: "A", text: "start" }));
        expect(screen.getByLabelText("Tekst")).toHaveValue("start");
        expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledTimes(auto ? 1 : 0);
        if (auto) expect(repository.fetchItemsFromServerPOST).toHaveBeenCalledWith([saved().criteria]);
        expect(saved().storedObjects).toEqual(auto ? [{ id: 1 }] : []);
    });

    it("reset usuwa tekst bez wartości domyślnej", () => {
        render(<FilterPanel FilterBodyComponent={Fields} repository={makeRepositoryMock()} />);
        change("Tekst", "wpis");
        reset();
        expect(screen.getByLabelText("Tekst")).toHaveValue("");
        expect(saved().criteria.text).toBe("");
    });

    it("sekcje mają własne wyszukiwanie i reset również przy autoSearchOnReset", async () => {
        const repository = makeRepositoryMock();
        const sections = [{ id: "sekcja" }];
        const onSubmitSections = vi.fn().mockResolvedValue(sections);
        const onResetSections = vi.fn().mockReturnValue([]);
        context.sectionsFilterHandlers = { onSubmitSections, onResetSections };
        render(<FilterPanel FilterBodyComponent={Fields} repository={repository} autoSearchOnReset />);
        change("Tekst", "test");
        search();
        await waitFor(() => expect(context.setSections).toHaveBeenCalledWith(sections));
        expect(onSubmitSections).toHaveBeenCalledWith({ scope: "", text: "test" }, expect.any(Function));
        reset();
        expect(onResetSections).toHaveBeenCalledTimes(1);
        expect(context.setSections).toHaveBeenLastCalledWith([]);
        expect(repository.fetchItemsFromServerPOST).not.toHaveBeenCalled();
    });

    it("criteria-only zapisuje tylko kryteria mimo otrzymania treści", async () => {
        context.snapshotMode = "criteria-only";
        const rows = [{ id: 1, subject: "Prywatna treść" }];
        render(<FilterPanel FilterBodyComponent={Fields} repository={makeRepositoryMock(rows)} />);
        change("Tekst", "abc");
        search();
        await waitFor(() => expect(context.setObjects).toHaveBeenCalledWith(rows));
        expect(saved()).toEqual({ criteria: { text: "abc", scope: "" } });
    });

    it("po błędzie kończy ładowanie, ponowienie usuwa komunikat", async () => {
        const repository = makeRepositoryMock();
        repository.fetchItemsFromServerPOST.mockRejectedValueOnce(new Error("Brak połączenia"));
        render(<FilterPanel FilterBodyComponent={Fields} repository={repository} />);
        search();
        expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia");
        expect(screen.queryByRole("status", { hidden: true })).toBeNull();
        expect(context.setObjects).not.toHaveBeenCalled();
        search();
        await waitFor(() => expect(context.setObjects).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("przepełnienie pamięci pozostawia wyniki i pozwala wyszukać ponownie", async () => {
        render(<FilterPanel FilterBodyComponent={Fields} repository={makeRepositoryMock()} />);
        const write = vi.fn(sessionStorage.setItem.bind(sessionStorage)).mockImplementationOnce(() => {
            throw new DOMException("Limit", "QuotaExceededError");
        });
        vi.stubGlobal("sessionStorage", { getItem: sessionStorage.getItem.bind(sessionStorage), setItem: write });
        try {
            search();
            expect(await screen.findByRole("alert")).toHaveTextContent("Zbyt dużo wyników");
            expect(context.setObjects).toHaveBeenCalledWith([{ id: 1 }]);
            search();
            await waitFor(() => expect(context.setObjects).toHaveBeenCalledTimes(2));
            expect(saved().storedObjects).toEqual([{ id: 1 }]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    // N (commit 4a) – zachować B po odpowiedzi A. Integracja w FilterableTable.test.tsx.
    it("spóźniona odpowiedź poprzedniego zakresu zachowuje nowsze wyniki i snapshot", async () => {
        const repository = makeRepositoryMock([{ id: 2 }]);
        let finish!: (rows: { id: number }[]) => void;
        repository.fetchItemsFromServerPOST.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const panel = (scope: string) =>
            <FilterPanel FilterBodyComponent={Fields} repository={repository} fixedCriteria={{ scope }} />;
        const { rerender } = render(panel("A"));
        search();
        await screen.findByRole("status", { hidden: true });
        rerender(panel("B"));
        search();
        await waitFor(() => expect(context.setObjects).toHaveBeenCalledWith([{ id: 2 }]));
        expect(saved().criteria.scope).toBe("B");
        await act(async () => finish([{ id: 1 }]));
        expect(context.setObjects).toHaveBeenCalledTimes(1);
        expect(context.setObjects).toHaveBeenLastCalledWith([{ id: 2 }]);
        expect(saved().criteria.scope).toBe("B");
    });
});
