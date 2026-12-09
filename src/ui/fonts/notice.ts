/**
 * 글꼴 고지 제목(7차 재작업, 검토 지적 9). vite.config.ts가 THIRD_PARTY_LICENSES.txt(설정 → 오픈소스 라이선스)에 OFL 전문과 함께 싣는다.
 * 키 = 같은 폴더 OFL-<키>.txt. 고친(부분집합·이름 바꿈) 글꼴은 OFL 조건대로 원본 이름과 앱 안 이름, 고친 내용을 함께 적는다.
 */
export const FONT_NOTICE: Record<string, string> = {
  BricolageGrotesque: 'Bricolage Grotesque(앱 안 이름 UkeBricolageC, 라틴 글자, C 무대 조명)',
  Fraunces: 'Fraunces 600·800(앱 안 이름 UkeFrauncesB, 라틴 글자, B 공방 노래책)',
  GowunBatang: '고운바탕 Gowun Batang Bold를 고친 글꼴(앱 안 이름 UkeGowunB, KS X 1001 한글 부분집합, B 공방 노래책)',
  NotoSansCJK: 'Noto Sans CJK KR을 고친 글꼴 UkeAcc(♭·♯ 두 글자 부분집합, 크기·옆 여백 조정, 세 스타일 공통)',
  Pretendard: 'Pretendard 1.3.9를 고친 글꼴 UkeSansA(굵기 400~800·KS X 1001 한글 부분집합, 예약 글꼴 이름 조항에 따라 이름 바꿈, A 모노 계측)',
};

export function fontNoticeTitle(key: string): string {
  return `글꼴 ${FONT_NOTICE[key] ?? key} — OFL-1.1`;
}
