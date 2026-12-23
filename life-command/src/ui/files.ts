/** 保存。iPhoneのホーム画面アプリでは共有シート(「ファイル」に保存)を使う。 */
export async function saveFile(name: string, text: string, type: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([text], name, { type });
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; } catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "downloaded";
}
