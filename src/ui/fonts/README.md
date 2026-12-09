# 화면 스타일 글꼴 (7차 D2-0)

모두 SIL Open Font License 1.1. 라이선스 전문은 같은 폴더의 OFL-*.txt이며, 빌드 때 THIRD_PARTY_LICENSES.txt(설정 → 오픈소스 라이선스)에 함께 실린다(vite.config.ts).

| 파일 | 스타일 | 원본 | 가공 | 용량 |
|---|---|---|---|---|
| A-ukesans-ksx.woff2 | A 모노 계측 | Pretendard Variable 1.3.9 (npm pretendard) | 굵기 축 400~800으로 줄이고 KS X 1001 한글 2,350자 + ASCII + 자주 쓰는 기호로 부분집합. 예약 글꼴 이름(Pretendard) 조항에 따라 글꼴 이름을 UkeSansA로 바꿈 | 약 302KB |
| B-gowun-batang-700-ksx.woff2 | B 공방 노래책(제목·가사) | Gowun Batang Bold (npm @fontsource/gowun-batang 5.3.1) | KS X 1001 부분집합 | 약 192KB |
| B-fraunces-600.woff2, B-fraunces-800.woff2 | B (음·코드 이름·숫자) | Fraunces 600·800 라틴 (npm @fontsource/fraunces 5.3.1) | 그대로 | 각 약 18KB |
| C-bricolage-grotesque.woff2 | C 무대 조명 (음·코드 이름·숫자) | Bricolage Grotesque 가변 라틴 (npm @fontsource-variable/bricolage-grotesque 5.3.1) | 그대로 | 약 40KB |
| U-acc-500.woff2, U-acc-700.woff2, U-acc-900.woff2 | 세 스타일 공통 ♭(U+266D)·♯(U+266F) | Noto Sans CJK KR Medium·Bold·Black (OFL-1.1, 2014-2021 Adobe) | 두 글자만 부분집합, 0.88배 축소(대문자 높이에 맞춤), 전각 폭을 글자 폭 + 양옆 0.04em으로, 이름 UkeAcc(생성: team/ukulele-app/46_tools/build_acc_font.py) | 각 약 0.9KB |

- 부분집합에 없는 글자(가져온 곡의 드문 한글 등)는 시스템 글꼴로 대체된다. ♭·♯은 스타일 글꼴에 없어 시스템 글꼴(전각 폭)로 떨어져 보였으므로 7차 재작업에서 UkeAcc를 글꼴 목록 맨 앞에 두었다(unicode-range로 두 글자만).
- C 글꼴과 UkeAcc만 설치 때 미리 캐시(precache), A·B는 처음 쓸 때 서비스 워커가 'uke-fonts' 캐시에 넣는다(CacheFirst).
