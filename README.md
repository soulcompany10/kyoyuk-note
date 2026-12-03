# 교육노트 (kyoyuk-note)

숙제 **제출 · 검사**만 담은 교육용 모바일 웹앱(PWA) 프로토타입입니다. (질문 올리는 칸 없음)

- 라이브: https://soulcompany10.github.io/kyoyuk-note/
- 저장소: https://github.com/soulcompany10/kyoyuk-note

## 화면

| 역할 | 내용 |
|---|---|
| 학생 | 오늘의 숙제 목록(과목·반·범위·마감 D-day) → 숙제 사진 촬영/앨범 선택 + 완료 메모 → **제출 완료 뱃지**, 선생님 피드백 확인 |
| 선생님 | 반 선택 → 숙제 선택 → **전체/제출/미제출/검사완료** 현황 타일 + 진행률 → 학생 제출물 확인 → **완료 👍 / 보완 필요** 도장 + 피드백 |

## 데모 데이터

- 반 3개: 국어 A반(고2, 8명) · 영어 B반(중3, 7명) · 수학 C반(고1, 7명)
- 숙제 4개, 제출물 13건이 미리 들어 있습니다. (학생 화면의 기본 사용자는 `김하늘`)
- 모든 상태는 `localStorage` 키 `kyoyuk-note:v1` 에만 저장됩니다. 서버·계정·실제 알림은 없습니다.
- 화면 아래 **데모 데이터 초기화**로 처음 상태로 되돌릴 수 있습니다.

## PWA / 스토어 패키징

- `manifest.json` — standalone, portrait, 테마 `#2F55F0`, 192/512 + maskable 아이콘
- `sw.js` — 앱 껍데기 캐시(오프라인 실행, stale-while-revalidate)
- Play 스토어는 [PWABuilder](https://www.pwabuilder.com/)에 이 URL을 넣어 TWA(AAB)로 감싼 뒤, Play Console(개발자 등록비 $25 1회)에 올리면 됩니다.
  - TWA는 `assetlinks.json`(앱 서명 지문)이 필요하므로, 서명 키를 만든 뒤 `/.well-known/assetlinks.json`을 이 저장소에 추가해야 합니다.

## 파일

```
index.html      앱 껍데기
styles.css      디자인(390px 모바일 기준, 데스크톱은 폰 프레임)
app.js          상태·렌더링·localStorage·바텀시트
manifest.json   PWA 매니페스트
sw.js           서비스 워커
icons/          아이콘 192/512/maskable/애플터치/파비콘
assets/         데모용 숙제 노트 사진(SVG 목업)
```

## 수정 방법

`index.html`·`styles.css`·`app.js`를 고친 뒤 이 폴더에서 `main` 브랜치로 push하면 GitHub Pages가 자동 재배포합니다(30~60초).
`sw.js`의 `CACHE` 값을 올리면 기존 설치 사용자도 새 버전을 받습니다.
