import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface PageHeaderProps {
  icon: LucideIcon;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function PageHeader({ icon: Icon, eyebrow, title, subtitle, actions }: PageHeaderProps) {
  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 md:flex md:flex-wrap md:gap-4"
    >
      <div className="h-10 w-10 md:h-11 md:w-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "var(--gradient-primary)" }}>
        <Icon aria-hidden="true" className="w-5 h-5" style={{ color: "#0F1B2E" }} />
      </div>
      <div className="min-w-0 flex-1 md:min-w-36">
        {eyebrow && <p className="text-[10px] uppercase tracking-[0.25em] text-primary">{eyebrow}</p>}
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight break-words">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground break-words">{subtitle}</p>}
      </div>
      {actions && <div className="col-span-2 flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </motion.header>
  );
}
