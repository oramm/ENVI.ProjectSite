import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import VisitsMovedPage from "./VisitsMovedPage";

it("stara ikona wizyt prowadzi do FIDmana", () => {
    render(<VisitsMovedPage />);
    expect(screen.getByRole("heading", { name: "Wizyty na budowie są teraz w FIDmanie" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Otwórz wizyty w FIDmanie" })).toHaveAttribute("href", "https://nowy.fidman.eu/#/wizyty");
});
