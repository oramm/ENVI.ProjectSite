import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MailAccessProvider } from "../Correspondence/MailAccess";
import MainSetup from "../React/MainSetupReact";
import { TopicsScreen } from "./TopicsScreen";

const today = "2026-12-23";
const contract = { id: 10, projectOurId: "PR.1", ourId: "PR.IK.01", number: "1", name: "Umowa", alias: null, gdFolderUrl: null, fidmanUrl: null, chatUrl: null, urgent: null };
const base = { id: 1, contractId: 10, title: "Zmiana terminu", summary: "Opis", leadPersonId: null, leadName: null, noteInfo: null, checkedAt: null, closedAt: null, closedBasis: null, version: 2, createdAt: today, updatedAt: today };
const board = { today, weekEnd: "2026-12-27", projects: [{ ourId: "PR.1", name: "Pierwszy", alias: null }], contracts: [contract], steps: [], relations: [], replyLetters: [], tasks: [], closedTopics: [], olderClosedCount: 0, notices: [],
    topics: [{ ...base, column: "check", dueDate: null, overdue: false, letterCount: 1, noteCount: 0, relationCount: 0, replyLetterIds: [] }] };
const letter = { id: 6, date: today + "T10:00:00Z", kind: "letter", key: "letter:6", draftCount: 0, topics: [{ id: 1, title: "Zmiana terminu", contractId: 10, closed: false, by: "DIRECT" }],
    letter: { number: "7124", description: "Zmiana terminu", status: "Zatwierdzony", isOur: true },
    item: { id: 6, number: "7124", status: "Zatwierdzony", isOur: true, _project: { ourId: "PR.1" }, _cases: [], _entitiesMain: [], _entitiesCc: [] } };
const draft = { id: 71, version: 5, attempt: 0, state: "DRAFT", kind: "LETTER", clarifyReason: null, mailboxId: 5, letterId: 6, letter: { number: "7124", description: "Zmiana terminu" }, repliesToLetter: null,
    repliesToLetterId: null, sourceMailId: null, caseId: null, fromAddress: "projekt@example.org", fromName: "Projekt", to: [{ name: "", address: "adres@example.org" }], cc: [], subject: "Pismo 7124", bodyText: "Tekst",
    footer: "", attachments: [], warnings: [], estimatedSize: 10, pdfOlderToken: null, pdfOlderAck: null, needsReplyChoice: false, sentAt: null, lastError: null, acceptedRecipients: [], rejectedRecipients: [],
    copyState: "NONE", copyAttempts: 0, copyError: null, unsigned: null };
let save: () => Response, create: () => Promise<Response>;
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname: path } = new URL(url, "http://x");
    if (path.endsWith("/correspondenceFeed")) return Response.json({ rows: [letter], total: 1, nextCursor: null, myDraftCount: 0 });
    if (path.endsWith("/correspondence/status")) return Response.json({ mailboxes: [{ id: 5, projectOurId: "PR.1", canDispatch: true }] });
    if (path.endsWith("/access")) return Response.json({ myDraftCount: 0 });
    if (path.endsWith("/letter/6/files")) return Response.json({ letterId: 6, checkedAt: today + "T11:00:00Z", files: [] });
    if (path.endsWith("/letters/signatureSummary")) return Response.json({ summary: { 6: { count: 1, signatures: [{ id: 1, sourceType: "LETTER" }] } } });
    if (path.endsWith("/mailDispatches/71/files")) return Response.json({ version: 5, files: [], repliesTo: [], singleReplyWarning: false, hint: "" });
    if (path.endsWith("/mailDispatches/71")) return init?.method === "PUT" ? save() : Response.json(draft);
    if (path.endsWith("/mailDispatch")) return create();
    if (/v2\/notes$/.test(path)) return Response.json({ notes: [], total: 0, speech: false });
    if (path.endsWith("/v2/favorite-projects")) return Response.json([{ id: 1, ourId: "PR.1", name: "Pierwszy" }]);
    if (path.endsWith("/v2/topics/board")) return Response.json(board);
    if (/v2\/topics\/\d+$/.test(path)) return Response.json({ topic: { ...base, caseIds: [], letterIds: [], mailIds: [], relations: [] }, contract, steps: [], letters: [], cases: [], relations: [], history: [] });
    return Response.json([]);
});
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 2, name });
let router: ReturnType<typeof createMemoryRouter>;
const address = () => decodeURIComponent(router.state.location.search);
const open = (path: string) => act(async () => {
    router = createMemoryRouter([{ path: "*", element: <MailAccessProvider><TopicsScreen /></MailAccessProvider> }], { initialEntries: [path] });
    render(<RouterProvider router={router} />);
});
const top = () => within(document.querySelector<HTMLElement>(".feed-layer:not([inert])")!);
const letterAddress = "?projekt=PR.1&sprawa=1&pismo=letter:6";

