/** Wspólny wygląd PS: kapsułki, natywne przyciski i dostępne komunikaty. */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import { AlertComponent, EditIconButton, LetterStatusBadge } from "./Resultsets/CommonComponents";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "./Modals/GeneralModalButtons";
import { psButtonClass } from "./psAppearance";

afterEach(() => vi.useRealTimers());

describe("LetterStatusBadge", () => {
    it("kapsulka: 'wymaga odpowiedzi' bursztynowe, nieznany status neutralny, pusty nic", () => {
        const { container, rerender } = render(<LetterStatusBadge status={MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED} />);
        const el = screen.getByText(MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED);
        expect(el).toHaveClass("ui-badge", "ui-tone-attention");
        rerender(<LetterStatusBadge status="Coś nowego" />);
        expect(screen.getByText("Status: Coś nowego")).toHaveClass("ui-tone-neutral");
        rerender(<LetterStatusBadge status="" />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe("AlertComponent", () => {
    it("domyslnie znika po 3 s", () => {
        vi.useFakeTimers();
        const { container } = render(<AlertComponent message="Zapisano" type="success" />);
        expect(screen.getByRole("status")).toHaveClass("ui-message", "ui-tone-success");
        act(() => { vi.advanceTimersByTime(3000); });
        expect(container).toBeEmptyDOMElement();
    });

    it("blad ma rola alert, bez czasu zostaje, zamykany natywnym przyciskiem z nazwa", () => {
        vi.useFakeTimers();
        const { container } = render(<AlertComponent message="Nie zapisano" type="danger" timeout={0} />);
        act(() => { vi.advanceTimersByTime(60000); });
        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent("Nie zapisano");
        expect(alert).toHaveClass("ui-tone-error");
        const close = screen.getByRole("button", { name: "Zamknij komunikat" });
        expect(close.tagName).toBe("BUTTON");
        expect(close).toHaveAttribute("type", "button");
        fireEvent.click(close);
        expect(container).toBeEmptyDOMElement();
    });

    it("informacja ma rola status, jawny czas zamyka komunikat", () => {
        vi.useFakeTimers();
        render(<AlertComponent message="Gotowe" type="info" timeout={2000} />);
        expect(screen.getByRole("status")).toHaveTextContent("Gotowe");
        act(() => { vi.advanceTimersByTime(2000); });
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
});

describe("AlertComponent: czasomierz", () => {
    it("odmontowanie anuluje czasomierz", () => {
        vi.useFakeTimers();
        const view = render(<AlertComponent message="x" type="info" timeout={5000} />);
        expect(vi.getTimerCount()).toBe(1);
        view.unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("timeout=0 nie ustawia czasomierza i komunikat nie znika", () => {
        vi.useFakeTimers();
        render(<AlertComponent message="y" type="info" timeout={0} />);
        expect(vi.getTimerCount()).toBe(0);
        act(() => { vi.advanceTimersByTime(60000); });
        expect(screen.getByRole("status")).toHaveTextContent("y");
    });
});

describe("przyciski", () => {
    const editProps = (buttonProps: object) => ({ modalProps: { onEdit: vi.fn(), ModalBodyComponent: () => <div>TRESC-OKNA</div>, modalTitle: "t", initialData: { id: 1 }, repository: {}, makeValidationSchema: () => ({}) }, buttonProps }) as unknown as React.ComponentProps<typeof GeneralEditModalButton>;

    it("ikonowa edycja z buttonIsDisabled: klik, Enter i Spacja nie otwieraja okna; bez blokady przycisk jest aktywny", () => {
        const view = render(<GeneralEditModalButton {...editProps({ buttonIsDisabled: true })} />);
        const button = screen.getByRole("button", { name: "Edytuj" });
        expect(button).toBeDisabled();
        fireEvent.click(button);
        fireEvent.keyDown(button, { key: "Enter" });
        fireEvent.keyUp(button, { key: " " });
        expect(screen.queryByText("TRESC-OKNA")).not.toBeInTheDocument();
        view.unmount();
        render(<GeneralEditModalButton {...editProps({})} />);
        expect(screen.getByRole("button", { name: "Edytuj" })).toBeEnabled();
    });

    it("ikona edycji: natywny przycisk z nazwa i bez propagacji submit", () => {
        const onClick = vi.fn();
        const { container } = render(<EditIconButton layout="horizontal" onClick={onClick} />);
        const button = screen.getByRole("button", { name: "Edytuj" });
        expect(button).toHaveAttribute("type", "button");
        expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    const modalProps = { modalProps: { onAddNew: vi.fn(), ModalBodyComponent: () => null, modalTitle: "t", repository: {}, makeValidationSchema: () => ({}) } } as never;
    const add = (buttonProps: object) => render(<GeneralAddNewModalButton {...(modalProps as unknown as { modalProps: never })} buttonProps={{ buttonCaption: "Dodaj", ...buttonProps }} />);

    it("przycisk otwierajacy okno: klasa wariantu, stan wylaczony i wcisniety", () => {
        const first = add({ buttonVariant: "danger", buttonIsDisabled: true });
        const button = screen.getByRole("button", { name: "Dodaj" });
        expect(button).toHaveAttribute("type", "button");
        expect(button).toBeDisabled();
        expect(button).toHaveClass("ui-btn", "ui-btn-danger");
        first.unmount();
        add({ buttonVariant: "warning", buttonIsActive: true });
        expect(screen.getByRole("button", { name: "Dodaj" })).toHaveClass("ui-btn", "ui-btn-warning", "ui-active");
    });

    it("psButtonClass: stan trwaly osobna klasa", () => {
        expect(psButtonClass("primary")).toBe("ui-btn ui-btn-primary");
        expect(psButtonClass("primary", { active: true })).toBe("ui-btn ui-btn-primary ui-active");
    });
});
