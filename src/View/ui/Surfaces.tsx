import React, { useContext, useEffect, useRef } from "react";
import { psAlertTone, psTone } from "../psAppearance";
import { CloseButton } from "./Button";
import { colClasses, ColProps } from "./Grid";
import { cx, polymorphic, styled } from "./core";

/** Nazwy kolorów używane w propsach `bg` i `variant` -> para tło + tekst. */
export type Color = string;
const tones: Record<string, string> = {
    primary: psTone.info,
    secondary: psTone.neutral,
    success: psTone.success,
    warning: psTone.warning,
    danger: psTone.error,
    info: psTone.info,
    light: "ui-tone-light",
    dark: "ui-tone-dark",
};

export type BadgeProps = { bg?: Color; text?: Color; pill?: boolean };

/** Kolor pisma wynika z pary tła i tekstu; `text` rozstrzyga tylko na jasnym tle. `bg=""` zostawia kolory w `style`. */
export const Badge = polymorphic<"span", BadgeProps>("Badge", ({ as: Component = "span", bg = "primary", text, pill: _pill, className, ...props }, ref) => {
    const tone = bg === "light" && text && text !== "dark" ? text.replace("-emphasis", "") : bg;
    return <Component {...props} ref={ref} className={cx("ui-badge", tones[tone], className)} />;
});

type AlertProps = { variant?: Color; dismissible?: boolean; show?: boolean; onClose?: () => void };
const alertTones: Record<string, string> = { ...tones, ...psAlertTone };

const AlertRoot = polymorphic<"div", AlertProps>("Alert", ({ variant = "primary", dismissible, show = true, onClose, className, children, ...props }, ref) => show ? (
    <div role="alert" {...props} ref={ref} className={cx("ui-alert", alertTones[variant], dismissible && "ui-alert-dismissible", className)}>
        {dismissible && <CloseButton aria-label="Zamknij komunikat" onClick={() => onClose?.()} />}
        {children}
    </div>
) : null);

export const Alert = Object.assign(AlertRoot, {
    Heading: styled("Alert.Heading", "div", "ui-alert-heading"),
    Link: styled("Alert.Link", "a", "ui-alert-link"),
});

const cardBorders: Record<string, string> = { primary: "ui-card-primary", light: "ui-card-light" };

const CardRoot = polymorphic<"div", { bg?: "light"; border?: string }>("Card", ({ as: Component = "div", bg, border, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx("ui-card", bg && "ui-card-muted", border && cardBorders[border], className)} />
));

export const Card = Object.assign(CardRoot, {
    Header: styled("Card.Header", "div", "ui-card-header"),
    Body: styled("Card.Body", "div", "ui-card-body"),
    Title: styled("Card.Title", "div", "ui-card-title"),
    Text: styled("Card.Text", "p", "ui-card-text"),
});

type TableProps = { size?: "sm"; hover?: boolean; striped?: boolean; bordered?: boolean; responsive?: boolean };

export const Table = React.forwardRef<HTMLTableElement, TableProps & React.TableHTMLAttributes<HTMLTableElement>>(
    ({ size, hover, striped, bordered, responsive, className, ...props }, ref) => {
        const table = (
            <table {...props} ref={ref} className={cx("ui-table", size === "sm" && "ui-table-sm", hover && "ui-table-hover",
                striped && "ui-table-striped", bordered && "ui-table-bordered", className)} />
        );
        return responsive ? <div className="ui-table-responsive">{table}</div> : table;
    }
);
Table.displayName = "Table";

const ListGroupRoot = polymorphic<"div", { variant?: "flush"; numbered?: boolean }>("ListGroup", ({ as: Component = "div", variant, numbered, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx("ui-list-group", variant === "flush" && "ui-list-group-flush", numbered && "ui-list-group-numbered", className)} />
));

const ListGroupItem = polymorphic<"div", { action?: boolean; active?: boolean }>("ListGroup.Item", ({ as, action, active, className, ...props }, ref) => {
    const Component = as ?? (action ? "button" : "div");
    return (
        <Component {...(Component === "button" && { type: "button" })} {...props} ref={ref}
            className={cx("ui-list-group-item", action && "ui-list-group-action", active && "ui-active", className)} />
    );
});

export const ListGroup = Object.assign(ListGroupRoot, { Item: ListGroupItem });

type SpinnerProps = { animation?: "border" | "grow"; size?: "sm"; variant?: "success" };

export const Spinner = polymorphic<"div", SpinnerProps>("Spinner", ({ as: Component = "div", animation = "border", size, variant, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx(animation === "grow" ? "ui-spinner-grow" : "ui-spinner", size === "sm" && "ui-spinner-sm",
        variant === "success" && "ui-spinner-success", className)} />
));

type ProgressBarProps = { now: number; label?: React.ReactNode; variant?: "info" } & React.HTMLAttributes<HTMLDivElement>;

