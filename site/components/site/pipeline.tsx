import { ArrowRight, type LucideIcon } from 'lucide-react';
import './pipeline.css';

export type Stage = {
  icon: LucideIcon;
  label: string;
  href?: string;
};

export function Pipeline({ stages, label }: { stages: Stage[]; label: string }) {
  return (
    <ol className="pipeline" aria-label={label}>
      {stages.map(({ icon: Icon, label, href }, index) => {
        const node = (
          <>
            <Icon aria-hidden size={21} />
            {label}
          </>
        );
        return (
          <li key={label}>
            {index > 0 && <ArrowRight className="pipeline-edge" aria-hidden size={16} />}
            {href ? <a href={href}>{node}</a> : <span>{node}</span>}
          </li>
        );
      })}
    </ol>
  );
}
