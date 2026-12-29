import { useMemo, useRef } from "react";
import { FieldValues, Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import type { AnyObjectSchema } from "yup";

/**
 * Walidacja formularza schematem yup.
 * Przy otwarciu okna pola ustawiają wartości jedno po drugim i każde pyta o cały formularz. Pytania z jednej chwili
 * dostają wspólną odpowiedź, liczoną raz dla ostatniego kompletu wartości. Dłużej czekać nie wolno: po kolejnym rysowaniu
 * puste pola mają już "" zamiast undefined i yup odpowiada swoim komunikatem zamiast naszego.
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
                    return latest.current!().validate(latestValues, { ...options, disableStackTrace: true });
                }));
            },
        } as unknown as AnyObjectSchema) as unknown as Resolver<FieldValues>;
    }, []);
    return makeSchema && resolver;
}
