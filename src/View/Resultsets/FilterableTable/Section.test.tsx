import { confirmDelete, icon } from "./tests/actions";
import React from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionNode } from "./Section";
import { useFilterableTableContext } from "./FilterableTableContext";
import { Case } from "../../../../Typings/bussinesTypes";
import ToolsFetch from "../../../React/Tools/ToolsFetch";
import MainSetup from "../../../React/MainSetupReact";
import CaseInlineStatusDropdown from "../../../TasksGlobal/CaseInlineStatusDropdown";
import { casesRepository } from "../../../TasksGlobal/TasksGlobalController";
import { isolateRepositories, Item, items, mount, repository, row, snapshot } from "./tests/table";

function section(id: number, options: Partial<SectionNode<Item>> = {}): SectionNode<Item> {
    return {
        id: "s" + id, level: 1, type: "case", dataItem: { id }, title: <span>Grupa {id}</span>,
        repository: repository(), children: [], ...options,
    };
}

function Refresh() {
    const { refreshSectionsAfterMutation } = useFilterableTableContext<Item>();
    return <button onClick={event => {
        event.stopPropagation();
        void refreshSectionsAfterMutation();
    }}>Odśwież</button>;
}

const header = (id: number) => screen.getByText("Grupa " + id).closest(".section-header");
const accordion = (id: number) => header(id)!.querySelector("button[aria-expanded]")!;
const click = (text: string) => fireEvent.click(screen.getByText(text));

beforeEach(() => sessionStorage.clear());
afterEach(() => { vi.restoreAllMocks(); });

