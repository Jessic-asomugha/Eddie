import React from 'react';

/** Shows the headings, bullets and paragraphs that Eddie's own files use. */
export const MarkdownText: React.FC<{ text: string }> = ({ text }) => (
  <div className="space-y-3 text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF] break-words">
    {text
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block, index) => {
        if (block.startsWith('### ')) {
          return (
            <h5 key={index} className="pt-1 font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              {block.slice(4)}
            </h5>
          );
        }
        if (block.startsWith('## ')) {
          return (
            <h4
              key={index}
              className="pt-4 border-t border-[#ECE8DD] dark:border-[#222E2E] font-display text-base font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]"
            >
              {block.slice(3)}
            </h4>
          );
        }
        if (block.startsWith('# ')) {
          return (
            <h3
              key={index}
              className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]"
            >
              {block.slice(2)}
            </h3>
          );
        }
        if (block.startsWith('- ')) {
          return (
            <ul key={index} className="space-y-1 list-disc pl-5">
              {block.split('\n').map((line, lineIndex) => (
                <li key={lineIndex}>{line.replace(/^- /, '')}</li>
              ))}
            </ul>
          );
        }
        return <p key={index}>{block}</p>;
      })}
  </div>
);
