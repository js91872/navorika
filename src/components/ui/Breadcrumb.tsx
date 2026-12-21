'use client';

import { toolContext } from '@/lib/seo/toolContext';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';

export default function Breadcrumb() {
  const pathname = usePathname();
  
  if (!pathname || pathname === '/') return null;
  
  const segments = pathname.split('/').filter(Boolean);
  
  const context = segments.length === 2 && segments[0] === 'tools' ? toolContext[segments[1]] : undefined;
  if (context) return <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 py-2 text-sm">
    <Link href="/">Home</Link><span aria-hidden="true">/</span>
    <Link href={context.href}>{context.hub}</Link><span aria-hidden="true">/</span>
    <span aria-current="page">{context.label}</span>
  </nav>;
  return (
    <nav className="flex items-center gap-1 text-sm text-[var(--muted-foreground)] py-2 overflow-x-auto">
      <Link href="/" className="hover:text-[var(--foreground)] transition-colors">
        Home
      </Link>
      {segments.map((segment, index) => {
        const href = '/' + segments.slice(0, index + 1).join('/');
        const isLast = index === segments.length - 1;
        const label = segment.replace(/-/g, ' ');
        
        return (
          <div key={href} className="flex items-center gap-1">
            <ChevronRight className="h-3 w-3" />
            {isLast ? (
              <span className="text-[var(--foreground)] font-medium capitalize">
                {label}
              </span>
            ) : (
              <Link href={href} className="hover:text-[var(--foreground)] transition-colors capitalize">
                {label}
              </Link>
            )}
          </div>
        );
      })}
    </nav>
  );
}
