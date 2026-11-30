import { describe, expect, it } from 'vitest';

import { canPlay, clampThreshold, inView, observerThresholds, usesHover, type PlayState } from './video-lazy-model';

const base: PlayState = {
  cancelled: false, reduced: false, visible: true, documentHidden: false,
  wideEnough: true, ungated: true, hoverMode: false, hovered: false,
};

describe('usesHover', () => {
  it('chỉ bật khi trigger=hover VÀ thiết bị rê chuột được', () => {
    expect(usesHover('hover', true)).toBe(true);
    expect(usesHover('hover', false)).toBe(false); // điện thoại: rơi về view
    expect(usesHover('view', true)).toBe(false);
    expect(usesHover(undefined, true)).toBe(false); // mặc định giữ hành vi cũ
  });
});

describe('ngưỡng', () => {
  it('kẹp về 0–1, bỏ giá trị hỏng', () => {
    expect(clampThreshold(undefined)).toBe(0);
    expect(clampThreshold(-1)).toBe(0);
    expect(clampThreshold(2)).toBe(1);
    expect(clampThreshold(Number.NaN)).toBe(0);
  });

  it('luôn quan sát 0 để biết lúc ra khỏi màn', () => {
    expect(observerThresholds(0)).toEqual([0]);
    expect(observerThresholds(0.5)).toEqual([0, 0.5]);
  });

  it('inView theo ngưỡng, có sai số cho số thực', () => {
    expect(inView({ isIntersecting: true, intersectionRatio: 0.01 }, 0)).toBe(true);
    expect(inView({ isIntersecting: true, intersectionRatio: 0.3 }, 0.5)).toBe(false);
    expect(inView({ isIntersecting: true, intersectionRatio: 0.4999 }, 0.5)).toBe(true);
    expect(inView({ isIntersecting: false, intersectionRatio: 0 }, 0)).toBe(false);
  });
});

describe('canPlay', () => {
  it('chế độ view (mặc định) chạy khi trong màn — hành vi cũ không đổi', () => {
    expect(canPlay(base)).toBe(true);
    expect(canPlay({ ...base, visible: false })).toBe(false);
  });

  it('chế độ hover: chỉ chạy khi đang rê chuột, kể cả khi đang trong màn', () => {
    expect(canPlay({ ...base, hoverMode: true, hovered: false })).toBe(false);
    expect(canPlay({ ...base, hoverMode: true, hovered: true })).toBe(true);
  });

  it('giảm chuyển động, tab ẩn, dưới minWidth, lớp bị che: không bao giờ chạy', () => {
    for (const k of ['reduced', 'documentHidden', 'cancelled'] as const) {
      expect(canPlay({ ...base, hoverMode: true, hovered: true, [k]: true })).toBe(false);
    }
    expect(canPlay({ ...base, wideEnough: false })).toBe(false);
    expect(canPlay({ ...base, ungated: false })).toBe(false);
  });
});
