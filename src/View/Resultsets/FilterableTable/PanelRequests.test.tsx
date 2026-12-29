import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { useFormContext } from "../../Modals/FormContext";
import { ProjectSelector } from "../../Modals/CommonFormComponents/BussinesObjectSelectors";
import { isolateRepositories, items, mount, repository, snapshot } from "./tests/table";
import { confirmDelete } from "./tests/actions";
import { FilterPanel } from "./FilterPanel";
import { FilterableTableContext } from "./FilterableTableContext";
import { skillsDictionaryRepository as skills } from "../../../Admin/SkillsDictionary/SkillsDictionaryController";
import { softwareLicensesRepository as licenses } from "../../../Admin/SoftwareLicenses/SoftwareLicensesController";
import { CorrespondenceRepository } from "../../../Correspondence/correspondenceApi";

function Fields() {
    return <input aria-label="Fraza" {...useFormContext().register("text")} />;
}
const search = (value: string) => {
    fireEvent.change(screen.getByLabelText("Fraza"), { target: { value } });
    fireEvent.click(screen.getByText("Szukaj"));
};

beforeEach(() => {
    sessionStorage.clear();
    return isolateRepositories(skills, licenses);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); });

it("refreshToken zachowuje pole, fokus, szkic i wybór, odświeża obiekt, usuwa brakujący wybór", async () => {
    const { repo, update } = mount([], { FilterBodyComponent: Fields, refreshToken: 0, fixedCriteria: { project: 7 } });
    const updated = { id: 2, name: "Po zmianie" };
    const fetch = vi.spyOn(repo, "fetchItemsFromServerPOST").mockResolvedValueOnce(items(1, 2))
        .mockResolvedValueOnce([updated]).mockResolvedValueOnce(items(3));
    search("A");
    fireEvent.click(await screen.findByText("Wpis 2"));
    const field = screen.getByLabelText("Fraza");
    field.focus();
    fireEvent.change(field, { target: { value: "szkic" } });
    update({ refreshToken: 1 });
    expect((await screen.findByText(updated.name)).closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    expect(screen.getByLabelText("Fraza")).toBe(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue("szkic");
    expect(repo.currentItems[0]).toBe(updated);
    expect(snapshot()).toMatchObject({ criteria: { text: "A", project: 7 }, storedObjects: [updated], activeRowId: 2 });
    update({ refreshToken: 1 });
    update({ refreshToken: 2 });
    await screen.findByText("Wpis 3");
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenLastCalledWith([{ text: "A", project: 7 }]);
    expect(repo.currentItems).toEqual([]);
    expect(snapshot().activeRowId).toBeUndefined();
});

it("refreshToken po błędzie i resecie korzysta z ostatniego wyniku także bez trwałego zapisu", async () => {
    const { repo, update } = mount([], { FilterBodyComponent: Fields, refreshToken: 4, snapshotMode: "criteria-only" });
    const fetch = vi.spyOn(repo, "fetchItemsFromServerPOST").mockResolvedValueOnce(items(1))
        .mockRejectedValueOnce(new Error("Błąd B")).mockResolvedValueOnce(items(2));
    limitSnapshot(0);
    search("A");
    await screen.findByText("Wpis 1");
    vi.unstubAllGlobals();
    search("B");
    await screen.findByText("Błąd B");
    fireEvent.click(screen.getByText("Wyczyść"));
    update({ refreshToken: 5 });
    await screen.findByText("Wpis 2");
    expect(fetch).toHaveBeenLastCalledWith([{ text: "A" }]);
    expect(screen.getByLabelText("Fraza")).toHaveValue("");
    expect(snapshot().criteria.text).toBe("A");
    expect(snapshot().storedObjects).toBeUndefined();
});

it.each(["wyszukanie", "zakres", "reset", "odświeżenie"])("refreshToken ignoruje spóźnioną odpowiedź – %s", async mode => {
    const { repo, update } = mount([], { FilterBodyComponent: Fields, refreshToken: 0 });
    let finish!: () => void;
    const fetch = vi.spyOn(repo, "fetchItemsFromServerPOST")
        .mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(items(1)); }))
        .mockResolvedValue(items(2));
    expect(fetch).not.toHaveBeenCalled();
    update({ refreshToken: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
    if (mode === "zakres") update({ refreshToken: 2, snapshotScope: "inny" });
    else if (mode === "reset") fireEvent.click(screen.getByText("Wyczyść"));
    else {
        if (mode === "wyszukanie") search("B");
        else update({ refreshToken: 2 });
        await screen.findByText("Wpis 2");
    }
    const saved = snapshot();
    await act(async () => finish());
    expect(screen.queryByText("Wpis 1")).toBeNull();
    expect(repo.items).toEqual(mode === "zakres" || mode === "reset" ? [] : items(2));
    expect(snapshot()).toEqual(saved);
});

it.each([items(2), []].map(rows => ({ rows })))("dane rodzica $rows unieważniają odświeżenie", async ({ rows }) => {
    const { repo, update } = mount([], { FilterBodyComponent: Fields, refreshToken: 0 });
    let finish!: () => void;
    vi.spyOn(repo, "fetchItemsFromServerPOST").mockImplementationOnce(() =>
        new Promise(resolve => { finish = () => resolve(items(1)); }));
    update({ refreshToken: 1 });
    expect(document.querySelector(".ui-spinner")).toBeTruthy();
    update({ refreshToken: 1, initialObjects: rows, externalUpdate: 1 });
    const spinner = document.querySelector(".ui-spinner");
    await act(async () => finish());
    expect(repo.items).toEqual(rows);
    expect(snapshot().storedObjects).toEqual(rows);
    expect(screen.queryByText("Wpis 1")).toBeNull();
    expect(spinner).toBeNull();
});

it.each(["PUT", "DELETE"])("spóźniony POST po %s powtarza wyszukanie i zachowuje wybór B", async method => {
    const edited = { id: 1, name: "Po zapisie" };
    const saved = method === "PUT" ? [edited, ...items(2)] : items(2);
    const order: string[] = [];
    let finishRead!: () => void;
    let finishWrite!: () => void;
    const write = new Promise<void>(resolve => { finishWrite = resolve; });
    const read = new Promise<void>(resolve => { finishRead = resolve; });
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementation(async (_, options) => {
        order.push(options.method!);
        if (options.method === "PUT") {
            await write;
            return edited;
        }
        if (order.length > 1) return [...saved, ...items(3)];
        await read;
        return items(1, 2);
    });
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
        order.push(options.method);
        await write;
        return Response.json({});
    }));
    const { repo } = mount(items(1, 2), {
        FilterBodyComponent: Fields,
        EditButtonComponent: ({ modalProps }) => <button onClick={async () => {
            const result = await modalProps.repository!.editItem(edited);
            modalProps.onEdit(result);
        }}>Zapisz A</button>,
    });
    search("fraza");
    await waitFor(() => expect(order).toEqual(["POST"]));
    fireEvent.click(screen.getByText("Wpis 1"));
    if (method === "PUT") fireEvent.click(screen.getByText("Zapisz A"));
    else await confirmDelete();
    await waitFor(() => expect(order).toEqual(["POST", method]));
    fireEvent.click(screen.getByText("Wpis 2"));
    await act(async () => finishWrite());
    expect(repo.items).toEqual(saved);
    expect(repo.currentItems).toEqual(items(2));
    await act(async () => finishRead());
    expect(screen.queryByText("Wpis 1")).toBeNull();
    expect(order).toEqual(["POST", method, "POST"]);
    expect(transport.mock.calls[transport.mock.calls.length - 1][1].body).toBe(transport.mock.calls[0][1].body);
    expect(repo.items).toEqual([...saved, ...items(3)]);
    expect(repo.currentItems).toEqual(items(2));
    expect(snapshot()).toMatchObject({ criteria: { text: "fraza" }, activeRowId: 2, storedObjects: repo.items });
});

