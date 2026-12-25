import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownView: React.FC<{ content: string; className?: string }> = ({
  content,
  className = '',
}) => {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (key: string) => {
    if (!listItems.length) return;
    elements.push(
      <ul key={key} className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-blue-600 dark:marker:text-blue-400">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed text-slate-700 dark:text-slate-300">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-${index}`);
      return;
    }

    if (/^[-*•]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*•]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }

    flushList(`list-${index}`);

    if (line.startsWith('### ')) {
      elements.push(
        <h4
          key={index}
          className="mt-5 mb-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInline(line.slice(4))}
        </h4>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h3
          key={index}
          className="mt-6 mb-2 font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInline(line.slice(3))}
        </h3>
      );
    } else if (line.startsWith('# ')) {
      elements.push(
        <h2
          key={index}
          className="mt-5 mb-2 font-display text-xl font-bold text-slate-900 dark:text-slate-100"
        >
          {renderInline(line.slice(2))}
        </h2>
      );
    } else {
      elements.push(
        <p key={index} className="my-2 leading-relaxed text-slate-700 dark:text-slate-300">
          {renderInline(line)}
        </p>
      );
    }
  });

  flushList('list-end');

  return <div className={`text-[15px] space-y-0.5 ${className}`}>{elements}</div>;
};
