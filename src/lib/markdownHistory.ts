import { useEditorStore } from "../store/editor";
import { isMarkdown } from "./lang";
import { markdownSession } from "./markdownSession";
import { getVisualEditor } from "./markdownVisualBridge";
export function markdownHistory(redo = false, id = useEditorStore.getState().activeId) {
  const store = useEditorStore.getState();
  const tab = store.tabs.find(t => t.id === id);
  if (!tab || tab.diff || !isMarkdown(tab.filePath)) return false;
  const session = markdownSession(tab.id, tab.content);
  const visual = store.markdownMode === "visual";
  const previous = session.source;
  if (redo ? session.redo(visual) : session.undo(visual)) {
    if (session.source !== previous) {
      useEditorStore.setState(s => ({ tabs: s.tabs.map(t => t.id === tab.id ? { ...t, content: session.source } : t) }));
    } else {
      const bridge = getVisualEditor();
      if (bridge?.tabId === tab.id) bridge.syncHistory?.();
    }
  }
  // Consume even at history boundary: a projection's private history is never used.
  return true;
}