it("spinner i publikacja wyników nie renderują ponownie pól z podpowiedziami", async () => {
    const renders = vi.fn();
    function SearchFields() {
        const { register, watch, formState: { errors } } = useFormContext();
        return <>
            <input aria-label="Fraza" {...register("text", { required: true })} />
            {errors.text && <span>Podaj frazę</span>}
            <span>Fraza: {watch("text") || "brak"}</span>
            <React.Profiler id="project" onRender={renders}>
                <ProjectSelector showValidationInfo={false} />
            </React.Profiler>
        </>;
    }
    let finish!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementationOnce(() => new Promise(resolve => {
        finish = () => resolve(items(...Array.from({ length: 100 }, (_, i) => i + 1)));
    }));
    mount([], { FilterBodyComponent: SearchFields });
    fireEvent.click(screen.getByText("Szukaj"));
    await screen.findByText("Podaj frazę");
    fireEvent.change(screen.getByLabelText("Fraza"), { target: { value: "abc" } });
    await screen.findByText("Fraza: abc");
    await waitFor(() => expect(screen.queryByText("Podaj frazę")).toBeNull());
    renders.mockClear();
    fireEvent.click(screen.getByText("Szukaj"));
    await screen.findByRole("status", { hidden: true });
    expect.soft(renders).not.toHaveBeenCalled();
    renders.mockClear();
    await act(async () => finish());
    expect(await screen.findByText("Wpis 100", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole("status", { hidden: true })).toBeNull();
    expect(renders).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Wyczyść"));
    expect(screen.getByText("Fraza: brak")).toBeInTheDocument();
});

it.each(["wynik", "błąd", "reset"])("jedna lista ignoruje starsze żądanie – %s", async mode => {
    let finish!: () => void;
    let newer!: () => void;
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    vi.spyOn(ToolsFetch, "fetchWithRetry")
        .mockImplementationOnce(() => new Promise((resolve, reject) => {
            finish = () => mode === "błąd" ? reject(new Error("Stary błąd")) : resolve(items(1));
        }))
        .mockImplementationOnce(() => new Promise(resolve => { newer = () => resolve(items(2)); }));
    const { repo } = mount([], { FilterBodyComponent: Fields });
    search("a");
    await waitFor(() => expect(finish).toBeDefined());
    if (mode === "reset") fireEvent.click(screen.getByText("Wyczyść"));
    else {
        search("b");
        await waitFor(() => expect(newer).toBeDefined());
        if (mode === "wynik") await act(async () => newer());
    }
    await act(async () => finish());
    if (mode === "błąd") {
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.getByRole("status", { hidden: true })).toBeInTheDocument();
        await act(async () => newer());
    }
    expect(screen.queryByRole("status", { hidden: true })).toBeNull();
    expect(repo.items).toEqual(mode === "reset" ? [] : items(2));
    expect(snapshot().criteria.text).toBe(mode === "reset" ? "" : "b");
});

