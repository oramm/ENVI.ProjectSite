import React, { useEffect, useReducer, useRef, useState } from "react";
import { invalidateLetterSignatures, useLetterSignatures } from "../Letters/Signing/letterSignaturesStore";
import MainSetup from "../React/MainSetupReact";
import { psButtonClass, psStatusBase, psTone } from "../View/psAppearance";
import { AttachmentPreview } from "./AttachmentPreview";
import { FileKind } from "./DispatchAttachments";
import type { LetterRow } from "./feed";
import { documentUrl, folderUrl } from "./FeedItem";
import { formatStamp, plural } from "./feedText";
import { fetchLetterComments, fetchLetterFiles, LetterComment, LetterFile, letterFileUrl } from "./letterFilesApi";
import { useReturn } from "./useReturn";

const GOOGLE_DOC = "application/vnd.google-apps.document";
const GOOGLE = "application/vnd.google-apps.";
const FIRST_FILES = 8;
export const driveUrl = (id: string) => "https://drive.google.com/open?id=" + encodeURIComponent(id);
const hour = (stamp: string) => formatStamp(stamp).split(", ")[1];
const Outside = ({ url, children }: React.PropsWithChildren<{ url: string }>) => <a href={url} target="_blank" rel="noopener noreferrer">{children} <span aria-hidden="true">↗</span></a>;

export function Section({ title, count, tools, children }: React.PropsWithChildren<{ title: string; count?: number; tools?: React.ReactNode }>) {
    return <section aria-label={title}><div className="panel-section"><h3>{title}{!!count && <span> {count}</span>}</h3>{tools}</div>{children}</section>;
}

/** Woła, gdy pismu przybył albo zmienił się podpis, także z menu „•••” albo z innego miejsca tej strony. */
export function useSignatureChange(letterId: number | undefined, onChange: () => void) {
    const entry = useLetterSignatures(letterId);
    const mark = entry === undefined ? undefined : entry?.signatures.map(item => item.id).join() ?? "";
    const seen = useRef<string>();
    useEffect(() => {
        if (mark === undefined) return;
        if (seen.current !== undefined && seen.current !== mark) onChange();
        seen.current = mark;
    }, [mark]);
    return entry;
}

type Read<T> = { data?: T; failed?: boolean };

/** Pliki, podpis i otwarte komentarze pisma. Odświeżają się po podpisie i po powrocie do PS. */
export function useLetterFiles(row: LetterRow, onSigned: () => void) {
    const isOur = !!row.letter.isOur;
    const staff = MainSetup.isRoleAllowed(MainSetup.STAFF_ROLES);
    /** Klient, pracownik kontraktowy i użytkownik zewnętrzny mają odnośniki do Dysku, jak dotąd. */
    const listed = MainSetup.isRoleAllowed([...MainSetup.STAFF_ROLES, "ENVI_COOPERATOR"]);
    const canSign = isOur && staff;
    const [round, reload] = useReducer((n: number) => n + 1, 0);
    const [forced, force] = useReducer((n: number) => n + 1, 0);
    const [picked, pick] = useState<string>();
    const signatures = useSignatureChange(canSign ? row.id : undefined, () => { pick(undefined); reload(); onSigned(); });
    const [files, setFiles] = useState<Read<{ files: LetterFile[]; checkedAt: string }>>({});
    const [comments, setComments] = useState<Read<LetterComment[]>>({});
    const inFiles = files.data?.files.some(file => file.signature?.isLetter);
    /** Czy pismo ma podpis w PS; `undefined` = jeszcze nie wiadomo. */
    const signed = !isOur ? undefined : inFiles || signatures?.signatures.some(item => item.sourceType === "LETTER")
        || (files.data && !(canSign && signatures === undefined) ? false : undefined);
    // Podpis złożony na innym komputerze: magazyn podpisów pyta ponownie, a to odświeża też status pisma.
    useEffect(() => { if (canSign && inFiles && signatures === null) invalidateLetterSignatures(row.id); }, [files.data]);
    useReturn(() => { if (listed) reload(); });
    useEffect(() => {
        if (!listed) return;
        const controller = new AbortController();
        const { signal } = controller;
        // Po nieudanym odświeżeniu zostaje poprzednia lista ze swoją godziną.
        fetchLetterFiles(row.id, signal).then(data => { if (!signal.aborted) setFiles({ data }); })
            .catch(() => { if (!signal.aborted) setFiles(now => ({ ...now, failed: true })); });
        if (canSign) fetchLetterComments(row.id, signal).then(result => { if (!signal.aborted) setComments({ data: result.comments }); })
            .catch(() => { if (!signal.aborted) setComments({ failed: true }); });
        return () => controller.abort();
    }, [row.id, listed, canSign, round]);
    const document = files.data?.files.find(file => file.isDocument);
    return {
        ...files, listed, canSign, signed, round, forced, picked, pick,
        document, signedFile: files.data?.files.find(file => file.signature?.isLetter),
        /** Komentarze mają znaczenie, dopóki dokument czeka na podpis. */
        comments: canSign && signed === false && document?.mimeType === GOOGLE_DOC ? comments : undefined,
        refresh: () => { force(); reload(); },
    };
}
export type LetterFilesState = ReturnType<typeof useLetterFiles>;

