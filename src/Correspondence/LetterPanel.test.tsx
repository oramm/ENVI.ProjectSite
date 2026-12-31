import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invalidateLetterSignatures, resetLetterSignaturesStore } from "../Letters/Signing/letterSignaturesStore";
import type { LetterRow } from "./feed";
import type { FeedActions } from "./FeedItem";
import { RowPreview } from "./FeedPanel";
import { MailAccessProvider } from "./MailAccess";
import { useReturn } from "./useReturn";

const GOOGLE_DOC = "application/vnd.google-apps.document";
const source = { gdFileId: "doc", name: "7124 Zmiana terminu", mimeType: GOOGLE_DOC, size: null, folderPath: null, isDocument: true, preview: true, signature: null };
const extra = { gdFileId: "zal", name: "Załącznik 1.pdf", mimeType: "application/pdf", size: 10, folderPath: "Załączniki", isDocument: false, preview: true, signature: null };
const signedPdf = { ...extra, gdFileId: "pdf", name: "7124 podpisane.pdf", folderPath: null, signature: { isLetter: true, signerName: "Anna Przykładowa", signedAt: "2026-12-23T10:00:00Z" } };
const note = { author: "Jan Przykładowy", content: "Sprawdź datę", createdAt: "2026-12-22T10:00:00Z", quoted: "do 30 grudnia", replies: [{ author: "Anna Przykładowa", content: "Sprawdzam", createdAt: null }] };
const letterRow = (letter: object = {}) => ({ id: 6, date: "2026-12-23T08:00:00Z", kind: "letter", key: "letter:6", draftCount: 0,
    letter: { number: "7124", description: "Zmiana terminu", status: "Zatwierdzony", isOur: true, ...letter },
    item: { id: 6, number: "7124", description: "Zmiana terminu", status: "Zatwierdzony", isOur: true, _project: { ourId: "PR.1" }, _cases: [], _entitiesMain: [], _entitiesCc: [],
        _documentOpenUrl: "https://docs.google.com/document/d/doc", ...letter } }) as unknown as LetterRow;