export function ProgressBar({ now, label, variant: _variant, className, ...props }: ProgressBarProps) {
    return (
        <div {...props} className={cx("ui-progress", className)}>
            <div role="progressbar" aria-valuenow={now} aria-valuemin={0} aria-valuemax={100} className="ui-progress-bar" style={{ width: `${now}%` }}>{label}</div>
        </div>
    );
}

export const Placeholder = polymorphic<"span", ColProps & { animation?: "glow" }>("Placeholder", ({ as: Component = "span", animation, className, ...props }, ref) => {
    const { classes, rest, sized } = colClasses(props);
    return <Component {...rest} ref={ref} className={cx(animation ? "ui-placeholder-glow" : "ui-placeholder", ...(sized ? classes : []), className)} />;
});

const ToastClose = React.createContext<(() => void) | undefined>(undefined);
type ToastProps = { show?: boolean; onClose?: () => void; delay?: number; autohide?: boolean; bg?: Color } & React.HTMLAttributes<HTMLDivElement>;

const ToastRoot = React.forwardRef<HTMLDivElement, ToastProps>(({ show = true, onClose, delay = 5000, autohide, bg, className, ...props }, ref) => {
    // Zmiana onClose przy renderze rodzica nie może zaczynać odliczania od nowa.
    const latest = useRef({ onClose, delay });
    useEffect(() => { latest.current = { onClose, delay }; });
    useEffect(() => {
        if (!autohide || !show) return;
        const timer = setTimeout(() => latest.current.onClose?.(), latest.current.delay);
        return () => clearTimeout(timer);
    }, [autohide, show]);
    if (!show) return null;
    return (
        <ToastClose.Provider value={onClose}>
            <div role="alert" aria-live="assertive" aria-atomic="true" {...props} ref={ref} className={cx("ui-toast", bg && tones[bg], className)} />
        </ToastClose.Provider>
    );
});
ToastRoot.displayName = "Toast";

function ToastHeader({ closeButton = true, className, children, ...props }: { closeButton?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
    const close = useContext(ToastClose);
    return (
        <div {...props} className={cx("ui-toast-header", className)}>
            {children}
            {closeButton && <CloseButton aria-label="Zamknij komunikat" onClick={() => close?.()} />}
        </div>
    );
}

export const Toast = Object.assign(ToastRoot, { Header: ToastHeader, Body: styled("Toast.Body", "div", "ui-toast-body") });

export function ToastContainer({ position, className, ...props }: { position: "bottom-end" } & React.HTMLAttributes<HTMLDivElement>) {
    return <div {...props} className={cx("ui-toast-container", position && "ui-toast-bottom-end", className)} />;
}

export type AccordionEventKey = string | string[] | null | undefined;
type AccordionState = { activeKey: AccordionEventKey; alwaysOpen?: boolean; onSelect?: (key: AccordionEventKey, event: React.SyntheticEvent) => void };
const AccordionContext = React.createContext<AccordionState>({ activeKey: null });
const AccordionItemKey = React.createContext("");
const isOpen = (active: AccordionEventKey, key: string) => (Array.isArray(active) ? active.includes(key) : active === key);

type AccordionProps = AccordionState & Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect">;

function AccordionRoot({ activeKey, alwaysOpen, onSelect, className, ...props }: AccordionProps) {
    return (
        <AccordionContext.Provider value={{ activeKey, alwaysOpen, onSelect }}>
            <div {...props} className={cx("ui-accordion", className)} />
        </AccordionContext.Provider>
    );
}

function AccordionItem({ eventKey, className, ...props }: { eventKey: string } & React.HTMLAttributes<HTMLDivElement>) {
    return (
        <AccordionItemKey.Provider value={eventKey}>
            <div {...props} className={cx("ui-accordion-item", className)} />
        </AccordionItemKey.Provider>
    );
}

function AccordionHeader({ className, children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
    const { activeKey, alwaysOpen, onSelect } = useContext(AccordionContext);
    const key = useContext(AccordionItemKey);
    const open = isOpen(activeKey, key);
    const next = () => {
        if (!alwaysOpen) return open ? null : key;
        const keys = Array.isArray(activeKey) ? activeKey : [];
        return open ? keys.filter((item) => item !== key) : [...keys, key];
    };
    return (
        <h2 {...props} className={cx("ui-accordion-header", className)}>
            <button type="button" className={cx("ui-accordion-button", !open && "ui-collapsed")} aria-expanded={open} onClick={(event) => onSelect?.(next(), event)}>
                {children}
            </button>
        </h2>
    );
}

/** Treść zwiniętej pozycji zostaje zamontowana, tylko ukryta. */
function AccordionBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    const open = isOpen(useContext(AccordionContext).activeKey, useContext(AccordionItemKey));
    return <div hidden={!open}><div {...props} className={cx("ui-accordion-body", className)} /></div>;
}

export const Accordion = Object.assign(AccordionRoot, { Item: AccordionItem, Header: AccordionHeader, Body: AccordionBody });
