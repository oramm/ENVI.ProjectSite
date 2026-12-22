import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import { RowActionMenu } from "./FilterableTableRow";
import { repository, Item, items, mount, row, snapshot } from "./tests/table";
import { icon, submitModal } from "./tests/actions";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "../../Modals/GeneralModalButtons";
import { useFormContext } from "../../Modals/FormContext";

function Path() {
    return <span>{useLocation().pathname}</span>;
}

function NameField({ initialData }: { initialData?: Item }) {
    const { register } = useFormContext();
    return <input aria-label="Nazwa wpisu" defaultValue={initialData?.name} {...register("name")} />;
}
const select = () => fireEvent.click(screen.getByText("Wpis 2"));
const more = () => fireEvent.click(icon("ellipsis-vertical")!);

beforeEach(() => sessionStorage.clear());

describe("FilterableTableRow – akcje aktywnego wiersza", () => {
    it("podmienia repozytorium sekcji bez zmiany kolejności hooków", () => {
        const sectionRepository = repository();
        const menu = (section = false) => <RowActionMenu<Item> dataObject={items(1)[0]}
            sectionRepository={section ? sectionRepository : undefined} isDeletable={false}
            handleEditObject={vi.fn()} EditButtonComponent={({ modalProps }) =>
                <span>{modalProps.repository === sectionRepository ? "sekcja" : "tabela"}</span>} />;
        const view = render(menu());
        view.rerender(menu(true));
        expect(screen.getByText("sekcja")).toBeInTheDocument();
        view.rerender(menu());
        expect(screen.getByText("tabela")).toBeInTheDocument();
    });

    it("zapis A po wyborze B zachowuje wybór i menu B", async () => {
        let finish!: () => void;
        const { repo } = mount(items(1, 2), {
            EditButtonComponent: ({ modalProps }) => <button onClick={async () => {
                const saved = await repo.editItem(modalProps.initialData!);
                modalProps.onEdit(saved);
            }}>Zapisz</button>,
        });
        vi.spyOn(repo, "editItem").mockImplementation(() => new Promise(resolve => {
            finish = () => {
                const saved = { id: 1, name: "Po zapisie" };
                repo.replaceItemById(1, saved);
                repo.currentItems = [saved];
                resolve(saved);
            };
        }));
        fireEvent.click(screen.getByText("Wpis 1"));
        fireEvent.click(screen.getByText("Zapisz"));
        select();
        await act(async () => finish());
        expect(row("Po zapisie")).toBeInTheDocument();
        expect(row("Wpis 2")).toContainElement(screen.getByText("Zapisz"));
        expect(repo.currentItems).toEqual(items(2));
        expect(snapshot().activeRowId).toBe(2);
    });

    it.each([false, true])("odpowiedź A zachowuje edycję B (odrzucony snapshot: %s)", async blocked => {
        const records = items(1, 2);
        sessionStorage.setItem("filtersableTableSnapshot_lista", JSON.stringify({ criteria: {}, storedObjects: records }));
        const { repo } = mount(records, {
            EditButtonComponent: ({ modalProps }) => <GeneralEditModalButton<Item>
                modalProps={{ ...modalProps, repository: modalProps.repository!, ModalBodyComponent: NameField, modalTitle: "Edycja" }} />,
        });
        let finish!: (item: Item) => void;
        const transport = vi.spyOn(ToolsFetch, "fetchWithRetry")
            .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
            .mockResolvedValueOnce({ id: 2, name: "Po B" });
        async function edit(name: string) {
            fireEvent.click(icon("pencil")!);
            fireEvent.change(await screen.findByLabelText("Nazwa wpisu"), { target: { value: name } });
            const submit = await screen.findByRole("button", { name: /Zatwierdź/ });
            await waitFor(() => expect(submit).toBeEnabled());
            fireEvent.click(submit);
        }
        try {
            fireEvent.click(screen.getByText("Wpis 1"));
            await edit("Nowe A");
            await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
            expect(transport.mock.calls[0][0]).toMatch(/\/1$/);
            const rejected: boolean[] = [];
            const storage = sessionStorage;
            if (blocked) vi.stubGlobal("sessionStorage", {
                getItem: storage.getItem.bind(storage),
                setItem(key: string, value: string) {
                    if (key !== "filtersableTableSnapshot_lista") return storage.setItem(key, value);
                    rejected.push(!!JSON.parse(value).storedObjects);
                    throw new DOMException("Limit", "QuotaExceededError");
                },
            });
            select();
            if (blocked) expect(rejected).toEqual([true, false]);
            await act(async () => finish({ id: 1, name: "Po A" }));
            expect(row("Po A")).toBeInTheDocument();
            expect(row("Wpis 2")).toHaveClass("bg-primary");
            expect(icon("pencil", row("Wpis 2")!)).toBeInTheDocument();
            expect(snapshot().activeRowId).toBe(blocked ? 1 : 2);
            expect.soft(repo.currentItems).toEqual(items(2));
            await edit("Nowe B");
            await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
            const [url, options] = transport.mock.calls[1];
            expect(url).toMatch(/\/2$/);
            expect(options.method).toBe("PUT");
            expect(JSON.parse(String(options.body))).toMatchObject({ id: 2, name: "Nowe B" });
            expect(await screen.findByText("Po B")).toBeInTheDocument();
            expect(repo.items).toEqual([{ id: 1, name: "Po A" }, { id: 2, name: "Po B" }]);
        } finally {
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        }
    });

    it("dodaje wpis z formularza i publikuje odpowiedź repozytorium", async () => {
        const { repo } = mount(items(1), { AddNewButtonComponents: [({ modalProps }) =>
            <GeneralAddNewModalButton<Item> buttonProps={{ buttonCaption: "Nowy" }}
                modalProps={{ ...modalProps, repository: modalProps.repository!, ModalBodyComponent: NameField, modalTitle: "Dodawanie" }} />] });
        const add = vi.spyOn(repo, "addNewItem").mockImplementation(async () => {
            const added = { id: 2, name: "Nowy wpis" };
            repo.items.push(added);
            return added;
        });
        fireEvent.click(screen.getByText("Wpis 1"));
        fireEvent.click(screen.getByText("Nowy"));
        fireEvent.change(await screen.findByLabelText("Nazwa wpisu"), { target: { value: "Wpis" } });
        await submitModal();
        expect(add.mock.calls[0][0]).toMatchObject({ name: "Wpis" });
        fireEvent.click(screen.getByText("Nowy wpis"));
        expect(repo.currentItems[0]).toBe(repo.items[1]);
        expect(snapshot().storedObjects).toEqual(repo.items);
    });

    it("edytuje drugi wpis w portalu bez propagacji kliknięcia ani dwukliku i wyłącza edycję", async () => {
        const onRowClick = vi.fn();
        const { repo, update } = mount(items(1, 2), {
            selectedObjectRoute: "wpisy", onRowClick, RowActionMenuComponents: [Path],
            EditButtonComponent: ({ modalProps }) => <GeneralEditModalButton<Item>
                modalProps={{ ...modalProps, repository: modalProps.repository!, ModalBodyComponent: NameField, modalTitle: "Edycja" }} />,
        });
        const edit = vi.spyOn(repo, "editItem").mockImplementation(async () => {
            const edited = { id: 2, name: "Zapisany" };
            repo.items[1] = edited;
            repo.currentItems = [edited];
            return edited;
        });
        select();
        fireEvent.click(icon("pencil")!);
        const input = await screen.findByLabelText("Nazwa wpisu");
        expect(input).toHaveValue("Wpis 2");
        onRowClick.mockClear();
        fireEvent.click(input);
        fireEvent.doubleClick(input);
        expect(onRowClick).not.toHaveBeenCalled();
        expect(screen.getByText("/")).toBeInTheDocument();
        fireEvent.change(input, { target: { value: "Poprawiony" } });
        await submitModal();
        expect(edit.mock.calls[0][0]).toMatchObject({ id: 2, name: "Poprawiony" });
        expect(row("Zapisany")).toHaveClass("bg-primary");
        expect(icon("pencil")).toBeInTheDocument();
        update({ EditButtonComponent: undefined });
        expect(icon("pencil")).toBeNull();
    });

    it("przenosi menu między wierszami i zachowuje klasy legacy", () => {
        mount(items(1, 2), { RowActionMenuComponents: [({ dataObject }) => <span>Akcja {dataObject.id}</span>] });
        expect(screen.queryByText(/^Akcja/)).toBeNull();
        expect(row("Wpis 2")).toHaveClass("row-hover", "shadow-sm", "rounded");
        select();
        expect(row("Wpis 2")).toHaveClass("bg-primary", "border-start");
        expect(row("Wpis 2")).toContainElement(screen.getByText("Akcja 2"));
        fireEvent.click(screen.getByText("Wpis 1"));
        expect(screen.queryByText("Akcja 2")).toBeNull();
        expect(row("Wpis 1")).toContainElement(screen.getByText("Akcja 1"));
    });

    it.each([true, false])("isCopyable=%s niezależnie od zakazu usuwania", isCopyable => {
        mount(items(2), { isCopyable, isDeletable: false });
        expect(icon("copy")).toBeNull();
        select();
        expect(Boolean(icon("copy"))).toBe(isCopyable);
        expect(icon("ellipsis-vertical")).toBeNull();
        expect(icon("trash")).toBeNull();
    });

    it("usuwanie jest domyślnie dostępne dopiero po rozwinięciu i znika po zwinięciu", () => {
        mount(items(2));
        select();
        expect(icon("copy")).toBeNull();
        expect(icon("trash")).toBeNull();
        more();
        expect(icon("trash")).toBeInTheDocument();
        more();
        expect(icon("trash")).toBeNull();
    });

    it("ponownie sprawdza prawo usunięcia przy mutacji statusu i zmianie konfiguracji kopiowania", () => {
        const rows = items(2);
        const { update } = mount(rows, { isDeletable: item => item.status !== "Zamknięty" });
        select();
        more();
        expect(icon("trash")).toBeInTheDocument();
        rows[0].status = "Zamknięty";
        update({ externalUpdate: 1, isCopyable: true });
        expect(icon("trash")).toBeNull();
        expect(icon("ellipsis-vertical")).toBeNull();
        expect(icon("copy")).toBeInTheDocument();
    });

    it("kopiuje odświeżony obiekt po potwierdzeniu i dopisuje wynik", async () => {
        const { repo, update } = mount(items(2), { isCopyable: true });
        select();
        const fresh = { id: 2, name: "Aktualny" };
        repo.items = [fresh];
        update({ initialObjects: repo.items, externalUpdate: 1 });
        const copy = vi.spyOn(repo, "copyItem").mockImplementation(async () => {
            const added = items(3)[0];
            repo.items.push(added);
            return added;
        });
        fireEvent.click(icon("copy")!);
        expect(await screen.findByText("Kopiowanie Aktualny")).toBeInTheDocument();
        expect(copy).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Ok"));
        expect(await screen.findByText("Wpis 3")).toBeInTheDocument();
        expect(copy.mock.calls[0][0]).toBe(fresh);
        expect(screen.getByText("Znaleziono: 2 pozycji")).toBeInTheDocument();
        expect(snapshot().storedObjects).toEqual(repo.items);
    });

    it.each([false, true])("po usunięciu utrwala tylko istniejący wybór (zmiana w trakcie: %s)", async change => {
        let finish!: () => void;
        const pending = new Promise<void>(resolve => { finish = resolve; });
        const { repo } = mount(items(1, 2));
        const remove = vi.spyOn(repo, "deleteItemNodeJS").mockImplementation(async id => {
            await pending;
            const old = repo.items.find(item => item.id === id)!;
            repo.items = repo.items.filter(item => item.id !== id);
            repo.currentItems = [];
            return old;
        });
        select();
        more();
        fireEvent.click(icon("trash")!);
        expect(await screen.findByText("Usuwanie Wpis 2")).toBeInTheDocument();
        expect(remove).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText("Ok"));
        if (change) fireEvent.click(screen.getByText("Wpis 1"));
        await act(async () => finish());
        await screen.findByText("Znaleziono: 1 pozycji");
        expect(remove).toHaveBeenCalledWith(2);
        expect(screen.queryByText("Wpis 2")).toBeNull();
        expect(screen.getByText("Wpis 1")).toBeInTheDocument();
        expect(snapshot()).toMatchObject({ storedObjects: items(1), activeRowId: change ? 1 : 0 });
        expect(repo.currentItems).toEqual(change ? items(1) : []);
    });

    it("przekazuje edycji dane, repozytorium i trasę pobrania, po zapisie pokazuje nowy obiekt", () => {
        const rows = items(2);
        const edit = vi.fn();
        const { repo } = mount(rows, { shouldRetrieveDataBeforeEdit: true, specialRetrieveActionRoute: "szczegóły",
            EditButtonComponent: ({ modalProps }) => <button onClick={event => {
                event.stopPropagation();
                edit(modalProps);
                const next = { ...modalProps.initialData, name: "Zapisany" };
                repo.replaceItemById(next.id, next);
                modalProps.onEdit(next);
            }}>Zapisz</button> });
        const original = rows[0];
        select();
        fireEvent.click(screen.getByText("Zapisz"));
        expect(edit).toHaveBeenCalledWith(expect.objectContaining({
            repository: repo, initialData: original, shouldRetrieveDataBeforeEdit: true, specialRetrieveActionRoute: "szczegóły",
        }));
        expect(row("Zapisany")).toHaveClass("bg-primary");
        expect(snapshot().storedObjects[0].name).toBe("Zapisany");
    });

    it("po zmianie konfiguracji akcja używa nowego callbacku i rekordu", () => {
        const old = vi.fn();
        const next = vi.fn();
        const { repo, update } = mount(items(2), { RowActionMenuComponents: [() => <button onClick={old}>Akcja</button>] });
        select();
        repo.items = [{ id: 2, name: "Nowy" }];
        update({ externalUpdate: 1, initialObjects: repo.items, RowActionMenuComponents: [
            ({ dataObject }) => <button onClick={() => next(dataObject)}>Akcja</button>,
        ] });
        fireEvent.click(screen.getByText("Akcja"));
        expect(next.mock.calls[0][0]).toBe(repo.items[0]);
        expect(old).not.toHaveBeenCalled();
    });

    it.each([["wpisy", "/wpisy/2"], ["", "/"]])("dwuklik dla trasy „%s” prowadzi do %s", (route, path) => {
        mount(items(2), { selectedObjectRoute: route, RowActionMenuComponents: [Path] });
        select();
        fireEvent.doubleClick(screen.getByText("Wpis 2"));
        expect(screen.getByText(path)).toBeInTheDocument();
    });

    it.each(["legacy", "ps"] as const)("klik i dwuklik w portalu nie wybierają ponownie ani nie nawigują (%s)", async appearance => {
        const onRowClick = vi.fn();
        mount(items(2), { appearance, onRowClick, isCopyable: true, selectedObjectRoute: "wpisy", RowActionMenuComponents: [Path] });
        select();
        fireEvent.click(icon("copy")!);
        const title = await screen.findByText("Kopiowanie Wpis 2");
        onRowClick.mockClear();
        fireEvent.click(title);
        fireEvent.doubleClick(title);
        expect(onRowClick).not.toHaveBeenCalled();
        expect(screen.getByText("/")).toBeInTheDocument();
    });
});