it.each([true, false])("samodzielny panel porównuje zakresy (ta sama kolejność tablicy: %s)", async same => {
    const repo = repository();
    const setObjects = vi.fn();
    const panel = (nested: object) => <FilterableTableContext.Consumer>{context =>
        <FilterableTableContext.Provider value={{ ...context, id: "panel", setObjects }}>
            <FilterPanel repository={repo} FilterBodyComponent={Fields} fixedCriteria={{ nested }} />
        </FilterableTableContext.Provider>
    }</FilterableTableContext.Consumer>;
    let finish!: () => void;
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockImplementationOnce(() => new Promise(resolve => {
        finish = () => resolve(items(3));
    })).mockResolvedValue(items(4));
    const view = render(panel({ ids: [2, 1], date: new Date(0) }));
    search("abc");
    await waitFor(() => expect(finish).toBeDefined());
    view.rerender(panel({ date: new Date(0).toISOString(), ids: same ? [2, 1] : [1, 2] }));
    if (!same) {
        search("xyz");
        await waitFor(() => expect(setObjects).toHaveBeenCalledWith(items(4)));
    }
    await act(async () => finish());
    const expected = items(same ? 3 : 4);
    expect(setObjects).toHaveBeenCalledTimes(1);
    expect(setObjects).toHaveBeenCalledWith(expected);
    expect(repo.items).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem(repo.name)!).items).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem("filtersableTableSnapshot_panel")!).storedObjects).toEqual(expected);
});

it("dodawanie przez repozytorium nie modyfikuje zamrożonych danych rodzica", async () => {
    const rows = items(1);
    Object.freeze(rows);
    const { repo } = mount(rows);
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(items(2)[0]);
    vi.spyOn(ToolsFetch, "sendClientErrorReport").mockResolvedValue(undefined);
    await repo.addNewItem({ name: "Wpis 2" });
    expect(repo.items[0]).toBe(rows[0]);
    expect(repo.items).toEqual(items(1, 2));
    expect(rows).toHaveLength(1);
});

