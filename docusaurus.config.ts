import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  title: 'PichuHouse Dev Docs',
  tagline: 'PichuHouse 모드 개발 가이드',
  favicon: 'img/favicon.svg',

  future: {
    v4: true,
  },

  // GitHub Pages 프로젝트 사이트: https://nodapfriends.github.io/pichuhouse-dev-docs/
  url: 'https://nodapfriends.github.io',
  baseUrl: '/pichuhouse-dev-docs/',

  organizationName: 'NodapFriends',
  projectName: 'pichuhouse-dev-docs',
  deploymentBranch: 'gh-pages',
  trailingSlash: false,

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  onDuplicateRoutes: 'throw',
  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.googleapis.com',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
  ],
  stylesheets: [
    'https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Jua&family=Noto+Sans+KR:wght@400;500;700;900&family=JetBrains+Mono:wght@400;600&display=swap',
  ],

  i18n: {
    defaultLocale: 'ko',
    locales: ['ko'],
  },

  themes: [
    '@docusaurus/theme-mermaid',
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        language: ['ko', 'en'],
        indexBlog: false,
        docsRouteBasePath: '/',
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
      },
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
          showLastUpdateTime: false,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    metadata: [
      {name: 'description', content: 'PichuHouse 모드 개발 아키텍처, 코어 프레임워크 및 유틸리티 레퍼런스'},
      {name: 'keywords', content: 'PichuHouse, NeoForge, Cobblemon, LDLib2, Kotlin, Dev Docs'},
      {name: 'theme-color', content: '#FFD84D'},
      {property: 'og:type', content: 'website'},
    ],
    colorMode: {
      respectPrefersColorScheme: true,
    },
    docs: {
      sidebar: {
        hideable: true,
        autoCollapseCategories: false,
      },
    },
    navbar: {
      title: 'PichuHouse',
      logo: {
        alt: 'PichuHouse',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'docsSidebar',
          position: 'left',
          label: '문서',
        },
        {to: '/server/database', label: 'DB', position: 'left'},
        {to: '/server/player-data', label: 'PlayerData', position: 'left'},
        {to: '/server/quest', label: 'Quest', position: 'left'},
        {to: '/server/scheduler-and-utils', label: '서버 유틸', position: 'left'},
        {to: '/server/api-and-events', label: '서버 API', position: 'left'},
        {to: '/client/ui/screen', label: 'UI · 클라이언트', position: 'left'},
        {to: '/features', label: '기능', position: 'left'},
        {
          href: 'https://github.com/NodapFriends/PichuHouse',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: '시작하기',
          items: [
            {label: '개발 환경', to: '/getting-started/setup'},
            {label: '빌드 & 실행', to: '/getting-started/build-and-run'},
            {label: '디버그 & 테스트', to: '/getting-started/debug-and-testing'},
            {label: '트러블슈팅', to: '/getting-started/troubleshooting'},
          ],
        },
        {
          title: '서버 코어 · 유틸',
          items: [
            {label: 'DB', to: '/server/database'},
            {label: 'PlayerData', to: '/server/player-data'},
            {label: 'Quest', to: '/server/quest'},
            {label: '스케줄러 & 서버 유틸', to: '/server/scheduler-and-utils'},
            {label: '서버 API · 이벤트', to: '/server/api-and-events'},
          ],
        },
        {
          title: '클라이언트 · 도구',
          items: [
            {label: 'UI 화면', to: '/client/ui/screen'},
            {label: '모션 & 애니메이션', to: '/client/ui/motion-and-animation'},
            {label: 'UI 컴포넌트 & 유틸리티', to: '/client/ui/components-and-utils'},
            {label: '컷씬 & PhotonDsl', to: '/client/cutscene'},
            {label: 'LDLib Viewer', to: '/tools/ldlib-viewer'},
          ],
        },
        {
          title: '도메인 기능',
          items: [
            {label: '생활 직업 (LifeSkill)', to: '/features/lifeskill'},
            {label: '포켓몬 (돌파 · 스킨 · 훈장)', to: '/features/pokemon'},
            {label: '트레이너 카드 · 우편함', to: '/features/trainer-card'},
            {label: '뽑기 & 스타팅 · 업적', to: '/features/pickup-and-starting'},
            {label: '마을 · 상점 · 일일 퀘스트', to: '/features/village'},
          ],
        },
      ],
      copyright: `© ${new Date().getFullYear()} PichuHouse. Built with Docusaurus.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['java', 'groovy', 'powershell', 'bash', 'toml'],
    },
    mermaid: {
      theme: {light: 'neutral', dark: 'dark'},
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
