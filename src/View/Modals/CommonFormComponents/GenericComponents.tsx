import React, { forwardRef, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ButtonGroup, Col, Form, InputGroup, ToggleButton } from "../../ui";
import { AsyncTypeahead, Menu, MenuItem, Typeahead } from "react-bootstrap-typeahead";
import "../../../Css/styles.css";

import RepositoryReact from "../../../React/RepositoryReact";
import { useFormContext } from "../FormContext";
import { Controller, ControllerRenderProps, FieldErrors, useForm } from "react-hook-form";
import { NumberFormatValues, NumericFormat } from "react-number-format";
import * as Yup from "yup";
import { TypeaheadManagerChildProps } from "react-bootstrap-typeahead/types/types";
import { RenderMenuItemChildren } from "react-bootstrap-typeahead/types/components/TypeaheadMenu";
import { hasError } from "../../Resultsets/CommonComponentsController";
import { ColProps } from "../../ui";
import { ensureLabelKey } from "../../../React/Tools/ToolsForms";

export type ErrorMessageProps = { errors: FieldErrors<any>; name: string };

export function ErrorMessage({ errors, name }: ErrorMessageProps) {
    // Function to access nested properties
    const getNestedError = (errors: any, path: string): any => {
        const keys = path.split("."); // Split the path into keys
        let current = errors;
        for (let key of keys) {
            if (current[key]) {
                current = current[key];
            } else {
                return null; // If the path does not exist, return null
            }
        }
        return current;
    };

    const error = getNestedError(errors, name);

    return <>{error && <Form.Text className="tw-text-ps-danger">{error.message}</Form.Text>}</>;
}

type MyAsyncTypeaheadProps = {
    labelledBy?: string;
    filterBy?: (option: any) => boolean;
    name: string;
    repository: RepositoryReact;
    labelKey: string;
    searchKey?: string;
    contextSearchParams?: any;
    specialSerwerSearchActionRoute?: string;
    multiple?: boolean;
    allowNew?: boolean;
    showValidationInfo?: boolean;
    renderMenuItemChildren?: RenderMenuItemChildren;
    renderMenu?: (results: any[], menuProps: any, state: TypeaheadManagerChildProps) => JSX.Element;
    /** Wyrównanie/rozmiar menu rozwijanego. "justify" (domyślne) zrównuje szerokość menu z polem; "left"/"right" pozwalają menu dopasować szerokość do treści. */
    align?: "justify" | "left" | "right";
    readOnly?: boolean;
};
/** Jeśli multiple jest true to wartość pola jest tablicą obiektów, jeśli false to pojedynczym obiektem
 * @param name nazwa pola w formularzu - zostanie wysłane na serwer jako składowa obiektu FormData
 * @param repository repozytorium z którego pobierane są dane
 * @param labelKey nazwa pola w repozytorium które ma być wyświetlane w polu wyboru
 * @param searchKey nazwa pola w repozytorium które ma być wyszukiwane po stronie serwera (sprawdź odpowiedni controller) domyślnie jest równe labelKey
 * @param specialSerwerSearchActionRoute nazwa nietypowego route na serwerze która ma być wywołana zamiast standardowego z RepositoryReact
 * @param multiple czy pole wyboru ma być wielokrotnego wyboru
 * @param renderMenuItemChildren funkcja renderująca elementy listy wyboru (domyślnie wyświetla tylko labelKey)
 */
