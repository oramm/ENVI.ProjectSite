import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as yup from "yup";
import { useFormResolver } from "./useFormResolver";

it("pytania z jednej chwili liczy raz, dla ostatnich wartości, a następne od nowa", async () => {
    const schema = yup.object({ name: yup.string().required("Podaj nazwę") });
    const validate = vi.spyOn(schema, "validate");
    const { result } = renderHook(() => useFormResolver(() => schema));
    const values: { name?: string } = {};
    const ask = () => result.current!(values, undefined, { fields: {}, shouldUseNativeValidation: false });

    const early = [ask(), ask()];
    values.name = "Umowa";
    expect((await Promise.all(early)).map(({ errors }) => errors)).toEqual([{}, {}]);
    expect(validate).toHaveBeenCalledOnce();

    values.name = "";
    expect((await ask()).errors).toMatchObject({ name: { message: "Podaj nazwę" } });
    expect(validate).toHaveBeenCalledTimes(2);
});
