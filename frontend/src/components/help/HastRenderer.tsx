import * as React from 'react';
import type { Element, Properties, Root, RootContent } from 'hast';
import type { Role } from '../../contexts/AuthContext';
import { useNavigation } from '../../contexts/NavigationContext';
import { useGlobalSearch } from '../../contexts/GlobalSearchContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  DEFAULT_HELP_LOCALE,
  HELP_UI_STRINGS,
  ROLE_ALLOWED_TABS,
  type HelpLocale,
} from '../../docs/schema';

export interface HastRendererProps {
  hast: Root;
  role: Role;
  locale?: HelpLocale;
  showAllRolesForAdmin?: boolean;
  onActionComplete?: () => void;
}

const CALLOUT_STYLES: Record<
  string,
  { container: string; iconColor: string; icon: string }
> = {
  tip: {
    container:
      'bg-[var(--md-sys-color-primary-container)]/50 text-[var(--md-sys-color-on-primary-container)] border-[var(--md-sys-color-primary)]/25',
    iconColor: 'text-[var(--md-sys-color-primary)]',
    icon: 'lightbulb',
  },
  warning: {
    container:
      'bg-[var(--md-sys-color-error-container)]/50 text-[var(--md-sys-color-on-error-container)] border-[var(--md-sys-color-error)]/25',
    iconColor: 'text-[var(--md-sys-color-error)]',
    icon: 'warning',
  },
  info: {
    container:
      'bg-[var(--md-sys-color-secondary-container)]/55 text-[var(--md-sys-color-on-secondary-container)] border-[var(--md-sys-color-outline-variant)]/40',
    iconColor: 'text-[var(--md-sys-color-secondary)]',
    icon: 'info',
  },
};

function extractPlainText(nodes: RootContent[] | undefined): string {
  if (!nodes) return '';
  return nodes
    .map((node) => {
      if (node.type === 'text') return node.value;
      if (node.type === 'element') return extractPlainText(node.children);
      return '';
    })
    .join('')
    .trim();
}

function getStringProp(properties: Properties | undefined, camelKey: string, kebabKey: string): string {
  if (!properties) return '';
  const raw = properties[camelKey] ?? properties[kebabKey];
  if (Array.isArray(raw)) return raw.join(',');
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
}

function renderRoleConditionalDiv(
  node: Element,
  key: React.Key,
  ctx: {
    role: Role;
    locale: HelpLocale;
    showAllRolesForAdmin: boolean;
    renderChildren: (children: RootContent[] | undefined) => React.ReactNode;
  }
): React.ReactNode {
  const rawRoles = getStringProp(node.properties, 'dataRoles', 'data-roles');
  const allowedRoles = rawRoles
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);

  const matchesCurrentRole = allowedRoles.includes(ctx.role);
  if (!matchesCurrentRole && !ctx.showAllRolesForAdmin) {
    return null;
  }

  if (!matchesCurrentRole && ctx.showAllRolesForAdmin) {
    return (
      <div
        key={key}
        className="my-3 rounded-xl border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]/60 p-3"
      >
        <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)] px-2 py-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
          <span className="material-symbols-outlined text-[13px] leading-none">visibility</span>
          <span>{HELP_UI_STRINGS[ctx.locale].roleSpecificPreview(allowedRoles.join(', '))}</span>
        </div>
        {ctx.renderChildren(node.children)}
      </div>
    );
  }

  return <div key={key}>{ctx.renderChildren(node.children)}</div>;
}