export const openComments = (n: number) => plural(n, "komentarz jest nadal otwarty", "komentarze są nadal otwarte", "komentarzy jest nadal otwartych");

function FileRow({ file, active, onPick }: { file: LetterFile; active: boolean; onPick: () => void }) {
    const google = file.mimeType.startsWith(GOOGLE);
    return <div className={"panel-file" + (active ? " active" : "")}>
        <FileKind name={google ? file.mimeType === GOOGLE_DOC ? ".doc" : ".xls" : file.name} />
        <span className="tw-min-w-0 tw-flex-1">
            {file.preview ? <button type="button" className="panel-file-name" aria-pressed={active} onClick={onPick}><strong>{file.name}</strong></button>
                : <a href={driveUrl(file.gdFileId)} target="_blank" rel="noopener noreferrer"><strong>{file.name}</strong> <span aria-hidden="true">↗</span></a>}
            {(file.folderPath || file.isDocument) && <span className="feed-muted tw-block">{file.isDocument ? google ? "Źródło · Dokument Google" : "Dokument pisma" : file.folderPath}</span>}
        </span>
        {file.signature && <span className={`${psStatusBase} ${psTone.success}`} title={`${file.signature.signerName}, ${formatStamp(file.signature.signedAt)}`}>Podpisane</span>}
    </div>;
}

