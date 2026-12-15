const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
const DANGEROUS_URL = /^(javascript|data|vbscript):/i;
const LINK_ATTRIBUTES = ["href", "src", "action", "formaction", "xlink:href"];

/**
 * Prosty sanitizer HTML maila przed wstawieniem do `srcDoc` (uwaga 12 przeglądu): usuwa `<meta refresh>`,
 * `<base>`, `<form>`, skrypty i osadzenia, atrybuty `on*` oraz adresy `javascript:`/`data:` w `href`.
 * To tylko drugi pas - główną granicą jest `sandbox` iframe'a bez skryptów i bez same-origin.
 * shortcut: DOMParser + lista usuwanych elementów, nie biblioteka; zamienić na DOMPurify, gdy pojawi się wymóg zgodności.
 */
export function sanitizeMailHtml(html: string): string {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script, base, form, iframe, frame, object, embed, link, applet, noscript").forEach(node => node.remove());
    doc.querySelectorAll("meta").forEach(meta => {
        if (/refresh/i.test(meta.getAttribute("http-equiv") ?? "")) meta.remove();
    });
    doc.querySelectorAll("*").forEach(element => {
        for (const attribute of Array.from(element.attributes)) {
            const name = attribute.name.toLowerCase();
            // znaki sterujące i spacje w środku schematu ("java\tscript:") też omijają proste filtry
            const value = attribute.value.replace(/[\u0000- ]/g, "");
            if (name.startsWith("on")) element.removeAttribute(attribute.name);
            else if (LINK_ATTRIBUTES.includes(name) && DANGEROUS_URL.test(value) && !(name === "src" && element.tagName === "IMG" && /^data:image\//i.test(value)))
                element.removeAttribute(attribute.name);
        }
    });
    const styles = Array.from(doc.head.querySelectorAll("style")).map(style => style.outerHTML).join("");
    return styles + doc.body.innerHTML;
}

/** Dokument do `srcDoc`: CSP blokuje zdalne obrazki i skrypty, linki otwierają się w nowej karcie. */
export function buildMailSrcDoc(html: string): string {
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><base target="_blank"><style>body{font-family:Arial,sans-serif;font-size:14px;margin:8px;word-wrap:break-word}</style></head><body>${sanitizeMailHtml(html)}</body></html>`;
}
