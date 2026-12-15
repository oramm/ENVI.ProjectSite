import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RepositoryReact from "../React/RepositoryReact";
import { MessageView } from "./MessageView";

const mocks = vi.hoisted(() => ({ fetchThread: vi.fn(), confirmSent: vi.fn() }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()),
    fetchThread: mocks.fetchThread, confirmSent: mocks.confirmSent,
}));

const base = { id: 5, subject: "Temat", from: "a@x.pl", to: "b@x.pl", date: "2026-12-01T10:00:00Z", _mailbox: { id: 1, address: "p@envi.com.pl", projectOurId: "ABC" } };

describe("MessageView", () => {
    beforeEach(() => { vi.clearAllMocks(); vi.spyOn(RepositoryReact, "request").mockResolvedValue([]); });

    it("HTML maila w iframe z sandbox allow-popups, bez skryptów i bez same-origin, z CSP w srcDoc", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, html: "<p onclick='x()'>Treść</p><script>alert(1)</script>" }]);
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        const frame = await screen.findByTitle("Treść wiadomości");
        expect(frame.getAttribute("sandbox")).toBe("allow-popups");
        const doc = frame.getAttribute("srcdoc")!;
        expect(doc).toContain("Content-Security-Policy");
        expect(doc).toContain("Treść");
        expect(doc).not.toMatch(/<script|onclick/);
    });

    it("bez HTML pokazuje tekst, a propozycję wysłania potwierdza jednym kliknięciem", async () => {
        mocks.fetchThread.mockResolvedValue([{ ...base, body: "Zwykły tekst", _sentMatch: { level: "HIGH", letterId: 9, letterNumber: "7093" } }]);
        mocks.confirmSent.mockResolvedValue({});
        render(<MessageView messageId={5} scope={base._mailbox} onChanged={vi.fn()} />);
        expect(await screen.findByText("Zwykły tekst")).toBeInTheDocument();
        expect(screen.queryByTitle("Treść wiadomości")).toBeNull();
        expect(screen.getByText(/Mail leży w Wysłanych skrzynki projektu/)).toBeInTheDocument();
        screen.getByText("Potwierdź").click();
        await waitFor(() => expect(mocks.confirmSent).toHaveBeenCalledWith(5, 9));
    });
});