describe("FilterableTableRow – wygląd", () => {
    it("domyślny i jawny legacy mają identyczny DOM, zmiana na ps odświeża wiersze", () => {
        const { update } = mount(items(1, 2, 3, 4, 5, 6));
        const legacy = row("Wpis 2")!.outerHTML;
        expect(row("Wpis 2")).toHaveClass("p-3", "shadow-sm", "bg-light", "row-hover");
        update({ appearance: "legacy" });
        expect(row("Wpis 2")!.outerHTML).toBe(legacy);
        update({ appearance: "ps" });
        expect(row("Wpis 1")).toHaveClass("tw-bg-ps-surface", "hover:tw-bg-ps-surface-hover");
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-subtle", "tw-py-ps-12", "tw-border-solid");
        select();
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected", "tw-border-l-ps-primary");
        for (const name of ["Wpis 1", "Wpis 2"]) {
            for (const cls of ["p-3", "shadow-sm", "bg-light", "bg-primary", "rounded", "mx-0", "row-hover"])
                expect(row(name)).not.toHaveClass(cls);
        }
        expect(row("Wpis 2")).not.toHaveClass("hover:tw-bg-ps-surface-hover");
    });

    it.each(["Enter", " "])("natywny wybór z klawiatury (%s) i link do szczegółów", key => {
        const onRowClick = vi.fn();
        mount(items(1, 2), { appearance: "ps", onRowClick, selectedObjectRoute: "wpisy", RowActionMenuComponents: [Path] });
        const button = screen.getByRole("button", { name: "Wybierz wiersz 2", pressed: false });
        expect(button).toBeInstanceOf(HTMLButtonElement);
        expect(button).toHaveAttribute("type", "button");
        expect(button).toHaveClass("focus-visible:tw-outline-ps-focus");
        button.focus();
        // jsdom nie generuje natywnego kliknięcia z klawisza.
        expect(fireEvent.keyDown(button, { key })).toBe(true);
        if (key === "Enter") fireEvent.click(button, { detail: 0 });
        expect(fireEvent.keyUp(button, { key })).toBe(true);
        if (key === " ") fireEvent.click(button, { detail: 0 });
        expect(button).toHaveFocus();
        expect(button).toHaveAttribute("aria-pressed", "true");
        const link = screen.getByRole("link", { name: "Szczegóły wiersza 2" });
        expect(link).toHaveAttribute("href", "/wpisy/2");
        fireEvent.click(link);
        expect(screen.getByText("/wpisy/2")).toBeInTheDocument();
        expect(onRowClick).toHaveBeenCalledTimes(1);
        expect(onRowClick).toHaveBeenCalledWith(items(2)[0]);
    });

    it("przekazuje ps do akcji i modali, ujawnia stan menu i blokuje edycję", () => {
        const onRowClick = vi.fn();
        const record = { ...items(2)[0], _gdFolderUrl: "/folder", _documentOpenUrl: "/dokument" };
        mount([record], { appearance: "ps", onRowClick, isCopyable: true,
            RowActionMenuComponents: [({ appearance }) => <span>Akcja {appearance}</span>],
            EditButtonComponent: ({ modalProps, buttonProps }) => <GeneralEditModalButton<Item>
                buttonProps={{ ...buttonProps, buttonIsDisabled: true }}
                modalProps={{ ...modalProps, repository: modalProps.repository!, ModalBodyComponent: NameField, modalTitle: "Edycja" }} />,
        });
        expect(screen.queryByRole("button", { name: "Kopiuj" })).toBeNull();
        select();
        for (const name of ["Folder na Dysku Google", "Dokument na Dysku Google"]) {
            expect(screen.getByRole("link", { name })).toHaveClass("focus-visible:tw-outline-ps-focus");
        }
        expect(screen.getByText("Akcja ps")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Kopiuj" })).toBeEnabled();
        const edit = screen.getByRole("button", { name: "Edytuj" });
        expect(edit).toBeDisabled();
        edit.click();
        expect(screen.queryByRole("dialog")).toBeNull();
        const toggle = screen.getByRole("button", { name: "Więcej działań", expanded: false });
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("button", { name: "Usuń" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Usuń" })).toHaveClass("tw-text-ps-danger");
        expect(screen.getByRole("button", { name: "Usuń" })).not.toHaveClass("tw-text-ps-primary-outline");
        fireEvent.click(toggle);
        expect(screen.queryByRole("button", { name: "Usuń" })).toBeNull();
        expect(onRowClick).toHaveBeenCalledTimes(1);
    });
});
