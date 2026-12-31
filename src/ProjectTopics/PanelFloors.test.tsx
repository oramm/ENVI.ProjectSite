import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as api from "../Correspondence/correspondenceApi";
import MainSetup from "../React/MainSetupReact";
import { TopicsScreen } from "./TopicsScreen";

const today = "2026-12-23";
const contract = { id: 10, projectOurId: "PR.1", ourId: "PR.IK.01", number: "1", name: "Umowa", alias: null, gdFolderUrl: null, fidmanUrl: null, chatUrl: null, urgent: null };
const topic = (id: number, title: string) => ({ id, contractId: 10, title, summary: "Opis", leadPersonId: null, leadName: null, noteInfo: null, checkedAt: null, closedAt: null, closedBasis: null, version: 2, createdAt: today, updatedAt: today });
const board = { today, weekEnd: "2026-12-27", projects: [{ ourId: "PR.1", name: "Pierwszy", alias: null }], contracts: [contract], steps: [], relations: [], replyLetters: [], tasks: [], closedTopics: [], olderClosedCount: 0, notices: [],
    topics: [topic(1, "Zmiana terminu"), topic(2, "Roszczenie")].map(item => ({ ...item, column: "check", dueDate: null, overdue: false, letterCount: 1, noteCount: 0, relationCount: 0, replyLetterIds: [] })) };
const mail = (id: number, subject: string, topics: object[] = []) => ({ kind: "mail", key: "mail:" + id, id, date: today + "T10:00:00.000Z", messagesInThread: 1, topics,
    mail: { subject, from: "a@example.org", snippet: "", direction: "IN", mailboxId: 5 }, context: { projectOurId: "PR.1" } });
let rows: any[];
const feeds: any[] = [];
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname: path } = new URL(url, "http://x");
    const body = init?.body && JSON.parse(String(init.body));
    if (path.endsWith("/correspondenceFeed")) {
        feeds.push(body);
        const shown = rows.filter(row => body.related ? row.id === body.related.id : body.topicId ? row.topics.some((item: any) => item.id === body.topicId) : body.topics !== "NONE" || !row.topics.length);
        return Response.json({ rows: shown, total: shown.length, nextCursor: null });
    }
    if (/v2\/notes$/.test(path)) return Response.json({ notes: [], total: 0, speech: false });
    if (path.endsWith("/v2/favorite-projects")) return Response.json([{ id: 1, ourId: "PR.1", name: "Pierwszy" }]);
    if (path.endsWith("/v2/topics/board")) return Response.json(board);
    if (/v2\/topics\/\d+$/.test(path)) return Response.json({ topic: { ...topic(Number(path.split("/").pop()), "Zmiana terminu"), caseIds: [], letterIds: [], mailIds: [], relations: [] }, contract, steps: [], letters: [], cases: [], relations: [], history: [] });
    if (path.endsWith("/items")) { rows = rows.map(row => row.id === body.id ? { ...row, topics: [{ id: 2, title: "Roszczenie", contractId: 10, closed: false, by: "DIRECT" }] } : row); return Response.json({}); }
    return Response.json([]);
});
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 2, name });
let router: ReturnType<typeof createMemoryRouter>;
const address = () => decodeURIComponent(router.state.location.search);
const open = (path: string) => act(async () => { router = createMemoryRouter([{ path: "*", element: <TopicsScreen /> }], { initialEntries: [path] }); render(<RouterProvider router={router} />); });
/** Panel, który widać: niższe piętra są `inert`. */
const top = () => within(document.querySelector<HTMLElement>(".feed-layer:not([inert])")!);

