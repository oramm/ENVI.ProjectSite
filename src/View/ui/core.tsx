import React from "react";

type Props<As extends React.ElementType, P> = Omit<React.ComponentPropsWithRef<As>, keyof P | "as"> & P & { as?: As };

/** Element, który przez `as` może stać się innym znacznikiem albo komponentem i wtedy przyjmuje jego propsy. */
export interface Polymorphic<Default extends React.ElementType, P = {}> {
    <As extends React.ElementType = Default>(props: Props<As, P>): React.ReactElement | null;
    displayName?: string;
}

export function polymorphic<Default extends React.ElementType, P = {}>(
    displayName: string,
    render: (props: any, ref: React.Ref<any>) => React.ReactElement | null
) {
    const component = React.forwardRef(render);
    component.displayName = displayName;
    return component as unknown as Polymorphic<Default, P>;
}

export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ") || undefined;

/** Element, który tylko dokłada swoją klasę. */
export const styled = <Default extends React.ElementType>(displayName: string, tag: Default, base: string) =>
    polymorphic<Default>(displayName, ({ as: Component = tag, className, ...props }, ref) => (
        <Component {...props} ref={ref} className={cx(base, className)} />
    ));

export const breakpoints = ["xs", "sm", "md", "lg", "xl", "xxl"] as const;
export type Breakpoint = (typeof breakpoints)[number];

export const mergeRefs = <T,>(...refs: (React.Ref<T> | undefined)[]) => (value: T | null) => {
    for (const ref of refs) {
        if (typeof ref === "function") ref(value);
        else if (ref) (ref as React.MutableRefObject<T | null>).current = value;
    }
};
