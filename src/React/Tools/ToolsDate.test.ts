import { expect, it, vi } from "vitest";
import ToolsDate from "./ToolsDate";

it("współdzieli formatter dat tylko do następnego mikrozadania", async () => {
    const Original = Intl.DateTimeFormat;
    const formatter = vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (...args) {
        return new Original(...args);
    });
    try {
        ToolsDate.dateToDDmmmYYYYHHMM("2026-01-01");
        ToolsDate.dateToDDmmmYYYYHHMM("2026-07-01");
        expect(formatter).toHaveBeenCalledTimes(1);
        await Promise.resolve();
        ToolsDate.dateToDDmmmYYYYHHMM("2026-01-01");
        expect(formatter).toHaveBeenCalledTimes(2);
    } finally {
        formatter.mockRestore();
    }
});
