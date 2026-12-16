import { convertFileSrc } from "@tauri-apps/api/core";
import { resolveMarkdownImage } from "./markdownImageSettings";
import { useEditorStore } from "../store/editor";

/** Both Markdown views resolve authored local image URLs the same way. */
export function markdownImageAsset(raw: string, filePath: string | null, imageRoot: string | null = null) {
  const fallbackDir = filePath ? null : (useEditorStore.getState().workspaces[0] ?? null);
  const path = resolveMarkdownImage(raw, filePath, imageRoot, fallbackDir);
  return path === null ? null : { path, url: convertFileSrc(path) };
}
