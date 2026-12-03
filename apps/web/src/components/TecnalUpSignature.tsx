import React from 'react';

interface TecnalUpSignatureProps {
  compact?: boolean;
  className?: string;
}

export const TecnalUpSignature: React.FC<TecnalUpSignatureProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <a
      href="https://tecnalup.com.br"
      target="_blank"
      rel="noopener noreferrer"
      title="Tecnal UP — tecnalup.com.br"
      className={`group inline-flex flex-col items-center select-none opacity-75 hover:opacity-100 transition-all duration-200 ${className}`}
    >
      <span
        className={`font-medium uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500 leading-none ${
          compact ? 'text-[7px] mb-0.5' : 'text-[8px] mb-1'
        }`}
      >
        POWERED BY
      </span>
      <span className="inline-flex items-center gap-1 leading-none">
        <span
          className={`font-black tracking-tight text-slate-800 dark:text-white transition-colors ${
            compact ? 'text-[11px]' : 'text-[13px]'
          }`}
        >
          TECNAL
        </span>
        <span
          className={`inline-flex items-center justify-center font-black text-slate-950 bg-[#bfff00] shadow-[0_2px_8px_rgba(191,255,0,0.35)] group-hover:shadow-[0_2px_12px_rgba(191,255,0,0.65)] group-hover:-rotate-3 transition-transform duration-200 -rotate-6 rounded-[5px] ${
            compact ? 'px-1 py-[2px] text-[8px]' : 'px-1.5 py-[2.5px] text-[9px]'
          }`}
        >
          UP
        </span>
      </span>
    </a>
  );
};
