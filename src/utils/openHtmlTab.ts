/**
 * Mở tab mới NGAY khi bấm (để trình duyệt không chặn popup), hiện chữ chờ, rồi ghi trang HTML tải từ BE vào (phiếu in, tem phụ).
 * Trả "blocked" khi trình duyệt chặn popup; lỗi khi tải thì đóng tab và ném lỗi cho nơi gọi báo. `onOpened`: gắn thêm hàm cho trang vừa ghi (vd
 * window.XNK_ON_PRINT của trang tem phụ — tab cùng nguồn với app).
 */
export async function openHtmlTab(load: () => Promise<string>, loadingText: string, onOpened?: (tab: Window) => void): Promise<"ok" | "blocked"> {
  const tab = window.open("", "_blank");
  if (!tab) return "blocked";
  tab.document.write(`<p style="font-family:sans-serif;padding:24px">${loadingText.replace(/</g, "&lt;")}</p>`);
  try {
    const html = await load();
    tab.document.open();
    tab.document.write(html);
    tab.document.close();
    onOpened?.(tab);
    return "ok";
  } catch (error) {
    tab.close();
    throw error;
  }
}