export function MyAsyncTypeahead({
    labelledBy,
    filterBy = () => true,
    name,
    repository,
    labelKey,
    searchKey = labelKey,
    contextSearchParams = {},
    specialSerwerSearchActionRoute,
    renderMenuItemChildren = (option: any) => <>{option[labelKey]}</>,
    renderMenu,
    align = "justify",
    multiple = false,
    allowNew = false,
    showValidationInfo = true,
    readOnly = false,
}: MyAsyncTypeaheadProps) {
    const {
        register,
        control,
        setValue,
        formState: { errors },
    } = useFormContext();
    const [isLoading, setIsLoading] = useState(false);
    const [options, setOptions] = useState<any[]>([]);
    const lastQueryRef = useRef("");
    // Numer ostatniego wysłanego zapytania - starsze odpowiedzi (np. po szybkim
    // przeklikaniu filtrów) są odrzucane, żeby nie nadpisały aktualnej listy.
    const requestIdRef = useRef(0);

    async function handleSearch(query: string) {
        lastQueryRef.current = query;
        const requestId = ++requestIdRef.current;
        setIsLoading(true);
        const params = {
            [searchKey]: query,
            ...contextSearchParams,
        };

        try {
            const items = await repository.loadItemsFromServerPOST([params], specialSerwerSearchActionRoute, {
                skipCache: true,
            });

            // ✅ WALIDACJA: Upewnij się że każdy obiekt ma labelKey
            const validatedData = items.map((item: any) => {
                if (typeof item === "string") {
                    return { [labelKey]: item };
                }
                return ensureLabelKey(item, labelKey, `MyAsyncTypeahead[${name}]`);
            });

            if (requestId !== requestIdRef.current) return; // nieaktualna odpowiedź

            setOptions(validatedData);
            setIsLoading(false);
        } catch (error) {
            if (requestId !== requestIdRef.current) return;
            setIsLoading(false);
            console.error(`❌ MyAsyncTypeahead [${name}] - Błąd wyszukiwania:`, error);
            setOptions([]);
            // Opcjonalnie można pokazać toast lub alert użytkownikowi
        }
    }

    // Zmiana kryteriów kontekstowych (np. filtr statusów przełączony w nagłówku menu)
    // ponawia ostatnie zapytanie - inaczej lista zostałaby z wynikami dla starych kryteriów.
    const contextSearchParamsKey = JSON.stringify(contextSearchParams);
    useEffect(() => {
        if (lastQueryRef.current) handleSearch(lastQueryRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contextSearchParamsKey]);

    function handleOnChange(selectedOptions: any[], field: ControllerRenderProps<any, string>) {
        let valueToBeSent;
        if (selectedOptions.length > 0) {
            if (selectedOptions[0].customOption) {
                // Nowa wartość wprowadzona przez użytkownika
                valueToBeSent = multiple ? selectedOptions.map((opt) => opt[labelKey]) : selectedOptions[0][labelKey];
            } else {
                // Wybrana wartość z listy
                valueToBeSent = multiple ? selectedOptions : selectedOptions[0];
            }
        } else {
            valueToBeSent = null;
        }
        // Wybór zamyka wyszukiwanie - bez tego zmiana kryteriów kontekstowych
        // odpytywałaby serwer o nieaktualną już frazę.
        lastQueryRef.current = "";
        setValue(name, valueToBeSent);
        field.onChange(valueToBeSent);
    }

    return (
        <>
            <Controller
                name={name}
                control={control}
                render={({ field }) => {
                    // Waliduj field.value przed przekazaniem do selected
                    // Obiekty z formularza (domyślne wartości przy edycji) też muszą mieć labelKey
                    const getValidatedSelected = () => {
                        if (!field.value) return [];

                        const values = multiple ? field.value : [field.value];
                        const validated = values.map((item: any) => {
                            // ✅ Jeśli wartość jest stringiem (np. allowNew lub initData jako string), opakuj go dla UI
                            if (typeof item === "string") {
                                return { [labelKey]: item, customOption: true };
                            }
                            return ensureLabelKey(item, labelKey, name);
                        });

                        return validated;
                    };
                    return (
                        <AsyncTypeahead
                            inputProps={labelledBy ? { "aria-labelledby": labelledBy } : undefined}
                            // Własne renderMenu omija wbudowane komunikaty AsyncTypeahead,
                            // więc dokładamy do state `isLoading` - inaczej w trakcie
                            // doczytywania menu pokazywałoby "brak wyników".
                            renderMenu={
                                renderMenu
                                    ? (results, menuProps, state) =>
                                          renderMenu(results, menuProps, { ...state, isLoading } as any)
                                    : undefined
                            }
                            align={align}
                            filterBy={filterBy}
                            id={`${name}-asyncTypeahead`}
                            allowNew={allowNew}
                            isLoading={isLoading}
                            labelKey={labelKey}
                            minLength={2}
                            onSearch={handleSearch}
                            options={options}
                            onChange={(items) => handleOnChange(items, field)}
                            onBlur={field.onBlur}
                            selected={getValidatedSelected()}
                            multiple={multiple}
                            newSelectionPrefix="Dodaj nowy: "
                            placeholder="-- Wybierz opcję --"
                            renderMenuItemChildren={renderMenuItemChildren}
                            isValid={showValidationInfo ? !hasError(errors, name) : undefined}
                            isInvalid={showValidationInfo ? hasError(errors, name) : undefined}
                        />
                    );
                }}
            />
            <ErrorMessage errors={errors} name={name} />
            {readOnly && <input type="hidden" {...register(name)} />}
        </>
    );
}

type TextOptionSelectorProps = {
    showValidationInfo?: boolean;
    options: string[];
    name: string;
    as?: React.ElementType;
    label?: string;
    multiple?: boolean;
};

export function TextOptionSelector({
    options,
    showValidationInfo = true,
    name,
    as,
    label = name,
    multiple = false,
}: TextOptionSelectorProps) {
    const {
        register,
        formState: { errors },
    } = useFormContext();

    function makeLabel() {
        return label.charAt(0).toUpperCase() + label.slice(1);
    }

    return (
        <Form.Group controlId={name} as={as}>
            <Form.Label>{makeLabel()}</Form.Label>
            <Form.Control
                as="select"
                multiple={multiple}
                isValid={showValidationInfo ? !hasError(errors, name) : undefined}
                isInvalid={showValidationInfo ? hasError(errors, name) : undefined}
                {...register(name)}
            >
                <option value="">-- Wybierz opcję --</option>
                {options.map((option, index) => (
                    <option key={index} value={option}>
                        {option}
                    </option>
                ))}
            </Form.Control>
            <ErrorMessage errors={errors} name={name} />
        </Form.Group>
    );
}

export interface TypeaheadStringSelectorProps {
    showValidationInfo?: boolean;
    name?: string;
    label?: string;
    as?: React.ElementType;
    /** GPO-3: napis pokazywany zamiast wartości; domyślnie napis = wartość. */
    optionLabel?: (option: string) => string;
}
/**
 * Komponent do wyboru opcji z listy stringów służy jako multiselect
 *
 * GPO-3: `optionLabel` pozwala pokazać człowiekowi inny napis niż przechowywana wartość.
 * Potrzebne tam, gdzie baza trzyma klucz (`DIFF_MINOR`), a na ekranie ma stać nazwa po
 * polsku („inny zapis”). Domyślnie napis = wartość, czyli wszystkie dotychczasowe
 * miejsca użycia zachowują się dokładnie jak dotąd.
 */
export function TypeaheadStringSelector({
    options,
    showValidationInfo = true,
    name = "status",
    label = name,
    as,
    optionLabel = (option: string) => option,
}: TypeaheadStringSelectorProps & { options: string[] }) {
    const {
        control,
        setValue,
        getValues,
        formState: { errors },
    } = useFormContext();
    const multiple = true;
    useEffect(() => {
        // Set default value if undefined
        const currentValue = getValues(name);
        if (currentValue === undefined) {
            const defaultValue = multiple ? [] : "";
            setValue(name, defaultValue);
        }
    }, [setValue, getValues, multiple, name]);

    function handleOnChange(selectedOptions: unknown[], field: ControllerRenderProps<any, typeof name>) {
        const valueToBeSent = multiple ? selectedOptions : selectedOptions[0] || "";
        setValue(name, valueToBeSent);
        field.onChange(valueToBeSent);
    }

    function setSelectedValue(field: ControllerRenderProps<any, typeof name>) {
        return Array.isArray(field.value) ? field.value : field.value ? [field.value] : [];
    }

    function makeLabel() {
        return label.charAt(0).toUpperCase() + label.slice(1);
    }

    return (
        <>
            <Form.Group controlId={name} as={as}>
                <Form.Label>{makeLabel()}</Form.Label>
                <Controller
                    name={name}
                    control={control}
                    defaultValue={multiple ? [] : ""}
                    render={({ field }) => (
                        <Typeahead
                            id={`${name}-controlled`}
                            labelKey={(option) => optionLabel(option as string)}
                            multiple={multiple}
                            options={options}
                            onChange={(items) => handleOnChange(items, field)}
                            selected={setSelectedValue(field)}
                            placeholder="-- Wybierz status --"
                            isValid={showValidationInfo ? !errors?.[name] : undefined}
                            isInvalid={showValidationInfo ? !!errors?.[name] : undefined}
                            renderMenuItemChildren={(option) => <>{optionLabel(option as string)}</>}
                        />
                    )}
                />
                <ErrorMessage name={name} errors={errors} />
            </Form.Group>
        </>
    );
}

export type SpecificTextOptionProps = {
    showValidationInfo?: boolean;
    name?: string;
    label?: string;
    as?: React.ElementType;
    multiple?: boolean;
};

type ValueInPLNInputProps = {
    showValidationInfo?: boolean;
    name?: string;
};

/**
 * Wyświetla pole do wprowadzania wartości w PLN
 * @param showValidationInfo czy wyświetlać informacje o błędzie walidacji (domyślnie true)
 * @param keyLabel nazwa pola w formularzu - zostanie wysłane na serwer jako składowa obiektu FormData (domyślnie 'value')
 */
export function ValueInPLNInput({ showValidationInfo = true, name = "value" }: ValueInPLNInputProps) {
    const {
        control,
        setValue,
        watch,
        formState: { errors },
    } = useFormContext();
    const watchedValue = watch(name);

    useEffect(() => {
        setValue(name, watchedValue ?? "", { shouldValidate: true });
    }, [watchedValue, setValue]);

    const classNames = ["ui-form-control"];
    if (showValidationInfo) {
        classNames.push(hasError(errors, name) ? "ui-is-invalid" : "ui-is-valid");
    }

    return (
        <>
            <InputGroup className="tw-mb-4">
                <Controller
                    control={control}
                    name={name}
                    render={({ field: { ref, ...field } }) => (
                        <NumericFormat
                            {...field}
                            getInputRef={ref}
                            value={watchedValue}
                            thousandSeparator=" "
                            decimalSeparator="."
                            allowedDecimalSeparators={[".", ","]}
                            onPaste={(event) => {
                                // Biblioteka zamienia tylko wpisany przecinek; we wklejonym „1 234,56” gubi go i kwota rośnie 100 razy.
                                // „1,234.56” i „1,234,567” to zapis z przecinkiem tysięcy: biblioteka czyta go dobrze.
                                const amount = event.clipboardData.getData("text").match(/(?<![\d,])(\d[\d\s.]*),(\d+)(?![\d,]|\.\d)/);
                                if (!amount) return;
                                event.preventDefault();
                                const input = event.currentTarget;
                                input.setRangeText(`${amount[1].replace(/[\s.]/g, "")}.${amount[2]}`, input.selectionStart ?? 0, input.selectionEnd ?? 0, "end");
                                input.dispatchEvent(new Event("input", { bubbles: true }));
                            }}
                            decimalScale={2}
                            allowLeadingZeros={false}
                            fixedDecimalScale={true}
                            displayType="input"
                            allowNegative={false}
                            onValueChange={(values: NumberFormatValues) => {
                                setValue(name, values.floatValue);
                                //field.onChange(values.floatValue);
                            }}
                            className={classNames.join(" ")}
                            valueIsNumericString={false}
                        />
                    )}
                />
                <InputGroup.Text>PLN</InputGroup.Text>
            </InputGroup>
            <ErrorMessage name={name} errors={errors} />
        </>
    );
}

export const valueValidation = Yup.string()
    .typeError("Wartość jest wymagana")
    .required("Wartość jest wymagana")
    .test("valueValidation", "Wartość musi być mniejsza od 9 999 999 999", function (value: string | undefined) {
        if (value === undefined) return false;
        const parsedValue = parseFloat(value.replace(/[^0-9.]/g, "").replace(",", "."));
        return parsedValue < 9999999999;
    });

type DateRangeInputProps = ColProps & {
    showValidationInfo?: boolean;
    fromName: string;
    toName: string;
    defaultFromValue?: string;
    defaultToValue?: string;
    label: string;
};

export const DateRangeInput = forwardRef<HTMLDivElement, DateRangeInputProps>(
    ({ showValidationInfo = true, fromName, toName, label, defaultFromValue, defaultToValue, ...colProps }, ref) => {
        const {
            control,
            setValue,
            watch,
            formState: { errors },
        } = useFormContext();

        const watchedFromValue = watch(fromName, defaultFromValue ?? "");
        const watchedToValue = watch(toName, defaultToValue ?? "");

        useEffect(() => {
            setValue(fromName, watchedFromValue ?? "", { shouldValidate: true });
            setValue(toName, watchedToValue ?? "", { shouldValidate: true });
        }, [watchedFromValue, watchedToValue, setValue]);

        const getClassName = (name: string) => {
            const classNames = ["ui-form-control"];
            if (showValidationInfo) {
                classNames.push(hasError(errors, name) ? "ui-is-invalid" : "ui-is-valid");
            }
            return classNames.join(" ");
        };

        const hasError = (errors: any, name: string) => {
            return errors && errors[name];
        };

        return (
            <Form.Group as={Col} ref={ref} {...colProps}>
                <Form.Label>{label}</Form.Label>
                <InputGroup>
                    <Controller
                        control={control}
                        name={fromName}
                        render={({ field }) => (
                            <Form.Control
                                {...field}
                                type="date"
                                value={watchedFromValue}
                                onChange={(e) => setValue(fromName, e.target.value, { shouldValidate: true })}
                                className={getClassName(fromName)}
                            />
                        )}
                    />
                    <InputGroup.Text>-</InputGroup.Text>
                    <Controller
                        control={control}
                        name={toName}
                        render={({ field }) => (
                            <Form.Control
                                {...field}
                                type="date"
                                value={watchedToValue}
                                onChange={(e) => setValue(toName, e.target.value, { shouldValidate: true })}
                                className={getClassName(toName)}
                            />
                        )}
                    />
                </InputGroup>
                <ErrorMessage name={fromName} errors={errors} />
                <ErrorMessage name={toName} errors={errors} />
            </Form.Group>
        );
    }
);

type FileInputProps = {
    name: string;
    required?: boolean;
    acceptedFileTypes?: string;
    multiple?: boolean;
    inputRef?: React.RefObject<HTMLInputElement>;
};

export function FileInput({
    name,
    required = false,
    acceptedFileTypes = ".doc,.docx,.xls,.xlsx,.pdf,.txt,.jpg,.jpeg,.png,.gif",
    multiple = true,
    inputRef,
}: FileInputProps) {
    const {
        control,
        formState: { errors },
    } = useFormContext();

    return (
        <>
            <Controller
                control={control}
                name={name}
                defaultValue={[]}
                //render={({ field: { onChange } }) => (
                render={({ field: { value, onChange, ...field } }) => (
                    <Form.Control
                        {...field}
                        ref={inputRef}
                        type="file"
                        // file inputs cannot be programmatically set via value for security reasons
                        // we keep value handling minimal
                        required={required}
                        accept={acceptedFileTypes}
                        isInvalid={!!errors[name]}
                        isValid={!errors[name]}
                        multiple={multiple}
                        onChange={(event) => {
                            const files = (event.target as HTMLInputElement).files;
                            onChange(files);
                        }}
                    />
                )}
            />
            <ErrorMessage name={name} errors={errors} />
        </>
    );
}

interface RadioButtonGroupProps {
    name: string;
    options: { name: string; value: string }[];
}

export function RadioButtonGroup({ name, options }: RadioButtonGroupProps) {
    const { control } = useFormContext();

    return (
        <Controller
            name={name}
            control={control}
            defaultValue={options[0].value}
            rules={{ required: true }}
            render={({ field }) => (
                <ButtonGroup>
                    {options.map((radio, idx) => (
                        <ToggleButton
                            key={idx}
                            id={`radio-${idx}`}
                            type="radio"
                            variant={"outline-secondary"}
                            name="radio"
                            value={radio.value}
                            checked={field.value === radio.value}
                            onChange={() => field.onChange(radio.value)}
                        >
                            {radio.name}
                        </ToggleButton>
                    ))}
                </ButtonGroup>
            )}
        />
    );
}
