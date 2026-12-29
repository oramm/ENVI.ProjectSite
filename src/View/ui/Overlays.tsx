import React, { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Modal as BaseModal, Overlay } from "@restart/ui";
import type { ModalProps as BaseModalProps, OverlayProps } from "@restart/ui";
import ModalManager from "@restart/ui/ModalManager";
import { CloseButton } from "./Button";
import { cx, mergeRefs, polymorphic, styled } from "./core";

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

const TitleContext = React.createContext<string | undefined>(undefined);

/** Tytuł nazywa okno dla czytnika ekranu; własne `id` ma pierwszeństwo. */
const title = (displayName: string, base: string) =>
    polymorphic<"div">(displayName, ({ as: Component = "div", className, ...props }, ref) => (
        <Component id={useContext(TitleContext)} {...props} ref={ref} className={cx(base, className)} />
    ));

/** Otwarte okna i szuflady, ostatnie jest na wierzchu. Szuflada ma osobny ModalManager, więc on tego nie wie. */
const layers: React.RefObject<HTMLElement>[] = [];

const focusable = "a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, iframe, [tabindex]";

const tabStops = (layer: HTMLElement) =>
    [...layer.querySelectorAll<HTMLElement>(focusable)].filter((stop) => stop.tabIndex >= 0 && (stop.checkVisibility?.() ?? true));

/** Tab nie wychodzi z okien. Z okna pod szufladą (można w nim kliknąć pole) wraca za ostatnim polem do szuflady. */
function keepTabInside(event: KeyboardEvent, top: HTMLElement) {
    const active = document.activeElement;
    const inside = active?.closest<HTMLElement>("[role='dialog']");
    if (event.defaultPrevented || (!inside && active !== document.body)) return;
    const stops = tabStops(inside ?? top), back = event.shiftKey;
    if (inside && active !== stops[back ? 0 : stops.length - 1] && !(back && active === inside)) return;
    event.preventDefault();
    const next = tabStops(top);
    next[back ? next.length - 1 : 0]?.focus();
}

/** Wspólne zachowanie okna i szuflady: nazwa, Escape tylko dla górnej warstwy, Tab w środku. */
function Layer({ onHide, onEscapeKeyDown, renderDialog, ...props }: BaseModalProps & { renderDialog: NonNullable<BaseModalProps["renderDialog"]> }) {
    const titleId = useId();
    const layer = useRef<HTMLElement>(null);
    const escapeTaken = useRef(false);
    const onTop = () => layers[layers.length - 1] === layer && !escapeTaken.current;
    useEffect(() => {
        layers.push(layer);
        // Menu, z którego otwarto okno, zamykając się zabiera fokus na swój przycisk. Okno bierze go z powrotem, a przycisk dostaje po zamknięciu.
        let opener: HTMLElement | undefined;
        const timer = setTimeout(() => {
            const active = document.activeElement;
            if (layers[layers.length - 1] !== layer || !(active instanceof HTMLElement) || active === document.body || layer.current?.contains(active)) return;
            opener = active;
            layer.current?.focus();
        });
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Tab" && layers[layers.length - 1] === layer) keepTabInside(event, layer.current!);
        };
        // Lista podpowiedzi i dymek znikają, zanim zdarzenie dojdzie do dokumentu, więc sprawdzamy je na początku.
        const beforeKeyDown = () => { escapeTaken.current = !!document.querySelector(".rbt-menu, .ui-popover"); };
        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("keydown", beforeKeyDown, true);
        return () => {
            clearTimeout(timer);
            opener?.focus();
            layers.splice(layers.indexOf(layer), 1);
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("keydown", beforeKeyDown, true);
        };
    }, []);
    return (
        <CloseContext.Provider value={onHide}>
            <TitleContext.Provider value={titleId}>
                <BaseModal aria-labelledby={props["aria-label"] ? undefined : titleId} {...props} show
                    onHide={() => { if (onTop()) onHide?.(); }}
                    onEscapeKeyDown={(event) => { if (onTop()) onEscapeKeyDown?.(event); }}
                    renderDialog={(dialogProps) => renderDialog({ ...dialogProps, "data-ui-open": "", ref: mergeRefs(dialogProps.ref, layer) } as typeof dialogProps)} />
            </TitleContext.Provider>
        </CloseContext.Provider>
    );
}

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
        <Layer {...props} onHide={onHide} backdrop={backdrop}
            onEscapeKeyDown={(event) => {
                if (keyboard) return;
                event.preventDefault();
                if (backdrop === "static") refuse();
            }}
            renderBackdrop={(backdropProps) => <div {...backdropProps} className="ui-backdrop" />}
            renderDialog={(dialogProps) => (
                <div {...dialogProps} className={cx("ui-modal", className)} onClick={handleClick}>
                    <div ref={dialog} onMouseDown={() => { pressedInside.current = true; }}
                        className={cx("ui-modal-dialog", size && modalSizes[size], centered && "ui-modal-centered",
                            scrollable && "ui-modal-scrollable", fullscreen && "ui-modal-fullscreen", dialogClassName)}>
                        <div className={cx("ui-modal-content", contentClassName)}>{children}</div>
                    </div>
                </div>
            )} />
    );
}

export const Modal = Object.assign(ModalRoot, {
    Header: header("ui-modal-header"),
    Title: title("Modal.Title", "ui-modal-title"),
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
        <Layer {...rest} onHide={onHide} enforceFocus={enforceFocus && !scroll} manager={scroll ? scrollManager : undefined}
            renderBackdrop={(backdropProps) => <div {...backdropProps} className="ui-offcanvas-backdrop" />}
            renderDialog={(dialogProps) => <div {...dialogProps} className={cx("ui-offcanvas", className)}>{children}</div>} />
    );
}

export const Offcanvas = Object.assign(OffcanvasRoot, {
    Header: header("ui-offcanvas-header"),
    Title: title("Offcanvas.Title", "ui-offcanvas-title"),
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
    useEffect(() => {
        if (!show) return;
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setShow(false); };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [show]);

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
