import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedScreen } from "./FeedScreen";
import { LettersMenu } from "./LettersMenu";
import { dispatchApi } from "./dispatchApi";

const date = "2026-12-19T13:05:00Z";
const mail = { from: "anna@example.org", subject: "Termin wizji", direction: "IN", mailboxId: 5 };
const letter = { id: 1201, date, kind: "letter", key: "letter:1201",
    letter: { number: "K-1", description: "Protokół", status: "Wysłany", isOur: true }, envelope: { ...mail, id: 12, date } };
const message = { id: 1201, date, key: "mail:1201", kind: "mail", mail };
const cursor = { date, id: 1201, kind: "mail" };
const calls: Record<string, unknown>[] = [];
function role(systemRoleName: string) {
    sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName }));
}
beforeEach(() => {
    sessionStorage.clear();
    role("ADMIN");
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/correspondenceFeed")) {
            const query = JSON.parse(String(init?.body));
            calls.push(query);
            return Response.json({ rows: query.cursor ? [message] : [letter, message], myDraftCount: 3, nextCursor: query.cursor ? null : cursor });
        }
        if (url.endsWith("/correspondence/status")) return Response.json({ mailboxes: [{ id: 5, projectOurId: "PR", canDispatch: true }] });
        if (url.includes("/correspondenceMessages/12?")) return Response.json([{ ...mail, id: 12, date, to: "biuro@example.org", body: "Dane prywatne" }]);
        return Response.json([]);
    }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it.each(["CLIENT", "CONTRACT_WORKER", "EXTERNAL_USER"])("bez poczty (%s) zostaje rejestr bez licznika i zapytań o maile", roleName => {
    role(roleName);
    render(<MemoryRouter><LettersMenu /><FeedScreen register /></MemoryRouter>);
    fireEvent.click(screen.getByText("Pisma"));
    expect(screen.getByRole("button", { name: "Pisma" })).toBeVisible();
    expect(screen.queryByText("Korespondencja")).toBeNull();
    expect(screen.queryByText("Dane prywatne")).toBeNull();
    expect(calls).toHaveLength(0);
});

it("menu udostępnia licznik użytkownika przy obu pozycjach", async () => {
    render(<MemoryRouter><LettersMenu /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Pisma.*Twoje szkice.*3/ }));
    expect(screen.getByText("Korespondencja")).toHaveAccessibleName(/Korespondencja.*Twoje szkice.*3/);
    expect(screen.getByText("Rejestr pism")).toHaveAttribute("href", "/letters");
});

it("brak czytelnej skrzynki wyłącza pozycję poczty również dla pracownika", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ rows: [letter], nextCursor: null })));
    render(<MemoryRouter><LettersMenu /></MemoryRouter>);
    fireEvent.click(screen.getByText("Pisma"));
    await waitFor(() => expect(screen.queryByText("Korespondencja")).toBeNull());
    expect(screen.getByText("Rejestr pism")).toBeVisible();
});

it("zmiana filtrów zeruje kursor, starsza strona nie dubluje wyników", async () => {
    render(<MemoryRouter><FeedScreen /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Pokaż starsze"));
    await waitFor(() => expect(calls[calls.length - 1]).toEqual({ filter: "ALL", cursor }));
    expect(screen.getAllByText("Termin wizji")).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  odbiór " } });
    fireEvent.change(screen.getByLabelText("ID sprawy"), { target: { value: "12" } });
    fireEvent.click(screen.getByText("Szukaj"));
    for (const [label, filter] of [["Maile", "MAIL"], ["Szkice", "DRAFTS"], ["Wymagające reakcji", "ATTENTION"], ["Wszystko", "ALL"]]) {
        fireEvent.click(screen.getByText(label));
        await waitFor(() => expect(calls[calls.length - 1]).toEqual({ filter, searchText: "odbiór", caseId: 12 }));
    }
});

it("jedno pismo z kopertą, oddzielny mail o tym samym id, Escape i powrót fokusu", async () => {
    render(<MemoryRouter><FeedScreen /></MemoryRouter>);
    const first = await screen.findByRole("button", { name: "Wybierz wiersz letter:1201" });
    const second = screen.getByRole("button", { name: "Wybierz wiersz mail:1201" });
    expect(screen.getAllByText("Protokół")).toHaveLength(1);
    expect(screen.getByTitle("Poczta pisma")).toBeInTheDocument();
    first.focus();
    fireEvent.click(first);
    expect(await screen.findByText("Dane prywatne")).toBeVisible();
    expect(first).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(first).toHaveFocus());
    fireEvent.click(second);
    expect(await screen.findByText(/Nie ma tej wiadomości/)).toBeVisible();
    expect(screen.queryByText("Dane prywatne")).toBeNull();
    expect(second).toHaveAttribute("aria-pressed", "true");
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(sessionStorage.getItem("filtersableTableSnapshot_correspondenceFeed")).not.toContain("anna@example.org");
});

it("Pisma zachowują dodawanie, odpowiedź, eksport i kopertę", async () => {
    vi.spyOn(dispatchApi, "list").mockResolvedValue([]);
    sessionStorage.setItem("filtersableTableSnapshot_contractsLetters", JSON.stringify({ criteria: {}, storedObjects: [{
        ...letter.letter, id: 1201, _project: { ourId: "PR" }, _cases: [{ id: 1, name: "Sprawa" }],
    }] }));
    render(<MemoryRouter><FeedScreen register /></MemoryRouter>);
    expect(screen.getByText("Rejestruj wychodzące")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Wybierz wiersz 1201" }));
    for (const name of ["Odpowiedz", "Pokaż PDF", "Wyślij pismo"]) expect(await screen.findByRole("button", { name })).toBeVisible();
});
