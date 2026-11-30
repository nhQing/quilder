/**
 * Phần quyết định của `video-lazy`, tách khỏi DOM để test được.
 *
 * Effect có hai cách kích hoạt (30/11/2026):
 *
 *  - `view` (mặc định, hành vi cũ): phát khi video nằm trong màn hình.
 *  - `hover`: trên thiết bị có chuột thật (hover + pointer fine) chỉ phát khi con trỏ
 *    đang ở trong khối chứa; rời ra thì dừng tại chỗ. Thiết bị không rê chuột được
 *    (điện thoại, máy tính bảng) rơi về `view` — Section 3 trang chủ maimoney.com dùng
 *    đúng cách này, theo prototype `s3-video.js`.
 *
 * `threshold` là phần video phải nằm trong màn mới tính là "đang xem" (0 = chỉ cần ló
 * một pixel, như trước). Prototype dùng 0.5 cho điện thoại.
 */

export type VideoTrigger = 'view' | 'hover';

/** Thiết bị này dùng chế độ rê chuột thật không. */
export function usesHover(trigger: VideoTrigger | undefined, canHover: boolean): boolean {
  return trigger === 'hover' && canHover;
}

/** Ngưỡng cho IntersectionObserver: luôn có 0 để biết lúc ra khỏi màn hẳn. */
export function observerThresholds(threshold: number): number[] {
  const t = clampThreshold(threshold);
  return t > 0 ? [0, t] : [0];
}

export function clampThreshold(threshold: number | undefined): number {
  if (threshold === undefined || !Number.isFinite(threshold)) return 0;
  return Math.min(1, Math.max(0, threshold));
}

/**
 * Video có đang "trong màn" theo ngưỡng không.
 *
 * Sai số 0.01: IntersectionObserver báo `intersectionRatio` là số thực, và một khung
 * vừa chạm đúng 50% có thể báo 0.4999 — so cứng thì nó không bao giờ chạy.
 */
export function inView(entry: { isIntersecting: boolean; intersectionRatio: number }, threshold: number): boolean {
  const t = clampThreshold(threshold);
  if (!entry.isIntersecting) return false;
  return t === 0 || entry.intersectionRatio >= t - 0.01;
}

export interface PlayState {
  cancelled: boolean;
  reduced: boolean;
  visible: boolean;
  documentHidden: boolean;
  wideEnough: boolean;
  ungated: boolean;
  /** Chế độ rê chuột đang áp dụng trên thiết bị này. */
  hoverMode: boolean;
  /** Con trỏ đang ở trong khối chứa. Chỉ có nghĩa khi `hoverMode`. */
  hovered: boolean;
}

/** Có được gọi `play()` lúc này không. */
export function canPlay(s: PlayState): boolean {
  if (s.cancelled || s.reduced || s.documentHidden) return false;
  if (!s.wideEnough || !s.ungated) return false;
  if (s.hoverMode) return s.hovered;
  return s.visible;
}
