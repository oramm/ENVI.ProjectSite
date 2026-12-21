import React from "react";
import { NavDropdown } from "react-bootstrap";
import { Link, useLocation } from "react-router-dom";
import { useMailAccess } from "./MailAccess";

export function LettersMenu() {
    const { pathname } = useLocation();
    const { access } = useMailAccess();
    const allowed = typeof access === "number";
    const badge = allowed && access > 0 && <span className="badge rounded-pill bg-light text-dark border ms-1">
        <span className="visually-hidden">Twoje szkice oczekujące na wysłanie: </span>{access}
    </span>;
    return <NavDropdown id="letters-menu" title={<>Pisma{badge}</>} className="text-nowrap">
        <NavDropdown.Item as={Link} to="/letters" active={pathname === "/letters"}>Rejestr pism</NavDropdown.Item>
        {allowed && <NavDropdown.Item as={Link} to="/correspondence" active={pathname.startsWith("/correspondence")}>
            Korespondencja{badge}
        </NavDropdown.Item>}
    </NavDropdown>;
}
