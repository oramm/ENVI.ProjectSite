import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { FieldValues, useForm, UseFormReturn } from "react-hook-form";
import { FormProvider } from "../FormContext";
import { ValueInPLNInput } from "./GenericComponents";

let form: UseFormReturn<FieldValues>;
function Amount({ value }: { value?: string | number }) {
    form = useForm<FieldValues>({ defaultValues: { value } });
    return <FormProvider value={form as any}><ValueInPLNInput /></FormProvider>;
}
const input = () => screen.getByRole<HTMLInputElement>("textbox");

it.each([["1 234,56", 1234.56], ["1.234,56 zł", 1234.56], ["21000,5", 21000.5],
    ["kwota: 1234,56 zł brutto.", 1234.56], ["1234,567", 1234.56]])(
    "wklejona kwota „%s” nie rośnie 100 razy", (text, expected) => {
        render(<Amount value={7} />);
        input().select();
        fireEvent.paste(input(), { clipboardData: { getData: () => text } });
        expect(Number(String(form.getValues("value")).replace(/ /g, ""))).toBe(expected);
    });

it.each(["1,234.56", "1,234,567"])("zapis „%s” z przecinkiem tysięcy zostawia bibliotece", (text) => {
    render(<Amount value={7} />);
    expect(fireEvent.paste(input(), { clipboardData: { getData: () => text } })).toBe(true);
});

it("kwota z serwera z kropką zostaje bez zmian", () => {
    render(<Amount value="123456.78" />);
    expect(input()).toHaveValue("123 456.78");
});