describe("Section – akordeon i wybór w drzewie", () => {
    it.each([true, false])("akcja kamienia czeka na wynik odczytu rodzica – %s", async ok => {
        let finish!: (value: boolean) => void;
        const result = vi.fn();
        function Action() {
            const { refreshSectionsAfterMutation } = useFilterableTableContext();
            return <button onClick={() => refreshSectionsAfterMutation().then(result)}>Przypnij</button>;
        }
        mount([], {
            initialSections: [section(10, { title: <Action /> })],
            sectionsFilterHandlers: {
                onSubmitSections: vi.fn(), onResetSections: vi.fn(),
                onRefreshSections: () => new Promise((resolve, reject) => {
                    finish = success => success ? resolve([]) : reject(new Error("offline"));
                }),
            },
        });
        click("Przypnij");
        await waitFor(() => expect(finish).toBeDefined());
        expect(result).not.toHaveBeenCalled();
        finish(ok);
        await waitFor(() => expect(result).toHaveBeenCalledExactlyOnceWith(ok));
    });

    it.each([true, false])("initialExpanded=%s ustawia stan nagłówka", initialExpanded => {
        mount([], { initialSections: [section(10, { isInAccordion: true, initialExpanded })] });
        expect(accordion(10)).toHaveAttribute("aria-expanded", String(initialExpanded));
    });

    it("puste drzewo nie odtwarza płaskich wyników, także po externalUpdate", () => {
        sessionStorage.setItem("filtersableTableSnapshot_lista", JSON.stringify({
            criteria: {}, storedObjects: items(9), activeRowId: 9,
        }));
        const { repo, update } = mount([], { initialObjects: undefined, initialSections: [] });
        expect(screen.queryByText("Wpis 9")).toBeNull();
        expect(repo.items).toEqual([]);
        update({ initialSections: [section(10, { leaves: items(1) })], externalUpdate: 1 });
        click("Wpis 1");
        update({ initialSections: [], externalUpdate: 2 });
        expect(screen.queryByText(/^Wpis/)).toBeNull();
        expect(repo.currentItems).toEqual([]);
        expect(snapshot().activeRowId).toBe(0);
    });

    it("globalnie zwija i rozwija również zagnieżdżone akordeony", () => {
        const child = section(11, { isInAccordion: true });
        mount([], { initialSections: [section(10, { isInAccordion: true, children: [child] })] });
        fireEvent.click(screen.getByTitle("Zwiń wszystko"));
        for (const id of [10, 11]) expect(accordion(id)).toHaveAttribute("aria-expanded", "false");
        fireEvent.click(screen.getByTitle("Rozwiń wszystko"));
        for (const id of [10, 11]) expect(accordion(id)).toHaveAttribute("aria-expanded", "true");
    });

    it("klik w przycisk nagłówka zaznacza sekcję, ale jej nie zwija", () => {
        const node = section(10, { isInAccordion: true, title: <span>Grupa 10 <button>Status</button></span> });
        mount([], { initialSections: [node] });
        const toggle = document.querySelector(".section-header button[aria-expanded]")!;
        click("Status");
        expect(node.repository.currentItems).toEqual([node.dataItem]);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        fireEvent.click(document.querySelector(".section-header")!);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
    });

    it("okno otwarte z nagłówka: klik i dwuklik w jego polu nie ruszają sekcji ani ekranu", () => {
        let address = "";
        const Address = () => { address = useLocation().pathname; return null; };
        const node = section(10, { isInAccordion: true, selectedObjectRoute: "/contract/",
            title: <span>Grupa 10 <Address />{createPortal(<input aria-label="Nazwa" />, document.body)}</span> });
        mount([], { initialSections: [node] });
        fireEvent.click(screen.getByLabelText("Nazwa"));
        fireEvent.doubleClick(screen.getByLabelText("Nazwa"));
        expect(node.repository.currentItems).toEqual([]);
        expect(address).toBe("/");
        fireEvent.doubleClick(header(10)!);
        expect(address).toBe("/contract/10");
    });

    it("lokalne zwijanie dzieci nie zmienia sąsiedniej gałęzi", () => {
        const child = section(11, { isInAccordion: true });
        mount([], { initialSections: [section(10, { children: [child] }), section(20, { isInAccordion: true })] });
        click("Grupa 10");
        fireEvent.click(screen.getByTitle("Zwiń dzieci"));
        expect(accordion(11)).toHaveAttribute("aria-expanded", "false");
        expect(accordion(20)).toHaveAttribute("aria-expanded", "true");
        fireEvent.click(screen.getByTitle("Rozwiń dzieci"));
        expect(accordion(11)).toHaveAttribute("aria-expanded", "true");
    });

    it("liść podświetla ścieżkę bez menu, klik nagłówka odznacza liść", () => {
        const rows = items(1);
        const child = section(11, { leaves: rows, rowActionMenuComponents: [() => <span>Menu sekcji</span>] });
        mount(rows, { initialSections: [section(10, { children: [child] })] });
        click("Grupa 11");
        expect(screen.getByText("Menu sekcji")).toBeInTheDocument();
        click("Wpis 1");
        expect(header(10)).toHaveClass("state-active");
        expect(header(11)).toHaveClass("state-active");
        expect(screen.queryByText("Menu sekcji")).toBeNull();
        expect(row("Wpis 1")).toHaveClass("tw-bg-ps-surface-selected");
        click("Grupa 10");
        expect(header(11)).toHaveClass("state-hover");
        expect(row("Wpis 1")).toHaveClass("hover:tw-bg-ps-surface-hover");
        expect(snapshot().activeRowId).toBe(0);
    });

    it("zaznacza tylko kliknięte wystąpienie liścia i odtwarza je po powrocie", () => {
        const rows = items(1);
        const initialSections = [10, 20].map(id => section(id, { leaves: rows }));
        const first = mount(rows, { initialSections });
        fireEvent.click(screen.getAllByText("Wpis 1")[1]);
        expect(snapshot().activeRowSectionId).toBe("s20");
        first.unmount();
        mount(rows, { initialSections });
        const cells = screen.getAllByText("Wpis 1");
        expect(cells[0].closest(".ui-row")).toHaveClass("hover:tw-bg-ps-surface-hover");
        expect(cells[1].closest(".ui-row")).toHaveClass("tw-bg-ps-surface-selected");
    });

    it("usuwa oba wystąpienia zadania przez repozytorium liści, bez prawa usuwania grup", async () => {
        const rows = items(1, 2);
        const groups = [10, 20].map(id => section(id, { leaves: id === 10 ? rows : [rows[0]] }));
        const { repo } = mount(rows, { initialSections: groups });
        const remove = vi.spyOn(repo, "deleteItemNodeJS").mockImplementation(async () => {
            repo.items = [rows[1]];
            repo.currentItems = [];
            return rows[0];
        });
        click("Grupa 20");
        expect(icon("ellipsis")).toBeNull();
        fireEvent.click(screen.getAllByText("Wpis 1")[1]);
        expect(header(20)).toHaveClass("state-active");
        expect(header(10)).toHaveClass("state-hover");
        expect(repo.currentItems[0]).toBe(rows[0]);
        await confirmDelete();
        await waitFor(() => expect(screen.queryAllByText("Wpis 1")).toHaveLength(0));
        expect(remove).toHaveBeenCalledExactlyOnceWith(1);
        expect(row("Wpis 2")).toBeInTheDocument();
        expect(groups[1].repository.currentItems[0]).toBe(groups[1].dataItem);
    });

    it("po zablokowaniu liści nadal usuwa wskazaną sekcję jej własnym repozytorium", async () => {
        const rows = items(1);
        const group = section(10, { leaves: rows, isDeletable: true });
        const remove = vi.spyOn(group.repository, "deleteItemNodeJS").mockResolvedValue(group.dataItem);
        const { repo } = mount(rows, { initialSections: [group, section(20)], isDeletable: false });
        click("Wpis 1");
        expect(icon("ellipsis-vertical")).toBeNull();
        click("Grupa 10");
        await confirmDelete();
        await waitFor(() => expect(screen.queryByText("Grupa 10")).toBeNull());
        expect(remove).toHaveBeenCalledExactlyOnceWith(10);
        expect(header(20)).toBeInTheDocument();
        expect(repo.items).toEqual(rows);
    });

    it("dodany liść jest dostępny do wyboru po odświeżeniu drzewa", async () => {
        const added = items(3)[0];
        const node = section(10, { leaves: [], AddNewButtonComponent: ({ modalProps }) =>
            <button onClick={() => modalProps.onAddNew(added)}>Dodaj</button> });
        const { repo } = mount([], { initialSections: [node], sectionsFilterHandlers: {
            onSubmitSections: vi.fn(), onResetSections: vi.fn(),
            onRefreshSections: async () => [{ ...node, leaves: [added] }],
        } });
        click("Grupa 10");
        click("Dodaj");
        fireEvent.click(await screen.findByText("Wpis 3"));
        expect(repo.items).toEqual([added]);
        expect(repo.currentItems[0]).toBe(added);
    });

    it("edycja nagłówka używa repozytorium sekcji", () => {
        const node = section(10, { EditButtonComponent: ({ modalProps }) =>
            <span>{modalProps.repository === node.repository ? "Repo sekcji" : "Inne repo"}</span> });
        const { repo } = mount([], { initialSections: [node] });
        click("Grupa 10");
        expect(screen.getByText("Repo sekcji")).toBeInTheDocument();
        expect(node.repository.currentItems[0]).toBe(node.dataItem);
        expect(repo.currentItems).toEqual([]);
    });

    it("CaseInlineStatusDropdown zapisuje status drugiej sprawy i odświeża jej sekcję", async () => {
        vi.spyOn(window, "scrollTo").mockImplementation(() => {});
        const restore = isolateRepositories(casesRepository);
        try {
            const cases = [10, 20].map(id => ({ id, status: "W trakcie" } as Case));
            casesRepository.items = cases;
            const tree = () => casesRepository.items.map(item => section(item.id, {
                dataItem: item, repository: casesRepository,
                title: <><span>Grupa {item.id}</span><CaseInlineStatusDropdown caseItem={item} /></>,
                leaves: [{ id: item.id + 1, name: item.id + " " + item.status }],
            }));
            const refresh = vi.fn(async () => tree());
            const saved = { ...cases[1], status: "Zamknięta" };
            const transport = vi.spyOn(ToolsFetch, "fetchWithRetry").mockResolvedValue(saved);
            mount([], { initialSections: tree(), sectionsFilterHandlers: {
                onRefreshSections: refresh, onSubmitSections: vi.fn(), onResetSections: vi.fn(),
            } });
            const group = (id: number) => within(header(id) as HTMLElement);
            fireEvent.click(group(20).getByText("W trakcie"));
            fireEvent.click(await group(20).findByText("Zamknięta"));
            await screen.findByText("20 Zamknięta");
            expect(transport).toHaveBeenCalledTimes(1);
            const [[url, options]] = transport.mock.calls;
            expect(url).toBe(MainSetup.serverUrl + "case/20");
            expect(options.method).toBe("PUT");
            expect(JSON.parse(String(options.body))).toMatchObject({ id: 20, status: saved.status, _fieldsToUpdate: ["status"] });
            expect(refresh).toHaveBeenCalledTimes(1);
            expect(cases[1].status).toBe(saved.status);
            expect(casesRepository.items[1]).toBe(saved);
            expect(group(20).getByText("Zamknięta", { selector: ".ui-badge" })).toBeVisible();
            expect(group(10).getByText("W trakcie")).toBeVisible();
            expect(row("10 W trakcie")).toBeInTheDocument();
        } finally {
            restore();
        }
    });

    it("po zmianie wyboru podczas odświeżenia zachowuje menu i pozycję B", async () => {
        vi.spyOn(window, "scrollTo").mockImplementation(() => {});
        const b = section(20, { leaves: items(2) });
        let finish!: (nodes: SectionNode<Item>[]) => void;
        const { repo } = mount([], {
            initialSections: [section(10, { leaves: items(1) }), b],
            RowActionMenuComponents: [Refresh],
            sectionsFilterHandlers: { onSubmitSections: vi.fn(), onResetSections: vi.fn(),
                onRefreshSections: () => new Promise(resolve => { finish = resolve; }) },
        });
        click("Wpis 1");
        click("Odśwież");
        click("Wpis 2");
        const rect = vi.spyOn(document.getElementById("s20")!, "getBoundingClientRect");
        finish([b]);
        await waitFor(() => expect(screen.queryByText("Grupa 10")).toBeNull());
        expect(row("Wpis 2")).toHaveClass("tw-bg-ps-surface-selected");
        expect(row("Wpis 2")).toContainElement(screen.getByText("Odśwież"));
        expect(repo.currentItems).toEqual(items(2));
        expect(rect).toHaveBeenCalled();
    });

    it("przy zbieżnym ID edycja zmienia tylko liść", () => {
        const editHandler = vi.fn();
        const rows = items(1);
        mount(rows, { initialSections: [section(1, { leaves: rows, editHandler })],
            EditButtonComponent: ({ modalProps }) =>
                <button onClick={() => modalProps.onEdit({ id: 1, name: "Zmiana" })}>Edytuj</button> });
        click("Wpis 1");
        click("Edytuj");
        expect(editHandler).not.toHaveBeenCalled();
        expect(row("Zmiana")).toHaveClass("tw-bg-ps-surface-selected");
        expect(header(1)).toBeInTheDocument();
    });

    it("odświeżenie zachowuje rozwinięcie, kryteria i koryguje pozycję względem nagłówka", async () => {
        const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
        sessionStorage.setItem("filtersableTableSnapshot_lista", JSON.stringify({ criteria: { text: "abc" } }));
        const rows = items(1);
        const node = section(10, { isInAccordion: true, initialExpanded: false, leaves: rows });
        const refresh = vi.fn().mockResolvedValue([{ ...node, leaves: [{ id: 1, name: "Po zmianie" }] }]);
        mount(rows, { initialSections: [node], RowActionMenuComponents: [Refresh],
            sectionsFilterHandlers: { onSubmitSections: vi.fn(), onResetSections: vi.fn(), onRefreshSections: refresh } });
        click("Grupa 10");
        click("Wpis 1");
        vi.spyOn(document.getElementById("s10")!, "getBoundingClientRect")
            .mockReturnValueOnce(new DOMRect(0, 40)).mockReturnValue(new DOMRect(0, 65));
        click("Odśwież");
        await screen.findByText("Po zmianie");
        expect(refresh).toHaveBeenCalledWith({ text: "abc" }, expect.any(Function));
        expect(accordion(10)).toHaveAttribute("aria-expanded", "true");
        expect(row("Po zmianie")).toHaveClass("tw-bg-ps-surface-selected");
        expect(scroll).toHaveBeenCalledWith(0, 25);
    });

    it("po zniknięciu sekcji odznacza liść i przenosi menu do najbliższego przodka", async () => {
        vi.spyOn(window, "scrollTo").mockImplementation(() => {});
        const rows = items(1);
        const root = section(10, { children: [section(11, { leaves: rows })],
            rowActionMenuComponents: [() => <span>Menu rodzica</span>] });
        const refresh = vi.fn().mockResolvedValue([{ ...root, children: [] }]);
        mount(rows, { initialSections: [root], RowActionMenuComponents: [Refresh],
            sectionsFilterHandlers: { onSubmitSections: vi.fn(), onResetSections: vi.fn(), onRefreshSections: refresh } });
        click("Wpis 1");
        click("Odśwież");
        await waitFor(() => expect(screen.queryByText("Grupa 11")).toBeNull());
        expect(screen.getByText("Menu rodzica")).toBeInTheDocument();
        expect(header(10)).toHaveClass("state-active");
        expect(snapshot().activeRowId).toBe(0);
    });
});
