import { describe, expect, it } from "vitest";
import { buildMailSrcDoc, sanitizeMailHtml } from "./sanitizeMailHtml";

describe("sanitizeMailHtml", () => {
    it("usuwa skrypty, refresh, base, formularze i atrybuty on*", () => {
        const out = sanitizeMailHtml(`<meta http-equiv="refresh" content="0;url=http://x"><base href="http://x"><script>alert(1)</script>
            <form action="http://x"><input></form><p onclick="x()" onmouseover="y()">Treść</p>`);
        expect(out).not.toMatch(/script|refresh|<base|<form|onclick|onmouseover/i);
        expect(out).toContain("Treść");
    });
    it("usuwa javascript: i data: w href także z ukrytymi znakami, zostawia zwykłe linki", () => {
        const out = sanitizeMailHtml(`<a href="java&#9;script:alert(1)">a</a><a href="data:text/html,x">b</a><a href="https://envi.com.pl/x">c</a>`);
        expect(out).not.toMatch(/javascript|data:/i);
        expect(out).toContain('href="https://envi.com.pl/x"');
    });
    it("zachowuje styl i obrazek data:image", () => {
        const out = sanitizeMailHtml(`<style>p{color:red}</style><img src="data:image/png;base64,AAAA">`);
        expect(out).toContain("<style>");
        expect(out).toContain("data:image/png");
    });
    it("srcDoc ma CSP bez skryptów i linki w nowej karcie", () => {
        const doc = buildMailSrcDoc("<p>x</p>");
        expect(doc).toContain("Content-Security-Policy");
        expect(doc).toContain("default-src 'none'");
        expect(doc).toContain('<base target="_blank">');
    });
});
