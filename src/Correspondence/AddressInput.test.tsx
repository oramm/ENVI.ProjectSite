import React, { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddressInput, findAddresses, fragmentAt } from "./AddressInput";
import { BookEntry, dispatchApi } from "./dispatchApi";

const entry = (address: string, name = "", note = "", boxes = {}): BookEntry => ({ address, name, note, boxes });
const book = [entry("jan@firma.pl", "Jan Łoś", "Firma Drogowa"), entry("biuro@firma.pl", "Firma Drogowa", "", { 9: 40 }),
    entry("a.smieszna@envi.com.pl", "Aneta Śmieszna", "ENVI", { 7: 3 }), entry("lis@gmina.pl", 'Lis, Ewa "Ela"')];

it("szuka po początku słów, bez polskich znaków, najpierw w skrzynce szkicu", () => {
    const find = (typed: string, taken?: string) => findAddresses(book, typed, 7, taken).map(item => item.address);
    expect(find("los")).toEqual(["jan@firma.pl"]);
    expect(find("smie")).toEqual(["a.smieszna@envi.com.pl"]);
    expect(find("firma")).toEqual(["biuro@firma.pl", "jan@firma.pl"]);
    expect(find("jan fir")).toEqual(["jan@firma.pl"]);
    expect(find("jan@fir")).toEqual(["jan@firma.pl"]);
    expect(find("irma")).toEqual([]);
    expect(find("j")).toEqual([]);
    expect(find("firma", '"Jan" <JAN@firma.pl>, ')).toEqual(["biuro@firma.pl"]);
});

it("przecinek w cudzysłowie nie dzieli adresu", () => {
    const value = '"Lis, Ewa" <lis@gmina.pl>, ja';
    expect(fragmentAt(value, value.length)).toEqual({ start: 26, end: value.length });
    expect(fragmentAt(value, 6)).toEqual({ start: 0, end: 25 });
});

const hold = vi.fn();
const sent = vi.fn();
function Field({ initial = "" }) {
    const [value, setValue] = useState(initial);
    return <><label htmlFor="to">Do</label><AddressInput id="to" value={value} onChange={now => { sent(now); setValue(now); }} hold={hold} mailboxId={7} taken={value} /></>;
}
const field = () => screen.getByLabelText<HTMLInputElement>("Do");
const type = (value: string, caret = value.length) => fireEvent.change(field(), { target: { value, selectionStart: caret, selectionEnd: caret } });
beforeEach(() => { hold.mockReset(); sent.mockReset(); });
afterEach(() => { vi.restoreAllMocks(); });

it("wybór klawiaturą i myszą dopisuje adres, a zapis czeka na jego dokończenie", async () => {
    vi.spyOn(dispatchApi, "addresses").mockRejectedValueOnce(new Error("sieć")).mockResolvedValue(book);
    render(<Field />);
    await act(async () => { fireEvent.focus(field()); });
    type("firma");
    expect(screen.queryByRole("option")).toBeNull();
    // Po nieudanym odczycie następne wejście w pole próbuje znowu.
    await act(async () => { fireEvent.blur(field()); });
    await act(async () => { fireEvent.focus(field()); });
    type("firm");
    expect(hold).toHaveBeenLastCalledWith(true);
    expect(screen.getAllByRole("option").map(item => item.textContent)).toEqual(["Firma Drogowabiuro@firma.pl", "Jan Łośjan@firma.pl · Firma Drogowa"]);
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>');
    expect(field()).toHaveValue('"Jan Łoś" <jan@firma.pl>, ');
    expect(hold).toHaveBeenLastCalledWith(false);
    type('"Jan Łoś" <jan@firma.pl>, lis');
    fireEvent.click(screen.getByRole("option"));
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>, "Lis, Ewa \\"Ela\\"" <lis@gmina.pl>');
    fireEvent.blur(field());
    expect(field().value).not.toMatch(/, $/);
});

it("Escape chowa listę, a adres wpisany w całości zostaje bez zmian", async () => {
    vi.spyOn(dispatchApi, "addresses").mockResolvedValue(book);
    render(<Field />);
    await act(async () => { fireEvent.focus(field()); });
    type("firma");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("option")).toBeNull();
    type("jan@firma.pl");
    expect(screen.queryByRole("option")).toBeNull();
    expect(hold).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(field(), { key: "Tab" });
    expect(field()).toHaveValue("jan@firma.pl");
});