function Preview({ row, file, state }: { row: LetterRow; file: LetterFile; state: LetterFilesState }) {
    const google = file.mimeType.startsWith(GOOGLE);
    const isPdf = google || file.mimeType === "application/pdf";
    return <>
        <div className="feed-line tw-mt-ps-10">
            <span className="feed-muted">{file.signature ? "Podgląd podpisanego PDF-u" : google ? `Podgląd do odczytu · stan z ${hour(state.data!.checkedAt)}` : "Podgląd do odczytu"}</span>
            <span className="push" />
            {(google || state.failed) && <button type="button" className="panel-ghost link" onClick={state.refresh}>Odśwież</button>}
            {!(google && file.isDocument) && <Outside url={driveUrl(file.gdFileId)}>{file.mimeType === "application/pdf" ? "Otwórz PDF na Dysku" : "Otwórz na Dysku"}</Outside>}
        </div>
        <div className="panel-preview">
            {isPdf && navigator.pdfViewerEnabled === false ? <p className="feed-muted">Ta przeglądarka nie pokazuje PDF-ów wewnątrz strony. Otwórz plik na Dysku.
                {!/Mobi|Android/.test(navigator.userAgent) && <> Żeby widzieć podgląd tutaj, wpisz w pasku adresu Chrome <code>chrome://settings/content/pdfDocuments</code>, wybierz „Otwieraj pliki PDF w Chrome” i odśwież PS.</>}</p>
                // Dokument mógł się zmienić w Google, więc po powrocie do PS czytamy go od nowa.
                : <AttachmentPreview key={[file.gdFileId, state.forced, google && state.round].join()} url={letterFileUrl(row.id, file.gdFileId)} filename={file.name} />}
        </div>
    </>;
}

/** Pliki pisma z Dysku i podgląd wybranego; wybrany na początku jest podpisany PDF, a bez podpisu dokument. */
export function LetterFiles({ row, state }: { row: LetterRow; state: LetterFilesState }) {
    const { listed, data, failed, picked, pick, document: source } = state;
    const [all, setAll] = useState(false);
    const files = data?.files;
    const document = documentUrl(row);
    const folder = folderUrl(row);
    const active = files?.find(file => file.preview && file.gdFileId === picked) ?? files?.find(file => file.preview);
    if (!document && !folder && (!listed || files && !files.length)) return null;
    const editable = source?.mimeType === GOOGLE_DOC;
    return <Section title="Pliki" count={files?.length} tools={folder && <Outside url={folder}>Otwórz folder na Dysku</Outside>}>
        {files?.slice(0, all ? undefined : FIRST_FILES).map(file => <FileRow key={file.gdFileId} file={file} active={file === active} onPick={() => pick(file.gdFileId)} />)}
        {files && files.length > FIRST_FILES && <button type="button" className="panel-ghost link" onClick={() => setAll(!all)}>{all ? "Pokaż mniej" : `Pokaż wszystkie (${files.length})`}</button>}
        {listed && !files && !failed && <p role="status" className="feed-muted">Ładuję pliki…</p>}
        {failed && <p role="alert" className="feed-muted">{files ? `Nie udało się odświeżyć plików. Widzisz stan z ${hour(data!.checkedAt)}. ` : "Nie udało się odczytać plików z Dysku. "}
            <button type="button" className="feed-link" onClick={state.refresh}>Ponów</button></p>}
        {editable ? <div className="feed-line tw-mt-ps-8">
            <a className={psButtonClass("outline-primary")} href={document ?? driveUrl(source.gdFileId)} target="_blank" rel="noopener noreferrer">Otwórz w Dokumentach Google <span aria-hidden="true">↗</span></a>
            <span className="feed-muted">{state.signed ? "zmiany nie trafią do podpisanego PDF-a" : "edycja, komentarze i sugestie"}</span>
        </div> : !source && document && <div className="feed-line"><a href={document} target="_blank" rel="noopener noreferrer">Otwórz dokument</a></div>}
        {active && <Preview row={row} file={active} state={state} />}
    </Section>;
}

const Remark = ({ author, content, createdAt, quoted }: Pick<LetterComment, "author" | "content" | "createdAt"> & { quoted?: string | null }) => <>
    <div className="feed-line"><strong>{author || "Osoba bez nazwy"}</strong>{createdAt && <span className="feed-muted">{formatStamp(createdAt)}</span>}</div>
    {quoted && <div className="feed-muted">„{quoted}”</div>}
    <div className="tw-whitespace-pre-wrap">{content}</div>
</>;

export function LetterComments({ row, state }: { row: LetterRow; state: LetterFilesState }) {
    const { comments } = state;
    if (!comments) return null;
    const { data, failed } = comments;
    const url = documentUrl(row) ?? driveUrl(state.document!.gdFileId);
    return <Section title="Komentarze w dokumencie" count={data?.length}>
        {!data && !failed && <p role="status" className="feed-muted">Sprawdzam komentarze…</p>}
        {failed && <p role="alert" className="feed-muted">Nie sprawdzono komentarzy w dokumencie. Zobacz je w Dokumentach Google.</p>}
        {data && !data.length && <p className="feed-muted">Nie ma otwartych komentarzy.</p>}
        {data?.map((comment, index) => <div key={index} className="panel-comment">
            <Remark {...comment} />
            {comment.replies.map((reply, n) => <div key={n} className="panel-reply"><Remark {...reply} /></div>)}
        </div>)}
        {(failed || !!data?.length) && <Outside url={url}>{failed ? "Otwórz dokument" : "Odpowiedz w dokumencie"}</Outside>}
    </Section>;
}
