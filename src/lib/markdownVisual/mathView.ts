import type { Ctx } from "@milkdown/kit/ctx";
import { NodeSelection } from "@milkdown/kit/prose/state";
import type { EditorView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { TooltipProvider } from "@milkdown/kit/plugin/tooltip";
import { loadMarkdownMath, markdownMathHtml, markdownMathContext } from "../markdownMath";
import { useEditorStore } from "../../store/editor";
import { markdownDisplayHtml } from "../markdownDisplay";
import { MarkdownHighlightCache } from "../markdownHighlightCache";
import { tStatic } from "../i18n";

const inlineMathCache = new MarkdownHighlightCache(256, 2 * 1024 * 1024);

/** Document-local inline LaTeX tooltip. Avoids Crepe's detached host-document
 * nested EditorView (which leaks selectionchange listeners on host document in
 * isolated frames and intercepts outer Cmd+Z) and flushes cleanly on save. */
export function configureInlineLatexTooltip(ctx: Ctx) {
  ctx.set("INLINE_LATEX_TOOLTIP_SPEC" as never, {
    view: (view: EditorView) => {
      const owner = view.dom.ownerDocument;
      const content = owner.createElement("div");
      content.className = "milkdown-latex-inline-edit";
      const container = owner.createElement("div");
      container.className = "container";
      const input = owner.createElement("input");
      input.type = "text";
      input.setAttribute("aria-label", tStatic("md.mathInline"));
      Object.assign(input.style, {
        minWidth: "174px",
        maxWidth: "294px",
        fontFamily: "var(--crepe-font-code)",
        background: "transparent",
        border: "none",
        outline: "none",
        color: "inherit",
        fontSize: "inherit",
        padding: "2px 0",
      });
      const confirm = owner.createElement("button");
      confirm.type = "button";
      confirm.setAttribute("aria-label", tStatic("common.confirm"));
      confirm.innerHTML = `<span class="milkdown-icon"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M9 16.2L5.5 12.7a1 1 0 10-1.4 1.4l4.2 4.2a1 1 0 001.4 0l10.6-10.6a1 1 0 10-1.4-1.4L9 16.2z" fill="currentColor"/></svg></span>`;
      container.append(input, confirm);
      content.append(container);

      let activePos = -1;
      let originalValue = "";
      let shown = false;

      const commit = (refocus = true) => {
        if (!shown || activePos < 0 || !view.editable) return;
        const node = view.state.doc.nodeAt(activePos);
        if (node?.type.name === "math_inline" && input.value !== node.attrs.value) {
          view.dispatch(view.state.tr.setNodeAttribute(activePos, "value", input.value));
        }
        provider.hide();
        shown = false;
        activePos = -1;
        if (refocus) requestAnimationFrame(() => { if (!view.isDestroyed) view.focus(); });
      };

      const cancel = () => {
        provider.hide();
        shown = false;
        activePos = -1;
        requestAnimationFrame(() => { if (!view.isDestroyed) view.focus(); });
      };

      const onFlushInputs = () => commit(false);
      view.dom.addEventListener("deditor-flush-inputs", onFlushInputs);

      confirm.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        commit(true);
      });
      input.addEventListener("keydown", (e) => {
        if (e.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          commit(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          input.value = originalValue;
          cancel();
        }
      });

      const provider = new TooltipProvider({
        debounce: 0,
        content,
        offset: 10,
        floatingUIOptions: { placement: "bottom" },
        shouldShow: (currentView) => {
          if (!currentView.editable) {
            shown = false;
            activePos = -1;
            return false;
          }
          const sel = currentView.state.selection;
          if (sel instanceof NodeSelection && sel.node.type.name === "math_inline") {
            const nextPos = sel.from;
            const nextVal = String(sel.node.attrs.value ?? "");
            if (!shown || activePos !== nextPos || originalValue !== nextVal) {
              activePos = nextPos;
              originalValue = nextVal;
              input.value = nextVal;
            }
            shown = true;
            return true;
          }
          shown = false;
          activePos = -1;
          return false;
        },
      });
      provider.update(view);

      return {
        update: (v: EditorView, prevState: EditorView["state"]) => {
          provider.update(v, prevState);
        },
        destroy: () => {
          view.dom.removeEventListener("deditor-flush-inputs", onFlushInputs);
          provider.destroy();
          content.remove();
        },
      };
    },
  } as never);
}

/** Shared math output while using the document-local inline formula editing tooltip. */
export function mathView(tabId: string): NodeViewConstructor {
  return (initial, view) => {
    let node = initial, generation = 0, last = "";
    const dom = view.dom.ownerDocument.createElement("span");dom.dataset.type="math_inline";
    const render = () => {
      const source = useEditorStore.getState().tabs.find(tab=>tab.id===tabId)?.content ?? "";
      const value: string = node.attrs.value;
      const hasReference = /\\(?:eqref|ref)\{/.test(value);
      const context = hasReference ? JSON.stringify([...markdownMathContext(source).labels]) : "";
      const key = value + context; if(key === last)return;last=key;
      const token=++generation;dom.dataset.value=value;
      void loadMarkdownMath().then(() => {
        if (token !== generation) return;
        // Plain inline math has the same display in every document. Reference
        // numbering belongs to the source document and uses its live context.
        let html = hasReference ? undefined : inlineMathCache.get(value, "latex", "");
        if (html === undefined) {
          html = markdownDisplayHtml(markdownMathHtml(value, false, source));
          if (!hasReference) inlineMathCache.set(value, "latex", "", html);
        }
        dom.innerHTML = html;
      });
    };
    const changed = () => {if(/\\(?:eqref|ref)\{/.test(node.attrs.value))render();};
    view.dom.addEventListener("deditor-document-change",changed);render();
    return {dom,ignoreMutation:()=>true,update(next){if(next.type!==node.type)return false;node=next;render();return true;},destroy(){generation++;view.dom.removeEventListener("deditor-document-change",changed);}};
  };
}
