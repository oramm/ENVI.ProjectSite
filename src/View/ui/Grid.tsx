import React from "react";
import { Breakpoint, breakpoints, cx, polymorphic } from "./core";

type Span = boolean | "auto" | number | string;
type ColSizes = { [key in Breakpoint]?: Span };
export type ColProps = ColSizes & { as?: React.ElementType } & React.HTMLAttributes<HTMLElement>;
type RowProps = { [key in Breakpoint]?: "auto" | number | string };

const infix = (size: Breakpoint) => (size === "xs" ? "" : `-${size}`);

/** Rozdziela propsy szerokości od reszty; klasy siatki daje wtyczka w tailwind.config.cjs. */
function splitSizes(prefix: string, props: Record<string, any>) {
    const classes: string[] = [];
    const rest = { ...props };
    for (const size of breakpoints) {
        const value = props[size];
        delete rest[size];
        if (value) classes.push(value === true ? `${prefix}${infix(size)}` : `${prefix}${infix(size)}-${value}`);
    }
    return { classes, rest };
}

export function colClasses(props: Record<string, any>) {
    const { classes, rest } = splitSizes("ui-col", props);
    return { classes: classes.length ? classes : ["ui-col"], rest, sized: classes.length > 0 };
}

export const Col = polymorphic<"div", ColSizes>("Col", ({ as: Component = "div", className, ...props }, ref) => {
    const { classes, rest } = colClasses(props);
    return <Component {...rest} ref={ref} className={cx(...classes, className)} />;
});

export const Row = polymorphic<"div", RowProps>("Row", ({ as: Component = "div", className, ...props }, ref) => {
    const { classes, rest } = splitSizes("ui-row-cols", props);
    return <Component {...rest} ref={ref} className={cx("ui-row", ...classes, className)} />;
});

export const Container = polymorphic<"div", { fluid?: boolean }>("Container", ({ as: Component = "div", fluid, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx(fluid ? "ui-container-fluid" : "ui-container", className)} />
));
