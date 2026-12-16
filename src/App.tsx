import RecentFiles from "./components/RecentFiles";
import { handleWindowsFileShortcut } from "./lib/windowsFileShortcuts";
import { createNativeFileDropHandler } from "./lib/nativeFileDrop";
import { newWindow } from "./lib/editorWindows";
import { installRecentFiles, handleRecentFilesKey } from "./lib/recentFiles";
import { installWindowLifecycle, isWindowCloseCommitted, windowEventTarget } from "./lib/editorWindows";
import { showError } from "./lib/feedback";
import { tStatic } from "./lib/i18n";
import { beginPaneResize } from "./lib/paneResize";
import type { PointerEvent as ReactPointerEvent } from "react";
import { openEditorSearch } from "./lib/editorSearch";
import { formatActiveDocument } from "./lib/commands";
import { observeEditorFrameDocuments } from "./lib/editorFrame";
import { useEffect, useRef, useState } from "react";
// @tauri-apps/api/webview transitively imports the full Window class (~62 KB).
// We only need to listen for the file-drop event; subscribe to its raw Tauri
// event name directly via @tauri-apps/api/event (which is already small +
// already in the bundle for other listeners we have).
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

interface TauriDragDropPayload {
  paths: string[];
  position: { x: number; y: number };
}
// Strategy: trade entry-chunk size for instant first-use of every common
// operation. EditorHost / Preview / toolbars / modals are all eager — by
// the time the user clicks a file / opens Cmd+P / etc., the code is
// already parsed and ready. Cold-start cost goes up by ~30-80 ms of
// parsing; in exchange the first-click / first-keystroke / first-palette
// open never pauses waiting for a chunk to fetch + parse.
//
// Heavier deps that show up rarely (mermaid, katex, prettier, xmind,
// the diff/log virtual tabs, export-as-HTML/PDF) stay lazy AND are
// idle-prefetched in the background — see scheduleIdlePrefetch() below.
import TitleBar from "./components/TitleBar";
import StatusBar from "./components/StatusBar";
import FileTree from "./components/FileTree";
import ConfirmDialog from "./components/ConfirmDialog";
import PromptDialog from "./components/PromptDialog";
import GotoAnything from "./components/GotoAnything";
import GotoSymbol from "./components/GotoSymbol";
import FindInFiles from "./components/FindInFiles";
import SettingsDialog from "./components/SettingsDialog";
import UpdateDialog from "./components/UpdateDialog";
import CommandPalette from "./components/CommandPalette";
import { isEnabled, SHORTCUTS } from "./lib/shortcuts";
import { useEditorStore } from "./store/editor";
import {
  openFile,
  openFileByPath,
  saveFile,
  saveFileAs,
  newFile,
  openFolder,
  closeActiveTab,
  openMany,
  setWorkspaceByPath,
  saveAllDirty,
  reopenLastClosedTab,
} from "./lib/fileio";
import { loadPersisted, schedulePersist } from "./lib/persistence";
import { useFileWatch } from "./lib/fileWatch";
import { scheduleIdlePrefetch } from "./lib/idlePrefetch";
import { logError } from "./lib/logger";
import EditorGroups from "./components/EditorGroups";

type DragKind = "sidebar" | "preview";

