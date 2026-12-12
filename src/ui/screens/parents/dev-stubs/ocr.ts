/** DEV ONLY stand-in for src/platform/ocr.ts. */
export async function recognizeHebrew(_image: Blob, onProgress?: (p: number) => void): Promise<string> {
  for (let i = 1; i <= 10; i++) { onProgress?.(i / 10); await new Promise((r) => setTimeout(r, 120)); }
  return 'מחברת\nשולחן\nהילד אוכל תפוח\nלהתראות';
}
