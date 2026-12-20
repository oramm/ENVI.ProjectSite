import React from "react";
import { Alert, Button } from "react-bootstrap";
import { SpinnerBootstrap } from "../View/Resultsets/CommonComponents";
import type { useScrumTreeData } from "./useScrumTreeData";
import type { SectionNode } from "../View/Resultsets/FilterableTable/Section";
import type { Task } from "../../Typings/bussinesTypes";

interface Props {
    tree: ReturnType<typeof useScrumTreeData>;
    sections: SectionNode<Task>[];
    ownerView?: boolean;
}

export default function ScrumTreeStatus({ tree, sections, ownerView }: Props) {
    const containsCase = (node: SectionNode<Task>): boolean =>
        ((node.type === "case" || node.type === "subcase") && node.dataItem.id === tree.addedSubCaseId)
        || node.children.some(containsCase);
    if (tree.error) return (
        <Alert variant="warning">
            {tree.saved ? "Zapis się udał, ale nie udało się odświeżyć drzewa." : "Nie udało się pobrać drzewa."}{" "}
            <Button size="sm" onClick={tree.retry}>Ponów odczyt</Button>
        </Alert>
    );
    if (!tree.currentData) return <SpinnerBootstrap />;
    if (tree.refreshing) return <span role="status" className="visually-hidden">Odświeżanie drzewa…</span>;
    if (tree.addedSubCaseId && !sections.some(containsCase)) return (
        <Alert variant="info" role="status">
            Dodano podsprawę. {ownerView
                ? "Widok osoby pokazuje tylko jej zadania. Aby zobaczyć podsprawę, włącz pełne drzewo i wyłącz dodatkowe filtry."
                : "Aby ją zobaczyć, wyłącz filtry zadań."}
        </Alert>
    );
    return null;
}
