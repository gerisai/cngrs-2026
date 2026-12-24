import { cn } from "@/lib/utils";

export function InfoItem({
  label,
  value,
  subValue,
  className,
}: {
  label: string;
  value: string;
  subValue?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest leading-none">
        {label}
      </p>
      <p className="text-xs font-bold text-secondary uppercase leading-tight">
        {value}
      </p>
      {subValue && (
        <p className="text-[10px] font-medium text-primary leading-none mt-1">
          {subValue}
        </p>
      )}
    </div>
  );
}
