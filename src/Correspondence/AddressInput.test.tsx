import React, { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddressInput, findAddresses, parseRecipients } from "./AddressInput";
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

it("rozkłada wklejone adresy i nie gubi żadnego", () => {
    const split = (value: string) => parseRecipients(value).map(item => item.address ? `${item.name}|${item.address}` : `?${item.text}`);
    // Tak wyglądało pole, z którego mail nie poszedł do Anny.
    expect(split("Anna Stachowiak anna@firma.pl 'Dariusz Maloziec' < > <dariusz@gmina.pl>")).toEqual(["Anna Stachowiak|anna@firma.pl", "Dariusz Maloziec|dariusz@gmina.pl"]);
    expect(split('"Lis, Ewa \\"Ela\\"" <lis@gmina.pl>; jan@firma.pl. ola@firma.pl\nJAN@firma.pl')).toEqual(['Lis, Ewa "Ela"|lis@gmina.pl', "|jan@firma.pl", "|ola@firma.pl"]);
    expect(split('jan@firma.pl <jan@firma.pl>, "ola@firma.pl" <ola@firma.pl>, <mailto:ewa@firma.pl>')).toEqual(["|jan@firma.pl", "|ola@firma.pl", "|ewa@firma.pl"]);
    expect(split("jan@firma, kowal, a@b.p, jan@firma.pl Nowak")).toEqual(["?jan@firma", "?kowal", "?a@b.p", "|jan@firma.pl", "?Nowak"]);
    expect(split('"Lis, <x>, ')).toEqual(["?Lis", "?<x>"]);
    expect(split("")).toEqual([]);
});

const hold = vi.fn();
const sent = vi.fn();
function Field({ initial = "" }) {
    const [value, setValue] = useState(initial);
    return <><label htmlFor="to">Do</label><AddressInput id="to" value={value} onChange={now => { sent(now); setValue(now); }} hold={hold} mailboxId={7} taken={value} /></>;
}
const field = () => screen.getByLabelText<HTMLInputElement>("Do");
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const pills = () => screen.queryAllByRole("listitem").map(item => item.firstChild!.textContent);
beforeEach(() => { hold.mockReset(); sent.mockReset(); });
afterEach(() => { vi.restoreAllMocks(); });

it("wybór klawiaturą i myszą dopisuje adres, a zapis czeka na jego dokończenie", async () => {
    vi.spyOn(dispatchApi, "addresses").mockRejectedValueOnce(new Error("sieć")).mockResolvedValue(book);
    render(<Field />);
    await act(async () => { fireEvent.focus(field()); });
    type("firma");
    expect(screen.queryByRole("option")).toBeNull();
    type("");
    // Po nieudanym odczycie następne wejście w pole próbuje znowu.
    await act(async () => { fireEvent.blur(field()); });
    await act(async () => { fireEvent.focus(field()); });
    type("firm");
    expect(hold).toHaveBeenLastCalledWith(true);
    expect(screen.getAllByRole("option").map(item => item.textContent)).toEqual(["Firma Drogowabiuro@firma.pl", "Jan Łośjan@firma.pl · Firma Drogowa"]);
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>');
    expect(field()).toHaveValue("");
    expect(hold).toHaveBeenLastCalledWith(false);
    type("lis");
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>, lis');
    fireEvent.click(screen.getByRole("option"));
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>, "Lis, Ewa \\"Ela\\"" <lis@gmina.pl>');
    expect(pills()).toEqual(["Jan Łoś", 'Lis, Ewa "Ela"']);
});

it("spacja, średnik, Enter i wyjście z pola zamykają adres w pigułce", () => {
    vi.spyOn(dispatchApi, "addresses").mockResolvedValue(book);
    render(<Field />);
    type("jan@firma.pl");
    expect(pills()).toEqual([]);
    expect(hold).toHaveBeenLastCalledWith(true);
    type("jan@firma.pl ");
    type("Ola Kot");
    type("Ola Kot ");
    expect(pills()).toEqual(["jan@firma.pl"]);
    type("Ola Kot ola@firma.pl;");
    type("ewa@firma.pl");
    fireEvent.keyDown(field(), { key: "Enter" });
    type("adam@firma.pl; iza@fir");
    expect(field()).toHaveValue("iza@fir");
    type("iza@firma.pl");
    fireEvent.blur(field());
    expect(pills()).toEqual(["jan@firma.pl", "Ola Kot", "ewa@firma.pl", "adam@firma.pl", "iza@firma.pl"]);
    expect(sent).toHaveBeenLastCalledWith('jan@firma.pl, "Ola Kot" <ola@firma.pl>, ewa@firma.pl, adam@firma.pl, iza@firma.pl');
    expect(hold).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("alert")).toBeNull();
});

it("błędny wpis jest czerwony i wraca do poprawy; pigułkę można usunąć", () => {
    vi.spyOn(dispatchApi, "addresses").mockResolvedValue(book);
    render(<Field initial='"Jan Łoś" <jan@firma.pl>, ola@firma.pl' />);
    type("ewa@firma,");
    expect(screen.getByRole("alert")).toHaveTextContent("Popraw wpis");
    fireEvent.click(screen.getByRole("button", { name: "Popraw ewa@firma" }));
    expect(field()).toHaveValue("ewa@firma");
    expect(screen.queryByRole("alert")).toBeNull();
    type("ewa@firma.pl,");
    fireEvent.click(screen.getByRole("button", { name: "Usuń ola@firma.pl" }));
    expect(sent).toHaveBeenLastCalledWith('"Jan Łoś" <jan@firma.pl>, ewa@firma.pl');
    fireEvent.keyDown(field(), { key: "Backspace" });
    expect(pills()).toEqual(["Jan Łoś"]);
});

it("adresy wklejone jeden pod drugim stają się osobnymi pigułkami", () => {
    vi.spyOn(dispatchApi, "addresses").mockResolvedValue(book);
    render(<Field />);
    fireEvent.paste(field(), { clipboardData: { getData: () => "jan@firma.pl\r\nola@firma.pl" } });
    expect(pills()).toEqual(["jan@firma.pl", "ola@firma.pl"]);
});

it("Escape chowa listę, a wejście i wyjście z pola niczego nie zmienia", async () => {
    vi.spyOn(dispatchApi, "addresses").mockResolvedValue(book);
    render(<Field initial="ola@firma.pl" />);
    await act(async () => { fireEvent.focus(field()); });
    fireEvent.blur(field());
    expect(sent).not.toHaveBeenCalled();
    type("firma");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("option")).toBeNull();
});
