import { useMemo, useRef } from "react";
import { FieldValues, Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { getIn, ValidationError, type AnyObjectSchema, type Schema } from "yup";

const isEmpty = (value: unknown) => value == null || value === "" || Number.isNaN(value);

/** Puste pole bywa undefined, "" albo NaN, zależnie od chwili i rodzaju pola. Zawsze ma dostać komunikat o wymaganym polu, a nie o złym typie. */
async function nameEmptyFields(schema: AnyObjectSchema, values: FieldValues, error: unknown) {
    if (!(error instanceof ValidationError)) throw error;
    await Promise.all(error.inner.map(async (field) => {
        if (field.type !== "typeError" || !field.path || !isEmpty(field.params?.originalValue)) return;
        // `parent` rozstrzyga reguły zależne od innych pól (`when`).
        const { schema: rule, parent } = getIn(schema, field.path, values);
        await (rule as Schema).validate(undefined, { parent, disableStackTrace: true } as object)
            .catch((required: Error) => { field.message = required.message; });
    }));
    throw error;
}

/**
 * Walidacja formularza schematem yup.
 * Przy otwarciu okna pola ustawiają wartości jedno po drugim i każde pyta o cały formularz. Pytania z jednej chwili
 * dostają wspólną odpowiedź, liczoną raz dla ostatniego kompletu wartości.
 * Schemat powstaje przy sprawdzaniu, nie przy rysowaniu.
 */
export function useFormResolver(makeSchema?: () => AnyObjectSchema): Resolver<FieldValues> | undefined {
    const latest = useRef(makeSchema);
    latest.current = makeSchema;
    const resolver = useMemo(() => {
        let latestValues: FieldValues;
        let pending: Promise<unknown> | undefined;
        return yupResolver({
            validate(values: FieldValues, options: object) {
                latestValues = values;
                return (pending ??= Promise.resolve().then(() => {
                    pending = undefined;
                    // Ślad stosu przy każdym błędzie pola kosztował więcej niż samo sprawdzanie.
                    const schema = latest.current!(), checked = latestValues;
                    return schema.validate(checked, { ...options, disableStackTrace: true })
                        .catch((error) => nameEmptyFields(schema, checked, error));
                }));
            },
        } as unknown as AnyObjectSchema) as unknown as Resolver<FieldValues>;
    }, []);
    return makeSchema && resolver;
}
