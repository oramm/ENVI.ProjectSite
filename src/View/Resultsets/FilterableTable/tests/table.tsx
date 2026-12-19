import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RepositoryReact from "../../../../React/RepositoryReact";
import FilterableTable from "../FilterableTable";
import { FilterableTableProps } from "../FilterableTableTypes";

export type Item = { id: number; name: string; status?: string };
export const items = (...ids: number[]): Item[] => ids.map(id => ({ id, name: "Wpis " + id }));

export function repository(rows: Item[] = []) {
    const repo = new RepositoryReact<Item>({
        name: "test",
        actionRoutes: { getRoute: "", addNewRoute: "", editRoute: "", deleteRoute: "" },
    });
    repo.items = rows;
    return repo;
}

export type Options = Partial<FilterableTableProps<Item>>;
export function mount(rows: Item[], options: Options = {}) {
    const repo = repository(rows);
    const view = (changes: Options) => (
        <MemoryRouter>
            <FilterableTable<Item> id="lista" repository={repo} initialObjects={rows}
                tableStructure={[{ header: "Nazwa", objectAttributeToShow: "name" }]}
                {...options} {...changes} />
        </MemoryRouter>
    );
    const result = render(view({}));
    return { repo, unmount: result.unmount, update: (changes: Options) => result.rerender(view(changes)) };
}

export const row = (name: string) => screen.getByText(name).closest(".row");
export const snapshot = () => JSON.parse(sessionStorage.getItem("filtersableTableSnapshot_lista")!);
