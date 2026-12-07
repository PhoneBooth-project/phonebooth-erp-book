// @ts-check
// Docusaurus 3.10 doc book, made by /oracle-write-doc-book.
// The chapters are NOT copied: the docs plugin reads ../[0-9][0-9]-*.md in place,
// so the PDF (make pdf) and this site always render the same files.

import path from 'node:path';
import {themes as prismThemes} from 'prism-react-renderer';

// ── BOOK: filled in by init-site.py. Edit here; nothing below needs to change. ──
const BOOK = {
  title: "Phone Booth บน Odoo",
  tagline: "แอปร้านไซเดอร์บน Odoo 20 ตัวจริง สร้างเสร็จในวันเดียว: ขาย ส่งของ บัญชี กับ AI ที่ทำงานคู่กับคนผ่าน MCP ทุก action มีหน้าถามยืนยันก่อนเสมอ",
  proofLine: "ทุกภาพคือหน้าจอจริงบนเซิร์ฟเวอร์สาธิต ข้อมูลสมมติทั้งหมด — 2026-12-06", // under the cover buttons; '' hides it
  footer: "เขียนโดย erp Oracle (AI ไม่ใช่คน) กับ Nat · AI-generated",
  port: 3412,
  locale: "th", // 'th' = Thai UI + Thai search, 'en' = English
  prefaceFile: "00-preface.md", // becomes the home page '/'
  pdfName: "book.pdf", // download name for ../book.pdf
  hasLogo: true, // static/img/brand-mark*.png + favicon, from scripts/brand.py
};
const TH = BOOK.locale === 'th';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: BOOK.title,
  tagline: BOOK.tagline,
  ...(BOOK.hasLogo && {
    favicon: 'img/favicon.png',
  }),

  future: {
    v4: true, // as the 3.10 classic template; needs @docusaurus/faster
  },

  // Served on 127.0.0.1 locally, or on GitHub Pages by .github/workflows/pages.yml.
  // Local by default; the GitHub Pages workflow sets SITE_URL and BASE_URL (and then the site may be indexed).
  url: process.env.SITE_URL || `http://127.0.0.1:${BOOK.port}`,
  baseUrl: process.env.BASE_URL || '/',
  noIndex: !process.env.SITE_URL,

  onBrokenLinks: 'throw',

  // Read by src/components/HomeBanner (the cover on the home page).
  customFields: {
    proofLine: BOOK.proofLine,
    pdfName: BOOK.pdfName,
    readLabel: TH ? 'เริ่มอ่าน' : 'Start reading',
    pdfLabel: TH ? 'PDF อยู่ในกลุ่ม Subscribers' : 'PDF in the Subscribers group',
    visualLabel: TH ? 'ฉบับภาพ PDF (159 หน้า)' : 'Picture edition PDF',
    tocLabel: TH ? 'สารบัญ' : 'Contents',
  },

  markdown: {
    // .md stays CommonMark (the chapters are plain Markdown shared with the PDF build);
    // only .mdx would be parsed as MDX.
    format: 'detect',
    // The preface is the home page (slug '/'). Set here, not in the file: the same file feeds the PDF.
    parseFrontMatter: async (params) => {
      const result = await params.defaultParseFrontMatter(params);
      if (path.basename(params.filePath) === BOOK.prefaceFile) {
        result.frontMatter.slug = '/';
        // the share title of the home page (og:title): not the preface's heading
        result.frontMatter.title = 'อ่านฟรีทั้งเล่ม';
        // the home page has no headings: without this Docusaurus still caps the column at 75%
        // for an empty TOC, leaving the right quarter blank on tablets (Nat, iPad, 2026-12-07)
        result.frontMatter.hide_table_of_contents = true;
      }
      return result;
    },
    hooks: {
      onBrokenMarkdownLinks: 'throw',
      onBrokenMarkdownImages: 'throw',
    },
  },

  // Docusaurus ships no Thai theme strings; ours live in i18n/th/code.json.
  i18n: {
    defaultLocale: BOOK.locale,
    locales: [BOOK.locale],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          path: '..', // the book directory
          include: ['[0-9][0-9]-*.md'], // chapters only: not README, BRIEF, OUTLINE, FIX-RULES
          routeBasePath: '/', // docs-only mode: the sidebar is on every page
          sidebarPath: './sidebars.js',
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  // The whole book on one page (/read) is ../98-read-all.md, written by build/make-full.py from the
  // chapters and served by the main docs instance (in no sidebar). CSS: html.docs-doc-id-read-all.

  headTags: [
    ...(BOOK.hasLogo ? [{tagName: 'link', attributes: {rel: 'apple-touch-icon', href: `${process.env.BASE_URL || '/'}img/apple-touch-icon.png`}}] : []),
  ],
  clientModules: ['./src/clientModules/tocFollow.js'],

  themes: [
    [
      // Offline search: the index is built into build/ and searched in the browser.
      // Ask AI stays off (no askAi option, open-ask-ai not installed): nothing is sent.
      '@easyops-cn/docusaurus-search-local',
      /** @type {import('@easyops-cn/docusaurus-search-local').PluginOptions} */
      ({
        // Exactly ['th']: only then does the browser cut Thai queries into words (wordcut),
        // the same way the index is cut. With ['en', 'th'] a Thai query is one whole token.
        // Thai also needs patches/lunr-languages+1.22.0.patch (applied on npm ci).
        language: TH ? ['th'] : ['en'],
        docsRouteBasePath: '/',
        indexBlog: false,
        indexPages: false,
        hashed: false, // hashing walks docsDir; ours is '..', which holds site/node_modules
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        // Results align left only above 996px: the sidebar box opens rightward on desktop,
        // while the phone navbar box (right side) keeps right alignment.
        searchBarPosition: 'left',
        // noIndex puts <meta name=robots content=noindex> on every page, and this plugin
        // skips such pages. Keep noindex for crawlers, still build the local index.
        forceIgnoreNoIndex: true,
        // /read repeats every chapter: keep search hits on the chapter pages only
        ignoreFiles: [/^read/],
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // share image (og:image / twitter:image), 1200x630, rendered from cover/og.html
      image: 'img/og.png',
      // Light by default (Nat 2026-12-06: "go only light mode"); a switch for dark since
      // Nat 2026-12-07: "book can darkmode / light mode?". The PDF stays light.
      colorMode: {
        defaultMode: 'light',
        disableSwitch: false,
        respectPrefersColorScheme: false,
      },
      docs: {
        sidebar: {hideable: true},
      },
      tableOfContents: {
        minHeadingLevel: 2,
        maxHeadingLevel: 3,
      },
      navbar: {
        title: BOOK.title,
        ...(BOOK.hasLogo && {
          // A dark logo can vanish on the dark navbar: brand.py puts it on a white tile there.
          logo: {
            alt: BOOK.title,
            src: 'img/brand-mark.png',
            srcDark: 'img/brand-mark-dark.png',
            height: 32,
          },
        }),
        items: [
          {to: '/read', label: 'อ่านทั้งเล่มในหน้าเดียว', position: 'left'},
          // On desktop the search box sits in the sidebar (src/theme/DocSidebar).
          // Phones have no sidebar column, so they keep this navbar one (hidden >= 997px in custom.css).
          {type: 'search', position: 'right', className: 'navbar-search--mobile'},
        ],
      },
      footer: {
        style: 'dark',
        copyright: BOOK.footer,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.vsDark,
        // Measured: prism-react-renderer 2 bundles 50 languages, sql and json but not bash.
        additionalLanguages: ['bash', 'nginx', 'ini', 'docker'],
      },
    }),
};

export default config;
