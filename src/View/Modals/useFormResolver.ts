import { useMemo, useRef } from "react";
import { FieldValues, Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import type { AnyObjectSchema } from "yup";

/**
 * Walidacja formularza schematem yup.
 * Przy otwarciu okna pola ustawiają wartości jedno po drugim, także po kolejnym rysowaniu, i każde pyta o cały formularz,
 * a każda odpowiedź rysuje go od nowa. Pytania zadane do najbliższego setTimeout dostają wspólną odpowiedź, liczoną raz
 * dla ostatniego kompletu wartości. Schemat powstaje przy sprawdzaniu, nie przy rysowaniu.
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
                return (pending ??= new Promise((resolve) => setTimeout(resolve)).then(() => {
                    pending = undefined;
                    // Ślad stosu przy każdym błędzie pola kosztował więcej niż samo sprawdzanie.
                    return latest.current!().validate(latestValues, { ...options, disableStackTrace: true });
                }));
            },
        } as unknown as AnyObjectSchema) as unknown as Resolver<FieldValues>;
    }, []);
    return makeSchema && resolver;
}
