import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useFilterableTableContext } from "./FilterableTableContext";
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
    expect(row("Zamknięty")).toHaveClass("bg-primary");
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
