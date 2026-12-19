import { confirmDelete, icon } from "./tests/actions";
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionNode } from "./Section";
import { useFilterableTableContext } from "./FilterableTableContext";
import { Item, items, mount, repository, row, snapshot } from "./tests/table";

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
const accordion = (id: number) => screen.getByText("Grupa " + id).closest("button");
const click = (text: string) => fireEvent.click(screen.getByText(text));

beforeEach(() => sessionStorage.clear());
afterEach(() => { vi.restoreAllMocks(); });

describe("Section – akordeon i wybór w drzewie", () => {
    it.each([true, false])("initialExpanded=%s ustawia stan nagłówka", initialExpanded => {
        mount([], { initialSections: [section(10, { isInAccordion: true, initialExpanded })] });
        expect(accordion(10)).toHaveAttribute("aria-expanded", String(initialExpanded));
    });

    it("globalnie zwija i rozwija również zagnieżdżone akordeony", () => {
        const child = section(11, { isInAccordion: true });
        mount([], { initialSections: [section(10, { isInAccordion: true, children: [child] })] });
        fireEvent.click(screen.getByTitle("Zwiń wszystko"));
        for (const id of [10, 11]) expect(accordion(id)).toHaveAttribute("aria-expanded", "false");
        fireEvent.click(screen.getByTitle("Rozwiń wszystko"));
        for (const id of [10, 11]) expect(accordion(id)).toHaveAttribute("aria-expanded", "true");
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
        expect(row("Wpis 1")).toHaveClass("bg-primary");
        click("Grupa 10");
        expect(header(11)).toHaveClass("state-hover");
        expect(row("Wpis 1")).toHaveClass("row-hover");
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
        expect(cells[0].closest(".row")).toHaveClass("row-hover");
        expect(cells[1].closest(".row")).toHaveClass("bg-primary");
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

    it("dodany liść jest od razu dostępny do wyboru w repozytorium", () => {
        const added = items(3)[0];
        const node = section(10, { leaves: [], AddNewButtonComponent: ({ modalProps }) =>
            <button onClick={() => modalProps.onAddNew(added)}>Dodaj</button> });
        const { repo } = mount([], { initialSections: [node] });
        click("Grupa 10");
        click("Dodaj");
        click("Wpis 3");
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

    // znany stan, do decyzji – porównanie ID kieruje edycję liścia do sekcji.
    it("przy zbieżnym ID edycja liścia zmienia dane nagłówka i pozostawia stary liść", () => {
        const editHandler = vi.fn();
        const rows = items(1);
        mount(rows, { initialSections: [section(1, { leaves: rows, editHandler })],
            EditButtonComponent: ({ modalProps }) =>
                <button onClick={() => modalProps.onEdit({ id: 1, name: "Zmiana" })}>Edytuj</button> });
        click("Wpis 1");
        click("Edytuj");
        expect(editHandler.mock.calls[0][0].dataItem).toEqual({ id: 1, name: "Zmiana" });
        expect(screen.getByText("Wpis 1")).toBeInTheDocument();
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
        expect(refresh).toHaveBeenCalledWith({ text: "abc" });
        expect(accordion(10)).toHaveAttribute("aria-expanded", "true");
        expect(row("Po zmianie")).toHaveClass("bg-primary");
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
