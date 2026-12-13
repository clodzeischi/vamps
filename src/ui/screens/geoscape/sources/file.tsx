// The section's files (Intelligence, Sources; research reports): classification banners top and
// bottom, numbered paragraphs with portion marks, the unknown left plainly unknown.
import type { ReactNode } from "react";
import { CLASSIFICATION_WORDS, type Classification } from "../../../../data/research";

/** A classification banner: grey restricted, red CDF only, yellow OPV only. The one marking for
 *  every file and screen that carries one. */
export function ClassBanner({ level, bottom }: { level: Classification; bottom?: boolean }) {
  return (
    <div className={`class-banner class-${level}${bottom ? " bottom" : ""}`}>
      {CLASSIFICATION_WORDS[level]}
    </div>
  );
}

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
      <span className={`dossier-mark m-${mark}`}>({mark})</span>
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
  level,
  org = "Ordo Potestatis Vera · Intelligence Section",
  title,
  meta,
  className = "",
  children,
  actions,
}: {
  level: Classification;
  org?: string;
  title: ReactNode;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <article className={`dossier mark-${level} ${className}`}>
      <ClassBanner level={level} />
      <header className="dossier-header">
        <div className="dossier-org">{org}</div>
        <h3 className="dossier-title">{title}</h3>
        {meta && <div className="dossier-meta">{meta}</div>}
      </header>
      {children}
      <ClassBanner level={level} bottom />
      {actions && <div className="build-actions dossier-actions">{actions}</div>}
    </article>
  );
}
