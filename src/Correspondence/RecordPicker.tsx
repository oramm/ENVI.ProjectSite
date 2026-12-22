import React from "react";
import { Typeahead } from "react-bootstrap-typeahead";

/** Prosta lista wyboru zwracająca cały rekord (z `id`) - selektor formularzowy zwraca tylko numer i wymaga kontraktu. */
export function RecordPicker<T extends { id: number }>({ options, label, placeholder, onPick, disabled, autoFocus }: {
    options: T[];
    label: (item: T) => string;
    placeholder: string;
    onPick: (item: T) => void;
    disabled?: boolean;
    autoFocus?: boolean;
}) {
    const id = React.useId();
    return <Typeahead id={id} inputProps={{ id: id + "-input", "aria-label": placeholder }} size="sm" options={options} labelKey={option => label(option as T)} placeholder={placeholder}
        disabled={disabled} autoFocus={autoFocus} selected={[]} emptyLabel="Brak wyników" onChange={selected => { if (selected[0]) onPick(selected[0] as T); }} />;
}
