# PichuHouse Dev Docs

PichuHouse 모드 **개발 가이드** 사이트입니다. [Docusaurus](https://docusaurus.io/) 3 으로 만들었습니다.
원본 프로젝트: [NodapFriends/PichuHouse](https://github.com/NodapFriends/PichuHouse)

## 실행

```powershell
npm install
npm run start      # http://localhost:3001 개발 서버 (저장하면 바로 반영)
npm run validate   # frontmatter · 파일명(kebab-case) · 사이드바 순서 중복 · 민감정보 검사
npm run typecheck  # TypeScript 설정 검사
npm run build      # build/ 에 정적 사이트 생성 (깨진 링크·앵커·중복 라우트 검사 포함)
npm run check      # validate + typecheck + build 일괄 검증
npm run serve      # http://localhost:3001 빌드 결과 미리보기
```

> Windows PowerShell 에서 스크립트 실행 정책 오류가 나면 `npm` 대신 `npm.cmd` 를 사용하세요.
> 검색(`@easyops-cn/docusaurus-search-local`)은 `npm run build` 결과물에서만 동작합니다. 개발 서버에서는 검색 인덱스가 없습니다.

## 구조

| 경로 | 내용 |
|---|---|
| `docs/` | 문서. 사이트 루트(`/`)에 바로 나옵니다. 폴더별 `_category_.json` 이 사이드바 순서·이름 |
| `scripts/validate-docs.mjs` | frontmatter·파일명·사이드바 순서 중복·민감정보 자동 검증 스크립트 |
| `.github/workflows/docs.yml` | PR 검증 및 `main` 브랜치 GitHub Pages 자동 배포 워크플로우 |
| `src/css/custom.css` | 테마 색 (피츄 팔레트, WCAG 2.1 AA 대비) |
| `static/img/` | 로고·파비콘 |

## 문서 작성 규칙

- **개발 가이드(Dev Docs) 전용**: 아키텍처, 코어 시스템, 공용 API·유틸리티(Core Utils)에 집중합니다. 기능 진행 상황·TODO·일회성 마이그레이션 이력은 다루지 않습니다.
- **코어 프레임워크와 도메인 Feature 분리**: 공통 아키텍처·코어 유틸리티(`architecture/`, `server/`, `client/`)는 시그니처·스레드 규칙·주의사항·예시를 최대한 상세히 작성하고, 개별 도메인 기능은 `docs/features/` 아래에 별도로 분리합니다(단순 기능은 단일 문서, 복합 도메인은 하위 폴더 다중 문서).
- **변경에 취약한 정보 최소화**: 세부 라이브러리 버전 숫자, 전체 파일/믹스인/명령어 전수 목록 등 코드 변경마다 쉽게 낡는 하드코딩은 피하고 `gradle.properties` 나 패턴 중심으로 안내합니다.
- **형식 규칙**:
  - 한국어로 작성하고 코드·클래스·패킷 이름은 `백틱`으로 감쌉니다.
  - `.md` 도 MDX 로 처리되므로 본문에 `<ui>` 같은 꺾쇠나 `{}` 를 쓸 때는 백틱으로 감쌉니다.
  - 다이어그램은 ` ```mermaid ` 코드 블록을 쓰고, 범용 예시 코드 제목에는 `(예시)` 를 붙입니다.
  - 자격 증명·토큰·실제 접속 정보는 절대 적지 않습니다.
  - 코드와 문서가 다르면 코드가 기준입니다.

## 배포 (GitHub Pages)

- **배포 URL**: `https://nodapfriends.github.io/pichuhouse-dev-docs/`
- **자동 배포**: `main` 브랜치에 push 되거나 GitHub **Actions › Docs CI & Deploy › Run workflow** 를 실행하면 `.github/workflows/docs.yml` 이 `validate → typecheck → build` 후 GitHub Pages 에 자동 배포합니다.
- **최초 1회 저장소 설정**: GitHub 저장소 **Settings › Pages › Build and deployment › Source** 를 **`GitHub Actions`** 로 선택하세요.
- **로컬 확인 시 주의**: `baseUrl` 이 `/pichuhouse-dev-docs/` 이므로 `npm run start` / `npm run serve` 실행 시 `http://localhost:3001/pichuhouse-dev-docs/` 에서 열립니다.