it.each(["panel", "load"])("mapowanie słownika, licencji i poczty – %s", async mode => {
    const mail = new CorrespondenceRepository();
    const criteria = { _project: { ourId: " P " }, searchText: " abc ", ignored: true };
    const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValueOnce([{ id: 1, name: "CAD" }])
        .mockResolvedValueOnce([{ id: 3, subject: "Treść" }]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ id: 2, product: "CAD", licenseKey: "test" }]))));
    for (const repo of [skills, licenses, mail]) {
        if (mode === "load") await repo.loadItemsFromServerPOST([criteria]);
        else {
            const view = mount([], { repository: repo as any, FilterBodyComponent: () => null,
                fixedCriteria: criteria, snapshotMode: "criteria-only" });
            fireEvent.click(screen.getByText("Szukaj"));
            await waitFor(() => expect(repo.items).toHaveLength(1));
            view.unmount();
        }
        expect(repo.currentItems).toEqual([]);
    }
    expect(skills.items[0].description).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(skills.name)!).items[0].description).toBeNull();
    expect(licenses.items[0].product).toBe("CAD");
    expect(licenses.items[0]).not.toHaveProperty("licenseKey");
    expect(JSON.parse(sessionStorage.getItem(licenses.name)!).items[0].product).toBe("CAD");
    expect(sessionStorage.getItem(licenses.name)).not.toContain("licenseKey");
    expect(mail.lastCriteria).toEqual({ projectOurId: "P", searchText: "abc" });
    expect(JSON.parse(String(transport.mock.calls[1][1].body)).orConditions).toEqual([mail.lastCriteria]);
    expect(mail.items[0].subject).toBe("Treść");
    expect(sessionStorage.getItem(mail.name)).toBeNull();
    expect(sessionStorage.getItem("filtersableTableSnapshot_lista") ?? "").not.toContain("Treść");
});

const key = "filtersableTableSnapshot_lista";

function limitSnapshot(limit: number) {
    const write = sessionStorage.setItem.bind(sessionStorage);
    vi.stubGlobal("sessionStorage", {
        getItem: sessionStorage.getItem.bind(sessionStorage),
        setItem(name: string, value: string) {
            if (name === key && value.length > limit) throw new DOMException("Limit", "QuotaExceededError");
            write(name, value);
        },
    });
}

it("limit mieści jeden zakres, poprzedni nie obciąża zapisu", async () => {
    const rows = [{ id: 1, name: "x".repeat(300) }];
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(rows);
    limitSnapshot(550);
    const { update } = mount([], { FilterBodyComponent: Fields, snapshotScope: "A" });
    search("a");
    await waitFor(() => expect(snapshot()?.criteria.text).toBe("a"));
    update({ snapshotScope: "B" });
    search("b");
    await screen.findByText(rows[0].name);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(snapshot().criteria.text).toBe("b");
    expect(snapshot().storedObjects).toEqual(rows);
});

it("po przekroczeniu limitu ostrzega i pamięta kryteria oraz wybór bez wyników", async () => {
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue([{ id: 1, name: "x".repeat(500) }]);
    mount(items(1), { FilterBodyComponent: Fields });
    fireEvent.click(screen.getByText("Wpis 1"));
    limitSnapshot(250);
    search("nowe");
    expect(await screen.findByRole("alert")).toHaveTextContent("Zbyt dużo wyników");
    expect(snapshot()).toMatchObject({ criteria: { text: "nowe" }, activeRowId: 1 });
    expect(snapshot().storedObjects).toBeUndefined();
});

it("błąd obu zapisów zachowuje ostatni udany wpis także w pamięci tabeli", async () => {
    const old = { criteria: { text: "stare" }, storedObjects: items(1), activeRowId: 1 };
    sessionStorage.setItem(key, JSON.stringify(old));
    vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(items(2));
    const options = { initialObjects: undefined, FilterBodyComponent: Fields };
    const { repo, unmount } = mount([], {
        ...options,
        EditButtonComponent: ({ modalProps }) => <button onClick={() => modalProps.onEdit?.(repo.items[0])}>Zapisz B</button>,
    });
    expect(screen.getByText("Wpis 1").closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    limitSnapshot(0);
    search("nowe");
    await screen.findByRole("alert");
    expect(snapshot()).toEqual(old);
    vi.unstubAllGlobals();
    fireEvent.click(screen.getByText("Wpis 2"));
    expect(snapshot().criteria.text).toBe("stare");
    repo.items[0].name = "Po edycji B";
    fireEvent.click(screen.getByText("Zapisz B"));
    unmount();
    mount([], options);
    expect(screen.getByLabelText("Fraza")).toHaveValue("nowe");
    expect(screen.getByText("Po edycji B").closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
});

it("przy odświeżeniu przez rodzica ostrzega o ograniczeniu zapisu i zachowuje wybór", async () => {
    const { update } = mount(items(1));
    fireEvent.click(screen.getByText("Wpis 1"));
    limitSnapshot(250);
    update({ initialObjects: [{ id: 1, name: "x".repeat(500) }], externalUpdate: 1 });
    expect(screen.getByRole("alert")).toHaveTextContent("Zbyt dużo wyników");
    expect(snapshot().activeRowId).toBe(1);
    expect(snapshot().storedObjects).toBeUndefined();
});