beforeEach(() => {
    save = () => Response.json({ ...draft, subject: "Nowy temat", version: 6 });
    create = async () => Response.json(draft);
    localStorage.clear();
    fetch.mockClear();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("EventSource", class { addEventListener() {} removeEventListener() {} close() {} });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    sessionStorage.setItem("Current User", JSON.stringify({ enviId: 7, userName: "Tester", systemRoleName: "ENVI_EMPLOYEE" }));
    vi.spyOn(MainSetup, "currentUser", "get").mockReturnValue({ enviId: 7, systemRoleName: "ENVI_EMPLOYEE" } as any);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); localStorage.clear(); });

it("pismo wysyła się nad tematem, a powrót zapisuje szkic", async () => {
    await open("/" + letterAddress);
    await heading("Pismo 7124");
    await click(await waitFor(() => top().getByRole("button", { name: "Wyślij mailem" })));
    await waitFor(() => expect(address()).toBe(letterAddress + "&wysylka=71"));
    expect(await heading("Wysyłka pisma 7124")).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Miejsce w projekcie" })).toHaveTextContent("PR.1PR.IK.01 · UmowaZmiana terminuPismo 7124Mail");
    fireEvent.change(top().getByLabelText("Temat"), { target: { value: "Nowy temat" } });
    await click(top().getByRole("button", { name: "Wróć do pisma" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Wróć do pisma" })).toBeNull());
    expect(address()).toBe(letterAddress);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    expect(top().getByRole("heading", { level: 2 })).toHaveTextContent("Pismo 7124");
});

it("gdy zapis się nie uda, szkic zostaje na ekranie, także po „Wstecz” i kliknięciu w tablicę", async () => {
    save = () => Response.json({ errorMessage: "Brak dostępu" }, { status: 403 });
    await open("/" + letterAddress);
    await click(await waitFor(() => top().getByRole("button", { name: "Wyślij mailem" })));
    await heading("Wysyłka pisma 7124");
    fireEvent.change(top().getByLabelText("Temat"), { target: { value: "Mój temat" } });
    await act(async () => { await router.navigate(-1); });
    await click(await screen.findByRole("button", { name: "Zostań w szkicu" }));
    expect(address()).toBe(letterAddress + "&wysylka=71");
    expect(top().getByLabelText("Temat")).toHaveValue("Mój temat");
    await click(screen.getByRole("button", { name: "+ Nowy temat" }));
    expect(await screen.findByRole("button", { name: "Ponów zapis" })).toBeVisible();
    expect(top().getByLabelText("Temat")).toHaveValue("Mój temat");
    await click(screen.getByRole("button", { name: "Odrzuć zmiany" }));
    expect(await heading("Nowy temat")).toBeVisible();
    expect(address()).toBe("?projekt=PR.1");
});

it("szkic gotowy po przejściu gdzie indziej nie otwiera się sam", async () => {
    let finish!: () => void;
    create = () => new Promise(resolve => { finish = () => resolve(Response.json(draft)); });
    await open("/" + letterAddress);
    await click(await waitFor(() => top().getByRole("button", { name: "Wyślij mailem" })));
    await click(screen.getByRole("button", { name: "Wróć piętro wyżej" }));
    await act(async () => { finish(); });
    expect(address()).toBe("?projekt=PR.1&sprawa=1");
    expect(await screen.findByText(/Szkic maila jest gotowy/)).toBeVisible();
});

it("odnośnik wprost do wysyłki otwiera ją w temacie", async () => {
    await open("/?projekt=PR.1&sprawa=1&wysylka=71");
    expect(await heading("Wysyłka pisma 7124")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Wróć do pisma" })).toBeNull();
    await click(screen.getByRole("button", { name: "Wróć piętro wyżej" }));
    await waitFor(() => expect(address()).toBe("?projekt=PR.1&sprawa=1"));
});

it("przy piśmie terminy składają się do przycisku i wracają same, a panele pamiętają osobne szerokości", async () => {
    localStorage.setItem("ps-topics-deadlines", "1");
    await open("/?projekt=PR.1&sprawa=1");
    const terms = () => screen.queryByRole("region", { name: "Terminy" });

    const width = () => document.querySelector("aside")!.style.getPropertyValue("--feed-panel");
    await waitFor(() => expect(terms()).toBeVisible());
    expect(width()).toBe("27%");
    await act(async () => { await router.navigate("/" + letterAddress); });
    expect(terms()).toBeNull();
    expect(width()).toBe("40%");
    await click(screen.getByRole("button", { name: "Pokaż terminy · 0" }));
    expect(terms()).toBeVisible();
    await click(within(terms()!).getByRole("button", { name: "Ukryj" }));
    expect(terms()).toBeNull();
    await act(async () => { await router.navigate("/?projekt=PR.1&sprawa=1"); });
    expect(terms()).toBeVisible();
    expect(localStorage.getItem("ps-topics-deadlines")).toBe("1");
});
