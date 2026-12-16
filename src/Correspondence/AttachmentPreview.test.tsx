import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttachmentPreview } from "./AttachmentPreview";

const mocks = vi.hoisted(() => ({ fetchBlob: vi.fn() }));
vi.mock("./correspondenceApi", async importOriginal => ({
    ...(await importOriginal<typeof import("./correspondenceApi")>()), fetchAttachmentBlob: mocks.fetchBlob, saveBlob: vi.fn(),
}));

describe("AttachmentPreview", () => {
    beforeEach(() => {
        URL.createObjectURL = vi.fn(() => "blob:test");
        URL.revokeObjectURL = vi.fn();
    });
    it("pokazuje PDF z blobu i zwalnia go przy zamknięciu", async () => {
        mocks.fetchBlob.mockResolvedValue(new Blob(["%PDF"], { type: "application/pdf" }));
        const { unmount } = render(<AttachmentPreview url="u" filename="a.pdf" onClose={vi.fn()} />);
        const frame = await screen.findByTitle("a.pdf");
        expect(frame.getAttribute("src")).toBe("blob:test");
        unmount();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    });
    it("pokazuje błąd serwera", async () => {
        mocks.fetchBlob.mockRejectedValue(new Error("Skrzynka zmieniła numerację - odśwież"));
        render(<AttachmentPreview url="u" filename="a.pdf" onClose={vi.fn()} />);
        await waitFor(() => expect(screen.getByText(/zmieniła numerację/)).toBeInTheDocument());
    });
    it("pkt 6: typ spoza PDF i obrazów nie trafia do ramki ani <img> (np. HTML podany jako plik)", async () => {
        mocks.fetchBlob.mockResolvedValue(new Blob(["<script>"], { type: "text/html" }));
        render(<AttachmentPreview url="u" filename="a.pdf" onClose={vi.fn()} />);
        expect(await screen.findByText(/nie można pokazać w przeglądarce/)).toBeInTheDocument();
        expect(screen.queryByTitle("a.pdf")).toBeNull();
        expect(URL.createObjectURL).not.toHaveBeenCalled();
    });
});