export default function App() {
  // Per-field selectors only — destructuring the whole store re-renders App
  // on every store change (every keystroke, every cursor move). Slicing per
  // field keeps App quiet unless these specific values change.
  const theme = useEditorStore((s) => s.theme);
  const showSidebar = useEditorStore(s => s.showSidebar);
  const language = useEditorStore(s => s.language);
  const [sidebarPx, setSidebarPx] = useState(240);
  const [previewPct, setPreviewPct] = useState(50);
  const [hydrated, setHydrated] = useState(false);
  const hydrationComplete = useRef(false);
  const nativeFileDrop = useRef<ReturnType<typeof createNativeFileDropHandler> | null>(null);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const zenMode = useEditorStore((s) => s.zenMode);
  const autoSave = useEditorStore((s) => s.autoSave);
  const recentFilesOpen = useEditorStore(s => s.recentFilesOpen);
  const setRecentFilesOpen = useEditorStore(s => s.setRecentFilesOpen);
  const gotoOpen = useEditorStore((s) => s.gotoAnythingOpen);
  const setGotoOpen = useEditorStore((s) => s.setGotoAnythingOpen);
  const settingsOpen = useEditorStore((s) => s.settingsOpen);
  const setSettingsOpen = useEditorStore((s) => s.setSettingsOpen);
  const commandPaletteOpen = useEditorStore((s) => s.commandPaletteOpen);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const gotoSymbolOpen = useEditorStore((s) => s.gotoSymbolOpen);
  const setGotoSymbolOpen = useEditorStore((s) => s.setGotoSymbolOpen);
  const findInFilesOpen = useEditorStore((s) => s.findInFilesOpen);
  const setFindInFilesOpen = useEditorStore((s) => s.setFindInFilesOpen);
  const shortcuts = useEditorStore((s) => s.shortcuts);
  const stopResize = useRef<(() => void) | null>(null);
  const uiRef = useRef({ sidebarPx, previewPct });
  uiRef.current = { sidebarPx, previewPct };

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Keep the native OS menu in sync with the language toggle and the user's
  // per-shortcut on/off prefs. Rebuilding the whole menu is cheap; we just
  // need to push the current state every time anything related changes.
  useEffect(() => {
    const disabled = SHORTCUTS
      .filter((s) => s.layer === "menu" && shortcuts[s.id] === false)
      .map((s) => s.id);
    invoke("update_menu_state", {
      lang: language,
      disabledAccelerators: disabled,
    }).catch(() => {});
  }, [language, shortcuts]);

  useEffect(() => {
    if (!hydrated) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    installWindowLifecycle().then(fn => { if (disposed) fn(); else cleanup = fn; })
      .catch(error => logError("Install window lifecycle failed", error));
    return () => { disposed = true; cleanup?.(); };
  }, [hydrated]);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    listen<string>("new-window-error", event => {
      logError("New window failed", event.payload);
      void showError(tStatic("window.createFailed", { err: event.payload }));
    }, windowEventTarget()).then(fn => { if (disposed) fn(); else cleanup = fn; }).catch(() => {});
    return () => { disposed = true; cleanup?.(); };
  }, []);

  // Restore the session before choosing which optional engines to prefetch.
  useEffect(() => {
    let disposed = false;
    let cancelPrefetch: (() => void) | undefined;
    loadPersisted()
      .then((extra) => {
        if (disposed) return;
        if (extra?.sidebarPx) setSidebarPx(extra.sidebarPx);
        if (extra?.previewPct) setPreviewPct(extra.previewPct);
      })
      .catch((err) => logError("restore session failed", err))
      .finally(() => {
        if (disposed) return;
        hydrationComplete.current = true;
        nativeFileDrop.current?.ready();
        setHydrated(true);
        cancelPrefetch = scheduleIdlePrefetch();
      });
    return () => { disposed = true; cancelPrefetch?.(); };
  }, []);

  // Persist on any store change (debounced 500ms).
  useEffect(() => {
    if (!hydrated) return;
    const unsub = useEditorStore.subscribe(() => {
      schedulePersist(uiRef.current);
    });
    return unsub;
  }, [hydrated]);

  // Also persist when UI extras (sidebar/preview width) change
  useEffect(() => {
    if (!hydrated) return;
    schedulePersist({ sidebarPx, previewPct });
  }, [hydrated, sidebarPx, previewPct]);

  useFileWatch();

  // Auto-save on window blur. Subscribes only when the user opted in via
  // Settings — avoids spurious writes on every alt-tab.
  useEffect(() => {
    if (autoSave !== "onBlur") return;
    const onBlur = () => void saveAllDirty();
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [autoSave]);

  // Auto-save with a debounce after typing stops. Subscribes to the store
  // so we re-arm the timer whenever any tab's content changes.
  useEffect(() => {
    if (autoSave !== "afterDelay") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void saveAllDirty();
      }, 1500);
    };
    // Fire once on activation in case there's already dirty content.
    arm();
    const unsub = useEditorStore.subscribe((s, prev) => {
      if (s.tabs !== prev.tabs) arm();
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, [autoSave]);

  useEffect(() => {
    if (!hydrated) return;
    return installRecentFiles();
  }, [hydrated]);

  // macOS file accelerators belong to the OS menu. On Windows WebView2 owns
  // the bindings and the native menu keeps clickable entries with hints.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isWindowCloseCommitted()) return;
      if (e.isComposing) return;
      if (handleRecentFilesKey(e)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const prefs = useEditorStore.getState().shortcuts;
      if (handleWindowsFileShortcut(e, prefs, action => {
        switch (action) {
          case "file_new": newFile(); break;
          case "file_new_window": void newWindow(); break;
          case "file_open": void openFile(); break;
          case "file_open_folder": void openFolder(); break;
          case "file_save": void saveFile(); break;
          case "file_save_as": void saveFileAs(); break;
          case "file_close_tab": void closeActiveTab(); break;
        }
      })) return;
      const k = e.key.toLowerCase();
      if (k === "b" && !e.shiftKey && !e.altKey) {
        if ((e.target as HTMLElement)?.closest?.('.md-visual-shell[data-readonly="false"] .ProseMirror')) return;
        if (!isEnabled(prefs, "app_toggle_sidebar")) return;
        e.preventDefault();
        useEditorStore.getState().toggleSidebar();
      } else if (k === "p" && !e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+P → Goto Anything. Browser default is Print; preventDefault
        // stops that. (Print is still reachable via the Markdown toolbar /
        // export menu for `.md`.)
        if (!isEnabled(prefs, "app_goto_anything")) return;
        e.preventDefault();
        setGotoOpen(true);
      } else if (k === "p" && e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+Shift+P → Command Palette.
        if (!isEnabled(prefs, "app_command_palette")) return;
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if (k === "f" && e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+Shift+F → Find in Files.
        if (!isEnabled(prefs, "app_find_in_files")) return;
        e.preventDefault();
        setFindInFilesOpen(true);
      } else if (k === "t" && e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+Shift+T → reopen last closed tab. Press repeatedly to
        // walk back up the close stack (Chrome / VSCode parity).
        if (!isEnabled(prefs, "app_reopen_closed_tab")) return;
        e.preventDefault();
        void reopenLastClosedTab();
      } else if (e.key === "," && !e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+, → Settings. Standard macOS preferences shortcut.
        if (!isEnabled(prefs, "app_open_settings")) return;
        e.preventDefault();
        setSettingsOpen(true);
      } else if (k === "r" && !e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+R → Goto Symbol (current file outline).
        if (!isEnabled(prefs, "app_goto_symbol")) return;
        e.preventDefault();
        setGotoSymbolOpen(true);
      } else if (k === "i" && e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+Shift+I → Format Document (matching Command Palette hint).
        e.preventDefault();
        void formatActiveDocument();
      } else if (k === "k" && !e.shiftKey && !e.altKey) {
        // Preserve macOS Emacs Ctrl+K (kill-to-end-of-line) inside editable editors.
        if (e.ctrlKey && !e.metaKey && /Mac/i.test(navigator.platform || navigator.userAgent)
          && (e.target as HTMLElement)?.closest?.('.ProseMirror, .cm-content')) return;
        // Cmd/Ctrl+K → toggle distraction-free (zen) mode. Single keystroke
        // rather than the VSCode chord — chords are clumsy in WebView.
        if (!isEnabled(prefs, "app_zen_mode")) return;
        e.preventDefault();
        useEditorStore.getState().toggleZenMode();
      } else if (e.key === "\\" && !e.shiftKey && !e.altKey) {
        // Cmd/Ctrl+\ → toggle split editor.
        if (!isEnabled(prefs, "app_split_editor")) return;
        e.preventDefault();
        useEditorStore.getState().toggleSplitEditor();
      }
    };
    // Capture phase: WKWebView (and Chromium in some setups) treats certain
    // chords like Cmd+Shift+T as "reopen closed tab" at the browser layer
    // and consumes them before bubble-phase listeners fire. Capture lets us
    // intercept first; we then preventDefault to stop the default action.
    window.addEventListener("keydown", onKey, true);
    const stopFrames = observeEditorFrameDocuments((doc, frame) => {
      const win = doc.defaultView;
      const onFrameKey = (event: KeyboardEvent) => {
        if (frame.isConnected && !frame.closest('[hidden], [inert], [aria-hidden="true"]')) onKey(event);
      };
      win?.addEventListener("keydown", onFrameKey, true);
      return () => win?.removeEventListener("keydown", onFrameKey, true);
    });
    return () => { window.removeEventListener("keydown", onKey, true); stopFrames(); };
  }, []);

  // Bridge native File and Edit menu clicks to the existing fileio handlers.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    listen<string>("menu-action", (e) => {
      if (isWindowCloseCommitted()) return;
      switch (e.payload) {
        case "app_check_updates": setUpdatesOpen(true); break;
        case "edit_find": openEditorSearch(); break;
        case "edit_replace": openEditorSearch(true); break;
        case "file_new": newFile(); break;
        case "file_recent": useEditorStore.getState().setRecentFilesOpen(!useEditorStore.getState().recentFilesOpen); break;
        case "file_open": openFile(); break;
        case "file_open_folder": openFolder(); break;
        case "file_save": saveFile(); break;
        case "file_save_as": saveFileAs(); break;
        case "file_close_tab": closeActiveTab(); break;
      }
    }, windowEventTarget())
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  // Tauri OS-level file drag & drop. Files go through openMany (which already
  // routes by extension to text / image / pdf / audio / video / hex viewers);
  // directories get added as a workspace instead of opened as a file.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    const drop = createNativeFileDropHandler({
      isClosing: isWindowCloseCommitted,
      pathKind: path => invoke<string>("path_kind", { path }),
      addWorkspace: setWorkspaceByPath,
      openFiles: openMany,
    });
    nativeFileDrop.current = drop;
    if (hydrationComplete.current) drop.ready();
    // The full onDragDropEvent helper from @tauri-apps/api/webview also
    // subscribes to DRAG_ENTER / DRAG_OVER / DRAG_LEAVE (we ignore all of
    // those); listening directly to just DRAG_DROP is one event subscription
    // instead of four AND drops the webview barrel from the bundle.
    listen<TauriDragDropPayload>("tauri://drag-drop", event => drop.handle(event.payload.paths), windowEventTarget())
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      drop.dispose();
      if (nativeFileDrop.current === drop) nativeFileDrop.current = null;
      unlisten?.();
    };
  }, []);

  // OS-level "Open With → DEditor" (macOS Finder, Windows file association,
  // `open -a DEditor file.sql` from a terminal, etc.). Rust queues the paths
  // in a Mutex-backed buffer because Tauri events are not buffered, and the
  // RunEvent::Opened fires before React's listener exists on a cold start
  // — emitting alone would drop the file silently. We drain the queue once
  // on mount (handles cold start) and again on every "open-file" signal
  // (handles paths arriving while we're already running). Gated on `hydrated`
  // so `loadPersisted`'s `replaceTabs` doesn't clobber the just-opened tab.
  useEffect(() => {
    if (!hydrated) return;
    let unlisten: (() => void) | undefined;
    let unlistenCloseCancelled: (() => void) | undefined;
    let cancelled = false;

    const drainAndOpen = async () => {
      if (isWindowCloseCommitted()) return;
      try {
        const paths = await invoke<string[]>("drain_pending_open_files");
        for (const p of paths) {
          if (cancelled) return;
          await openFileByPath(p);
        }
      } catch (err) {
        logError("drain_pending_open_files failed", err);
      }
    };

    void drainAndOpen();
    listen("open-file", () => {
      void drainAndOpen();
    }, windowEventTarget())
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    // Paths received after the close snapshot stay queued. If another
    // window cancels quitting, resume opening those files after all close
    // cancellation listeners have released the editing guard.
    listen("window-close-cancelled", () => {
      queueMicrotask(() => { if (!cancelled) void drainAndOpen(); });
    }, windowEventTarget()).then(fn => {
      if (cancelled) fn();
      else unlistenCloseCancelled = fn;
    }).catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
      unlistenCloseCancelled?.();
    };
  }, [hydrated]);

  // Suppress browser-level drag default (so Tauri's native handler wins)
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  useEffect(() => () => stopResize.current?.(), []);
  // A mode/tab change can remove the active divider before pointerup arrives.
  useEffect(() => { stopResize.current?.(); }, [showSidebar, zenMode]);
  const startResize = (kind: DragKind, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    stopResize.current?.();
    stopResize.current = beginPaneResize(event.currentTarget, event.nativeEvent, e => {
      if (kind === "sidebar") {
        setSidebarPx(Math.min(500, Math.max(140, e.clientX)));
      } else {
        const sidebar = !zenMode && showSidebar ? sidebarPx : 0;
        const remaining = window.innerWidth - sidebar;
        const editorWidth = e.clientX - sidebar;
        const pct = (editorWidth / remaining) * 100;
        setPreviewPct(100 - Math.min(85, Math.max(15, pct)));
      }
    });
  };


  return (
    <div className="flex flex-col h-full">
      {!zenMode && <TitleBar />}
      <div className="flex flex-1 min-h-0">
        {!zenMode && showSidebar && (
          <>
            <div
              style={{ width: sidebarPx, flexShrink: 0 }}
              className="min-w-0"
            >
              <FileTree />
            </div>
            <div
              className="splitter"
              onPointerDown={event => startResize("sidebar", event)}
            />
          </>
        )}
        <EditorGroups initialPreviewPct={previewPct} onPreviewPctChange={setPreviewPct} />
      </div>
      {!zenMode && <StatusBar />}
      <ConfirmDialog />
      <PromptDialog />
      {/* Overlays are mounted at root and only render when their open flag
          flips. Modules are now eager so opening Cmd+P / Cmd+Shift+P / etc.
          shows the dialog on the same frame as the keystroke — no chunk
          fetch lag. */}
      {recentFilesOpen && <RecentFiles onClose={() => setRecentFilesOpen(false)} />}
      {gotoOpen && <GotoAnything open onClose={() => setGotoOpen(false)} />}
      {commandPaletteOpen && (
        <CommandPalette open onClose={() => setCommandPaletteOpen(false)} />
      )}
      {gotoSymbolOpen && <GotoSymbol open onClose={() => setGotoSymbolOpen(false)} />}
      {findInFilesOpen && <FindInFiles open onClose={() => setFindInFilesOpen(false)} />}
      {settingsOpen && <SettingsDialog open onClose={() => setSettingsOpen(false)} onCheckUpdates={() => setUpdatesOpen(true)} />}
      {updatesOpen && <UpdateDialog onClose={() => setUpdatesOpen(false)} />}
    </div>
  );
}
