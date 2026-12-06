// 라이선스 고지 읽기 좋게(QA r2 신14): 원문의 70자 줄바꿈을 문단 단위로 합침, 구분선·제목 줄은 그대로
import { describe, it, expect } from 'vitest';
import { reflowLicense } from '../../src/ui/LicensesScreen.tsx';

describe('reflowLicense', () => {
  it('문단 안 줄바꿈은 공백으로, 빈 줄·구분선·패키지 제목은 유지', () => {
    const src = ['====', 'preact 11.3.0 — MIT', '====', 'The MIT License (MIT)', '', 'Permission is hereby granted, free of charge, to any person obtaining a copy', 'of this software and associated documentation files.', '', 'THE SOFTWARE IS PROVIDED "AS IS".'].join('\n');
    expect(reflowLicense(src)).toEqual([
      '====', 'preact 11.3.0 — MIT', '====', 'The MIT License (MIT)', '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files.', '',
      'THE SOFTWARE IS PROVIDED "AS IS".',
    ]);
  });
});
