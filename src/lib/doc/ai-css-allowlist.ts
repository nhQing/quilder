/**
 * Gợi ý ô có kiểu cho customCss, và cách đọc property từ CSS thô.
 *
 * ## Không còn allowlist cho AI (30/11/2026)
 *
 * Trước đây file này giữ `AI_CSS_ALLOWLIST`: customCss do AI ghi chỉ được dùng vài
 * property "trang trí". Với site clone từ trang thật, node mang sẵn customCss do người
 * viết (biến `--mm-*`, `padding-inline`, `text-decoration`…), và allowlist biến mọi
 * chỉnh sửa ở đó thành việc người dùng phải tự gõ tay từng dòng trong Inspector. Người
 * dùng yêu cầu bỏ, nên AI giờ ghi customCss theo CÙNG luật với người: `validate.ts` vẫn
 * chặn `<`, `sanitizeCustomCss` vẫn chạy lúc render, node `locked` vẫn cấm sửa.
 *
 * Tên file giữ nguyên để không phải đổi import ở nhiều nơi.
 *
 * Vì sao tách khỏi `validate.ts`: file đó khai `server-only` và import `prisma`; hai thứ
 * dưới đây thì thuần — `get_node_schema` và test cần chúng mà không cần Prisma client.
 */

/**
 * Property mà AI hay với tới trong `customCss` nhưng có đường CÓ KIỂU tốt hơn.
 *
 * Không chặn gì — nó chỉ để cảnh báo `css-typed-alternative` nói ĐI ĐÂU, thay vì
 * "dùng thuộc tính có kiểu" chung chung mà người đọc vẫn phải tự đi tìm. Ánh xạ thật lấy từ `stylePathsForProperty` (nghịch đảo của
 * `STYLE_CSS_PROPERTY`); bảng này chỉ liệt kê những ca đáng giải thích thêm.
 *
 * `color` đứng đầu danh sách có lý do: ca hỏng thật là màu chữ theo state của
 * effect ("nền tối đi nhưng chữ vẫn đen"), và đường đúng cho nó là
 * `setStyle { target: { state }, patch: { typography: { color } } }` — nó ăn
 * token nên theo được theme, còn hex gõ tay trong customCss thì không.
 */
export const CSS_ESCAPE_HINT: Record<string, string> = {
  color: 'typography.color',
  'background-color': 'fill.color',
  background: 'fill.color',
  display: 'layout.display',
  position: 'layout.position',
  width: 'size.width',
  height: 'size.height',
  padding: 'spacing.pt / pr / pb / pl',
  margin: 'spacing.mt / mr / mb / ml',
  'font-size': 'typography.size',
  'font-weight': 'typography.weight',
  'border-color': 'border.color',
  'z-index': 'layout.z',
};

/**
 * Tên property xuất hiện trong một chuỗi CSS.
 *
 * Regex chứ không phải postcss: đây là phép kiểm CHẶN, chạy trước khi CSS được
 * lưu, và nó phải bắt cả CSS cú pháp hỏng. Safe parser sẽ vá lỗi rồi trả về cây
 * "đã sửa" — tức một chuỗi lách được parser vẫn có thể lọt. Quét thô đúng chỗ này.
 */
export function cssPropertiesIn(css: string): string[] {
  return [...css.matchAll(/(^|[;{])\s*([a-zA-Z-]+)\s*:/g)].map((m) => m[2]!.toLowerCase());
}
