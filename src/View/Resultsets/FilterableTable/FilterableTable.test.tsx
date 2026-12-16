import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
