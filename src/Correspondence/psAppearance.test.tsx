/** FRONT_TAILWIND-3: wariant `appearance="ps"` statusu wysylki i wiadomosci; bez propa wyglad jak dotad. */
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
const renderStatus = (draft: Dispatch, appearance?: "legacy" | "ps") => render(<DispatchStatus draft={draft} disabled={false} resolve={vi.fn()} copy={vi.fn()} appearance={appearance} />);

describe("DispatchStatus", () => {
    it("domyslnie <strong role=status> i Alert Bootstrapa", () => {
        const { container } = renderStatus(dispatch({ state: "TO_CLARIFY", clarifyReason: "UNKNOWN" }));
        expect(screen.getByRole("status").tagName).toBe("STRONG");
        expect(container.querySelector(".alert.alert-warning")).toBeInTheDocument();
        expect(container.innerHTML).not.toContain("tw-");
    });

    it("ps: stan, powod i kopia jako kapsulki; potwierdzenie to natywny przycisk, brak klas alert", () => {
        const { container } = renderStatus(dispatch({ state: "TO_CLARIFY", clarifyReason: "PARTIAL", copyState: "FAILED", copyError: "x" }), "ps");
        expect(screen.getByText("Wysyłka: wymaga wyjaśnienia")).toHaveClass("tw-bg-ps-status-clarify-bg");
        expect(screen.getByText("Częściowe przyjęcie")).toHaveClass("tw-bg-ps-warning-bg");
        expect(screen.getByText("Problem z potwierdzeniem kopii")).toHaveClass("tw-bg-ps-warning-bg");
        const button = screen.getByRole("button", { name: "Uznaj za wysłane" });
        expect(button).toHaveAttribute("type", "button");
        expect(button).toHaveClass("tw-bg-ps-primary");
        expect(container.querySelector(".alert, .btn")).not.toBeInTheDocument();
    });

    it("domyslnie: ten sam <strong role=status> przy PENDING -> OK i -> FAILED, role=alert tylko dla FAILED", () => {
        const base = { state: "SENT" } as const;
        const ok = renderStatus(dispatch({ ...base, copyState: "PENDING" }));
        const strong = screen.getByRole("status");
        expect(strong.tagName).toBe("STRONG");
        expect(screen.queryAllByRole("alert")).toHaveLength(0);
        ok.rerender(<DispatchStatus draft={dispatch({ ...base, copyState: "OK" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} />);
        expect(screen.getByRole("status")).toBe(strong);
        expect(screen.queryAllByRole("alert")).toHaveLength(0);
        ok.rerender(<DispatchStatus draft={dispatch({ ...base, copyState: "FAILED", copyError: "brak miejsca" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} />);
        expect(screen.getByRole("status")).toBe(strong);
        expect(screen.getAllByRole("alert")).toHaveLength(1);
        expect(screen.getByRole("alert")).toHaveTextContent("brak miejsca");
    });

    it("ps: kopia PENDING -> OK jest ogłaszana w jednym regionie status, bez role alert", () => {
        const { rerender } = renderStatus(dispatch({ state: "SENT", copyState: "PENDING" }), "ps");
        const status = screen.getByRole("status");
        expect(status).toHaveTextContent("Trwa zapisywanie kopii");
        rerender(<DispatchStatus draft={dispatch({ state: "SENT", copyState: "OK" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} appearance="ps" />);
        expect(screen.getByRole("status")).toBe(status);
        expect(status).toHaveTextContent("Kopia zapisana w Wysłanych");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("ps: kopia PENDING -> FAILED: kapsułka w regionie status i istotny błąd w role alert", () => {
        const { rerender } = renderStatus(dispatch({ state: "SENT", copyState: "PENDING" }), "ps");
        const status = screen.getByRole("status");
        rerender(<DispatchStatus draft={dispatch({ state: "SENT", copyState: "FAILED", copyError: "brak miejsca" })} disabled={false} resolve={vi.fn()} copy={vi.fn()} appearance="ps" />);
        expect(screen.getByRole("status")).toBe(status);
        expect(status).toHaveTextContent("Problem z potwierdzeniem kopii");
        expect(screen.getByRole("alert")).toHaveTextContent("brak miejsca");
    });

    it("ps: ostrzeżenie z formularzem doprecyzowania nie jest aktywnym regionem", () => {
        renderStatus(dispatch({ state: "TO_CLARIFY", clarifyReason: "UNKNOWN" }), "ps");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByRole("status").querySelector("input")).toBeNull();
    });

    it("ps: wysłano z niepotwierdzoną kopią to nie błąd wysyłki", () => {
        renderStatus(dispatch({ state: "SENT", copyState: "FAILED" }), "ps");
        expect(screen.getByText(/^Wysyłka:/)).toHaveClass("tw-bg-ps-status-sent-bg");
        expect(screen.getByText("Problem z potwierdzeniem kopii")).not.toHaveClass("tw-bg-ps-error-bg");
    });
});

describe("MessageView", () => {
    const base = { id: 5, subject: "Temat", from: "a@x.pl", to: "b@x.pl", date: "2026-12-01T10:00:00Z", body: "Treść", _mailbox: { id: 1, address: "p@envi.com.pl", projectOurId: "ABC" } };
    const view = (appearance?: "ps", needsAction?: boolean) => render(<MessageView messageId={5} viewedMailboxId={1} mailboxes={[]} onChanged={vi.fn()} appearance={appearance} needsAction={needsAction} />);

    it("domyslnie bez kapsulek statusu", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, locations: [{ mailboxId: 1, folder: "INBOX", direction: "IN" }] }]);
        view();
        await screen.findByText("Temat");
        expect(screen.queryByText("Odebrana")).not.toBeInTheDocument();
    });

    it("ps: kierunek tylko z jednoznacznych danych; kontekst reakcji z propa", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, locations: [{ mailboxId: 1, folder: "INBOX", direction: "IN" }] }]);
        const first = view("ps", true);
        expect(await screen.findByText("Odebrana")).toHaveClass("tw-bg-ps-status-received-bg");
        expect(screen.getByText("Wymaga reakcji")).toHaveClass("tw-bg-ps-status-attention-bg");
        first.unmount();
        mocks.fetchThread.mockResolvedValue([{ ...base, locations: [{ mailboxId: 1, folder: "INBOX", direction: "IN" }, { mailboxId: 1, folder: "SENT", direction: "OUT" }] }]);
        view("ps");
        await screen.findByText("Temat");
        expect(screen.queryByText("Odebrana")).not.toBeInTheDocument();
        expect(screen.queryByText("Wysłana")).not.toBeInTheDocument();
        expect(screen.queryByText("Wymaga reakcji")).not.toBeInTheDocument();
    });
});
