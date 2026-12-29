/** Status wysylki i wiadomosci jako kapsulki PS. */
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DispatchStatus } from "./DispatchStatus";
import { MessageView } from "./MessageView";
import { Dispatch } from "./dispatchApi";

const mocks = vi.hoisted(() => ({ fetchThread: vi.fn() }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()), fetchThread: mocks.fetchThread,
}));

const dispatch = (extra: Partial<Dispatch>) => ({ state: "SENT", attempt: 1, attempts: [], acceptedRecipients: [], rejectedRecipients: [], copyState: "NONE", sentAt: null, lastError: null, ...extra }) as unknown as Dispatch;
const renderStatus = (draft: Dispatch) => render(<DispatchStatus draft={draft} disabled={false} resolve={vi.fn()} copy={vi.fn()} />);

describe("DispatchStatus", () => {
    it("stan, powod i kopia jako kapsulki; potwierdzenie to natywny przycisk", () => {
        renderStatus(dispatch({ state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "FAILED", copyError: "x" }));
        expect(screen.getByText("Wysyłka: wymaga wyjaśnienia")).toHaveClass("ui-tone-clarify");
        expect(screen.getByText("Częściowe przyjęcie")).toHaveClass("ui-tone-warning");
        expect(screen.getByText("Problem z potwierdzeniem kopii")).toHaveClass("ui-tone-warning");
        const button = screen.getByRole("button", { name: "Wróć do szkicu" });
        expect(button).toHaveAttribute("type", "button");
        expect(button).toHaveClass("ui-btn-primary");
    });

    it("kopia PENDING -> OK jest ogłaszana w jednym regionie status, bez role alert", () => {
        const { rerender } = renderStatus(dispatch({ state: "SENT", copyState: "PENDING" }));
        const status = screen.getByRole("status");
        expect(status).toHaveTextContent("Trwa zapisywanie kopii");
        rerender(<DispatchStatus draft={dispatch({ state: "SENT", copyState: "OK" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} />);
        expect(screen.getByRole("status")).toBe(status);
        expect(status).toHaveTextContent("Kopia zapisana w Wysłanych");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("kopia PENDING -> FAILED: kapsułka w regionie status i istotny błąd w role alert", () => {
        const { rerender } = renderStatus(dispatch({ state: "SENT", copyState: "PENDING" }));
        const status = screen.getByRole("status");
        rerender(<DispatchStatus draft={dispatch({ state: "SENT", copyState: "FAILED", copyError: "brak miejsca" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} />);
        expect(screen.getByRole("status")).toBe(status);
        expect(status).toHaveTextContent("Problem z potwierdzeniem kopii");
        expect(screen.getByRole("alert")).toHaveTextContent("brak miejsca");
    });

    it("ostrzeżenie z formularzem doprecyzowania nie jest aktywnym regionem", () => {
        renderStatus(dispatch({ state: "TO_CLARIFY", clarifyReason: "UNKNOWN" }));
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByRole("status").querySelector("input")).toBeNull();
    });

    it("wysłano z niepotwierdzoną kopią to nie błąd wysyłki", () => {
        renderStatus(dispatch({ state: "SENT", copyState: "FAILED" }));
        expect(screen.getByText(/^Wysyłka:/)).toHaveClass("ui-tone-sent");
        expect(screen.getByText("Problem z potwierdzeniem kopii")).not.toHaveClass("ui-tone-error");
    });
});

describe("MessageView", () => {
    const base = { id: 5, subject: "Temat", from: "a@example.org", to: "b@example.org", date: "2026-12-01T10:00:00Z", body: "Treść", _mailbox: { id: 1, address: "p@example.org", projectOurId: "ABC" } };
    const view = (needsAction?: boolean) => render(<MessageView messageId={5} viewedMailboxId={1} onChanged={vi.fn()} needsAction={needsAction} />);

    it("kierunek tylko z jednoznacznych danych; kontekst reakcji z propa", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, locations: [{ mailboxId: 1, folder: "INBOX", direction: "IN" }] }]);
        const first = view(true);
        expect(await screen.findByText("Odebrana")).toHaveClass("ui-tone-received");
        expect(screen.getByText("Do przejrzenia")).toHaveClass("ui-tone-attention");
        first.unmount();
        mocks.fetchThread.mockResolvedValue([{ ...base, locations: [{ mailboxId: 1, folder: "INBOX", direction: "IN" }, { mailboxId: 1, folder: "SENT", direction: "OUT" }] }]);
        view();
        await screen.findByText("Temat");
        expect(screen.queryByText("Odebrana")).not.toBeInTheDocument();
        expect(screen.queryByText("Wysłana")).not.toBeInTheDocument();
        expect(screen.queryByText("Do przejrzenia")).not.toBeInTheDocument();
    });
});
