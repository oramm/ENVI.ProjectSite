import { expect, it } from "vitest";
import { writeSnapshot } from "./tableSnapshot";

it("zapis samego wyboru wiersza nie cofa rekordu podmienionego w tej samej tablicy", () => {
    const rows = [{ id: 1, name: "stary" }, { id: 2, name: "drugi" }];
    const saved = () => JSON.parse(sessionStorage.getItem("lista")!);
    writeSnapshot("lista", { criteria: {}, storedObjects: rows });
    rows.splice(0, 1, { id: 1, name: "nowy" });
    writeSnapshot("lista", { criteria: {}, storedObjects: rows, activeRowId: 2 }, true);
    expect(saved()).toEqual({ criteria: {}, storedObjects: rows, activeRowId: 2 });
    writeSnapshot("lista", { criteria: {}, storedObjects: rows, activeRowId: 1 }, true);
    expect(saved()).toEqual({ criteria: {}, storedObjects: rows, activeRowId: 1 });
});
