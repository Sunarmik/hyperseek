import React, { useState, useEffect } from 'react';
import clsx from 'clsx';
import { useWindowSize } from '@docusaurus/theme-common';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import DocItemPaginator from '@theme/DocItem/Paginator';
import DocVersionBanner from '@theme/DocVersionBanner';
import DocVersionBadge from '@theme/DocVersionBadge';
import DocItemFooter from '@theme/DocItem/Footer';
import DocItemTOCMobile from '@theme/DocItem/TOC/Mobile';
import DocItemTOCDesktop from '@theme/DocItem/TOC/Desktop';
import DocItemContent from '@theme/DocItem/Content';
import DocBreadcrumbs from '@theme/DocBreadcrumbs';
import ContentVisibility from '@theme/ContentVisibility';
import styles from './styles.module.css';

/**
 * Decide if the toc should be rendered, on mobile or desktop viewports
 */
function useDocTOC() {
  const { frontMatter, toc } = useDoc();
  const windowSize = useWindowSize();
  const hidden = frontMatter.hide_table_of_contents;
  const canRender = !hidden && toc.length > 0;
  const mobile = canRender ? <DocItemTOCMobile /> : undefined;
  const desktop =
    canRender && (windowSize === 'desktop' || windowSize === 'ssr') ? (
      <DocItemTOCDesktop />
    ) : undefined;
  return {
    hidden,
    mobile,
    desktop,
  };
}

export default function DocItemLayout({ children }) {
  const docTOC = useDocTOC();
  const { metadata } = useDoc();
  const [isTocCollapsed, setIsTocCollapsed] = useState(false);

  // Read saved preference from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('hyperseek.rightSidebarCollapsed');
      if (saved !== null) {
        setIsTocCollapsed(saved === 'true');
      }
    } catch {
      // Ignore if localStorage disabled
    }
  }, []);

  const toggleToc = () => {
    setIsTocCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('hyperseek.rightSidebarCollapsed', String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const showDesktopTOC = docTOC.desktop && !isTocCollapsed;

  return (
    <div className={clsx('row', 'doc-item-row-wrapper', isTocCollapsed && 'right-sidebar-collapsed')}>
      <div
        className={clsx(
          'col',
          !docTOC.hidden && styles.docItemCol,
          isTocCollapsed && styles.docItemColExpanded,
        )}
      >
        <ContentVisibility metadata={metadata} />
        <DocVersionBanner />
        <div className={styles.docItemContainer}>
          <article>
            <DocBreadcrumbs />
            <DocVersionBadge />
            {docTOC.mobile}
            <DocItemContent>{children}</DocItemContent>
            <DocItemFooter />
          </article>
          <DocItemPaginator />
        </div>
      </div>

      {docTOC.desktop && (
        <div className={clsx('col', showDesktopTOC ? 'col--3' : 'col--0', styles.tocDesktopCol)}>
          <div className={styles.tocDesktopWrapper}>
            {/* Collapse toggle header */}
            <div className={styles.tocCollapseBar}>
              <button
                type="button"
                className={styles.tocCollapseBtn}
                onClick={toggleToc}
                title={isTocCollapsed ? 'Expand Table of Contents' : 'Collapse Table of Contents'}
                aria-label={isTocCollapsed ? 'Expand Table of Contents' : 'Collapse Table of Contents'}
              >
                {isTocCollapsed ? (
                  <span className={styles.tocExpandIcon}>◀ TOC</span>
                ) : (
                  <>
                    <span className={styles.tocCollapseTitle}>On this page</span>
                    <span className={styles.tocCollapseArrow} title="Collapse Table of Contents">▶</span>
                  </>
                )}
              </button>
            </div>

            {/* Desktop TOC body */}
            {!isTocCollapsed && docTOC.desktop}
          </div>
        </div>
      )}

      {/* Floating expand trigger when right TOC is collapsed */}
      {docTOC.desktop && isTocCollapsed && (
        <button
          type="button"
          className={styles.tocFloatingExpandBtn}
          onClick={toggleToc}
          title="Expand Table of Contents (Right Sidebar)"
          aria-label="Expand Table of Contents"
        >
          <span className={styles.tocExpandIcon}>◀ TOC</span>
        </button>
      )}
    </div>
  );
}