beforeEach(() => {
    rows = [mail(7, "Pierwszy mail"), mail(8, "Drugi mail")];
    feeds.length = 0;
    fetch.mockClear();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("EventSource", class { addEventListener() {} removeEventListener() {} close() {} });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.spyOn(MainSetup, "currentUser", "get").mockReturnValue({ enviId: 7, systemRoleName: "ENVI_EMPLOYEE" } as any);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it("umowa, pismo i z powrotem: adres prowadzi, a powrót trafia w ten sam wiersz", async () => {
    await open("/?projekt=PR.1");
    await click(await screen.findByRole("button", { name: "Pisma i maile umowy PR.IK.01 · Umowa" }));
    expect(address()).toBe("?projekt=PR.1&umowa=10");
    const row = await screen.findByRole("button", { name: "Drugi mail" });
    expect(feeds[0]).toEqual({ contractId: 10, topics: "ALL" });
    row.focus();
    await click(row);
    expect(address()).toBe("?projekt=PR.1&umowa=10&pismo=mail:8");
    expect(await heading(/^Mail od/)).toHaveFocus();
    expect(screen.getByRole("navigation", { name: "Miejsce w projekcie" })).toHaveTextContent("PR.1PR.IK.01 · UmowaMail");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(address()).toBe("?projekt=PR.1&umowa=10"));
    expect(row).toHaveFocus();
    await act(async () => { await router.navigate(-1); });
    expect(address()).toContain("pismo=mail:8");
});
it("odnośnik wprost do maila wczytuje go bez listy", async () => {
    await open("/?projekt=PR.1&pismo=mail:7");
    expect(await heading(/^Mail od/)).toBeVisible();
    expect(feeds).toEqual([{ related: { kind: "mail", id: 7, mode: "DIRECT" }, topics: "ALL" }]);
});
it("„Oznacz jako poufne” z menu maila od razu pyta o potwierdzenie, także drugi raz", async () => {
    sessionStorage.setItem("Current User", JSON.stringify({ enviId: 7, userName: "Tester", systemRoleName: "ENVI_EMPLOYEE" }));
    vi.spyOn(api, "fetchThread").mockResolvedValue([{ id: 8, subject: "Drugi mail", from: "a@example.org", to: "b@example.org", date: today + "T10:00:00.000Z", body: "Tekst" }] as any);
    await open("/?projekt=PR.1&umowa=10");
    const mark = async () => {
        await click(await screen.findByRole("button", { name: /^Akcje: .*Drugi mail/, hidden: true }));
        await click(within(document.querySelector<HTMLElement>(".ui-dropdown-menu")!).getByText("Oznacz jako poufne"));
    };
    for (let i = 0; i < 2; i++) {
        await mark();
        expect(await top().findByText("Oznaczyć całą rozmowę jako poufną?")).toBeVisible();
        await click(top().getByRole("button", { name: "Anuluj" }));
        expect(screen.queryByText("Oznaczyć całą rozmowę jako poufną?")).toBeNull();
    }
});
it("przypisuje mail jednym wyborem i zdejmuje go z listy „Bez tematu”", async () => {
    await open("/?projekt=PR.1&umowa=10&pisma=bez-sprawy");
    await click((await screen.findAllByRole("button", { name: "Przypisz do tematu" }))[0]);
    await click(within(document.querySelector<HTMLElement>(".ui-dropdown-menu")!).getByRole("button", { name: "Roszczenie" }));
    const write = fetch.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(write[0]).toContain("v2/topics/2/items");
    expect(JSON.parse(String(write[1]!.body))).toEqual({ kind: "mail", id: 7, assigned: true });
    expect(await screen.findByText("Przypisano do tematu „Roszczenie”.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Pierwszy mail" })).toBeNull());
});
it("w temacie mówi, dlaczego pozycja tu jest i kto ją prowadzi", async () => {
    const other = { id: 2, title: "Roszczenie", contractId: 10, closed: false, by: "DIRECT" };
    rows = [mail(7, "Pierwszy mail", [{ ...other, id: 1, by: "CASE" }, other])];
    await open("/?projekt=PR.1&sprawa=1");
    expect(await screen.findByText("ta sama sprawa rejestrowa w PS")).toBeVisible();
    expect(screen.getByText(/Prowadzone w innym temacie/)).toHaveTextContent("Roszczenie");
    expect(screen.queryByRole("button", { name: /^Odepnij/ })).toBeNull();
});
it("formularz tematu przeżywa zajrzenie do pisma, a „Wstecz” nie gubi go bez pytania", async () => {
    rows = [mail(7, "Pierwszy mail", [{ id: 1, title: "Zmiana terminu", contractId: 10, closed: false, by: "DIRECT" }])];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await open("/?projekt=PR.1");
    await click(await screen.findByRole("button", { name: "Zmiana terminu" }));
    await click(await screen.findByRole("button", { name: "Zmień temat" }));
    fireEvent.change(screen.getByDisplayValue("Opis"), { target: { value: "Mój tekst" } });
    await click(screen.getByRole("button", { name: "Pierwszy mail" }));
    expect(top().getByRole("heading", { level: 2 })).toHaveTextContent("Mail od");
    await act(async () => { await router.navigate(-1); });
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Mój tekst")).toBeVisible();
    await act(async () => { await router.navigate(-1); });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue("Mój tekst")).toBeVisible();
    await waitFor(() => expect(address()).toBe("?projekt=PR.1&sprawa=1"));
    confirm.mockReturnValue(true);
    await click(screen.getByRole("button", { name: "Wróć do tablicy" }));
    expect(address()).toBe("?projekt=PR.1");
    expect(document.querySelector("aside")).toBeNull();
});
