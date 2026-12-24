import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it } from "vitest";
import { menuSection, ScreenTitle } from "./ScreenTitle";

afterEach(cleanup);
const trail = (path: string, title: string, parent?: string) => {
    render(<MemoryRouter initialEntries={[path]}><ScreenTitle title={title} parent={parent} /></MemoryRouter>);
    return screen.getAllByRole("listitem").map(item => item.textContent);
};

it.each([
    ["/projectTopics", "Kontrakty"], ["/contract/5", "Kontrakty"], ["/contracts/dates", "Kontrakty"],
    ["/correspondence/dispatch/1", "Pisma"], ["/offers/letters", "Oferty"], ["/cost-invoice/3", "Faktury"],
    ["/person/7", "Kontakty"], ["/admin/gusEntities", "Kontakty"], ["/admin/cars", "Biuro"], ["/sbInstaller", "Narzędzia"], ["/", undefined],
])("%s należy do działu %s", (path, section) => expect(menuSection(path)).toBe(section));

it("nagłówek jest ostatnim członem ścieżki", () => {
    expect(trail("/projectTopics", "Planowanie", "Sprawy projektów")).toEqual(["Start", "Kontrakty", "Sprawy projektów", "Planowanie"]);
    expect(screen.getByRole("heading", { level: 1, name: "Planowanie" })).toBeVisible();
});

it("dział o nazwie ekranu nie powtarza się", () => expect(trail("/letters", "Pisma")).toEqual(["Start", "Pisma"]));
