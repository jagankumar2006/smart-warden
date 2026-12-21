import { Building2 } from 'lucide-react';

const CollegeBranding = ({ centered = false, compact = false }) => (
  <div className={`flex items-center gap-2 ${centered ? 'justify-center text-center' : ''}`}>
    {!compact && (
      <div className="w-7 h-7 rounded-md bg-primary-600/10 dark:bg-primary-500/15 text-primary-700 dark:text-primary-400 flex items-center justify-center shrink-0">
        <Building2 size={15} />
      </div>
    )}
    <div className={centered ? 'text-center' : 'leading-tight'}>
      <p
        className={`font-semibold tracking-tight text-zinc-800 dark:text-zinc-100 ${
          compact ? 'text-xs' : 'text-xs sm:text-sm'
        }`}
      >
        Karpagam Institute of Technology
      </p>
      <p className="text-[9px] leading-none text-zinc-400 dark:text-zinc-500 mt-0.5">
        *for test purpose
      </p>
    </div>
  </div>
);

export default CollegeBranding;