function renderCalloutDiv(
  node: Element,
  key: React.Key,
  renderChildren: (children: RootContent[] | undefined) => React.ReactNode
): React.ReactNode {
  const calloutType = getStringProp(node.properties, 'dataCallout', 'data-callout') || 'info';
  const title = getStringProp(node.properties, 'dataTitle', 'data-title');
  const style = CALLOUT_STYLES[calloutType] ?? CALLOUT_STYLES.info;

  return (
    <div
      key={key}
      className={`my-3 rounded-2xl border p-3 text-[13px] leading-relaxed ${style.container}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`material-symbols-outlined text-[18px] mt-0.5 shrink-0 ${style.iconColor}`}>
          {style.icon}
        </span>
        <div className="min-w-0 flex-1">
          {title && <div className="font-medium mb-1">{title}</div>}
          <div className="[&>p:last-child]:mb-0">{renderChildren(node.children)}</div>
        </div>
      </div>
    </div>
  );
}

export function HastRenderer({
  hast,
  role,
  locale = DEFAULT_HELP_LOCALE,
  showAllRolesForAdmin = false,
  onActionComplete,
}: HastRendererProps) {
  const { navigateToTab } = useNavigation();
  const { openSearch } = useGlobalSearch();
  const { setTheme } = useTheme();

  const renderAnchor = React.useCallback(
    (node: Element, key: React.Key, renderChildren: (c: RootContent[] | undefined) => React.ReactNode) => {
      const href = typeof node.properties?.href === 'string' ? node.properties.href.trim() : '';
      const label = extractPlainText(node.children) || href;

      if (href.startsWith('app://tab/')) {
        const rawTab = href.slice('app://tab/'.length);
        let decodedTab = rawTab;
        try {
          decodedTab = decodeURIComponent(rawTab);
        } catch {
          decodedTab = rawTab;
        }
        const allowedTabs = ROLE_ALLOWED_TABS[role] ?? [];
        const matchedTab = allowedTabs.find(
          (tab) => tab.toLowerCase() === decodedTab.toLowerCase()
        );

        if (!matchedTab) {
          return (
            <span key={key} className="text-[var(--md-sys-color-on-surface-variant)]">
              {label}
            </span>
          );
        }

        return (
          <span key={key} className="inline-flex align-middle mr-2 my-1">
            <md-assist-chip
              label={label}
              onClick={() => {
                navigateToTab(matchedTab);
                onActionComplete?.();
              }}
            >
              <md-icon slot="icon">arrow_forward</md-icon>
            </md-assist-chip>
          </span>
        );
      }

      if (href.startsWith('app://action/')) {
        const actionName = href.slice('app://action/'.length);
        let handler: (() => void) | null = null;
        let iconName = 'bolt';

        if (actionName === 'open-search') {
          iconName = 'search';
          handler = () => {
            onActionComplete?.();
            openSearch();
          };
        } else if (actionName === 'theme-light') {
          iconName = 'light_mode';
          handler = () => setTheme('light');
        } else if (actionName === 'theme-dark') {
          iconName = 'dark_mode';
          handler = () => setTheme('dark');
        } else if (actionName === 'theme-system') {
          iconName = 'brightness_auto';
          handler = () => setTheme('system');
        }

        if (!handler) {
          return (
            <span key={key} className="text-[var(--md-sys-color-on-surface-variant)]">
              {label}
            </span>
          );
        }

        return (
          <span key={key} className="inline-flex align-middle mr-2 my-1">
            <md-assist-chip label={label} onClick={handler}>
              <md-icon slot="icon">{iconName}</md-icon>
            </md-assist-chip>
          </span>
        );
      }

      if (href.startsWith('https://') || href.startsWith('http://')) {
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--md-sys-color-primary)] underline underline-offset-2 hover:opacity-80"
          >
            {renderChildren(node.children)}
          </a>
        );
      }

      return <span key={key}>{renderChildren(node.children)}</span>;
    },
    [role, navigateToTab, openSearch, setTheme, onActionComplete]
  );

  const renderNodes = React.useCallback(
    (nodes: RootContent[] | undefined): React.ReactNode => {
      if (!nodes) return null;
      return nodes.map((node, index) => renderNode(node, index));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, showAllRolesForAdmin, renderAnchor]
  );

  const renderNode = (node: RootContent, key: React.Key): React.ReactNode => {
    if (node.type === 'text') {
      return node.value;
    }
    if (node.type !== 'element') {
      return null;
    }

    const { tagName, properties, children } = node;

    if (tagName === 'div') {
      if (getStringProp(properties, 'dataRoles', 'data-roles')) {
        return renderRoleConditionalDiv(node, key, {
          role,
          locale,
          showAllRolesForAdmin,
          renderChildren: renderNodes,
        });
      }
      if (getStringProp(properties, 'dataCallout', 'data-callout')) {
        return renderCalloutDiv(node, key, renderNodes);
      }
      return <div key={key}>{renderNodes(children)}</div>;
    }

    switch (tagName) {
      case 'h1':
        return (
          <h1
            key={key}
            className="text-[16px] font-semibold text-[var(--md-sys-color-on-surface)] mt-3 mb-2 leading-snug"
          >
            {renderNodes(children)}
          </h1>
        );
      case 'h2':
        return (
          <h2
            key={key}
            className="text-[14px] font-semibold text-[var(--md-sys-color-on-surface)] mt-4 mb-1.5 leading-snug"
          >
            {renderNodes(children)}
          </h2>
        );
      case 'h3':
        return (
          <h3
            key={key}
            className="text-[13px] font-semibold text-[var(--md-sys-color-on-surface)] mt-3 mb-1 leading-snug"
          >
            {renderNodes(children)}
          </h3>
        );
      case 'p':
        return (
          <p
            key={key}
            className="text-[13px] leading-relaxed text-[var(--md-sys-color-on-surface)]/90 mb-2.5"
          >
            {renderNodes(children)}
          </p>
        );
      case 'ul':
        return (
          <ul
            key={key}
            className="list-disc pl-5 space-y-1.5 text-[13px] leading-relaxed text-[var(--md-sys-color-on-surface)]/90 mb-3"
          >
            {renderNodes(children)}
          </ul>
        );
      case 'ol':
        return (
          <ol
            key={key}
            className="list-decimal pl-5 space-y-1.5 text-[13px] leading-relaxed text-[var(--md-sys-color-on-surface)]/90 mb-3"
          >
            {renderNodes(children)}
          </ol>
        );
      case 'li':
        return (
          <li key={key} className="[&>p]:mb-1">
            {renderNodes(children)}
          </li>
        );
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-[var(--md-sys-color-on-surface)]">
            {renderNodes(children)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderNodes(children)}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded-md bg-[var(--md-sys-color-surface-container-highest)] px-1.5 py-0.5 text-[12px] font-mono text-[var(--md-sys-color-on-surface)]"
          >
            {renderNodes(children)}
          </code>
        );
      case 'pre':
        return (
          <pre
            key={key}
            className="my-3 overflow-x-auto rounded-xl bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]/40 p-3 text-[12px] font-mono text-[var(--md-sys-color-on-surface)]"
          >
            {renderNodes(children)}
          </pre>
        );
      case 'kbd':
        return (
          <kbd
            key={key}
            className="inline-flex items-center rounded-md border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] px-1.5 py-0.5 text-[11px] font-mono font-medium text-[var(--md-sys-color-on-surface)] shadow-2xs"
          >
            {renderNodes(children)}
          </kbd>
        );
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="my-3 border-l-2 border-[var(--md-sys-color-primary)] pl-3 text-[13px] text-[var(--md-sys-color-on-surface-variant)]"
          >
            {renderNodes(children)}
          </blockquote>
        );
      case 'hr':
        return (
          <hr
            key={key}
            className="my-4 border-t border-[var(--md-sys-color-outline-variant)]/40"
          />
        );
      case 'table':
        return (
          <div
            key={key}
            className="my-3 overflow-x-auto rounded-xl border border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface-container-lowest)]"
          >
            <table className="w-full border-collapse text-left text-[12px]">
              {renderNodes(children)}
            </table>
          </div>
        );
      case 'thead':
        return (
          <thead key={key} className="bg-[var(--md-sys-color-surface-container)]">
            {renderNodes(children)}
          </thead>
        );
      case 'tbody':
        return <tbody key={key}>{renderNodes(children)}</tbody>;
      case 'tr':
        return (
          <tr
            key={key}
            className="border-t border-[var(--md-sys-color-outline-variant)]/30 first:border-t-0"
          >
            {renderNodes(children)}
          </tr>
        );
      case 'th':
        return (
          <th
            key={key}
            className="px-3 py-2 font-medium text-[var(--md-sys-color-on-surface)]"
          >
            {renderNodes(children)}
          </th>
        );
      case 'td':
        return (
          <td
            key={key}
            className="px-3 py-2 align-top text-[var(--md-sys-color-on-surface-variant)]"
          >
            {renderNodes(children)}
          </td>
        );
      case 'a':
        return renderAnchor(node, key, renderNodes);
      case 'br':
        return <br key={key} />;
      default:
        return <span key={key}>{renderNodes(children)}</span>;
    }
  };

  return <div className="help-prose min-w-0">{renderNodes(hast.children)}</div>;
}
