import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { LetterSignedBadge } from "../../../Letters/Signing/LetterSignedBadge";
import { resetLetterSignaturesStore } from "../../../Letters/Signing/letterSignaturesStore";
import { SigningApi } from "../../../Signing/SigningApi";
import { useRowActions, useFilterableTableContext } from "./FilterableTableContext";
import { Item, items, mount, repository, row } from "./tests/table";
import { icon } from "./tests/actions";

beforeEach(() => sessionStorage.clear());

function observe() {
    let current!: ReturnType<typeof useFilterableTableContext<Item>>;
    function Probe() {
        current = useFilterableTableContext<Item>();
        return null;
    }
    return { Probe, context: () => current };
}

const click = (name: string) => fireEvent.click(screen.getByText(name));

it("publikuje mutację w miejscu wraz z uprawnieniami i zachowuje zaznaczenie", () => {
    const { Probe, context } = observe();
    const records = items(1, 2);
    const { repo } = mount(records, {
        tableStructure: [{ renderTdBody: item => <span>{item.status ?? item.name}</span> }],
        isDeletable: item => !item.status,
        RowActionMenuComponents: [Probe],
    });
    click("Wpis 1");
    const revision = context().dataRevision;
    fireEvent.click(icon("ellipsis-vertical")!);
    expect(icon("trash")).toBeTruthy();
    expect(context().dataRevision).toBe(revision);
    records[0].status = "Zamknięty";
    act(() => context().handleEditObject(records[0]));
    expect(row("Zamknięty")).toHaveClass("tw-bg-ps-surface-selected");
    expect(icon("trash")).toBeNull();
    expect(repo.items[0]).toBe(records[0]);
    expect(repo.currentItems[0]).toBe(records[0]);
    expect(context().dataRevision).toBe(revision! + 1);
});

it("zwiększa rewizję przy każdej publikacji, także tej samej tablicy, ale nie przy wyborze", () => {
    const { Probe, context } = observe();
    const records = items(1, 2);
    const { update } = mount(records, { RowActionMenuComponents: [Probe] });
    click("Wpis 1");
    let revision = context().dataRevision!;
    expect(revision).toBe(0);
    click("Wpis 2");
    expect(context().dataRevision).toBe(revision);
    for (const publish of [
        () => context().handleAddObject(records[0]),
        () => context().handleCopyObject(records[0]),
        () => context().handleDeleteObject(1),
        () => context().setObjects(records),
        () => context().setObjects(previous => previous),
        () => update({ externalUpdate: 1 }),
    ]) {
        act(publish);
        expect(context().dataRevision).toBe(++revision);
    }
});

it("tylko udane wyszukanie publikuje rewizję", async () => {
    const { Probe, context } = observe();
    const { repo } = mount(items(1), { FilterBodyComponent: () => null, RowActionMenuComponents: [Probe] });
    click("Wpis 1");
    vi.spyOn(repo, "fetchItemsFromServerPOST").mockRejectedValueOnce(new Error("Awaria"))
        .mockResolvedValueOnce(items(1, 2));
    click("Szukaj");
    await screen.findByText("Awaria");
    expect(context().dataRevision).toBe(0);
    click("Szukaj");
    await screen.findByText("Wpis 2");
    expect(context().dataRevision).toBe(1);
});

it("publikuje rewizję sekcji przy odświeżeniu drzewa", async () => {
    const { Probe, context } = observe();
    const tree = [{ id: "s", level: 1, type: "case" as const, title: <span>Grupa</span>,
        dataItem: { id: 8 }, repository: repository(), children: [], leaves: items(1) }];
    mount([], { initialSections: tree, RowActionMenuComponents: [Probe], sectionsFilterHandlers: {
        onRefreshSections: async () => [...tree], onSubmitSections: vi.fn(), onResetSections: vi.fn(),
    } });
    click("Wpis 1");
    const revision = context().dataRevision!;
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    try {
        await act(async () => { await context().refreshSectionsAfterMutation(); });
    } finally {
        scroll.mockRestore();
    }
    expect(context().dataRevision).toBe(revision + 1);
});

it("Profiler po wyszukaniu 536 rekordów rejestruje tylko zmienione wiersze", async () => {
    const records = items(...Array.from({ length: 536 }, (_, index) => index + 1));
    const rendered: string[] = [];
    function Cell({ item }: { item: Item }) {
        useRowActions<Item>();
        return <React.Profiler id={String(item.id)} onRender={id => rendered.push(id)}>
            <span>{item.name}</span>
        </React.Profiler>;
    }
    const { repo } = mount([], {
        FilterBodyComponent: () => null,
        tableStructure: [{ renderTdBody: item => <Cell item={item} /> }],
    });
    vi.spyOn(repo, "fetchItemsFromServerPOST").mockResolvedValue(records);
    click("Szukaj");
    // Szukanie tekstu po każdej porcji przegląda całą rosnącą listę i na obciążonym komputerze trwa dłużej niż jej rysowanie.
    await waitFor(() => { if (rendered.length < records.length) throw new Error("Lista jeszcze się uzupełnia"); }, { timeout: 20000 });
    expect(rendered.splice(0)).toEqual(records.map(item => String(item.id)));
    click("Wpis 2");
    const first = rendered.splice(0);
    click("Wpis 535");
    console.info("Profiler 536 | pierwszy wybór", first.length, "| A → B", rendered.length);
    expect(first).toEqual(["2"]);
    expect(rendered).toEqual(["2", "535"]);
    expect(row("Wpis 2")).toHaveClass("hover:tw-bg-ps-surface-hover");
    expect(row("Wpis 535")).toHaveClass("tw-bg-ps-surface-selected");
    expect(repo.currentItems).toEqual([records[534]]);
}, 30000);

it("zmiana uprawnień bez wymiany danych usuwa akcję z aktywnego wiersza", () => {
    const { update } = mount(items(1), {
        tableStructure: [{ objectAttributeToShow: "name" }], isDeletable: true,
    });
    click("Wpis 1");
    expect(icon("ellipsis-vertical")).toBeTruthy();
    update({ isDeletable: false });
    expect(icon("ellipsis-vertical")).toBeNull();
    expect(row("Wpis 1")).toHaveClass("tw-bg-ps-surface-selected");
});

it("po zmianie wyboru spóźniona plakietka podpisu trafia do właściwego pisma", async () => {
    resetLetterSignaturesStore();
    let finish!: () => void;
    const summary = vi.spyOn(SigningApi, "summarizeSignatures").mockImplementation(() =>
        new Promise(resolve => {
            finish = () => resolve({ summary: {
                "1": { count: 1, latestSignerName: "Test", latestSignedAt: "2026-01-01", signatures: [] },
            } });
        }));
    const { unmount } = mount(items(1, 2), {
        tableStructure: [{ renderTdBody: item => <><span>{item.name}</span><LetterSignedBadge letterId={item.id} /></> }],
    });
    try {
        await waitFor(() => expect(summary).toHaveBeenCalledWith([1, 2]));
        click("Wpis 2");
        await act(async () => finish());
        expect(row("Wpis 1")).toContainElement(screen.getByTitle("Pokaż podpisane pliki"));
        expect(row("Wpis 2")).not.toHaveTextContent("podpisane");
    } finally {
        unmount();
        summary.mockRestore();
        resetLetterSignaturesStore();
    }
});
