import React from "react";
import { Link, useLocation } from "react-router-dom";

/** Działy menu głównego i adresy ich ekranów: z tego podświetla się menu i powstaje ścieżka nad ekranem. */
const SECTIONS = {
    Kontrakty: ["/contracts", "/contract", "/projectTopics", "/tasksGlobal", "/visits"],
    Pisma: ["/letters", "/correspondence"],
    Oferty: ["/offers"],
    Faktury: ["/invoices", "/invoice", "/costInvoices", "/cost-invoice", "/bankSync"],
    Kontakty: ["/entities", "/persons", "/person", "/admin/gusEntities"],
    Biuro: ["/scrumboard", "/vacations", "/mileage", "/pettyCash", "/admin"],
    Narzędzia: ["/enviPodpis", "/sbInstaller"],
};
export type MenuSection = keyof typeof SECTIONS;

/** Pierwszy pasujący dział, więc „Kontakty” z adresem GUS wygrywają z całym „/admin” w „Biurze”. */
export function menuSection(pathname: string): MenuSection | undefined {
    return (Object.keys(SECTIONS) as MenuSection[])
        .find(name => SECTIONS[name].some(path => pathname === path || pathname.startsWith(path + "/")));
}

/** Nagłówek ekranu jako ostatni człon ścieżki: Start / dział menu / (ekran nadrzędny) / tytuł. */
export function ScreenTitle({ title, parent, className }: { title: React.ReactNode; parent?: React.ReactNode; className?: string }) {
    const section = menuSection(useLocation().pathname);
    return <nav aria-label="Ścieżka" className={className}>
        <ol className="breadcrumb screen-title align-items-baseline mb-0">
            <li className="breadcrumb-item"><Link to="/" className="text-decoration-none">Start</Link></li>
            {section && section !== title && <li className="breadcrumb-item text-muted">{section}</li>}
            {parent && <li className="breadcrumb-item d-flex align-items-baseline">{parent}</li>}
            <li className="breadcrumb-item d-flex align-items-baseline" aria-current="page"><h1 className="h4 fw-semibold mb-0">{title}</h1></li>
        </ol>
    </nav>;
}
