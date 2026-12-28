import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Modal as BaseModal, Overlay } from "@restart/ui";
import type { ModalProps as BaseModalProps, OverlayProps } from "@restart/ui";
import ModalManager from "@restart/ui/ModalManager";
import { CloseButton } from "./Button";
import { cx, mergeRefs, styled } from "./core";

/** Czy nad ekranem jest otwarte okno, lista, dymek albo podpowiedzi pola (react-bootstrap-typeahead). */
export const hasOpenOverlay = () => !!document.querySelector("[data-ui-open], .rbt-menu, [role='menu']");

const CloseContext = React.createContext<(() => void) | undefined>(undefined);

type HeaderProps = { closeButton?: boolean; closeLabel?: string } & React.HTMLAttributes<HTMLDivElement>;

const header = (base: string) =>
    function OverlayHeader({ closeButton, closeLabel = "Zamknij okno", className, children, ...props }: HeaderProps) {
        const close = useContext(CloseContext);
        return (
            <div {...props} className={cx(base, className)}>
                {children}
                {closeButton && <CloseButton aria-label={closeLabel} onClick={() => close?.()} />}
            </div>
        );
    };

type WindowProps = Pick<BaseModalProps, "backdrop" | "keyboard" | "enforceFocus" | "autoFocus" | "restoreFocus" | "onShow"> & {
    show?: boolean;
    onHide?: () => void;
    onEntered?: () => void;
    onExited?: () => void;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onShow">;

/** Okna otwierają się i zamykają bez animacji, więc oba zdarzenia idą zaraz po zmianie `show`. */
function useShowEvents(show: boolean | undefined, onEntered?: () => void, onExited?: () => void) {
    const latest = useRef({ onEntered, onExited });
    latest.current = { onEntered, onExited };
    const wasShown = useRef(false);
    useEffect(() => {
        if (show) latest.current.onEntered?.();
        else if (wasShown.current) latest.current.onExited?.();
        wasShown.current = !!show;
    }, [show]);
}

type ModalProps = WindowProps & {
    size?: "sm" | "lg" | "xl";
    centered?: boolean;
    scrollable?: boolean;
    fullscreen?: true;
    dialogClassName?: string;
    contentClassName?: string;
};

const modalSizes = { sm: "ui-modal-sm", lg: "ui-modal-lg", xl: "ui-modal-xl" };

function ModalRoot({
    show, onHide, onEntered, onExited, backdrop = true, keyboard = true, size, centered, scrollable, fullscreen,
    dialogClassName, contentClassName, className, onClick, children, ...props
}: ModalProps) {
    const dialog = useRef<HTMLDivElement>(null);
    const pressedInside = useRef(false);
    useShowEvents(show, onEntered, onExited);
    if (!show) return null;

    const refuse = () => { dialog.current?.animate?.([{ transform: "scale(1.02)" }, { transform: "none" }], 150); };
    const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
        onClick?.(event);
        // Zaznaczanie tekstu zakończone poza oknem nie jest kliknięciem w tło.
        const outside = event.target === event.currentTarget && !pressedInside.current;
        pressedInside.current = false;
        if (!outside || !backdrop) return;
        if (backdrop === "static") refuse();
        else onHide?.();
    };

    return (
        <CloseContext.Provider value={onHide}>
            <BaseModal {...props} show onHide={onHide} backdrop={backdrop}
                onEscapeKeyDown={(event) => {
                    if (keyboard) return;
                    event.preventDefault();
                    if (backdrop === "static") refuse();
                }}
                renderBackdrop={(backdropProps) => <div {...backdropProps} className="ui-backdrop" />}
                renderDialog={(dialogProps) => (
                    <div {...dialogProps} data-ui-open="" className={cx("ui-modal", className)} onClick={handleClick}>
                        <div ref={dialog} onMouseDown={() => { pressedInside.current = true; }}
                            className={cx("ui-modal-dialog", size && modalSizes[size], centered && "ui-modal-centered",
                                scrollable && "ui-modal-scrollable", fullscreen && "ui-modal-fullscreen", dialogClassName)}>
                            <div className={cx("ui-modal-content", contentClassName)}>{children}</div>
                        </div>
                    </div>
                )} />
        </CloseContext.Provider>
    );
}

export const Modal = Object.assign(ModalRoot, {
    Header: header("ui-modal-header"),
    Title: styled("Modal.Title", "div", "ui-modal-title"),
    Body: styled("Modal.Body", "div", "ui-modal-body"),
    Footer: styled("Modal.Footer", "div", "ui-modal-footer"),
});

type OffcanvasProps = WindowProps & { placement?: "end"; scroll?: boolean };

