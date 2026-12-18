import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Renders model output and question prompts. Raw HTML is not rendered, so content cannot inject markup. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-800 [&_a]:text-teal-600 [&_a]:underline [&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_table]:w-full [&_table]:text-left [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children: c }) => <pre className="overflow-x-auto rounded-md bg-navy-900 p-3 text-xs text-slate-100">{c}</pre>,
          // Block code has a language class or spans lines; only inline code gets the light chip style.
          code: ({ className, children: c }) =>
            className || String(c).includes("\n") ? (
              <code className={className}>{c}</code>
            ) : (
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[0.85em] text-slate-800">{c}</code>
            ),
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {c}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
