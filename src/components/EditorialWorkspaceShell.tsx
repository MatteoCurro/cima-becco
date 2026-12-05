import type { ReactNode } from 'react';
import './editorialWorkspaceShell.css';

export type EditorialWorkspaceNav = {
  href: string;
  label: string;
  current?: boolean;
};

type EditorialWorkspaceShellProps = {
  context: string;
  title: string;
  description?: string;
  returnLink?: EditorialWorkspaceNav;
  navigation: readonly EditorialWorkspaceNav[];
  actions?: ReactNode;
  children: ReactNode;
};

/** Common structure only. Callers must compute navigation and actions after authorization. */
export function EditorialWorkspaceShell({
  context, title, description, returnLink, navigation, actions, children,
}: EditorialWorkspaceShellProps) {
  return (
    <main className={navigation.length?"cb-editorial-workspace":"cb-editorial-workspace cb-editorial-workspace--no-rail"}>
      {navigation.length>0&&<aside className="cb-editorial-workspace__rail">
        <p className="cbv1-dossier__eyebrow">{context}</p>
        <nav aria-label="Sezioni dell’area di gestione">
          {navigation.map(({ href, label, current }) => (
            <a key={href} href={href} aria-current={current ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </aside>}
      <section className="cb-editorial-workspace__stage" aria-label={title}>
        <header className="cb-editorial-workspace__heading">
          {!navigation.length&&<p className="cbv1-dossier__eyebrow">{context}</p>}
          {returnLink && <a className="cb-editorial-workspace__return" href={returnLink.href}>{returnLink.label}</a>}
          <h1 className="cb-editorial-workspace__title">{title}</h1>
          {description && <p className="cbv1-dossier__lead">{description}</p>}
          {actions && <div className="cb-editorial-workspace__actions">{actions}</div>}
        </header>
        {children}
      </section>
    </main>
  );
}
