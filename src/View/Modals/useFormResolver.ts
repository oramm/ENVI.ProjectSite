import { useMemo, useRef } from "react";
import { FieldValues, Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import type { AnyObjectSchema } from "yup";

/**
 * Walidacja formularza schematem yup.
 * Przy otwarciu okna pola ustawiają wartości jedno po drugim i każde pyta o cały formularz. Pytania z jednej chwili
 * dostają wspólną odpowiedź, liczoną raz dla kompletu wartości. Schemat powstaje przy sprawdzaniu, nie przy rysowaniu.
 */
export function useFormResolver(makeSchema?: () => AnyObjectSchema): Resolver<FieldValues> | undefined {
    const latest = useRef(makeSchema);
    latest.current = makeSchema;
    const resolver = useMemo(() => {
        let shared: { values: unknown; result: Promise<unknown> } | undefined;
        return yupResolver({
            validate(values: FieldValues, options: object) {
                if (shared?.values !== values) {
                    const result = Promise.resolve().then(() => {
                        if (shared?.result === result) shared = undefined;
                        // Ślad stosu przy każdym błędzie pola kosztował więcej niż samo sprawdzanie.
                        return latest.current!().validate(values, { ...options, disableStackTrace: true });
                    });
                    shared = { values, result };
                }
                return shared!.result;
            },
        } as unknown as AnyObjectSchema) as unknown as Resolver<FieldValues>;
    }, []);
    return makeSchema && resolver;
}