let files: object[], comments: () => unknown, signed: boolean;
const fetch = vi.fn(async (url: string) => {
    const path = new URL(url, "http://x").pathname;
    const answer = path.endsWith("/letter/6/files") ? { letterId: 6, checkedAt: "2026-12-23T11:00:00Z", files }
        : path.endsWith("/letter/6/comments") ? comments()
        : path.endsWith("/letters/signatureSummary") ? { summary: signed ? { 6: { count: 1, signatures: [{ id: 1, sourceType: "LETTER" }] } } : {} }
        : path.endsWith("/access") ? { myDraftCount: 0 } : [];
    if (path.endsWith("/content")) return new Response("%PDF", { headers: { "Content-Type": "application/pdf" } });
    return answer instanceof Response ? answer : Response.json(answer);
});
const asked = (end: string) => fetch.mock.calls.filter(([url]) => String(url).endsWith(end)).length;
const role = (systemRoleName: string) => sessionStorage.setItem("Current User", JSON.stringify({ userName: "Tester", systemRoleName }));
const system = (name: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(name);
const actions = (extra: Partial<FeedActions> = {}) => ({ mail: true, readOnly: false, hasMailbox: () => true, openDispatch: vi.fn(), select: vi.fn(), changed: vi.fn(), sendLetter: vi.fn(), writeAbout: vi.fn(),
    replyToLetter: vi.fn(), resend: vi.fn(), reply: vi.fn(), canSendFrom: () => true, setHidden: vi.fn(), removed: vi.fn(), ...extra }) as unknown as FeedActions;
const show = (row = letterRow(), given = actions()) => act(async () => {
    render(<MemoryRouter><MailAccessProvider><RowPreview row={row} actions={given} onClose={() => {}} /></MailAccessProvider></MemoryRouter>);
});
const footer = () => within(document.querySelector<HTMLElement>(".panel-foot")!);
const main = () => document.querySelector(".panel-foot .panel-send")?.textContent;

beforeEach(() => {
    files = [source, extra];
    comments = () => ({ letterId: 6, checkedAt: "2026-12-23T11:00:00Z", comments: [note] });
    signed = false;
    role("ENVI_EMPLOYEE");
    system("Mozilla/5.0 (Windows NT 10.0)");
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    resetLetterSignaturesStore();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

it("niepodpisane pismo: podpis jest główny, widać dokument, komentarze i wyjście do Google", async () => {
    await show();
    await waitFor(() => expect(main()).toBe("Podpisz"));
    expect(footer().getByRole("button", { name: "Wyślij mailem" })).toBeVisible();
    expect(screen.getByText(/1 komentarz jest nadal otwarty/)).toBeVisible();
    expect(screen.getByText("Sprawdź datę")).toBeVisible();
    expect(screen.getByText("Sprawdzam")).toBeVisible();
    expect(await screen.findByTitle("7124 Zmiana terminu")).toHaveAttribute("src", "blob:test#navpanes=0&view=FitH");
    expect(asked("/letter/6/files/doc/content")).toBe(1);
    expect(screen.getByRole("link", { name: /Otwórz w Dokumentach Google/ })).toHaveAttribute("target", "_blank");
    fireEvent.click(screen.getByRole("button", { name: "Załącznik 1.pdf" }));
    expect(await screen.findByTitle("Załącznik 1.pdf")).toBeInTheDocument();
});

it("po podpisie sam pokazuje podpisany PDF, a główna jest wysyłka", async () => {
    const given = actions();
    await show(letterRow(), given);
    await waitFor(() => expect(main()).toBe("Podpisz"));
    files = [signedPdf, source, extra];
    signed = true;
    await act(async () => { invalidateLetterSignatures(6); });
    await waitFor(() => expect(main()).toBe("Wyślij mailem"));
    expect(given.changed).toHaveBeenCalled();
    expect(await screen.findByTitle("7124 podpisane.pdf")).toBeInTheDocument();
    expect(screen.queryByText(/nie jest jeszcze podpisane/)).toBeNull();
    expect(screen.queryByText("Komentarze w dokumencie")).toBeNull();
});

it("dopóki nie wiadomo o podpisie, żaden przycisk nie jest główny", async () => {
    let finish!: (value: Response) => void;
    fetch.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await show();
    expect(main()).toBeUndefined();
    expect(finish).toBeDefined();
});

it("nieudany odczyt podpisów i plików nie wygląda jak brak podpisu", async () => {
    fetch.mockImplementation(async url => /access$/.test(url) ? Response.json({ myDraftCount: 0 }) : Response.json({ errorMessage: "x" }, { status: 502 }));
    await show();
    expect(await screen.findByText(/Nie udało się odczytać plików z Dysku/)).toBeVisible();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)); });
    expect(screen.queryByText(/nie jest jeszcze podpisane/)).toBeNull();
    expect(main()).toBeUndefined();
});

it("podpis złożony na innym komputerze odświeża pismo po powrocie do PS", async () => {
    const given = actions();
    await show(letterRow(), given);
    await waitFor(() => expect(main()).toBe("Podpisz"));
    files = [signedPdf, source];
    signed = true;
    await act(async () => { fireEvent.blur(window); fireEvent.focus(window); });
    await waitFor(() => expect(given.changed).toHaveBeenCalled());
    expect(main()).toBe("Wyślij mailem");
});

it("poza Windows proponuje wgranie podpisanego pliku", async () => {
    system("Mozilla/5.0 (iPhone)");
    await show();
    await waitFor(() => expect(main()).toBe("Wgraj podpisany"));
    expect(screen.getByText(/działa tylko na komputerze z Windows/)).toBeVisible();
});

