import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as yup from "yup";
import { useFormResolver } from "./useFormResolver";

it.each([undefined, "", NaN])("puste pole (%s) dostaje komunikat o wymaganym polu, zła wartość zostaje przy swoim", async (empty) => {
    const schema = yup.object({
        offer: yup.object().required("Wybierz ofertę"), date: yup.date().required("Podaj datę"), days: yup.number().required("Podaj dni"),
        note: yup.object().when("days", { is: 1, then: (s) => s.required("Opisz"), otherwise: (s) => s }), wrong: yup.number().typeError("To nie liczba"),
    });
    const { result } = renderHook(() => useFormResolver(() => schema));
    const { errors } = await result.current!({ offer: empty, date: empty, days: empty, wrong: "abc" }, undefined, { fields: {}, shouldUseNativeValidation: false });
    expect(Object.entries(errors).map(([name, error]) => [name, error!.message])).toEqual(expect.arrayContaining([
        ["offer", "Wybierz ofertę"], ["date", "Podaj datę"], ["days", "Podaj dni"], ["wrong", "To nie liczba"]]));
    expect((await result.current!({ days: 1, note: "" }, undefined, { fields: {}, shouldUseNativeValidation: false })).errors.note).toMatchObject({ message: "Opisz" });
});

it("pytania z jednej chwili liczy raz, dla ostatnich wartości, a następne od nowa", async () => {
    const schema = yup.object({ name: yup.string().required("Podaj nazwę") });
    const validate = vi.spyOn(schema, "validate");
    const { result } = renderHook(() => useFormResolver(() => schema));
    const ask = (name?: string) => result.current!({ name }, undefined, { fields: {}, shouldUseNativeValidation: false });

    const early = [ask(), ask("Umowa")];
    await Promise.resolve();
    expect(validate).toHaveBeenCalledOnce();
    expect((await Promise.all(early)).map(({ errors }) => errors)).toEqual([{}, {}]);
    expect(validate).toHaveBeenCalledOnce();

    expect((await ask("")).errors).toMatchObject({ name: { message: "Podaj nazwę" } });
    expect(validate).toHaveBeenCalledTimes(2);
});
