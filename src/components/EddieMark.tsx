import React from 'react';

interface EddieMarkProps {
  className?: string;
}

export const EddieMark: React.FC<EddieMarkProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="9"
        className="fill-[#0F5C5B] dark:fill-[#1A7A76]"
      />
      <path
        d="M11 12.5H23.5M11 18H20.5M11 23.5H23.5"
        stroke="#FAF9F5"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="24.5" cy="18" r="2.25" className="fill-[#22D3EE]" />
    </svg>
  );
};
