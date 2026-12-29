import React, { useContext } from "react";
import { Button as BaseButton } from "@restart/ui";
import { psButtonClass } from "../psAppearance";
import { cx, polymorphic } from "./core";

export type ButtonVariant = string;
export type ButtonProps = {
    variant?: ButtonVariant;
    size?: "sm" | "lg";
    active?: boolean;
    disabled?: boolean;
    href?: string;
    target?: string;
    rel?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "disabled">;

const sizes = { sm: "ui-btn-sm", lg: "ui-btn-lg" };
type Size = keyof typeof sizes;
const GroupSize = React.createContext<Size | undefined>(undefined);

const buttonClass = (variant: ButtonVariant, active: boolean | undefined, size: Size | undefined, disabled: boolean | undefined, className?: string) =>
    cx(psButtonClass(variant, { active }), size && sizes[size], disabled && "ui-disabled", className);

/** Domyślnie `type="button"`; z `href` staje się odnośnikiem (obie zasady daje @restart/ui). */
export const Button = polymorphic<"button", ButtonProps>("Button", ({ variant = "primary", size, active, className, ...props }, ref) => {
    const groupSize = useContext(GroupSize);
    return <BaseButton {...props} ref={ref} className={buttonClass(variant, active, size ?? groupSize, props.disabled, className)} />;
});

export const ButtonGroup = polymorphic<"div", { size?: Size }>("ButtonGroup", ({ as: Component = "div", size, className, ...props }, ref) => (
    <GroupSize.Provider value={size}>
        <Component role="group" {...props} ref={ref} className={cx("ui-btn-group", className)} />
    </GroupSize.Provider>
));

export const CloseButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(({ className, ...props }, ref) => (
    <button type="button" aria-label="Zamknij" {...props} ref={ref} className={cx("ui-close", className)} />
));
CloseButton.displayName = "CloseButton";

type ToggleButtonProps = {
    id: string;
    value: string | number | readonly string[];
    type?: "checkbox" | "radio";
    name?: string;
    checked?: boolean;
    disabled?: boolean;
    variant?: ButtonVariant;
    size?: Size;
    onChange?: React.ChangeEventHandler<HTMLInputElement>;
} & Omit<React.LabelHTMLAttributes<HTMLLabelElement>, "onChange">;

/** Ukryte pole wyboru i etykieta w wyglądzie przycisku. */
export function ToggleButton({ id, value, type, name, checked, disabled, onChange, variant = "primary", size, className, ...props }: ToggleButtonProps) {
    const groupSize = useContext(GroupSize);
    return (
        <>
            <input className="ui-btn-check" id={id} type={type} name={name} value={value} autoComplete="off"
                checked={!!checked} disabled={!!disabled} onChange={onChange ?? (() => undefined)} />
            <label {...props} htmlFor={id} className={buttonClass(variant, checked, size ?? groupSize, disabled, className)} />
        </>
    );
}

type ToggleButtonGroupProps<T> = {
    type: "radio";
    name: string;
    value: T;
    onChange: (value: T, event: React.ChangeEvent<HTMLInputElement>) => void;
    size?: Size;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onChange">;

export function ToggleButtonGroup<T>({ type, name, value, onChange, children, ...props }: ToggleButtonGroupProps<T>) {
    return (
        <ButtonGroup {...props}>
            {React.Children.map(children, (child) => React.isValidElement<any>(child) ? React.cloneElement(child, {
                type,
                name,
                checked: child.props.value === value,
                onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                    child.props.onChange?.(event);
                    if (child.props.value !== value) onChange(child.props.value, event);
                },
            }) : child)}
        </ButtonGroup>
    );
}
