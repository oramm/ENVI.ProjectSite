import { expect } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";

export const icon = (name: string, root: ParentNode = document) => root.querySelector('[data-icon="' + name + '"]');

export async function confirmDelete(root: ParentNode = document) {
    fireEvent.click((icon("ellipsis-vertical", root) ?? icon("ellipsis", root))!);
    fireEvent.click(icon("trash", root)!);
    const ok = await screen.findByText("Ok");
    await act(async () => { fireEvent.click(ok); });
}

export async function submitModal() {
    const submit = await screen.findByRole("button", { name: /Zatwierdź/ });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(submit).not.toBeInTheDocument());
}