function OffcanvasRoot({ show, onHide, onEntered, onExited, placement: _placement, scroll, enforceFocus = true, className, ...props }: OffcanvasProps) {
    // Panel, przy którym strona ma się dalej przewijać, nie może dzielić blokady przewijania z oknami.
    const [scrollManager] = useState(() => new ModalManager({ handleContainerOverflow: false }));
    useShowEvents(show, onEntered, onExited);
    if (!show) return null;
    const { children, ...rest } = props;
    return (
        <CloseContext.Provider value={onHide}>
            <BaseModal {...rest} show onHide={onHide} enforceFocus={enforceFocus && !scroll} manager={scroll ? scrollManager : undefined}
                renderBackdrop={(backdropProps) => <div {...backdropProps} className="ui-offcanvas-backdrop" />}
                renderDialog={(dialogProps) => <div {...dialogProps} data-ui-open="" className={cx("ui-offcanvas", className)}>{children}</div>} />
        </CloseContext.Provider>
    );
}

export const Offcanvas = Object.assign(OffcanvasRoot, {
    Header: header("ui-offcanvas-header"),
    Title: styled("Offcanvas.Title", "div", "ui-offcanvas-title"),
    Body: styled("Offcanvas.Body", "div", "ui-offcanvas-body"),
});

type BubbleProps = {
    placement?: string;
    arrowProps?: { ref?: React.Ref<HTMLDivElement>; style?: React.CSSProperties };
} & React.HTMLAttributes<HTMLDivElement>;

const bubble = (displayName: string, base: string) => {
    const component = React.forwardRef<HTMLDivElement, BubbleProps>(({ placement, arrowProps, className, children, ...props }, ref) => (
        <div role="tooltip" {...props} ref={ref} data-side={placement?.split("-")[0]} className={cx(base, className)}>
            <div {...arrowProps} className="ui-arrow" />
            {children}
        </div>
    ));
    component.displayName = displayName;
    return component;
};

export const Tooltip = Object.assign(bubble("Tooltip", "ui-tooltip"), { offset: 6 });
export const Popover = Object.assign(bubble("Popover", "ui-popover"), {
    offset: 8,
    Header: styled("Popover.Header", "h3", "ui-popover-header"),
    Body: styled("Popover.Body", "div", "ui-popover-body"),
});

type OverlayTriggerProps = {
    overlay: React.ReactElement | ((props: BubbleProps & React.RefAttributes<HTMLDivElement>) => React.ReactNode);
    children: React.ReactElement;
    trigger?: "click";
    placement?: OverlayProps["placement"];
    delay?: number | { show: number; hide: number };
    rootClose?: boolean;
};

/** Dymek po najechaniu i fokusie albo (`trigger="click"`) po kliknięciu. */
export function OverlayTrigger({ overlay, children, trigger, placement = "top", delay = 0, rootClose }: OverlayTriggerProps) {
    const target = useRef<HTMLElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const [show, setShow] = useState(false);
    const childRef = (children as any).ref;
    const targetRef = useMemo(() => mergeRefs(target, childRef), [childRef]);
    useEffect(() => () => clearTimeout(timer.current), []);

    const change = (next: boolean) => {
        clearTimeout(timer.current);
        const wait = typeof delay === "number" ? delay : next ? delay.show : delay.hide;
        if (wait) timer.current = setTimeout(() => setShow(next), wait);
        else setShow(next);
    };
    const { onClick, onFocus, onBlur, onMouseOver, onMouseOut } = children.props;
    const crossesEdge = (event: React.MouseEvent) => !event.currentTarget.contains(event.relatedTarget as Node | null);
    const handlers = trigger === "click"
        ? { onClick: (event: React.MouseEvent) => { change(!show); onClick?.(event); } }
        : {
            onFocus: (event: React.FocusEvent) => { change(true); onFocus?.(event); },
            onBlur: (event: React.FocusEvent) => { change(false); onBlur?.(event); },
            onMouseOver: (event: React.MouseEvent) => { if (crossesEdge(event)) change(true); onMouseOver?.(event); },
            onMouseOut: (event: React.MouseEvent) => { if (crossesEdge(event)) change(false); onMouseOut?.(event); },
        };
    const offset = typeof overlay !== "function" && overlay.type === Popover ? Popover.offset : Tooltip.offset;

    return (
        <>
            {React.cloneElement(children, { ...handlers, ref: targetRef })}
            {show && (
                <Overlay show target={target} placement={placement} offset={[0, offset]} rootClose={rootClose} onHide={() => change(false)}>
                    {({ style, ...position }, { arrowProps, popper }) => {
                        const bubbleProps = { ...position, style, arrowProps, placement: popper?.placement };
                        if (typeof overlay === "function") return overlay(bubbleProps);
                        return React.cloneElement(overlay, {
                            ...bubbleProps,
                            style: { ...overlay.props.style, ...style },
                            ...(overlay.type === Popover && { "data-ui-open": "" }),
                        });
                    }}
                </Overlay>
            )}
        </>
    );
}
