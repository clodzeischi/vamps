// The section's files (Intelligence, Sources; research reports): classification banners top and
// bottom, numbered paragraphs with portion marks, the unknown left plainly unknown.
import type { ReactNode } from "react";

/** One numbered paragraph, marked with its classification. */
export function Para({
  n,
  head,
  mark = "OPV",
  children,
  unknown,
}: {
  n: number;
  head?: string;
  mark?: string;
  children?: ReactNode;
  unknown?: boolean;
}) {
  return (
    <p className="dossier-para">
      <span className="dossier-num">{n}.</span>
      <span className="dossier-mark">({mark})</span>
      <span>
        {head && <b className="dossier-head">{head}.</b>}{" "}
        {unknown ? <span className="dossier-unknown">Not yet established.</span> : children}
      </span>
    </p>
  );
}

/** A file: banners, the header (organisation, title, file number and status), its paragraphs, and
 *  the actions under it. */
export function SectionFile({
  banner,
  org = "Ordo Potestatis Vera · Intelligence Section",
  title,
  meta,
  className = "",
  children,
  actions,
}: {
  banner: string;
  org?: string;
  title: ReactNode;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <article className={`dossier ${className}`}>
      <div className="dossier-banner">{banner}</div>
      <header className="dossier-header">
        <div className="dossier-org">{org}</div>
        <h3 className="dossier-title">{title}</h3>
        {meta && <div className="dossier-meta">{meta}</div>}
      </header>
      {children}
      <div className="dossier-banner bottom">{banner}</div>
      {actions && <div className="build-actions dossier-actions">{actions}</div>}
    </article>
  );
}
