import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

/** Agent text rendering. rehype-sanitize strips raw HTML/scripts (GitHub schema). */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-agent text-sm leading-relaxed">
      <ReactMarkdown rehypePlugins={[rehypeSanitize]}>{children}</ReactMarkdown>
    </div>
  );
}
