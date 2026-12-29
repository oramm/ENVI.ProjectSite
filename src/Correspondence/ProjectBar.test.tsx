import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedScreen } from "./FeedScreen";

const project = (n: number) => ({ id: n, ourId: `PR.${n}`, alias: `Alias ${n}`, name: `Nazwa ${n}` });
let favorites: ReturnType<typeof project>[];
let failing = "";
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://x").pathname;
    if (failing && path.includes(failing)) return new Response("{}", { status: 500 });
    if (path.endsWith("/correspondenceFeed")) return Response.json({ rows: [], total: 0, nextCursor: null });
    if (path.endsWith("/projects")) return Response.json([project(1), project(2)]);
    if (path.includes("/v2/favorite-projects")) {
        const id = path.split("favorite-projects/")[1];
        if (init?.method === "PUT") favorites = [...favorites, project(Number(id.slice(3)))];
        if (init?.method === "DELETE") favorites = favorites.filter(item => item.ourId !== id);
        return Response.json(favorites);
    }
    return Response.json([]);
});
const calls = (end: string) => fetch.mock.calls.filter(([url]) => url.includes(end));
const queries = () => calls("/correspondenceFeed").filter(([url]) => url.endsWith("Feed")).map(([, init]) => JSON.parse(String(init!.body)));
const lastQuery = () => queries()[queries().length - 1];
const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Projekt" });
const shortcuts = () => Array.from(document.querySelectorAll<HTMLElement>(".feed-favorite"));
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });

async function open(criteria: object = {}, count = 0) {
    favorites = Array.from({ length: count }, (_, index) => project(index + 1));
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: { creationDateFrom: "2026-09-23", ...criteria }, storedObjects: [] }));
    await act(async () => { render(<MemoryRouter><FeedScreen /></MemoryRouter>); });
}
async function choose(text: string, option: RegExp) {
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: text } });
    await click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "test", systemRoleName: "ADMIN" }));
    failing = "";
    fetch.mockClear();
    vi.stubGlobal("fetch", fetch);
});
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

it("wybór projektu szuka od razu, a niezatwierdzony tekst zostaje w polu i czeka na Szukaj", async () => {
    await open();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Jarocin" } });
    await choose("pr", /PR\.2/);
    await waitFor(() => expect(lastQuery()).toEqual({ filter: "ALL", dateFrom: "2026-09-23", projectOurId: "PR.2" }));
    expect(field()).toHaveValue("PR.2");
    expect(screen.getByRole("searchbox")).toHaveValue("Jarocin");
    expect(screen.getByText(/Filtry zmienione/)).toBeVisible();
    expect(screen.getByText("Filtry (1)")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Usuń filtr Projekt/ })).toBeNull();
    await click(screen.getByText("Szukaj"));
    expect(lastQuery()).toMatchObject({ projectOurId: "PR.2", searchText: "Jarocin" });
});

it("inny projekt zabiera kontrakt i sprawę jeszcze przed zapytaniem, zgodny kontrakt zostaje", async () => {
    await open({ _project: project(1), _contract: { id: 51, number: "UM", _project: { ourId: "PR.1" } }, _case: { id: 9, name: "Odbiory" } }, 2);
    expect(lastQuery()).toMatchObject({ projectOurId: "PR.1", contractId: 51, caseId: 9 });
    await click(shortcuts()[1]);
    expect(lastQuery()).toEqual({ filter: "ALL", dateFrom: "2026-09-23", projectOurId: "PR.2" });
    expect(queries().some(query => query.projectOurId === "PR.2" && query.contractId)).toBe(false);
});

it("skrót włącza projekt, a drugie kliknięcie i krzyżyk wracają do moich projektów", async () => {
    await open({}, 2);
    await click(shortcuts()[0]);
    expect(shortcuts()[0]).toHaveAttribute("aria-pressed", "true");
    expect(lastQuery().projectOurId).toBe("PR.1");
    await click(shortcuts()[0]);
    expect(lastQuery().projectOurId).toBeUndefined();
    await click(shortcuts()[1]);
    await click(screen.getByRole("button", { name: "Pokaż moje projekty" }));
    expect(lastQuery()).toMatchObject({ mine: true });
    expect(lastQuery().projectOurId).toBeUndefined();
    expect(field()).toHaveValue("");
});

it("samo pisanie w polu nie zmienia listy, a niedokończony wpis wraca do wybranego projektu", async () => {
    await open({ _project: project(1) });
    const before = queries().length;
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "PR.1x" } });
    await act(async () => { fireEvent.blur(field()); });
    expect(field()).toHaveValue("PR.1");
    expect(queries()).toHaveLength(before);
    fireEvent.change(field(), { target: { value: "" } });
    await act(async () => { fireEvent.keyDown(field(), { key: "Enter" }); });
    expect(lastQuery().projectOurId).toBeUndefined();
});

it("niedokończony wpis bez wybranego projektu znika", async () => {
    await open();
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "xy" } });
    await act(async () => { fireEvent.blur(field()); });
    expect(field()).toHaveValue("");
});

it("gwiazdka dodaje i usuwa ulubiony bez zmiany wybranego projektu", async () => {
    await open({ _project: project(3) });
    const before = queries().length;
    expect(shortcuts()).toHaveLength(0);
    await click(screen.getByRole("button", { name: "Dodaj projekt PR.3 do ulubionych" }));
    expect(shortcuts().map(item => item.textContent)).toEqual(["PR.3"]);
    await click(screen.getByRole("button", { name: "Usuń projekt PR.3 z ulubionych" }));
    expect(shortcuts()).toHaveLength(0);
    expect(calls("/v2/favorite-projects/PR.3").map(([, init]) => init!.method)).toEqual(["PUT", "DELETE"]);
    expect(queries()).toHaveLength(before);
});

it("powyżej pięciu ulubionych reszta jest w menu", async () => {
    await open({}, 7);
    expect(shortcuts()).toHaveLength(5);
    await click(screen.getByText("Więcej (2)"));
    const menu = within(document.querySelector<HTMLElement>(".feed-favorites-wide .ui-dropdown-menu")!);
    await click(menu.getByText("PR.7"));
    expect(lastQuery().projectOurId).toBe("PR.7");
});

it("błąd ulubionych jest nazwany, a wybór projektu działa dalej", async () => {
    failing = "/v2/favorite-projects/";
    await open({ _project: project(1) });
    await click(screen.getByRole("button", { name: /Dodaj projekt/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać ulubionych");
    await choose("pr", /PR\.2/);
    expect(lastQuery().projectOurId).toBe("PR.2");
});

it("nieudane pobranie ulubionych można ponowić", async () => {
    failing = "/v2/favorite-projects";
    await open({}, 1);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się pobrać ulubionych projektów.");
    failing = "";
    await click(screen.getByRole("button", { name: "Ponów" }));
    expect(shortcuts().map(item => item.textContent)).toEqual(["PR.1"]);
    expect(screen.queryByRole("alert")).toBeNull();
});

it("użytkownik zewnętrzny nie ma pola projektu i nic o projekty nie pyta", async () => {
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "test", systemRoleName: "EXTERNAL_USER" }));
    await open();
    expect(screen.queryByRole("combobox", { name: "Projekt" })).toBeNull();
    expect(calls("favorite-projects")).toHaveLength(0);
});
