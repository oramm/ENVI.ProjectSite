/**
 * FRONT_TAILWIND-3: warianty `appearance="ps"` istniejacych komponentow. Domyslny wyglad ("legacy") ma zostac taki jak dotad
 * (Bootstrap), wariant ps ma dac klasy PS, natywne przyciski i dostepne komunikaty.
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MainSetup from "../React/MainSetupReact";
import { AlertComponent, EditIconButton, LetterStatusBadge } from "./Resultsets/CommonComponents";
import { GeneralAddNewModalButton, GeneralEditModalButton } from "./Modals/GeneralModalButtons";
import { psButtonClass } from "./psAppearance";

afterEach(() => vi.useRealTimers());

describe("LetterStatusBadge", () => {
    it("domyslnie Bootstrapowy Badge jak dotad", () => {
        render(<LetterStatusBadge status={MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED} />);
        const el = screen.getByText(MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED);
        expect(el).toHaveClass("badge", "bg-danger");
        expect(el.className).not.toMatch(/tw-/);
    });

    it("ps: kapsulka bez klas Badge, 'wymaga odpowiedzi' bursztynowe, nieznany status neutralny, pusty nic", () => {
        const { container, rerender } = render(<LetterStatusBadge status={MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED} appearance="ps" />);
        const el = screen.getByText(MainSetup.IncomingLetterStatus.RESPONSE_REQUIRED);
        expect(el).toHaveClass("tw-rounded-ps-pill", "tw-bg-ps-status-attention-bg", "tw-text-ps-status-attention-fg");
        expect(el).not.toHaveClass("badge");
        rerender(<LetterStatusBadge status="Coś nowego" appearance="ps" />);
        expect(screen.getByText("Status: Coś nowego")).toHaveClass("tw-bg-ps-neutral-bg");
        rerender(<LetterStatusBadge status="" appearance="ps" />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe("AlertComponent", () => {
    it("domyslnie Alert Bootstrapa, znika po 3 s", () => {
        vi.useFakeTimers();
        const { container } = render(<AlertComponent message="Zapisano" type="success" />);
        expect(container.querySelector(".alert.alert-success.alert-dismissible")).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(3000); });
        expect(container).toBeEmptyDOMElement();
    });

    it("ps: blad ma rola alert, nie znika sam, zamykany natywnym przyciskiem z nazwa", () => {
        vi.useFakeTimers();
        const { container } = render(<AlertComponent message="Nie zapisano" type="danger" appearance="ps" />);
        act(() => { vi.advanceTimersByTime(60000); });
        const alert = screen.getByRole("alert");
        expect(alert).toHaveTextContent("Nie zapisano");
        expect(alert).toHaveClass("tw-bg-ps-error-bg");
        expect(alert).not.toHaveClass("alert");
        const close = screen.getByRole("button", { name: "Zamknij komunikat" });
        expect(close.tagName).toBe("BUTTON");
        expect(close).toHaveAttribute("type", "button");
        fireEvent.click(close);
        expect(container).toBeEmptyDOMElement();
    });

    it("ps: informacja ma rola status, jawny czas zamyka komunikat", () => {
        vi.useFakeTimers();
        render(<AlertComponent message="Gotowe" type="info" appearance="ps" timeout={2000} />);
        expect(screen.getByRole("status")).toHaveTextContent("Gotowe");
        act(() => { vi.advanceTimersByTime(2000); });
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
});

describe("AlertComponent: czasomierz", () => {
    it.each(["legacy", "ps"] as const)("%s: odmontowanie anuluje czasomierz, timeout=0 nie zostawia nic po odmontowaniu", appearance => {
        vi.useFakeTimers();
        const view = render(<AlertComponent message="x" type="info" appearance={appearance} timeout={5000} />);
        expect(vi.getTimerCount()).toBe(1);
        view.unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("timeout=0: legacy zamyka od razu (jak dotad), ps nie ustawia czasomierza i nie znika", () => {
        vi.useFakeTimers();
        const legacy = render(<AlertComponent message="x" type="info" timeout={0} />);
        act(() => { vi.advanceTimersByTime(1); });
        expect(legacy.container).toBeEmptyDOMElement();
        legacy.unmount();
        const ps = render(<AlertComponent message="y" type="info" appearance="ps" timeout={0} />);
        expect(vi.getTimerCount()).toBe(0);
        act(() => { vi.advanceTimersByTime(60000); });
        expect(screen.getByRole("status")).toHaveTextContent("y");
        ps.unmount();
    });
});

describe("przyciski", () => {
    const editProps = (buttonProps: object) => ({ modalProps: { onEdit: vi.fn(), ModalBodyComponent: () => <div>TRESC-OKNA</div>, modalTitle: "t", initialData: { id: 1 }, repository: {}, makeValidationSchema: () => ({}) }, buttonProps }) as unknown as React.ComponentProps<typeof GeneralEditModalButton>;

    it("ikonowa edycja ps z buttonIsDisabled: klik, Enter i Spacja nie otwieraja okna; bez blokady przycisk jest aktywny", () => {
        const view = render(<GeneralEditModalButton {...editProps({ appearance: "ps", buttonIsDisabled: true })} />);
        const button = screen.getByRole("button", { name: "Edytuj" });
        expect(button).toBeDisabled();
        fireEvent.click(button);
        fireEvent.keyDown(button, { key: "Enter" });
        fireEvent.keyUp(button, { key: " " });
        expect(screen.queryByText("TRESC-OKNA")).not.toBeInTheDocument();
        view.unmount();
        render(<GeneralEditModalButton {...editProps({ appearance: "ps" })} />);
        expect(screen.getByRole("button", { name: "Edytuj" })).toBeEnabled();
    });

    it("ikona edycji: domyslnie span jak dotad, ps natywny przycisk z nazwa i bez propagacji submit", () => {
        const onClick = vi.fn();
        const { container, rerender } = render(<EditIconButton layout="horizontal" onClick={onClick} />);
        expect(container.querySelector("span.icon")).toBeInTheDocument();
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
        rerender(<EditIconButton layout="horizontal" onClick={onClick} appearance="ps" />);
        const button = screen.getByRole("button", { name: "Edytuj" });
        expect(button).toHaveAttribute("type", "button");
        expect(container.querySelector(".icon")).not.toBeInTheDocument();
        expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    const modalProps = { modalProps: { onAddNew: vi.fn(), ModalBodyComponent: () => null, modalTitle: "t", repository: {}, makeValidationSchema: () => ({}) } } as never;
    const add = (buttonProps: object) => render(<GeneralAddNewModalButton {...(modalProps as unknown as { modalProps: never })} buttonProps={{ buttonCaption: "Dodaj", ...buttonProps }} />);

    it("przycisk otwierajacy okno: domyslnie Bootstrap, ps natywny z klasami PS, brak odpowiednika = Bootstrap", () => {
        const first = add({ buttonVariant: "danger" });
        expect(screen.getByRole("button", { name: "Dodaj" })).toHaveClass("btn", "btn-danger");
        first.unmount();
        const second = add({ buttonVariant: "danger", appearance: "ps", buttonIsDisabled: true });
        const ps = screen.getByRole("button", { name: "Dodaj" });
        expect(ps).toHaveAttribute("type", "button");
        expect(ps).toBeDisabled();
        expect(ps).toHaveClass("tw-bg-ps-danger", "tw-border-solid", "tw-min-h-ps-compact");
        expect(ps).not.toHaveClass("btn");
        second.unmount();
        add({ buttonVariant: "warning", appearance: "ps" });
        expect(screen.getByRole("button", { name: "Dodaj" })).toHaveClass("btn", "btn-warning");
    });

    it("psButtonClass: stan trwaly zamiast koloru zwyklego i hover, nieznany wariant undefined", () => {
        expect(psButtonClass("primary")).toContain("enabled:hover:tw-bg-ps-primary-hover");
        const pressed = psButtonClass("primary", { active: true })!;
        expect(pressed).toContain("tw-bg-ps-primary-active");
        expect(pressed).not.toContain("tw-bg-ps-primary ");
        expect(pressed).not.toContain("hover:");
        expect(psButtonClass("warning")).toBeUndefined();
    });
});
