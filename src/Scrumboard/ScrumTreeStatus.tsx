import React from "react";
import { Alert, Button } from "react-bootstrap";
import { SpinnerBootstrap } from "../View/Resultsets/CommonComponents";
import type { useScrumTreeData } from "./useScrumTreeData";

export default function ScrumTreeStatus({ tree }: { tree: ReturnType<typeof useScrumTreeData> }) {
    if (tree.error) return (
        <Alert variant="warning">
            {tree.saved ? "Zapis się udał, ale nie udało się odświeżyć drzewa." : "Nie udało się pobrać drzewa."}{" "}
            <Button size="sm" onClick={tree.retry}>Ponów odczyt</Button>
        </Alert>
    );
    if (!tree.currentData) return <SpinnerBootstrap />;
    return tree.refreshing ? <span role="status" className="visually-hidden">Odświeżanie drzewa…</span> : null;
}