it("po „Eksportuj do PDF” nowy plik sam pojawia się na liście", async () => {
    await show();
    await screen.findByRole("button", { name: "Załącznik 1.pdf" });
    fireEvent.click(screen.getByRole("button", { name: /^Działania: / }));
    files = [source, extra, { ...extra, gdFileId: "eksport", name: "7124 eksport.pdf", folderPath: null }];
    await act(async () => { fireEvent.click(await screen.findByText("Eksportuj do PDF")); });
    expect(await screen.findByRole("button", { name: "7124 eksport.pdf" })).toBeVisible();
});

it("gdy Chrome pobiera PDF-y, mówi, jak włączyć podgląd, a w telefonie nie", async () => {
    vi.stubGlobal("navigator", Object.create(navigator, { pdfViewerEnabled: { value: false }, userAgent: { value: "Mozilla/5.0 (Windows NT 10.0)" } }));
    await show();
    expect(await screen.findByText("chrome://settings/content/pdfDocuments")).toBeVisible();
    cleanup();
    vi.stubGlobal("navigator", Object.create(navigator, { pdfViewerEnabled: { value: false }, userAgent: { value: "Mozilla/5.0 (Linux; Android 16) Mobile" } }));
    await show();
    expect(await screen.findByText(/nie pokazuje PDF-ów/)).toBeVisible();
    expect(screen.queryByText("chrome://settings/content/pdfDocuments")).toBeNull();
});

it("nieudany odczyt komentarzy nie wygląda jak ich brak", async () => {
    comments = () => Response.json({ errorMessage: "x" }, { status: 502 });
    await show();
    expect(await screen.findByText("Nie sprawdzono komentarzy w dokumencie.")).toBeVisible();
    expect(screen.queryByText("Nie ma otwartych komentarzy.")).toBeNull();
});

it("podpisane pismo w projekcie bez skrzynki mówi, co dalej", async () => {
    files = [signedPdf, source];
    signed = true;
    await show(letterRow(), actions({ hasMailbox: () => false }));
    await waitFor(() => expect(main()).toBe("Oznacz jako wysłane"));
    expect(screen.getByText("W tym projekcie nie wyślesz maila z PS.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Otwórz podpisany PDF na Dysku" })).toBeVisible();
    expect(footer().queryByRole("button", { name: "Wyślij mailem" })).toBeNull();
});

it("pismo przychodzące: bez podpisu, komentarzy i ostrzeżeń", async () => {
    files = [{ ...extra, isDocument: true, name: "WR-38.pdf" }];
    await show(letterRow({ isOur: false, status: "Zarejestrowany" }));
    expect(await screen.findByTitle("WR-38.pdf")).toBeInTheDocument();
    expect(footer().queryByRole("button", { name: /Podpisz|Wgraj/ })).toBeNull();
    expect(asked("/comments")).toBe(0);
    expect(document.querySelector(".panel-warn")).toBeNull();
});

it.each(["CONTRACT_WORKER", "EXTERNAL_USER"])("rola %s dostaje odnośniki, a nie odczyt plików i podpis", async name => {
    role(name);
    await show(letterRow(), actions({ mail: false }));
    expect(screen.getAllByRole("link", { name: /Otwórz dokument/ })[0]).toHaveAttribute("href", "https://docs.google.com/document/d/doc");
    expect(asked("/files") + asked("/comments") + asked("/signatureSummary")).toBe(0);
    expect(footer().queryByRole("button", { name: /Podpisz|Wgraj/ })).toBeNull();
});

it("powrót do PS odświeża pliki, a wejście w podgląd PDF nie", () => {
    const back = vi.fn();
    const Probe = () => { useReturn(back); return <iframe title="podgląd" />; };
    render(<Probe />);
    screen.getByTitle("podgląd").focus();
    fireEvent.blur(window);
    fireEvent.focus(window);
    expect(back).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement).blur();
    fireEvent.blur(window);
    fireEvent.focus(window);
    expect(back).toHaveBeenCalledTimes(1);
});
