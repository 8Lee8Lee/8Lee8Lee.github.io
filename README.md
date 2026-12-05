# 정글메이커 홈페이지

GitHub Pages용 정적 홈페이지입니다. `index.html`은 브랜드 소개, `estimate.html`은 서비스별 가격 조회와 Tier 1~5 비교 화면입니다.

## 실행과 검증

```sh
npm run sync
npm test
npm run build
npm run dev
```

개발 서버: http://localhost:4173

별도 npm 패키지 설치 없이 Node.js와 Python 3로 실행할 수 있습니다.

## 구글 시트 연동

- 대상: 제공받은 견적서의 **시트2**, gid `1688265588`.
- 현재 이 시트는 로그아웃 상태에서 CSV/Google Visualization 조회가 가능합니다. 사이트는 이 읽기 경로만 사용합니다. 시트 권한을 변경하지 않습니다.
- 견적 페이지는 저장된 `data/catalog.json`을 먼저 보여주고, Google Visualization에서 최신 가격을 읽습니다. 연결에 실패하면 저장된 가격과 원래 기준일을 명시합니다.
- 시트의 4행이 헤더이고 6행부터 서비스 데이터입니다. `합계` 행은 서비스 수이므로 금액에 포함하지 않습니다.
- **T열 신규 단가 → I열 기존 단가** 순으로 적용합니다. 빈 금액을 0원으로 변환하지 않습니다.
- **N열 단가 근거와 U~W열 내부 메모/기존 견적 원문은 사이트 데이터에서 제외**합니다. 공개 시트 자체에는 해당 열이 존재하므로 이 구조는 시트 내용을 비밀로 숨기는 장치가 아닙니다. 내부 정보가 필요한 경우 별도 비공개 파일에서 관리해야 합니다.
- `택1`은 선택해야 하는 옵션입니다. `포함`은 티어의 제공 범위이며 무료를 뜻하지 않습니다. 상위 서비스에 포함된 업무만 별도 중복 과금 없이 표시합니다.
- 광고 운영 `AD-03`은 Meta/TikTok/Google Ads/GMV Max/멀티채널로 나눠 표시합니다.
- 가격 합계나 확정 견적을 임의로 만들지 않습니다. 월 정액, 단위당 요금, 실비, 요율, 별도 계약을 구분합니다.
- 시트를 비공개로 전환하면 브라우저의 최신 가격 조회는 중단됩니다. 그 경우 서비스 계정 등을 사용하는 서버 또는 빌드 단계 연동으로 변경해야 합니다. 비밀 키를 프런트엔드에 넣으면 안 됩니다.

## GitHub Pages 배포

`8Lee8Lee/8Lee8Lee.github.io` 저장소의 `main` 브랜치에 반영한 다음, **Settings → Pages → Build and deployment → Source → GitHub Actions**를 선택합니다.

워크플로는 push, 수동 실행, 매시 17분/47분에 시트 데이터를 갱신하고 사이트를 배포합니다. 예약 실행 시각은 GitHub 사정에 따라 지연될 수 있습니다. 별도 Google API 키/인증은 현재의 공개 시트 읽기 방식에서 필요하지 않습니다.

GitHub Actions를 설정하기 전에도 `main` 루트에서 배포하도록 기존 Pages 설정이 되어 있으면 정적 파일로 동작합니다. Actions 배포는 `dist/`의 공개 파일만 업로드합니다.

## 디자인 시스템과 설정

- 설정 화면: `/config.html`. Text 1~7, 행간, 글꼴, 그레이·블루 팔레트, 역할별 색상, 버튼·입력창 높이와 모서리, 로고·이미지·공통 메뉴를 관리합니다.
- 공통 설정 원본: `data/site-config.json`. 설정 페이지에서 **설정 복사 → GitHub에서 저장 → 기존 JSON 전체를 교체 → Commit changes**로 반영합니다. 이 화면의 미리보기와 브라우저 초안 저장만으로 공개 사이트 설정은 변경되지 않습니다. 별도 비밀 키나 관리자 비밀번호를 프런트엔드에 넣지 않습니다.
- `assets/theme-core.js`는 검증과 CSS 변수 변환을 담당합니다. `scripts/build_tokens.js`는 배포 시 설정 파일에서 `assets/design-tokens.css`를 생성합니다. `assets/design-system.css`가 각 컴포넌트를 이 토큰에 연결합니다. 새 페이지에도 세 스타일시트와 `assets/site-config.js`를 포함하면 같은 설정을 사용합니다.
- Text 1~7의 기본 크기·행간과 Grey/Blue 팔레트는 공개 [TDS Typography](https://tossmini-docs.toss.im/tds-mobile/foundation/typography/) 및 [TDS Colors](https://tossmini-docs.toss.im/tds-mobile/foundation/colors/)를 참고합니다. 폰트는 공개 웹폰트를 사용하며, 메인 배너의 Display 크기, 간격과 모서리 등은 이 사이트의 확장입니다. 토스의 공식 서비스나 전체 TDS 컴포넌트 라이브러리라는 의미는 아닙니다.
- 역할 색상에는 `grey900`, `blue500` 같은 팔레트 참조 또는 `#3182f6` 형태의 HEX 값을 지정합니다. 값은 검증하고 허용한 필드만 적용합니다.
- 일반 이미지는 HTTPS 직접 이미지 주소 또는 `assets/` 경로를 입력합니다. 드라이브 이미지 공유 링크도 지원하며, `scripts/sync_assets.py`가 **로그아웃 상태에서 다운로드할 수 있는 파일**을 배포할 때 `assets/managed/`로 복사합니다. 링크에 대한 접근 권한은 자동 변경하지 않습니다. PNG/JPEG/WebP/GIF/SVG/ICO, 파일당 최대 5 MB를 지원합니다. 첫 배포 전 드라이브 주소의 미리보기는 대체 화면을 표시합니다. 다운로드가 실패하면 배포를 중단하여 현재 공개 사이트를 보존합니다.
- 원본 이미지를 드라이브에서 교체해도 파일 ID를 유지하면 예약 배포 때 새 파일이 반영됩니다. 파일 ID가 바뀌면 설정 주소를 갱신해야 합니다. 비공개 Drive 파일은 현재의 인증 없는 배포에서 가져올 수 없습니다.

## 기존 사이트 복구

기존 포트폴리오와 capture 도구는 교체 커밋 전 이력에 남아 있습니다. 기존 기준 커밋은 `1d2f98570c988e119a0d66e1d902db35459aed1c`입니다. 다른 저장소인 meta-ad-tracker와 meta-ad-downloader는 변경하지 않았습니다.
