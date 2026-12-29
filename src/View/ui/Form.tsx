import React, { useContext } from "react";
import { cx, polymorphic, styled } from "./core";

/** `controlId` z Form.Group: wspólne id pola i `htmlFor` etykiety. */
const ControlId = React.createContext<string | undefined>(undefined);

const FormRoot = polymorphic<"form">("Form", ({ as: Component = "form", ...props }, ref) => <Component {...props} ref={ref} />);

const Group = polymorphic<"div", { controlId?: string }>("Form.Group", ({ as: Component = "div", controlId, ...props }, ref) => (
    <ControlId.Provider value={controlId}>
        <Component {...props} ref={ref} />
    </ControlId.Provider>
));

const Label = polymorphic<"label">("Form.Label", ({ as: Component = "label", htmlFor, className, ...props }, ref) => {
    const controlId = useContext(ControlId);
    return <Component {...props} ref={ref} htmlFor={htmlFor || controlId} className={cx("ui-form-label", className)} />;
});

type Validity = { isValid?: boolean; isInvalid?: boolean };
const validity = ({ isValid, isInvalid }: Validity) => cx(isValid && "ui-is-valid", isInvalid && "ui-is-invalid");

type FormControlElement = HTMLInputElement | HTMLTextAreaElement;
type ControlProps = Validity & {
    size?: "sm";
    type?: string;
    value?: string | string[] | number;
    onChange?: React.ChangeEventHandler<FormControlElement>;
};

const ControlRoot = polymorphic<"input", ControlProps>("Form.Control", ({ as: Component = "input", id, size, isValid, isInvalid, className, ...props }, ref) => {
    const controlId = useContext(ControlId);
    return (
        <Component {...props} ref={ref} id={id || controlId}
            className={cx("ui-form-control", size === "sm" && "ui-control-sm", props.type === "color" && "ui-form-color", validity({ isValid, isInvalid }), className)} />
    );
});

const Feedback = polymorphic<"div", { type?: "invalid" }>("Form.Control.Feedback", ({ as: Component = "div", type: _type, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx("ui-invalid-feedback", className)} />
));

type SelectProps = Validity & { size?: "sm" } & Omit<React.ComponentPropsWithoutRef<"select">, "size">;

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ id, size, isValid, isInvalid, className, ...props }, ref) => {
    const controlId = useContext(ControlId);
    return (
        <select {...props} ref={ref} id={id || controlId}
            className={cx("ui-form-select", size === "sm" && "ui-control-sm", validity({ isValid, isInvalid }), className)} />
    );
});
Select.displayName = "Form.Select";

const Text = polymorphic<"small", { muted?: boolean }>("Form.Text", ({ as: Component = "small", muted, className, ...props }, ref) => (
    <Component {...props} ref={ref} className={cx("ui-form-text", className)} />
));

type CheckInputProps = Validity & Omit<React.ComponentPropsWithoutRef<"input">, "size">;

const CheckInput = React.forwardRef<HTMLInputElement, CheckInputProps>(({ id, type = "checkbox", isValid, isInvalid, className, ...props }, ref) => {
    const controlId = useContext(ControlId);
    return <input {...props} ref={ref} type={type} id={id || controlId} className={cx("ui-check-input", validity({ isValid, isInvalid }), className)} />;
});
CheckInput.displayName = "Form.Check.Input";

const CheckLabel = React.forwardRef<HTMLLabelElement, React.ComponentPropsWithoutRef<"label">>(({ htmlFor, className, ...props }, ref) => {
    const controlId = useContext(ControlId);
    return <label {...props} ref={ref} htmlFor={htmlFor || controlId} className={cx("ui-check-label", className)} />;
});
CheckLabel.displayName = "Form.Check.Label";

type CheckProps = Omit<CheckInputProps, "type"> & {
    type?: "checkbox" | "radio" | "switch";
    label?: React.ReactNode;
    inline?: boolean;
};

/** Pole wyboru z etykietą; dzieci (Form.Check.Input, Form.Check.Label) zastępują domyślny układ. */
const CheckRoot = React.forwardRef<HTMLInputElement, CheckProps>(({ id, type = "checkbox", label, inline, className, style, title, children, ...props }, ref) => {
    const controlId = useContext(ControlId);
    const labelled = !!children || (label != null && label !== false);
    return (
        <ControlId.Provider value={id || controlId}>
            <div style={style} className={cx(labelled && "ui-check", inline && "ui-check-inline", type === "switch" && "ui-switch", className)}>
                {children ?? (
                    <>
                        <CheckInput {...props} ref={ref} type={type === "switch" ? "checkbox" : type} />
                        {labelled && <CheckLabel title={title}>{label}</CheckLabel>}
                    </>
                )}
            </div>
        </ControlId.Provider>
    );
});
CheckRoot.displayName = "Form.Check";

export const Form = Object.assign(FormRoot, {
    Group,
    Label,
    Control: Object.assign(ControlRoot, { Feedback }),
    Select,
    Text,
    Check: Object.assign(CheckRoot, { Input: CheckInput, Label: CheckLabel }),
});

export const InputGroup = Object.assign(styled("InputGroup", "div", "ui-input-group"), {
    Text: styled("InputGroup.Text", "span", "ui-input-group-text"),
});
